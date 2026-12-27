import type { APIRoute } from 'astro';
import { ADMIN_ROUTES } from '../../lib/admin/navigation';
import { authRuntime } from '../../lib/auth/runtime';
import { appLogger } from '../../lib/logging';

export const prerender = false;

/**
 * GET /admin/logout — never mutates session state (logout requires CSRF-protected POST).
 * Redirects safely so direct browser navigation does not produce a broken 404.
 */
export const GET: APIRoute = ({ locals, redirect }) => {
  return redirect(locals.user ? ADMIN_ROUTES.dashboard : ADMIN_ROUTES.login, 302);
};

/**
 * POST /admin/logout — full server-side invalidation of the current session.
 * CSRF + Origin are enforced by the middleware; the route is idempotent when no session exists.
 */
export const POST: APIRoute = async ({ cookies, locals, redirect }) => {
  const spec = locals.sessionCookie;
  const rawToken = spec ? cookies.get(spec.name)?.value : undefined;

  if (rawToken) {
    try {
      await authRuntime.logout({ rawToken, ipAddress: locals.clientIp ?? null });
    } catch (err) {
      appLogger.error(
        '[auth] Logout could not reach the session store; cookie cleared locally',
        { requestId: locals.requestId, path: '/admin/logout' },
        err,
      );
    }
  }

  if (spec) {
    cookies.set(spec.name, '', { ...spec.options, maxAge: 0 });
  }

  return redirect(ADMIN_ROUTES.login, 303);
};
