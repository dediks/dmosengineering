import type { adminRoleEnum } from '../../db/schema/enums.ts';
import { isSafeInternalRedirectPath } from '../security/redirects.ts';

type AdminRole = (typeof adminRoleEnum.enumValues)[number];

const ALL_ROLES: readonly AdminRole[] = ['super_admin', 'editor', 'sales'];
const CONTENT_ROLES: readonly AdminRole[] = ['super_admin', 'editor'];
const LEAD_ROLES: readonly AdminRole[] = ['super_admin', 'sales'];
const SUPER_ONLY: readonly AdminRole[] = ['super_admin'];

export type AdminNavGroupId = 'overview' | 'catalog' | 'assets' | 'content' | 'sales' | 'system';

export type AdminNavIconId =
  | 'dashboard'
  | 'notifications'
  | 'products'
  | 'categories'
  | 'spec-groups'
  | 'media'
  | 'documents'
  | 'solutions'
  | 'insights'
  | 'pages'
  | 'inquiries'
  | 'users'
  | 'settings'
  | 'audit-logs'
  | 'ui-kit';

export type AdminSidebarBadgeKey = 'inquiriesNew';

/**
 * Canonical domain-grouped admin paths (single source of truth for pages, forms, redirects & nav).
 */
export const ADMIN_ROUTES = {
  dashboard: '/admin',
  notifications: '/admin/notifications',
  login: '/admin/login',
  logout: '/admin/logout',
  forbidden: '/admin/forbidden',

  catalogIndex: '/admin/catalog',
  products: '/admin/catalog/products',
  categories: '/admin/catalog/categories',
  specGroups: '/admin/catalog/spec-groups',

  assetsIndex: '/admin/assets',
  media: '/admin/assets/media',
  documents: '/admin/assets/documents',

  contentIndex: '/admin/content',
  solutions: '/admin/content/solutions',
  insights: '/admin/content/insights',
  pages: '/admin/content/pages',

  salesIndex: '/admin/sales',
  inquiries: '/admin/sales/inquiries',

  systemIndex: '/admin/system',
  users: '/admin/system/users',
  settings: '/admin/system/settings',
  auditLogs: '/admin/system/audit-logs',
  uiKit: '/admin/system/ui-kit',

  uploadApi: '/api/admin/upload',
  notificationsApi: '/api/admin/notifications',
} as const;

export interface AdminNavItem {
  readonly id: AdminNavIconId;
  readonly label: string;
  readonly href: string;
  /** Legacy flat URL kept for safe GET/HEAD canonical redirects after auth + RBAC. */
  readonly legacyHref?: string;
  readonly groupId: AdminNavGroupId;
  readonly icon: AdminNavIconId;
  readonly roles: readonly AdminRole[];
  /** `true` -> matches only the exact route (e.g., `/admin`). */
  readonly exact?: boolean;
  /** `true` when implemented; kept for backwards compatibility with callers inspecting availability. */
  readonly available: boolean;
  readonly badgeKey?: AdminSidebarBadgeKey;
}

export interface AdminNavGroup {
  readonly id: AdminNavGroupId;
  readonly label: string;
  /** Domain landing prefix (redirects to the first accessible module in this group). */
  readonly href: string;
  readonly roles: readonly AdminRole[];
  readonly items: readonly AdminNavItem[];
}

export interface AdminBreadcrumbItem {
  readonly label: string;
  readonly href?: string;
  readonly current?: boolean;
}

/**
 * Functional 6-group sidebar taxonomy for DMOS Engineering Back-Office:
 * Overview · Catalog · Assets · Content · Sales · System.
 */
export const ADMIN_NAV_GROUPS: readonly AdminNavGroup[] = [
  {
    id: 'overview',
    label: 'Overview',
    href: ADMIN_ROUTES.dashboard,
    roles: ALL_ROLES,
    items: [
      {
        id: 'dashboard',
        label: 'Dashboard',
        href: ADMIN_ROUTES.dashboard,
        legacyHref: '/admin/dashboard',
        groupId: 'overview',
        icon: 'dashboard',
        roles: ALL_ROLES,
        exact: true,
        available: true,
      },
    ],
  },
  {
    id: 'catalog',
    label: 'Catalog',
    href: ADMIN_ROUTES.catalogIndex,
    roles: CONTENT_ROLES,
    items: [
      {
        id: 'products',
        label: 'Products',
        href: ADMIN_ROUTES.products,
        legacyHref: '/admin/products',
        groupId: 'catalog',
        icon: 'products',
        roles: CONTENT_ROLES,
        available: true,
      },
      {
        id: 'categories',
        label: 'Categories',
        href: ADMIN_ROUTES.categories,
        legacyHref: '/admin/categories',
        groupId: 'catalog',
        icon: 'categories',
        roles: CONTENT_ROLES,
        available: true,
      },
      {
        id: 'spec-groups',
        label: 'Spec Groups',
        href: ADMIN_ROUTES.specGroups,
        legacyHref: '/admin/spec-groups',
        groupId: 'catalog',
        icon: 'spec-groups',
        roles: CONTENT_ROLES,
        available: true,
      },
    ],
  },
  {
    id: 'assets',
    label: 'Assets',
    href: ADMIN_ROUTES.assetsIndex,
    roles: CONTENT_ROLES,
    items: [
      {
        id: 'media',
        label: 'Media Library',
        href: ADMIN_ROUTES.media,
        legacyHref: '/admin/media',
        groupId: 'assets',
        icon: 'media',
        roles: CONTENT_ROLES,
        available: true,
      },
      {
        id: 'documents',
        label: 'Technical Documents',
        href: ADMIN_ROUTES.documents,
        legacyHref: '/admin/documents',
        groupId: 'assets',
        icon: 'documents',
        roles: CONTENT_ROLES,
        available: true,
      },
    ],
  },
  {
    id: 'content',
    label: 'Content',
    href: ADMIN_ROUTES.contentIndex,
    roles: CONTENT_ROLES,
    items: [
      {
        id: 'solutions',
        label: 'Solutions',
        href: ADMIN_ROUTES.solutions,
        legacyHref: '/admin/solutions',
        groupId: 'content',
        icon: 'solutions',
        roles: CONTENT_ROLES,
        available: true,
      },
      {
        id: 'insights',
        label: 'Insights',
        href: ADMIN_ROUTES.insights,
        legacyHref: '/admin/insights',
        groupId: 'content',
        icon: 'insights',
        roles: CONTENT_ROLES,
        available: true,
      },
      {
        id: 'pages',
        label: 'Policy Pages',
        href: ADMIN_ROUTES.pages,
        legacyHref: '/admin/pages',
        groupId: 'content',
        icon: 'pages',
        roles: CONTENT_ROLES,
        available: true,
      },
    ],
  },
  {
    id: 'sales',
    label: 'Sales',
    href: ADMIN_ROUTES.salesIndex,
    roles: LEAD_ROLES,
    items: [
      {
        id: 'inquiries',
        label: 'B2B Inquiries',
        href: ADMIN_ROUTES.inquiries,
        legacyHref: '/admin/inquiries',
        groupId: 'sales',
        icon: 'inquiries',
        roles: LEAD_ROLES,
        available: true,
        badgeKey: 'inquiriesNew',
      },
    ],
  },
  {
    id: 'system',
    label: 'System',
    href: ADMIN_ROUTES.systemIndex,
    roles: ALL_ROLES,
    items: [
      {
        id: 'users',
        label: 'Users',
        href: ADMIN_ROUTES.users,
        legacyHref: '/admin/users',
        groupId: 'system',
        icon: 'users',
        roles: SUPER_ONLY,
        available: true,
      },
      {
        id: 'settings',
        label: 'Settings',
        href: ADMIN_ROUTES.settings,
        legacyHref: '/admin/settings',
        groupId: 'system',
        icon: 'settings',
        roles: SUPER_ONLY,
        available: true,
      },
      {
        id: 'audit-logs',
        label: 'Audit Logs',
        href: ADMIN_ROUTES.auditLogs,
        legacyHref: '/admin/audit-logs',
        groupId: 'system',
        icon: 'audit-logs',
        roles: SUPER_ONLY,
        available: true,
      },
      {
        id: 'ui-kit',
        label: 'UI Kit',
        href: ADMIN_ROUTES.uiKit,
        legacyHref: '/admin/ui-kit',
        groupId: 'system',
        icon: 'ui-kit',
        roles: ALL_ROLES,
        available: true,
      },
    ],
  },
];

export const ADMIN_NAV_ITEMS: readonly AdminNavItem[] = ADMIN_NAV_GROUPS.flatMap(
  (group) => group.items,
);

/**
 * Returns only the functional sidebar groups that contain at least one module
 * permitted for the active admin role.
 */
export function getAdminNavGroupsForRole(role: AdminRole): readonly AdminNavGroup[] {
  const result: AdminNavGroup[] = [];
  for (const group of ADMIN_NAV_GROUPS) {
    const items = group.items.filter((item) => item.roles.includes(role));
    if (items.length > 0) {
      result.push({ ...group, items });
    }
  }
  return result;
}

export function getNavItemsForRole(role: AdminRole): readonly AdminNavItem[] {
  return ADMIN_NAV_ITEMS.filter((item) => item.roles.includes(role));
}

function normalizePathSlashes(pathname: string): string {
  const collapsed = pathname.replace(/\/{2,}/g, '/');
  if (collapsed.length > 1 && collapsed.endsWith('/')) {
    return collapsed.slice(0, -1);
  }
  return collapsed || '/';
}

export function isAdminNavItemActive(
  item: Pick<AdminNavItem, 'href' | 'exact'>,
  pathname: string,
): boolean {
  const normalized = normalizePathSlashes(pathname).toLowerCase();
  if (item.exact) {
    return normalized === item.href;
  }
  return normalized === item.href || normalized.startsWith(`${item.href}/`);
}

export function resolveActiveAdminNav(
  pathname: string,
): { readonly group: AdminNavGroup; readonly item: AdminNavItem } | null {
  for (const group of ADMIN_NAV_GROUPS) {
    for (const item of group.items) {
      if (isAdminNavItemActive(item, pathname)) {
        return { group, item };
      }
    }
  }
  return null;
}

/**
 * Builds deterministic workspace breadcrumbs for any admin page.
 * Detail/new sub-routes automatically include the parent module link and current leaf title.
 */
export function buildAdminBreadcrumbs(
  pathname: string,
  currentTitle?: string,
): readonly AdminBreadcrumbItem[] {
  const normalized = normalizePathSlashes(pathname);
  if (normalized.toLowerCase() === ADMIN_ROUTES.notifications) {
    return [
      { label: 'Overview', href: ADMIN_ROUTES.dashboard },
      { label: 'Notifications', current: true },
    ];
  }
  const active = resolveActiveAdminNav(normalized);

  if (!active) {
    return [
      { label: 'Admin', href: ADMIN_ROUTES.dashboard },
      { label: currentTitle || 'Page', current: true },
    ];
  }

  if (active.item.id === 'dashboard') {
    return [
      { label: 'Overview', href: ADMIN_ROUTES.dashboard },
      { label: 'Dashboard', current: true },
    ];
  }

  const isExactModuleRoot = normalized.toLowerCase() === active.item.href;
  const crumbs: AdminBreadcrumbItem[] = [
    { label: active.group.label, href: active.group.href },
  ];

  if (isExactModuleRoot) {
    crumbs.push({ label: active.item.label, current: true });
    return crumbs;
  }

  crumbs.push({ label: active.item.label, href: active.item.href });
  crumbs.push({ label: currentTitle || 'Detail', current: true });
  return crumbs;
}

function appendSafeQuery(targetPath: string, search: string): string | null {
  if (!isSafeInternalRedirectPath(targetPath)) {
    return null;
  }
  if (!search || search === '?') {
    return targetPath;
  }
  if (/[\x00-\x1f\x7f\\]/.test(search)) {
    return targetPath;
  }
  const normalizedSearch = search.startsWith('?') ? search : `?${search}`;
  const candidate = `${targetPath}${normalizedSearch}`;
  return isSafeInternalRedirectPath(candidate) ? candidate : targetPath;
}

/**
 * Resolves canonical redirects for:
 * 1. Domain group index paths (`/admin/catalog` -> `/admin/catalog/products`, etc.), and
 * 2. Legacy flat admin URLs (`/admin/products/:id` -> `/admin/catalog/products/:id`, `/admin/dashboard` -> `/admin`).
 *
 * Security: callers MUST execute authentication & RBAC checks BEFORE invoking this helper.
 */
export function resolveAdminAliasRedirect(
  pathname: string,
  search: string = '',
  role: AdminRole | null = null,
): string | null {
  const collapsed = normalizePathSlashes(pathname);
  const lower = collapsed.toLowerCase();

  // 1. Group landing redirects -> first accessible module in that domain group
  for (const group of ADMIN_NAV_GROUPS) {
    if (group.id === 'overview') continue;
    if (lower === group.href) {
      const targetItem =
        (role ? group.items.find((item) => item.roles.includes(role)) : group.items[0]) ??
        group.items[0];
      return targetItem ? appendSafeQuery(targetItem.href, search) : null;
    }
  }

  // 2. Legacy flat URLs -> canonical domain-grouped paths (preserving safe nested segments & query)
  for (const item of ADMIN_NAV_ITEMS) {
    if (!item.legacyHref) continue;
    if (item.exact) {
      if (lower === item.legacyHref) {
        return appendSafeQuery(item.href, search);
      }
      continue;
    }

    if (lower === item.legacyHref) {
      return appendSafeQuery(item.href, search);
    }

    if (lower.startsWith(`${item.legacyHref}/`)) {
      const suffix = collapsed.slice(item.legacyHref.length);
      let decodedSuffix: string;
      try {
        decodedSuffix = decodeURIComponent(suffix);
      } catch {
        return null;
      }
      if (/(?:^|\/)\.\.?(?:\/|$)/.test(decodedSuffix) || decodedSuffix.includes('\\')) {
        return null;
      }
      return appendSafeQuery(`${item.href}${suffix}`, search);
    }
  }

  return null;
}

/** Extracts 1–2 uppercase initials for the sidebar account avatar. */
export function getUserInitials(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'AD';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}
