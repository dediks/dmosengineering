import crypto from 'node:crypto';

export const ALLOWED_HTTP_METHODS = ['GET', 'POST', 'HEAD'] as const;
export type AllowedHttpMethod = (typeof ALLOWED_HTTP_METHODS)[number];

const NONCE_FORMAT_RE = /^[A-Za-z0-9+/=_-]{16,64}$/;

export function isAllowedHttpMethod(method: string): method is AllowedHttpMethod {
  const normalized = method.toUpperCase();
  return (ALLOWED_HTTP_METHODS as readonly string[]).includes(normalized);
}

export function generateCspNonce(): string {
  return crypto.randomBytes(16).toString('base64');
}

/**
 * Validates `R2_PUBLIC_MEDIA_URL` and extracts a strict origin (`https://cdn.example.com`)
 * without wildcards, credentials, or path segments for CSP `img-src`.
 */
export function sanitizeR2Origin(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.includes('*')) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) return null;

    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost');

    if (!isHttps && !isLocalHttp) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export interface CspBuildOptions {
  readonly nonce: string;
  readonly r2PublicMediaUrl?: string;
  /**
   * When true (`astro dev` HMR), allows inline `<style>` tags injected by Vite dev client.
   * `script-src` NEVER allows `'unsafe-inline'` or `'unsafe-eval'` in any environment.
   */
  readonly isDev?: boolean;
}

export function buildContentSecurityPolicy(options: CspBuildOptions): string {
  if (!NONCE_FORMAT_RE.test(options.nonce)) {
    throw new Error('[security] Invalid CSP nonce format.');
  }

  const r2Origin = sanitizeR2Origin(options.r2PublicMediaUrl);
  const imgSources = ["'self'", 'data:'];
  if (r2Origin) {
    imgSources.push(r2Origin);
  }

  // Per W3C CSP2/CSP3, adding a nonce to `style-src` makes browsers ignore `'unsafe-inline'`.
  // In `astro dev`, Vite injects un-nonced `<style data-vite-dev-id="...">` tags for HMR,
  // so dev omits the nonce from `style-src` while production enforces strict nonce-only styles.
  const styleSources = options.isDev
    ? ["'self'", "'unsafe-inline'"]
    : ["'self'", `'nonce-${options.nonce}'`];

  const connectSources = options.isDev
    ? ["'self'", 'ws://127.0.0.1:*', 'ws://localhost:*']
    : ["'self'"];

  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${options.nonce}'`,
    `style-src ${styleSources.join(' ')}`,
    `img-src ${imgSources.join(' ')}`,
    "font-src 'self'",
    `connect-src ${connectSources.join(' ')}`,
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ];

  return directives.join('; ');
}

export function isAdminNoStorePath(pathname: string): boolean {
  return (
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    pathname === '/api/admin' ||
    pathname.startsWith('/api/admin/')
  );
}

export interface SecurityHeadersOptions {
  readonly nonce: string;
  readonly pathname: string;
  readonly r2PublicMediaUrl?: string;
  readonly isDev?: boolean;
  readonly isHttps?: boolean;
}

export function applySecurityHeaders(headers: Headers, options: SecurityHeadersOptions): void {
  headers.set(
    'Content-Security-Policy',
    buildContentSecurityPolicy({
      nonce: options.nonce,
      r2PublicMediaUrl: options.r2PublicMediaUrl,
      isDev: options.isDev,
    }),
  );
  headers.set('X-Frame-Options', 'DENY');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('X-Permitted-Cross-Domain-Policies', 'none');

  if (options.isHttps) {
    headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  if (isAdminNoStorePath(options.pathname)) {
    headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    headers.set('Pragma', 'no-cache');
  }

  // Never permit wildcard CORS headers on outgoing responses.
  if (headers.get('Access-Control-Allow-Origin') === '*') {
    headers.delete('Access-Control-Allow-Origin');
  }
}
