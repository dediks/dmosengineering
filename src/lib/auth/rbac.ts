import type { adminRoleEnum } from '../../db/schema/enums.ts';

export type AdminRole = (typeof adminRoleEnum.enumValues)[number];

export const ADMIN_ROLES = ['super_admin', 'editor', 'sales'] as const satisfies readonly AdminRole[];

export function isAdminRole(value: unknown): value is AdminRole {
  return typeof value === 'string' && (ADMIN_ROLES as readonly string[]).includes(value);
}

const ALL_ROLES: readonly AdminRole[] = ['super_admin', 'editor', 'sales'];
const CONTENT_ROLES: readonly AdminRole[] = ['super_admin', 'editor'];
const LEAD_ROLES: readonly AdminRole[] = ['super_admin', 'sales'];
const SUPER_ONLY: readonly AdminRole[] = ['super_admin'];

interface RouteRule {
  readonly path: string;
  /** `true` -> matches only the exact path; otherwise the path and all nested segments. */
  readonly exact?: boolean;
  readonly roles: readonly AdminRole[];
}

/**
 * Route -> role matrix derived from docs/PRD.md Section 5.2 (routes) and Section 7 (RBAC).
 * Anything under `/admin` or `/api/admin` that is NOT listed here is denied to every role
 * except `super_admin` (deny-by-default).
 */
export const ADMIN_ROUTE_RULES: readonly RouteRule[] = [
  { path: '/admin', exact: true, roles: ALL_ROLES },
  { path: '/admin/ui-kit', roles: ALL_ROLES },
  { path: '/admin/categories', roles: CONTENT_ROLES },
  { path: '/admin/products', roles: CONTENT_ROLES },
  { path: '/admin/spec-groups', roles: CONTENT_ROLES },
  { path: '/admin/documents', roles: CONTENT_ROLES },
  { path: '/admin/media', roles: CONTENT_ROLES },
  { path: '/admin/solutions', roles: CONTENT_ROLES },
  { path: '/admin/insights', roles: CONTENT_ROLES },
  { path: '/admin/pages', roles: CONTENT_ROLES },
  { path: '/admin/inquiries', roles: LEAD_ROLES },
  { path: '/admin/users', roles: SUPER_ONLY },
  { path: '/admin/settings', roles: SUPER_ONLY },
  { path: '/admin/audit-logs', roles: SUPER_ONLY },
  { path: '/api/admin/upload', roles: CONTENT_ROLES },
];

/** Admin paths reachable without a session (login form + idempotent logout). */
const PUBLIC_ADMIN_PATHS = new Set(['/admin/login', '/admin/logout']);

/**
 * Canonicalizes a request pathname for authorization decisions: percent-decodes,
 * lower-cases, collapses duplicate slashes and strips the trailing slash.
 * Returns `null` for malformed encodings so callers fail closed.
 */
export function normalizeAdminPath(pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const collapsed = decoded.toLowerCase().replace(/\/{2,}/g, '/');
  if (collapsed.length > 1 && collapsed.endsWith('/')) {
    return collapsed.slice(0, -1);
  }
  return collapsed;
}

function isUnderPrefix(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

/** Whether the request targets the protected admin surface (pages or JSON API). */
export function isAdminSurfacePath(pathname: string): boolean {
  const normalized = normalizeAdminPath(pathname);
  if (normalized === null) {
    return /^\/+(api\/)?admin/i.test(pathname);
  }
  return isUnderPrefix(normalized, '/admin') || isUnderPrefix(normalized, '/api/admin');
}

export function isPublicAdminPath(pathname: string): boolean {
  const normalized = normalizeAdminPath(pathname);
  return normalized !== null && PUBLIC_ADMIN_PATHS.has(normalized);
}

export function resolveAllowedRoles(pathname: string): readonly AdminRole[] {
  const normalized = normalizeAdminPath(pathname);
  if (normalized === null) {
    return SUPER_ONLY;
  }

  let best: RouteRule | null = null;
  for (const rule of ADMIN_ROUTE_RULES) {
    const matches = rule.exact ? normalized === rule.path : isUnderPrefix(normalized, rule.path);
    if (matches && (best === null || rule.path.length > best.path.length)) {
      best = rule;
    }
  }
  return best ? best.roles : SUPER_ONLY;
}

export function canAccessAdminPath(role: AdminRole, pathname: string): boolean {
  return resolveAllowedRoles(pathname).includes(role);
}

export function hasAnyRole(role: AdminRole | null | undefined, allowed: readonly AdminRole[]): boolean {
  return role !== null && role !== undefined && allowed.includes(role);
}

export class ForbiddenError extends Error {
  constructor(message = 'Insufficient permissions.') {
    super(message);
    this.name = 'ForbiddenError';
  }
}

/** Guard for Astro Actions / API handlers: throws `ForbiddenError` when the role is not allowed. */
export function assertRole(
  role: AdminRole | null | undefined,
  allowed: readonly AdminRole[],
): asserts role is AdminRole {
  if (!hasAnyRole(role, allowed)) {
    throw new ForbiddenError();
  }
}

export type AdminAccessDecision =
  | { readonly kind: 'allow' }
  | { readonly kind: 'redirect-login' }
  | { readonly kind: 'redirect-dashboard' }
  | { readonly kind: 'unauthenticated' }
  | { readonly kind: 'forbidden' };

/**
 * Pure access decision used by the middleware for every `/admin/*` and `/api/admin/*` request.
 */
export function evaluateAdminAccess(input: {
  readonly pathname: string;
  readonly method: string;
  readonly role: AdminRole | null;
}): AdminAccessDecision {
  if (!isAdminSurfacePath(input.pathname)) {
    return { kind: 'allow' };
  }

  const safeRead = input.method === 'GET' || input.method === 'HEAD';
  const normalized = normalizeAdminPath(input.pathname);

  if (normalized === '/admin/login') {
    if (input.role && safeRead) {
      return { kind: 'redirect-dashboard' };
    }
    return { kind: 'allow' };
  }

  if (isPublicAdminPath(input.pathname)) {
    return { kind: 'allow' };
  }

  if (!input.role) {
    return safeRead && !isUnderPrefix(normalized ?? '', '/api/admin')
      ? { kind: 'redirect-login' }
      : { kind: 'unauthenticated' };
  }

  return canAccessAdminPath(input.role, input.pathname) ? { kind: 'allow' } : { kind: 'forbidden' };
}

export interface AdminNavItem {
  readonly label: string;
  readonly href: string;
  readonly roles: readonly AdminRole[];
  /** `false` -> module is scheduled for a later slice; rendered as disabled. */
  readonly available: boolean;
}

export const ADMIN_NAV_ITEMS: readonly AdminNavItem[] = [
  { label: 'Dashboard', href: '/admin', roles: ALL_ROLES, available: true },
  { label: 'Categories', href: '/admin/categories', roles: CONTENT_ROLES, available: false },
  { label: 'Products', href: '/admin/products', roles: CONTENT_ROLES, available: false },
  { label: 'Spec Groups', href: '/admin/spec-groups', roles: CONTENT_ROLES, available: false },
  { label: 'Documents', href: '/admin/documents', roles: CONTENT_ROLES, available: false },
  { label: 'Media', href: '/admin/media', roles: CONTENT_ROLES, available: false },
  { label: 'Solutions', href: '/admin/solutions', roles: CONTENT_ROLES, available: false },
  { label: 'Insights', href: '/admin/insights', roles: CONTENT_ROLES, available: false },
  { label: 'Pages', href: '/admin/pages', roles: CONTENT_ROLES, available: false },
  { label: 'Inquiries', href: '/admin/inquiries', roles: LEAD_ROLES, available: false },
  { label: 'Users', href: '/admin/users', roles: SUPER_ONLY, available: false },
  { label: 'Settings', href: '/admin/settings', roles: SUPER_ONLY, available: false },
  { label: 'Audit Logs', href: '/admin/audit-logs', roles: SUPER_ONLY, available: false },
  { label: 'UI Kit', href: '/admin/ui-kit', roles: ALL_ROLES, available: true },
];

export function getNavItemsForRole(role: AdminRole): readonly AdminNavItem[] {
  return ADMIN_NAV_ITEMS.filter((item) => item.roles.includes(role));
}
