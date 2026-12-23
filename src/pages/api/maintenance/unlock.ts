import type { APIRoute } from 'astro';
import {
  createMaintenanceBypassToken,
  MAINTENANCE_BYPASS_TTL_SECONDS,
  verifyMaintenanceAccessKey,
} from '../../../lib/operations/maintenance';
import { operationsRuntime } from '../../../lib/operations/runtime';
import { resolveHardenedCookieSpec } from '../../../lib/security/csrf';
import { isSafeInternalRedirectPath } from '../../../lib/security/redirects';
import { resolveSecret } from '../../../lib/security/secrets';

function wantsJson(request: Request): boolean {
  const accept = request.headers.get('accept') ?? '';
  const contentType = request.headers.get('content-type') ?? '';
  return accept.includes('application/json') || contentType.includes('application/json');
}

function sanitizeNextTarget(raw: unknown, locale: 'en' | 'id'): string {
  if (
    typeof raw === 'string' &&
    isSafeInternalRedirectPath(raw) &&
    !raw.startsWith('/maintenance') &&
    !raw.startsWith('/api/')
  ) {
    return raw;
  }
  return locale === 'id' ? '/id' : '/';
}

/**
 * Verifies a stakeholder preview access key via POST (protected by middleware Origin,
 * CSRF token, and 5 req / 15 min rate limit) and issues a signed `HttpOnly` bypass cookie.
 */
export const POST: APIRoute = async (context) => {
  const isJson = wantsJson(context.request);
  let accessKey = '';
  let nextRaw: unknown = '/';
  let locale: 'en' | 'id' = 'en';

  try {
    const contentType = (context.request.headers.get('content-type') ?? '').toLowerCase();
    if (contentType.includes('application/json')) {
      const body = (await context.request.json()) as Record<string, unknown> | null;
      accessKey = typeof body?.accessKey === 'string' ? body.accessKey.trim() : '';
      nextRaw = body?.next;
      locale = body?.locale === 'id' ? 'id' : 'en';
    } else {
      const form = await context.request.formData();
      const rawKey = form.get('accessKey');
      accessKey = typeof rawKey === 'string' ? rawKey.trim() : '';
      nextRaw = form.get('next');
      locale = form.get('locale') === 'id' ? 'id' : 'en';
    }
  } catch {
    if (isJson) {
      return new Response(
        JSON.stringify({ error: { code: 'INVALID_REQUEST', message: 'Malformed request body.' } }),
        { status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' } },
      );
    }
    return context.redirect(`/maintenance?error=invalid&lang=${locale}`, 303);
  }

  const safeNext = sanitizeNextTarget(nextRaw, locale);

  let state;
  try {
    state = await operationsRuntime.getMaintenanceMode();
  } catch {
    if (isJson) {
      return new Response(
        JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'Service temporarily unavailable.' } }),
        { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8' } },
      );
    }
    return context.redirect(`/maintenance?error=unavailable&lang=${locale}`, 303);
  }

  if (!state.enabled) {
    if (isJson) {
      return new Response(JSON.stringify({ ok: true, redirectTo: safeNext }), {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    }
    return context.redirect(safeNext, 303);
  }

  if (!state.bypassKeyHash || !state.bypassKeyVersion) {
    if (isJson) {
      return new Response(
        JSON.stringify({
          error: { code: 'PREVIEW_DISABLED', message: 'Preview key access is not enabled.' },
        }),
        { status: 403, headers: { 'Content-Type': 'application/json; charset=utf-8' } },
      );
    }
    return context.redirect(
      `/maintenance?error=unavailable&lang=${locale}&next=${encodeURIComponent(safeNext)}`,
      303,
    );
  }

  const valid = await verifyMaintenanceAccessKey(accessKey, state);
  if (!valid) {
    if (isJson) {
      return new Response(
        JSON.stringify({
          error: { code: 'INVALID_ACCESS_KEY', message: 'Invalid preview access key.' },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json; charset=utf-8' } },
      );
    }
    return context.redirect(
      `/maintenance?error=invalid&lang=${locale}&next=${encodeURIComponent(safeNext)}`,
      303,
    );
  }

  const signingSecret = resolveSecret('SESSION_SECRET');
  const signedToken = createMaintenanceBypassToken(state.bypassKeyVersion, signingSecret);

  const isProd = process.env.NODE_ENV === 'production';
  const cookieSpec =
    context.locals.maintenanceBypassCookie ??
    resolveHardenedCookieSpec(
      'maint_bypass',
      new URL(context.request.url),
      isProd,
      MAINTENANCE_BYPASS_TTL_SECONDS,
    );

  context.cookies.set(cookieSpec.name, signedToken, cookieSpec.options);

  if (isJson) {
    return new Response(JSON.stringify({ ok: true, redirectTo: safeNext }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  return context.redirect(safeNext, 303);
};
