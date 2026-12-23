import crypto from 'node:crypto';

export const CSRF_HEADER_NAME = 'x-csrf-token';
export const CSRF_FORM_FIELD = 'csrf_token';

const CSRF_SEED_RE = /^[0-9a-f]{64}$/;
const CSRF_TOKEN_RE = /^([0-9a-f]{32})\.([0-9a-f]{64})$/;
const MAX_CLONED_BODY_INSPECT_BYTES = 1_048_576; // 1 MB cap; large uploads pass X-CSRF-Token header

export interface HardenedCookieSpec {
  readonly name: string;
  readonly options: {
    readonly httpOnly: true;
    readonly secure: boolean;
    readonly sameSite: 'lax';
    readonly path: '/';
    readonly maxAge?: number;
  };
}

/**
 * Resolves hardened cookie naming & flags per RFC 6265bis and PRD Section 11.2:
 * - Production or any HTTPS request: `__Host-<kind>` (`Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, no `Domain`).
 * - Localhost plain HTTP (`127.0.0.1` / `localhost` in dev/test only): `dmo_local_<kind>`.
 * - Any non-localhost plain HTTP request fails closed.
 */
export function resolveHardenedCookieSpec(
  kind: 'session' | 'csrf' | 'maint_bypass',
  requestUrl: URL,
  isProd: boolean,
  maxAgeSeconds?: number,
): HardenedCookieSpec {
  const isHttps = requestUrl.protocol === 'https:';
  if (isProd || isHttps) {
    return {
      name: `__Host-${kind}`,
      options: {
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/',
        ...(typeof maxAgeSeconds === 'number' ? { maxAge: maxAgeSeconds } : {}),
      },
    };
  }

  const isLocalhost =
    requestUrl.protocol === 'http:' &&
    (requestUrl.hostname === '127.0.0.1' || requestUrl.hostname === 'localhost');

  if (!isLocalhost) {
    throw new Error(
      `[security] Refusing to issue ${kind} cookie over insecure non-localhost origin: ${requestUrl.origin}`,
    );
  }

  return {
    name: `dmo_local_${kind}`,
    options: {
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/',
      ...(typeof maxAgeSeconds === 'number' ? { maxAge: maxAgeSeconds } : {}),
    },
  };
}

export function generateCsrfSeed(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function isValidCsrfSeed(seed: string | null | undefined): seed is string {
  return typeof seed === 'string' && CSRF_SEED_RE.test(seed);
}

/**
 * Creates a salted HMAC-SHA256 CSRF token (`<16-byte-hex-salt>.<32-byte-hex-mac>`)
 * bound to the visitor's `HttpOnly` CSRF seed or authenticated session `csrfSecret`.
 */
export function createCsrfToken(seed: string, signingKey: Buffer): string {
  if (!isValidCsrfSeed(seed)) {
    throw new Error('[security] Invalid CSRF seed.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const mac = crypto
    .createHmac('sha256', signingKey)
    .update(`v1:${seed}:${salt}`, 'utf8')
    .digest('hex');
  return `${salt}.${mac}`;
}

export function verifyCsrfToken(
  submittedToken: string | null | undefined,
  seed: string | null | undefined,
  signingKey: Buffer,
): boolean {
  if (!isValidCsrfSeed(seed) || typeof submittedToken !== 'string') {
    return false;
  }

  const trimmed = submittedToken.trim();
  const match = CSRF_TOKEN_RE.exec(trimmed);
  if (!match) {
    return false;
  }

  const salt = match[1];
  const macHex = match[2];
  if (!salt || !macHex) {
    return false;
  }

  const expectedMac = crypto
    .createHmac('sha256', signingKey)
    .update(`v1:${seed}:${salt}`, 'utf8')
    .digest();
  const providedMac = Buffer.from(macHex, 'hex');

  if (providedMac.length !== expectedMac.length) {
    return false;
  }

  return crypto.timingSafeEqual(providedMac, expectedMac);
}

/**
 * Verifies the `Origin` header on state-changing requests (`POST`).
 * Fails closed (`false`) if `Origin` is missing, `'null'`, or cross-origin.
 */
export function verifyRequestOrigin(request: Request, configuredSiteUrl?: string): boolean {
  const originHeader = request.headers.get('origin');
  if (!originHeader || originHeader === 'null') {
    return false;
  }

  try {
    const originUrl = new URL(originHeader);
    const requestUrl = new URL(request.url);
    const allowedOrigins = new Set<string>([requestUrl.origin]);

    if (configuredSiteUrl) {
      const trimmedSite = configuredSiteUrl.trim();
      if (trimmedSite) {
        allowedOrigins.add(new URL(trimmedSite).origin);
      }
    }

    return allowedOrigins.has(originUrl.origin);
  } catch {
    return false;
  }
}

/**
 * Extracts a submitted CSRF token without consuming the original `Request` body stream:
 * 1. Checks `X-CSRF-Token` header first (preferred for XHR uploads and fetch calls).
 * 2. Otherwise inspects a cloned body (capped at 1 MB) for `csrf_token` in form data or JSON.
 */
export async function extractSubmittedCsrfToken(request: Request): Promise<string | null> {
  const headerToken = request.headers.get(CSRF_HEADER_NAME);
  if (headerToken && headerToken.trim().length <= 256) {
    return headerToken.trim();
  }

  const contentLengthRaw = request.headers.get('content-length');
  if (contentLengthRaw) {
    const parsedLen = Number.parseInt(contentLengthRaw, 10);
    if (Number.isFinite(parsedLen) && parsedLen > MAX_CLONED_BODY_INSPECT_BYTES) {
      return null;
    }
  }

  const contentType = (request.headers.get('content-type') ?? '').toLowerCase();

  try {
    if (
      contentType.includes('application/x-www-form-urlencoded') ||
      contentType.includes('multipart/form-data')
    ) {
      const cloned = request.clone();
      const formData = await cloned.formData();
      const field = formData.get(CSRF_FORM_FIELD);
      return typeof field === 'string' && field.trim().length <= 256 ? field.trim() : null;
    }

    if (contentType.includes('application/json')) {
      const cloned = request.clone();
      const body = (await cloned.json()) as Record<string, unknown> | null;
      const field = body?.[CSRF_FORM_FIELD];
      return typeof field === 'string' && field.trim().length <= 256 ? field.trim() : null;
    }
  } catch {
    return null;
  }

  return null;
}
