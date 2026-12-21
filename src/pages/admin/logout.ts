import type { APIRoute } from 'astro';
import { authRuntime } from '../../lib/auth/runtime';

export const prerender = false;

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
    } catch {
      console.error('[auth] Logout could not reach the session store; cookie cleared locally.');
    }
  }

  if (spec) {
    cookies.set(spec.name, '', { ...spec.options, maxAge: 0 });
  }

  return redirect('/admin/login', 303);
};
