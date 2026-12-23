import { z } from 'astro/zod';
import { ADMIN_ROUTES } from '../admin/navigation.ts';
import { isSafeInternalRedirectPath } from '../security/redirects.ts';
import { isAdminSurfacePath, isPublicAdminPath } from './rbac.ts';

/** Login form contract (Zod). The password is only length-bounded here; policy applies on creation. */
export const loginFormSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(255)),
  password: z.string().min(1).max(128),
  next: z.string().max(512).optional(),
});

export type LoginFormInput = z.infer<typeof loginFormSchema>;

/**
 * Resolves the post-login redirect. Only same-origin admin pages are honoured
 * (open-redirect safe); everything else falls back to the dashboard.
 */
export function resolvePostLoginTarget(next: string | null | undefined): string {
  if (typeof next !== 'string' || !isSafeInternalRedirectPath(next)) {
    return ADMIN_ROUTES.dashboard;
  }
  const pathname = next.split(/[?#]/, 1)[0] ?? '';
  if (
    !isAdminSurfacePath(pathname) ||
    isPublicAdminPath(pathname) ||
    pathname.toLowerCase() === ADMIN_ROUTES.forbidden ||
    pathname.startsWith('/api/')
  ) {
    return ADMIN_ROUTES.dashboard;
  }
  return next;
}
