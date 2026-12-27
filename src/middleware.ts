import { randomBytes } from 'node:crypto';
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
import {
  isSafeInternalRedirectPath,
  resolveCanonicalEnRedirect,
  resolveSlugRedirect,
} from './lib/security/redirects';
import { resolveSecret } from './lib/security/secrets';
import { registerDefaultDbSlugRedirects } from './db/slug-redirects';
import { ADMIN_ROUTES, resolveAdminAliasRedirect } from './lib/admin/navigation';
import { evaluateAdminAccess } from './lib/auth/rbac';
import { authRuntime } from './lib/auth/runtime';
import { SESSION_ABSOLUTE_TIMEOUT_SECONDS, type ResolvedSession } from './lib/auth/session';
import {
  DEFAULT_MAINTENANCE_MODE,
  MAINTENANCE_BYPASS_TTL_SECONDS,
  verifyMaintenanceBypassToken,
} from './lib/operations/maintenance';
import { operationsRuntime } from './lib/operations/runtime';
import type { MaintenanceModeSetting } from './lib/operations/schemas';
import { appLogger, installProcessErrorLogging, type Logger } from './lib/logging';

export interface SecurityMiddlewareRuntimeConfig {
  /** Overrides the PostgreSQL-backed session lookup (tests / alternative stores). */
  readonly resolveSession?: (rawToken: string) => Promise<ResolvedSession | null>;
  /** Overrides the PostgreSQL-backed maintenance state lookup (tests / alternative stores). */
  readonly resolveMaintenanceMode?: () => Promise<MaintenanceModeSetting>;
  readonly rateLimiter?: SlidingWindowRateLimiter;
  readonly logger?: Logger;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly isDev?: boolean;
}

const CSRF_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 12; // 12 hours (aligned with max session lifetime)

function isStaticAssetPath(pathname: string): boolean {
  return (
    pathname.startsWith('/_astro/') ||
    pathname.startsWith('/fonts/') ||
    pathname.startsWith('/images/') ||
    pathname === '/favicon.svg' ||
    pathname === '/favicon-96x96.png' ||
    pathname === '/apple-touch-icon.png' ||
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml'
  );
}

function isMaintenanceExemptPath(pathname: string): boolean {
  if (isStaticAssetPath(pathname) && pathname !== '/sitemap.xml') {
    return true;
  }
  return (
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    pathname === '/api/admin' ||
    pathname.startsWith('/api/admin/') ||
    pathname === '/api/maintenance/unlock' ||
    pathname === '/api/maintenance/unlock/' ||
    pathname === '/api/maintenance/exit' ||
    pathname === '/api/maintenance/exit/' ||
    pathname === '/maintenance' ||
    pathname === '/maintenance/'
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
  const resolveSession = runtimeConfig?.resolveSession ?? authRuntime.resolveSession;
  const logger = runtimeConfig?.logger ?? appLogger;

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

    const requestId = `req_${randomBytes(6).toString('hex')}`;
    const cspNonce = generateCspNonce();
    const clientIp = resolveClientIp(context.request, peerAddress, trustProxy);

    context.locals.requestId = requestId;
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
    const ratePolicy = resolveRouteRateLimitPolicy(pathname, method);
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

    // 4a. Session Resolution (PostgreSQL, idle + absolute timeout enforced in the session service)
    const sessionCookieSpec = resolveHardenedCookieSpec(
      'session',
      effectiveUrl,
      isProd,
      SESSION_ABSOLUTE_TIMEOUT_SECONDS,
    );
    context.locals.sessionCookie = sessionCookieSpec;

    const maintenanceBypassCookieSpec = resolveHardenedCookieSpec(
      'maint_bypass',
      effectiveUrl,
      isProd,
      MAINTENANCE_BYPASS_TTL_SECONDS,
    );
    context.locals.maintenanceBypassCookie = maintenanceBypassCookieSpec;

    if (!isStaticAssetPath(pathname)) {
      const rawSessionToken = context.cookies.get(sessionCookieSpec.name)?.value;
      if (rawSessionToken) {
        try {
          const resolved = await resolveSession(rawSessionToken);
          if (resolved) {
            context.locals.user = resolved.user;
            context.locals.session = resolved.session;
          } else {
            // Unknown / expired / revoked token: drop the stale cookie.
            context.cookies.set(sessionCookieSpec.name, '', {
              ...sessionCookieSpec.options,
              maxAge: 0,
            });
          }
        } catch (err) {
          // Store outage: fail closed for this request (treated as anonymous) but keep the cookie.
          logger.error('[security] Session lookup failed', { requestId, method, path: pathname }, err);
        }
      }
    }

    // 4b. RBAC Guard for /admin/* and /api/admin/* (deny-by-default, see lib/auth/rbac.ts)
    const adminDecision = evaluateAdminAccess({
      pathname,
      method,
      role: context.locals.user?.role ?? null,
    });
    if (adminDecision.kind !== 'allow') {
      let guarded: Response;
      if (adminDecision.kind === 'redirect-login') {
        const intended = `${pathname}${requestUrl.search}`;
        const target = isSafeInternalRedirectPath(intended)
          ? `/admin/login?next=${encodeURIComponent(intended)}`
          : '/admin/login';
        guarded = new Response(null, { status: 302, headers: { Location: target } });
      } else if (adminDecision.kind === 'redirect-dashboard') {
        guarded = new Response(null, { status: 302, headers: { Location: '/admin' } });
      } else if (adminDecision.kind === 'unauthenticated') {
        guarded = buildErrorResponse(
          context.request,
          pathname,
          401,
          'UNAUTHENTICATED',
          'Authentication required.',
        );
      } else {
        const accept = context.request.headers.get('accept') ?? '';
        const wantsHtml =
          !prefersJsonError(context.request, pathname) &&
          accept.includes('text/html') &&
          typeof context.rewrite === 'function' &&
          pathname !== ADMIN_ROUTES.forbidden;

        if (wantsHtml) {
          const rewritten = await context.rewrite(ADMIN_ROUTES.forbidden);
          const clonedHeaders = new Headers(rewritten.headers);
          const html403 = new Response(rewritten.body, {
            status: 403,
            statusText: 'Forbidden',
            headers: clonedHeaders,
          });
          return withOutgoingHeaders(html403, securityHeaderOptions, rateDecision);
        }

        guarded = buildErrorResponse(
          context.request,
          pathname,
          403,
          'FORBIDDEN',
          'You do not have permission to access this resource.',
        );
      }
      return withOutgoingHeaders(guarded, securityHeaderOptions, rateDecision);
    }

    // 4b-bis. Canonical Admin Domain Redirects (GET / HEAD only, strictly after auth + RBAC)
    if ((method === 'GET' || method === 'HEAD') && context.locals.user) {
      const canonicalAdminTarget = resolveAdminAliasRedirect(
        pathname,
        requestUrl.search,
        context.locals.user.role,
      );
      if (canonicalAdminTarget) {
        const aliasRedirect = new Response(null, {
          status: 302,
          headers: { Location: canonicalAdminTarget },
        });
        return withOutgoingHeaders(aliasRedirect, securityHeaderOptions, rateDecision);
      }
    }

    // 4c. CSRF + Origin Enforcement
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

    // 4d. Application-Level Maintenance Mode Gate (Public routes & APIs only; /admin/* always exempt)
    let maintenancePreviewActive = false;
    if (!isMaintenanceExemptPath(pathname)) {
      let maintenanceState: MaintenanceModeSetting = DEFAULT_MAINTENANCE_MODE;
      if (runtimeConfig?.resolveMaintenanceMode) {
        maintenanceState = await runtimeConfig.resolveMaintenanceMode();
      } else if (envSource.DATABASE_URL?.trim()) {
        try {
          maintenanceState = await operationsRuntime.getCachedMaintenanceMode();
        } catch (err) {
          logger.error('[maintenance] State lookup failed', { requestId, method, path: pathname }, err);
        }
      }

      if (maintenanceState.enabled) {
        context.locals.maintenanceState = maintenanceState;
        const hasAdminSession = Boolean(context.locals.user);
        let hasValidBypassCookie = false;

        if (!hasAdminSession) {
          const rawBypass = context.cookies.get(maintenanceBypassCookieSpec.name)?.value;
          if (rawBypass) {
            const bypassSigningKey = resolveSecret('SESSION_SECRET', envSource);
            hasValidBypassCookie = verifyMaintenanceBypassToken(
              rawBypass,
              maintenanceState.bypassKeyVersion,
              bypassSigningKey,
            );
            if (!hasValidBypassCookie) {
              // Revoked, rotated, or expired preview cookie: clear immediately.
              context.cookies.set(maintenanceBypassCookieSpec.name, '', {
                ...maintenanceBypassCookieSpec.options,
                maxAge: 0,
              });
            }
          }
        }

        if (hasAdminSession || hasValidBypassCookie) {
          maintenancePreviewActive = true;
          context.locals.maintenancePreview = {
            active: true,
            reason: hasAdminSession ? 'admin' : 'key',
          };
        } else {
          const retryAfter = String(maintenanceState.retryAfterSeconds);
          const applyMaintenanceHeaders = (headers: Headers) => {
            headers.set('Retry-After', retryAfter);
            headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
            headers.set('Pragma', 'no-cache');
            headers.set('X-Robots-Tag', 'noindex, nofollow');
          };

          const accept = context.request.headers.get('accept') ?? '';
          const wantsHtml =
            (method === 'GET' || method === 'HEAD') &&
            !prefersJsonError(context.request, pathname) &&
            pathname !== '/sitemap.xml' &&
            (accept === '' || accept.includes('text/html') || accept.includes('*/*')) &&
            typeof context.rewrite === 'function';

          if (wantsHtml) {
            const intended = `${pathname}${requestUrl.search}`;
            context.locals.maintenanceNext = isSafeInternalRedirectPath(intended) ? intended : '/';
            const rewritten = await context.rewrite('/maintenance');
            const clonedHeaders = new Headers(rewritten.headers);
            const html503 = new Response(rewritten.body, {
              status: 503,
              statusText: 'Service Unavailable',
              headers: clonedHeaders,
            });
            return withOutgoingHeaders(
              html503,
              securityHeaderOptions,
              rateDecision,
              applyMaintenanceHeaders,
            );
          }

          const blocked = buildErrorResponse(
            context.request,
            pathname,
            503,
            'MAINTENANCE_MODE',
            'Service is temporarily unavailable due to scheduled maintenance.',
          );
          return withOutgoingHeaders(
            blocked,
            securityHeaderOptions,
            rateDecision,
            applyMaintenanceHeaders,
          );
        }
      }
    }

    // 5. Execute Route / Action with Fail-Safe Generic Error Handling & Security Headers
    try {
      const downstreamResponse = await next();
      return withOutgoingHeaders(
        downstreamResponse,
        securityHeaderOptions,
        rateDecision,
        maintenancePreviewActive
          ? (headers) => {
              // Prevent proxies/CDNs (e.g. Cloudflare) from caching unlocked preview responses.
              headers.set('Cache-Control', 'private, no-store, no-cache, must-revalidate');
              headers.set('Pragma', 'no-cache');
              headers.set('X-Robots-Tag', 'noindex, nofollow');
            }
          : undefined,
      );
    } catch (err) {
      logger.error(
        `[security] Unhandled error during ${method} ${pathname}`,
        { requestId, method, path: pathname },
        err,
      );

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

installProcessErrorLogging();

export const onRequest = defineMiddleware(createSecurityMiddleware());
