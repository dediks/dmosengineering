import type { APIContext, MiddlewareNext } from 'astro';
import { defineMiddleware } from 'astro:middleware';
import {
  createCsrfToken,
  extractSubmittedCsrfToken,
  generateCsrfSeed,
  isValidCsrfSeed,
  resolveHardenedCookieSpec,
  verifyCsrfToken,
  verifyRequestOrigin,
} from './lib/security/csrf';
import {
  ALLOWED_HTTP_METHODS,
  applySecurityHeaders,
  generateCspNonce,
  isAllowedHttpMethod,
  type SecurityHeadersOptions,
} from './lib/security/headers';
import {
  applyRateLimitHeaders,
  globalRateLimiter,
  resolveClientIp,
  resolveRouteRateLimitPolicy,
  type RateLimitDecision,
  type SlidingWindowRateLimiter,
} from './lib/security/rate-limiter';
import { resolveCanonicalEnRedirect, resolveSlugRedirect } from './lib/security/redirects';
import { resolveSecret } from './lib/security/secrets';
import { registerDefaultDbSlugRedirects } from './db/slug-redirects';

export interface SecurityMiddlewareRuntimeConfig {
  readonly rateLimiter?: SlidingWindowRateLimiter;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly isDev?: boolean;
}

const CSRF_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 12; // 12 hours (aligned with max session lifetime)

function isStaticAssetPath(pathname: string): boolean {
  return (
    pathname.startsWith('/_astro/') ||
    pathname.startsWith('/fonts/') ||
    pathname === '/favicon.svg' ||
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml'
  );
}

function safeReadClientAddress(context: Pick<APIContext, 'clientAddress'>): string | undefined {
  try {
    return context.clientAddress;
  } catch {
    return undefined;
  }
}

function prefersJsonError(request: Request, pathname: string): boolean {
  if (pathname.startsWith('/api/') || pathname.startsWith('/_actions/')) {
    return true;
  }
  const accept = request.headers.get('accept') ?? '';
  return accept.includes('application/json');
}

function buildErrorResponse(
  request: Request,
  pathname: string,
  status: number,
  code: string,
  message: string,
): Response {
  if (prefersJsonError(request, pathname)) {
    return new Response(JSON.stringify({ error: { code, message } }), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  return new Response(message, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

function withOutgoingHeaders(
  response: Response,
  headerOptions: SecurityHeadersOptions,
  rateLimitDecision?: RateLimitDecision,
  extraMutator?: (headers: Headers) => void,
): Response {
  try {
    applySecurityHeaders(response.headers, headerOptions);
    if (rateLimitDecision) {
      applyRateLimitHeaders(response.headers, rateLimitDecision);
    }
    extraMutator?.(response.headers);
    return response;
  } catch {
    // Fallback when `response.headers` is immutable (e.g., Response.redirect).
    const clonedHeaders = new Headers(response.headers);
    applySecurityHeaders(clonedHeaders, headerOptions);
    if (rateLimitDecision) {
      applyRateLimitHeaders(clonedHeaders, rateLimitDecision);
    }
    extraMutator?.(clonedHeaders);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: clonedHeaders,
    });
  }
}

export function createSecurityMiddleware(runtimeConfig?: SecurityMiddlewareRuntimeConfig) {
  const limiter = runtimeConfig?.rateLimiter ?? globalRateLimiter;

  return async (context: APIContext, next: MiddlewareNext): Promise<Response> => {
    const envSource = runtimeConfig?.env ?? process.env;
    const nodeEnv =
      envSource.NODE_ENV ?? (import.meta.env?.PROD ? 'production' : 'development');
    const isProd = nodeEnv === 'production';
    const isDev =
      runtimeConfig?.isDev ??
      (Boolean(import.meta.env?.DEV) && !isProd && nodeEnv !== 'test');

    const trustProxy = envSource.TRUST_PROXY === 'true' || isProd;
    const r2PublicMediaUrl =
      envSource.R2_PUBLIC_MEDIA_URL ?? import.meta.env?.R2_PUBLIC_MEDIA_URL;
    const publicSiteUrl = envSource.PUBLIC_SITE_URL ?? import.meta.env?.PUBLIC_SITE_URL;

    const requestUrl = new URL(context.request.url);
    const pathname = requestUrl.pathname;
    const method = context.request.method.toUpperCase();

    const peerAddress = safeReadClientAddress(context);
    const forwardedProto = context.request.headers.get('x-forwarded-proto');
    const isHttps =
      requestUrl.protocol === 'https:' || (trustProxy && forwardedProto === 'https');

    const effectiveUrl =
      isHttps && requestUrl.protocol !== 'https:'
        ? new URL(requestUrl.toString().replace(/^http:/, 'https:'))
        : requestUrl;

    const cspNonce = generateCspNonce();
    const clientIp = resolveClientIp(context.request, peerAddress, trustProxy);

    context.locals.cspNonce = cspNonce;
    context.locals.clientIp = clientIp;
    context.locals.locale = pathname === '/id' || pathname.startsWith('/id/') ? 'id' : 'en';

    const securityHeaderOptions: SecurityHeadersOptions = {
      nonce: cspNonce,
      pathname,
      r2PublicMediaUrl,
      isDev,
      isHttps,
    };

    // 1. Strict HTTP Method Allow-List (GET, POST, HEAD only)
    if (!isAllowedHttpMethod(method)) {
      const denied = buildErrorResponse(
        context.request,
        pathname,
        405,
        'METHOD_NOT_ALLOWED',
        'HTTP method is not permitted.',
      );
      return withOutgoingHeaders(denied, securityHeaderOptions, undefined, (headers) => {
        headers.set('Allow', ALLOWED_HTTP_METHODS.join(', '));
      });
    }

    // 2. Canonical `/en/*` & Historical `slug_redirects` 301 Handler (GET / HEAD)
    if (method === 'GET' || method === 'HEAD') {
      const canonicalEnTarget = resolveCanonicalEnRedirect(pathname, requestUrl.search);
      if (canonicalEnTarget) {
        const redirectRes = new Response(null, {
          status: 301,
          headers: { Location: canonicalEnTarget },
        });
        return withOutgoingHeaders(redirectRes, securityHeaderOptions);
      }

      registerDefaultDbSlugRedirects(envSource);
      const slugRedirectTarget = await resolveSlugRedirect(pathname, requestUrl.search);
      if (slugRedirectTarget) {
        const redirectRes = new Response(null, {
          status: 301,
          headers: { Location: slugRedirectTarget },
        });
        return withOutgoingHeaders(redirectRes, securityHeaderOptions);
      }
    }

    // 3. Sliding-Window Rate Limiter on API & Action Endpoints
    let rateDecision: RateLimitDecision | undefined;
    const ratePolicy = resolveRouteRateLimitPolicy(pathname);
    if (ratePolicy) {
      rateDecision = limiter.consume(ratePolicy, clientIp);
      if (!rateDecision.allowed) {
        const throttled = buildErrorResponse(
          context.request,
          pathname,
          429,
          'TOO_MANY_REQUESTS',
          'Rate limit exceeded. Please wait before retrying.',
        );
        return withOutgoingHeaders(throttled, securityHeaderOptions, rateDecision);
      }
    }

    // 4. Session Auth / RBAC Hook (wired in M2.1) & CSRF + Origin Enforcement
    // TODO(security): Wire PostgreSQL session lookup, idle/absolute timeout check, and /admin/* RBAC enforcement in M2.1.
    const csrfSigningKey = resolveSecret('CSRF_PUBLIC_SECRET', envSource);
    const cookieSpec = resolveHardenedCookieSpec(
      'csrf',
      effectiveUrl,
      isProd,
      CSRF_COOKIE_MAX_AGE_SECONDS,
    );

    const sessionCsrfSeed = context.locals.session?.csrfSecret;
    const cookieCsrfSeed = context.cookies.get(cookieSpec.name)?.value;

    if (method === 'POST') {
      if (!verifyRequestOrigin(context.request, publicSiteUrl)) {
        const badOrigin = buildErrorResponse(
          context.request,
          pathname,
          403,
          'FORBIDDEN_ORIGIN',
          'Cross-origin or missing Origin header rejected.',
        );
        return withOutgoingHeaders(badOrigin, securityHeaderOptions, rateDecision);
      }

      const activeSeed = isValidCsrfSeed(sessionCsrfSeed)
        ? sessionCsrfSeed
        : isValidCsrfSeed(cookieCsrfSeed)
          ? cookieCsrfSeed
          : null;

      const submittedToken = await extractSubmittedCsrfToken(context.request);
      if (!activeSeed || !verifyCsrfToken(submittedToken, activeSeed, csrfSigningKey)) {
        const badCsrf = buildErrorResponse(
          context.request,
          pathname,
          403,
          'INVALID_CSRF_TOKEN',
          'Missing or invalid CSRF security token.',
        );
        return withOutgoingHeaders(badCsrf, securityHeaderOptions, rateDecision);
      }

      context.locals.csrfToken = createCsrfToken(activeSeed, csrfSigningKey);
    } else if (!isStaticAssetPath(pathname)) {
      let activeSeed = isValidCsrfSeed(sessionCsrfSeed)
        ? sessionCsrfSeed
        : isValidCsrfSeed(cookieCsrfSeed)
          ? cookieCsrfSeed
          : null;

      if (!activeSeed) {
        activeSeed = generateCsrfSeed();
        context.cookies.set(cookieSpec.name, activeSeed, cookieSpec.options);
      }

      context.locals.csrfToken = createCsrfToken(activeSeed, csrfSigningKey);
    }

    // 5. Execute Route / Action with Fail-Safe Generic Error Handling & Security Headers
    try {
      const downstreamResponse = await next();
      return withOutgoingHeaders(downstreamResponse, securityHeaderOptions, rateDecision);
    } catch (err) {
      const errorName = err instanceof Error ? err.name : 'UnhandledError';
      console.error(`[security] Unhandled error during ${method} ${pathname}: ${errorName}`);

      const fallbackError = buildErrorResponse(
        context.request,
        pathname,
        500,
        'INTERNAL_SERVER_ERROR',
        'An unexpected server error occurred.',
      );
      return withOutgoingHeaders(fallbackError, securityHeaderOptions, rateDecision);
    }
  };
}

export const onRequest = defineMiddleware(createSecurityMiddleware());
