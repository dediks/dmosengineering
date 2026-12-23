export interface RateLimitPolicy {
  readonly maxRequests: number;
  readonly windowMs: number;
}

export const RATE_LIMIT_POLICIES = {
  downloads: { maxRequests: 30, windowMs: 60_000 },
  search: { maxRequests: 60, windowMs: 60_000 },
  inquiry: { maxRequests: 5, windowMs: 15 * 60_000 },
  login: { maxRequests: 5, windowMs: 15 * 60_000 },
  // Coarse per-IP credential-stuffing guard for POST /admin/login (per IP+email failures use `login`).
  loginIp: { maxRequests: 30, windowMs: 15 * 60_000 },
  maintenanceUnlock: { maxRequests: 5, windowMs: 15 * 60_000 },
  adminApi: { maxRequests: 120, windowMs: 60_000 },
  actionsBaseline: { maxRequests: 60, windowMs: 60_000 },
} as const satisfies Record<string, RateLimitPolicy>;

export type RateLimitPolicyName = keyof typeof RATE_LIMIT_POLICIES;

export interface RateLimitDecision {
  readonly allowed: boolean;
  readonly limit: number;
  readonly remaining: number;
  readonly retryAfterSeconds: number;
  readonly resetAtMs: number;
}

const SAFE_IP_RE = /^[0-9a-fA-F:.]{3,45}$/;

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();
  private readonly maxTrackedKeys: number;
  private opsSinceSweep = 0;

  constructor(options?: { readonly maxTrackedKeys?: number }) {
    this.maxTrackedKeys = options?.maxTrackedKeys ?? 10_000;
  }

  consume(
    policyName: RateLimitPolicyName,
    subjectKey: string,
    nowMs: number = Date.now(),
  ): RateLimitDecision {
    const policy = RATE_LIMIT_POLICIES[policyName];
    return this.consumeCustom(policy, `${policyName}:${subjectKey}`, nowMs);
  }

  consumeCustom(
    policy: RateLimitPolicy,
    compositeKey: string,
    nowMs: number = Date.now(),
  ): RateLimitDecision {
    this.opsSinceSweep += 1;
    if (this.opsSinceSweep >= 250) {
      this.opsSinceSweep = 0;
      this.sweepExpired(nowMs);
    }

    const windowStart = nowMs - policy.windowMs;
    const existing = this.buckets.get(compositeKey);
    const activeTimestamps = existing ? existing.filter((ts) => ts > windowStart) : [];

    if (activeTimestamps.length >= policy.maxRequests) {
      this.buckets.set(compositeKey, activeTimestamps);
      const oldestTs = activeTimestamps[0] ?? nowMs;
      const resetAtMs = oldestTs + policy.windowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000));
      return {
        allowed: false,
        limit: policy.maxRequests,
        remaining: 0,
        retryAfterSeconds,
        resetAtMs,
      };
    }

    if (!this.buckets.has(compositeKey) && this.buckets.size >= this.maxTrackedKeys) {
      this.sweepExpired(nowMs);
      if (this.buckets.size >= this.maxTrackedKeys) {
        const oldestKey = this.buckets.keys().next().value;
        if (typeof oldestKey === 'string') {
          this.buckets.delete(oldestKey);
        }
      }
    }

    activeTimestamps.push(nowMs);
    // Refresh insertion order for active keys.
    this.buckets.delete(compositeKey);
    this.buckets.set(compositeKey, activeTimestamps);

    const oldestTs = activeTimestamps[0] ?? nowMs;
    return {
      allowed: true,
      limit: policy.maxRequests,
      remaining: Math.max(0, policy.maxRequests - activeTimestamps.length),
      retryAfterSeconds: 0,
      resetAtMs: oldestTs + policy.windowMs,
    };
  }

  /**
   * Non-consuming check: reports whether `compositeKey` is currently throttled
   * under `policy` without recording a new hit (used for failed-login counters).
   */
  peekCustom(
    policy: RateLimitPolicy,
    compositeKey: string,
    nowMs: number = Date.now(),
  ): RateLimitDecision {
    const windowStart = nowMs - policy.windowMs;
    const active = (this.buckets.get(compositeKey) ?? []).filter((ts) => ts > windowStart);
    const oldestTs = active[0] ?? nowMs;
    const resetAtMs = oldestTs + policy.windowMs;
    if (active.length >= policy.maxRequests) {
      return {
        allowed: false,
        limit: policy.maxRequests,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000)),
        resetAtMs,
      };
    }
    return {
      allowed: true,
      limit: policy.maxRequests,
      remaining: Math.max(0, policy.maxRequests - active.length),
      retryAfterSeconds: 0,
      resetAtMs,
    };
  }

  clearKey(compositeKey: string): void {
    this.buckets.delete(compositeKey);
  }

  get size(): number {
    return this.buckets.size;
  }

  reset(): void {
    this.buckets.clear();
    this.opsSinceSweep = 0;
  }

  private sweepExpired(nowMs: number): void {
    const maxWindowMs = 15 * 60_000;
    for (const [key, timestamps] of this.buckets.entries()) {
      const latest = timestamps[timestamps.length - 1];
      if (typeof latest !== 'number' || latest <= nowMs - maxWindowMs) {
        this.buckets.delete(key);
      }
    }
  }
}

export const globalRateLimiter = new SlidingWindowRateLimiter();

export function resolveRouteRateLimitPolicy(
  pathname: string,
  method?: string,
): RateLimitPolicyName | null {
  if (method === 'POST' && (pathname === '/admin/login' || pathname === '/admin/login/')) {
    return 'loginIp';
  }
  if (method === 'POST' && (pathname === '/api/maintenance/unlock' || pathname === '/api/maintenance/unlock/')) {
    return 'maintenanceUnlock';
  }
  if (method === 'POST' && (pathname === '/api/maintenance/exit' || pathname === '/api/maintenance/exit/')) {
    return 'actionsBaseline';
  }
  if (pathname.startsWith('/api/downloads/')) return 'downloads';
  if (pathname === '/api/search' || pathname.startsWith('/api/search/')) return 'search';
  if (pathname === '/api/admin' || pathname.startsWith('/api/admin/')) return 'adminApi';

  if (pathname.startsWith('/_actions/')) {
    if (pathname.includes('submitInquiry')) return 'inquiry';
    if (pathname.includes('login')) return 'login';
    return 'actionsBaseline';
  }

  return null;
}

/**
 * Extracts client IP safely. Forwarded headers from Nginx are trusted ONLY when
 * `trustProxy` is enabled and the immediate socket peer is loopback (`127.0.0.1` / `::1`).
 */
export function resolveClientIp(
  request: Request,
  clientAddress?: string,
  trustProxy: boolean = false,
): string {
  const peerIsLoopback =
    !clientAddress ||
    clientAddress === '127.0.0.1' ||
    clientAddress === '::1' ||
    clientAddress === '::ffff:127.0.0.1';

  if (trustProxy && peerIsLoopback) {
    const realIp = request.headers.get('x-real-ip')?.trim();
    if (realIp && SAFE_IP_RE.test(realIp)) {
      return realIp;
    }

    const forwardedFor = request.headers.get('x-forwarded-for');
    if (forwardedFor) {
      const firstHop = forwardedFor.split(',')[0]?.trim();
      if (firstHop && SAFE_IP_RE.test(firstHop)) {
        return firstHop;
      }
    }
  }

  if (clientAddress && SAFE_IP_RE.test(clientAddress.trim())) {
    return clientAddress.trim();
  }

  return '127.0.0.1';
}

export function applyRateLimitHeaders(headers: Headers, decision: RateLimitDecision): void {
  headers.set('X-RateLimit-Limit', String(decision.limit));
  headers.set('X-RateLimit-Remaining', String(decision.remaining));
  headers.set('X-RateLimit-Reset', String(Math.ceil(decision.resetAtMs / 1000)));
  if (!decision.allowed) {
    headers.set('Retry-After', String(decision.retryAfterSeconds));
  }
}
