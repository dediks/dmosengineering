import type { APIRoute } from 'astro';
import { MAINTENANCE_BYPASS_TTL_SECONDS } from '../../../lib/operations/maintenance';
import { resolveHardenedCookieSpec } from '../../../lib/security/csrf';

/**
 * Clears the stakeholder maintenance preview cookie (CSRF-protected POST).
 */
export const POST: APIRoute = async (context) => {
  const isProd = process.env.NODE_ENV === 'production';
  const cookieSpec =
    context.locals.maintenanceBypassCookie ??
    resolveHardenedCookieSpec(
      'maint_bypass',
      new URL(context.request.url),
      isProd,
      MAINTENANCE_BYPASS_TTL_SECONDS,
    );

  context.cookies.set(cookieSpec.name, '', {
    ...cookieSpec.options,
    maxAge: 0,
  });

  const accept = context.request.headers.get('accept') ?? '';
  if (accept.includes('application/json')) {
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  return context.redirect('/maintenance?status=exited', 303);
};
