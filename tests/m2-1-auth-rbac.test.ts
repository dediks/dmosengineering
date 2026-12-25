import fs from 'node:fs';
import path from 'node:path';
import type { APIContext } from 'astro';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import LoginPage from '../src/pages/admin/login.astro';
import DashboardPage from '../src/pages/admin/index.astro';
import ForbiddenPage from '../src/pages/admin/forbidden.astro';
import AdminNotFoundPage from '../src/pages/admin/[...slug].astro';
import AdminLayout from '../src/layouts/AdminLayout.astro';
import { GET as logoutGet } from '../src/pages/admin/logout.ts';
import { PGlite } from '@electric-sql/pglite';
import { desc, eq, sql } from 'drizzle-orm';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as schema from '../src/db/schema/index.ts';
import type { AppDatabase } from '../src/db/index.ts';
import { AUDIT_ACTIONS, recordAuditLog } from '../src/lib/auth/audit.ts';
import { hashPassword } from '../src/lib/auth/password.ts';
import {
  ADMIN_NAV_GROUPS,
  ADMIN_NAV_ITEMS,
  assertRole,
  canAccessAdminPath,
  evaluateAdminAccess,
  ForbiddenError,
  getAdminNavGroupsForRole,
  getNavItemsForRole,
  isAdminSurfacePath,
  normalizeAdminPath,
  type AdminRole,
} from '../src/lib/auth/rbac.ts';
import {
  ADMIN_ROUTES,
  buildAdminBreadcrumbs,
  getUserInitials,
  resolveAdminAliasRedirect,
} from '../src/lib/admin/navigation.ts';
import { loginFormSchema, resolvePostLoginTarget } from '../src/lib/auth/schemas.ts';
import { authenticateAdmin, logoutAdmin } from '../src/lib/auth/service.ts';
import {
  createSession,
  hashSessionToken,
  purgeExpiredSessions,
  revokeAllUserSessions,
  SESSION_ABSOLUTE_TIMEOUT_MS,
  SESSION_IDLE_TIMEOUT_MS,
  validateSession,
} from '../src/lib/auth/session.ts';
import { setUserActive } from '../src/lib/auth/users.ts';
import { formatAuditEvent, getDashboardStats, getSidebarBadges } from '../src/lib/admin/dashboard.ts';
import { clearEphemeralSecretsForTests } from '../src/lib/security/secrets.ts';
import { SlidingWindowRateLimiter } from '../src/lib/security/rate-limiter.ts';
import { resolveRouteRateLimitPolicy } from '../src/lib/security/rate-limiter.ts';
import { resetSlugRedirectLookup } from '../src/lib/security/redirects.ts';
import { createSecurityMiddleware } from '../src/middleware.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const MIGRATIONS_DIR = path.join(ROOT_DIR, 'drizzle');
const PASSWORD = 'correct-horse-battery-staple';
const LOW_COST = { memoryKiB: 256, passes: 1 } as const;

let client: PGlite;
let db: AppDatabase;
let limiter: SlidingWindowRateLimiter;
const userIds: Record<AdminRole, string> = { super_admin: '', editor: '', sales: '' };

let sharedPasswordHash = '';

async function insertUser(role: AdminRole, email: string, isActive = true): Promise<string> {
  const rows = await db
    .insert(schema.users)
    .values({
      email,
      fullName: `Test ${role}`,
      role,
      isActive,
      passwordHash: sharedPasswordHash,
    })
    .returning({ id: schema.users.id });
  return rows[0]!.id;
}

// One migrated in-memory PostgreSQL (PGlite) for the whole file; tables are truncated per test.
beforeAll(async () => {
  client = new PGlite();
  const pg = drizzlePglite(client, { schema });
  await migratePglite(pg, { migrationsFolder: MIGRATIONS_DIR });
  db = pg as unknown as AppDatabase;
  sharedPasswordHash = await hashPassword(PASSWORD, LOW_COST);
}, 60_000);

afterAll(async () => {
  await client.close();
});

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE audit_logs, sessions, inquiries, users CASCADE`);
  limiter = new SlidingWindowRateLimiter();
  userIds.super_admin = await insertUser('super_admin', 'root@dmo.test');
  userIds.editor = await insertUser('editor', 'editor@dmo.test');
  userIds.sales = await insertUser('sales', 'sales@dmo.test');
});

afterEach(() => {
  resetSlugRedirectLookup();
  clearEphemeralSecretsForTests();
});

describe('M2.1 — Session Manager (hashed token, idle + absolute timeout, revocation)', () => {
  it('stores only the SHA-256 digest of the cookie token and resolves it back to the user', async () => {
    const { rawToken, session } = await createSession(db, { userId: userIds.editor, ipAddress: '10.0.0.1' });

    expect(rawToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(session.id).toBe(hashSessionToken(rawToken));
    expect(session.id).not.toContain(rawToken);
    expect(session.csrfSecret).toMatch(/^[0-9a-f]{64}$/);

    const rows = await db.select().from(schema.sessions);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.id).toBe(session.id);
    expect(JSON.stringify(rows[0])).not.toContain(rawToken);

    const resolved = await validateSession(db, rawToken);
    expect(resolved?.user).toMatchObject({ id: userIds.editor, role: 'editor', email: 'editor@dmo.test' });
    expect(resolved?.session.csrfSecret).toBe(session.csrfSecret);
  });

  it('rejects malformed, unknown and tampered tokens without touching the database state', async () => {
    const { rawToken } = await createSession(db, { userId: userIds.editor });
    expect(await validateSession(db, undefined)).toBeNull();
    expect(await validateSession(db, '')).toBeNull();
    expect(await validateSession(db, "' OR 1=1 --")).toBeNull();
    expect(await validateSession(db, `${rawToken.slice(0, -1)}${rawToken.endsWith('A') ? 'B' : 'A'}`)).toBeNull();
    expect(await db.select().from(schema.sessions)).toHaveLength(1);
  });

  it('enforces the 2-hour idle timeout and slides activity forward on use', async () => {
    const start = new Date('2026-01-01T08:00:00Z');
    const { rawToken } = await createSession(db, { userId: userIds.editor, now: start });

    const oneHourLater = new Date(start.getTime() + 60 * 60 * 1000);
    expect(await validateSession(db, rawToken, oneHourLater)).not.toBeNull();

    // Activity at +1h pushes the idle deadline to +3h, so +2h59m is still valid...
    const almostThreeHours = new Date(start.getTime() + 3 * 60 * 60 * 1000 - 60_000);
    expect(await validateSession(db, rawToken, almostThreeHours)).not.toBeNull();

    // ...but 2h without activity afterwards kills it and deletes the row.
    const idleDead = new Date(almostThreeHours.getTime() + SESSION_IDLE_TIMEOUT_MS + 1000);
    expect(await validateSession(db, rawToken, idleDead)).toBeNull();
    expect(await db.select().from(schema.sessions)).toHaveLength(0);
  });

  it('enforces the 12-hour absolute lifetime even with continuous activity', async () => {
    const start = new Date('2026-01-01T00:00:00Z');
    const { rawToken } = await createSession(db, { userId: userIds.editor, now: start });

    for (let hour = 1; hour <= 11; hour += 1) {
      const at = new Date(start.getTime() + hour * 60 * 60 * 1000);
      expect(await validateSession(db, rawToken, at)).not.toBeNull();
    }

    const pastAbsolute = new Date(start.getTime() + SESSION_ABSOLUTE_TIMEOUT_MS + 1000);
    expect(await validateSession(db, rawToken, pastAbsolute)).toBeNull();
    expect(await db.select().from(schema.sessions)).toHaveLength(0);
  });

  it('revokes all sessions on user deactivation and rejects them immediately', async () => {
    const a = await createSession(db, { userId: userIds.sales });
    const b = await createSession(db, { userId: userIds.sales });
    const other = await createSession(db, { userId: userIds.editor });

    const { revokedSessions } = await setUserActive(db, {
      targetUserId: userIds.sales,
      actorUserId: userIds.super_admin,
      isActive: false,
      ipAddress: '10.0.0.9',
    });
    expect(revokedSessions).toBe(2);
    expect(await validateSession(db, a.rawToken)).toBeNull();
    expect(await validateSession(db, b.rawToken)).toBeNull();
    expect(await validateSession(db, other.rawToken)).not.toBeNull();

    const audit = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.action, AUDIT_ACTIONS.userDeactivate));
    expect(audit).toHaveLength(1);
    expect(audit[0]!.actorUserId).toBe(userIds.super_admin);
  });

  it('rejects a still-stored session whose user was deactivated out-of-band', async () => {
    const { rawToken } = await createSession(db, { userId: userIds.editor });
    await db.update(schema.users).set({ isActive: false }).where(eq(schema.users.id, userIds.editor));
    expect(await validateSession(db, rawToken)).toBeNull();
    expect(await db.select().from(schema.sessions)).toHaveLength(0);
  });

  it('purges expired sessions and supports bulk revoke', async () => {
    const old = new Date('2026-01-01T00:00:00Z');
    await createSession(db, { userId: userIds.editor, now: old });
    await createSession(db, { userId: userIds.editor });
    expect(await purgeExpiredSessions(db, new Date())).toBe(1);
    expect(await revokeAllUserSessions(db, userIds.editor)).toBe(1);
  });
});

describe('M2.1 — Login Service (Argon2id, rate limit, rotation, audit)', () => {
  const baseInput = { ipAddress: '203.0.113.7', userAgent: 'vitest' };

  it('logs in with valid credentials, rotates the session, updates last_login_at and audits without secrets', async () => {
    const stale = await createSession(db, { userId: userIds.editor });

    const result = await authenticateAdmin(db, limiter, {
      ...baseInput,
      email: '  EDITOR@dmo.test ',
      password: PASSWORD,
      previousRawToken: stale.rawToken,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.user).toMatchObject({ role: 'editor', email: 'editor@dmo.test' });
    expect(result.rawToken).not.toBe(stale.rawToken);
    expect(await validateSession(db, stale.rawToken)).toBeNull();
    expect(await validateSession(db, result.rawToken)).not.toBeNull();

    const [user] = await db.select().from(schema.users).where(eq(schema.users.id, userIds.editor));
    expect(user!.lastLoginAt).toBeInstanceOf(Date);

    const logs = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.action, AUDIT_ACTIONS.loginSuccess));
    expect(logs).toHaveLength(1);
    expect(JSON.stringify(logs[0])).not.toContain(PASSWORD);
    expect(JSON.stringify(logs[0])).not.toContain(result.rawToken);
  });

  it('returns the same generic failure for wrong password, unknown e-mail and inactive accounts', async () => {
    await insertUser('editor', 'inactive@dmo.test', false);

    const wrong = await authenticateAdmin(db, limiter, { ...baseInput, email: 'editor@dmo.test', password: 'wrong-password-1' });
    const unknown = await authenticateAdmin(db, limiter, { ...baseInput, email: 'ghost@dmo.test', password: PASSWORD });
    const inactive = await authenticateAdmin(db, limiter, { ...baseInput, email: 'inactive@dmo.test', password: PASSWORD });

    for (const outcome of [wrong, unknown, inactive]) {
      expect(outcome).toEqual({ ok: false, reason: 'invalid_credentials' });
    }

    const failed = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.action, AUDIT_ACTIONS.loginFailed));
    expect(failed).toHaveLength(3);
    const serialized = JSON.stringify(failed);
    expect(serialized).not.toContain(PASSWORD);
    expect(serialized).not.toContain('wrong-password-1');
    // e-mail addresses are masked in audit metadata (PII rule)
    expect(serialized).not.toContain('ghost@dmo.test');
    expect(serialized).toContain('g***@dmo.test');
    expect(await db.select().from(schema.sessions)).toHaveLength(0);
  });

  it('blocks after 5 failed attempts per IP+email (even with the right password) and a success resets the counter', async () => {
    const attempt = (password: string, ip = baseInput.ipAddress) =>
      authenticateAdmin(db, limiter, { ...baseInput, ipAddress: ip, email: 'sales@dmo.test', password });

    for (let i = 0; i < 5; i += 1) {
      expect(await attempt('definitely-wrong')).toEqual({ ok: false, reason: 'invalid_credentials' });
    }

    const blocked = await attempt(PASSWORD);
    expect(blocked.ok).toBe(false);
    expect(blocked).toMatchObject({ reason: 'rate_limited' });
    expect((blocked as { retryAfterSeconds: number }).retryAfterSeconds).toBeGreaterThan(0);

    // Another IP is not affected; success clears its own counter.
    expect((await attempt(PASSWORD, '198.51.100.2')).ok).toBe(true);
    for (let i = 0; i < 4; i += 1) await attempt('nope-nope-nope', '198.51.100.3');
    expect((await attempt(PASSWORD, '198.51.100.3')).ok).toBe(true);
    for (let i = 0; i < 4; i += 1) {
      expect(await attempt('nope-nope-nope', '198.51.100.3')).toEqual({ ok: false, reason: 'invalid_credentials' });
    }

    const blockedLogs = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.action, AUDIT_ACTIONS.loginBlocked));
    expect(blockedLogs).toHaveLength(1);
  });

  it('logout destroys the DB session (full invalidation) and writes an audit entry', async () => {
    const login = await authenticateAdmin(db, limiter, { ...baseInput, email: 'root@dmo.test', password: PASSWORD });
    if (!login.ok) throw new Error('login should succeed');

    await logoutAdmin(db, { rawToken: login.rawToken, ipAddress: baseInput.ipAddress });
    expect(await validateSession(db, login.rawToken)).toBeNull();
    expect(await db.select().from(schema.sessions)).toHaveLength(0);

    const logs = await db.select().from(schema.auditLogs).orderBy(desc(schema.auditLogs.createdAt));
    expect(logs.map((l) => l.action)).toContain(AUDIT_ACTIONS.logout);

    // Idempotent: second logout with a dead token does not throw.
    await expect(logoutAdmin(db, { rawToken: login.rawToken })).resolves.toBeUndefined();
  });

  it('audit sanitizer redacts credentials/tokens and masks e-mail/phone metadata', async () => {
    await recordAuditLog(db, {
      action: 'test.event',
      metadata: { password: 'p', sessionToken: 't', csrf_token: 'c', email: 'someone@corp.com', phone: '+62 812-3456-8910', note: 'ok' },
    });
    const [row] = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.action, 'test.event'));
    expect(row!.metadataJson).toMatchObject({
      password: '[REDACTED]',
      sessionToken: '[REDACTED]',
      csrf_token: '[REDACTED]',
      email: 's***@corp.com',
      note: 'ok',
    });
    expect(JSON.stringify(row)).not.toContain('someone@corp.com');
  });
});

describe('M2.1 — RBAC Matrix (PRD §5.2 / §7 & Grouped Domain Routes)', () => {
  const expectations: ReadonlyArray<readonly [string, readonly AdminRole[]]> = [
    ['/admin', ['super_admin', 'editor', 'sales']],
    ['/admin/dashboard', ['super_admin', 'editor', 'sales']],
    ['/admin/forbidden', ['super_admin', 'editor', 'sales']],
    ['/admin/catalog', ['super_admin', 'editor']],
    ['/admin/catalog/products', ['super_admin', 'editor']],
    ['/admin/catalog/products/123', ['super_admin', 'editor']],
    ['/admin/catalog/categories', ['super_admin', 'editor']],
    ['/admin/catalog/spec-groups', ['super_admin', 'editor']],
    ['/admin/assets', ['super_admin', 'editor']],
    ['/admin/assets/documents', ['super_admin', 'editor']],
    ['/admin/assets/media', ['super_admin', 'editor']],
    ['/admin/content', ['super_admin', 'editor']],
    ['/admin/content/solutions', ['super_admin', 'editor']],
    ['/admin/content/insights', ['super_admin', 'editor']],
    ['/admin/content/pages', ['super_admin', 'editor']],
    ['/admin/sales', ['super_admin', 'sales']],
    ['/admin/sales/inquiries', ['super_admin', 'sales']],
    ['/admin/sales/inquiries/abc', ['super_admin', 'sales']],
    ['/admin/system', ['super_admin', 'editor', 'sales']],
    ['/admin/system/users', ['super_admin']],
    ['/admin/system/settings', ['super_admin']],
    ['/admin/system/audit-logs', ['super_admin']],
    ['/admin/system/ui-kit', ['super_admin', 'editor', 'sales']],
    // Legacy flat aliases enforce identical RBAC before any canonical redirect
    ['/admin/ui-kit', ['super_admin', 'editor', 'sales']],
    ['/admin/products', ['super_admin', 'editor']],
    ['/admin/products/123', ['super_admin', 'editor']],
    ['/admin/categories', ['super_admin', 'editor']],
    ['/admin/spec-groups', ['super_admin', 'editor']],
    ['/admin/documents', ['super_admin', 'editor']],
    ['/admin/media', ['super_admin', 'editor']],
    ['/admin/solutions', ['super_admin', 'editor']],
    ['/admin/insights', ['super_admin', 'editor']],
    ['/admin/pages', ['super_admin', 'editor']],
    ['/admin/inquiries', ['super_admin', 'sales']],
    ['/admin/inquiries/abc', ['super_admin', 'sales']],
    ['/admin/users', ['super_admin']],
    ['/admin/settings', ['super_admin']],
    ['/admin/audit-logs', ['super_admin']],
    ['/api/admin/upload', ['super_admin', 'editor']],
    // Deny-by-default for unknown routes (including under domain prefixes)
    ['/admin/some-unknown-module', ['super_admin']],
    ['/admin/system/unknown-tool', ['super_admin']],
    ['/admin/catalog/unknown-module', ['super_admin']],
    ['/api/admin/anything-else', ['super_admin']],
  ];

  it.each(expectations)('%s is allowed for exactly %j', (route, allowed) => {
    for (const role of ['super_admin', 'editor', 'sales'] as const) {
      expect(canAccessAdminPath(role, route)).toBe(allowed.includes(role));
    }
  });

  it('is not bypassable through case, encoding, double slashes or trailing slashes', () => {
    expect(canAccessAdminPath('sales', '/ADMIN/Users')).toBe(false);
    expect(canAccessAdminPath('editor', '/admin/%75sers')).toBe(false);
    expect(canAccessAdminPath('editor', '//admin//users//')).toBe(false);
    expect(canAccessAdminPath('editor', '/admin/users/')).toBe(false);
    expect(canAccessAdminPath('editor', '/admin/%E0%A4%A')).toBe(false); // malformed -> fail closed
    expect(normalizeAdminPath('/admin/%E0%A4%A')).toBeNull();
    expect(isAdminSurfacePath('/Admin/%2e%2e/x')).toBe(true);
    expect(isAdminSurfacePath('/products/admin')).toBe(false);
  });

  it('evaluateAdminAccess handles anonymous, forbidden, login and API cases', () => {
    expect(evaluateAdminAccess({ pathname: '/products', method: 'GET', role: null })).toEqual({ kind: 'allow' });
    expect(evaluateAdminAccess({ pathname: '/admin', method: 'GET', role: null })).toEqual({ kind: 'redirect-login' });
    expect(evaluateAdminAccess({ pathname: '/admin/products', method: 'POST', role: null })).toEqual({ kind: 'unauthenticated' });
    expect(evaluateAdminAccess({ pathname: '/api/admin/upload', method: 'GET', role: null })).toEqual({ kind: 'unauthenticated' });
    expect(evaluateAdminAccess({ pathname: '/admin/login', method: 'GET', role: null })).toEqual({ kind: 'allow' });
    expect(evaluateAdminAccess({ pathname: '/admin/login', method: 'GET', role: 'editor' })).toEqual({ kind: 'redirect-dashboard' });
    expect(evaluateAdminAccess({ pathname: '/admin/login', method: 'POST', role: null })).toEqual({ kind: 'allow' });
    expect(evaluateAdminAccess({ pathname: '/admin/logout', method: 'POST', role: null })).toEqual({ kind: 'allow' });
    expect(evaluateAdminAccess({ pathname: '/admin/users', method: 'GET', role: 'editor' })).toEqual({ kind: 'forbidden' });
    expect(evaluateAdminAccess({ pathname: '/admin/users', method: 'GET', role: 'super_admin' })).toEqual({ kind: 'allow' });
  });

  it('assertRole throws ForbiddenError for disallowed or missing roles; grouped nav is role-filtered', () => {
    expect(() => assertRole('sales', ['super_admin', 'editor'])).toThrow(ForbiddenError);
    expect(() => assertRole(null, ['super_admin'])).toThrow(ForbiddenError);
    expect(() => assertRole('editor', ['editor'])).not.toThrow();

    const salesNav = getNavItemsForRole('sales').map((i) => i.label);
    expect(salesNav).toEqual(['Dashboard', 'B2B Inquiries', 'UI Kit']);
    expect(getNavItemsForRole('super_admin')).toHaveLength(ADMIN_NAV_ITEMS.length);
    expect(getNavItemsForRole('editor').map((i) => i.id)).not.toContain('users');

    // Functional 6-group filtering omits empty domain groups per role
    expect(ADMIN_NAV_GROUPS.map((g) => g.id)).toEqual([
      'overview',
      'catalog',
      'assets',
      'content',
      'sales',
      'system',
    ]);
    expect(getAdminNavGroupsForRole('super_admin').map((g) => g.id)).toEqual([
      'overview',
      'catalog',
      'assets',
      'content',
      'sales',
      'system',
    ]);
    expect(getAdminNavGroupsForRole('editor').map((g) => g.id)).toEqual([
      'overview',
      'catalog',
      'assets',
      'content',
      'system',
    ]);
    expect(getAdminNavGroupsForRole('sales').map((g) => g.id)).toEqual([
      'overview',
      'sales',
      'system',
    ]);
  });

  it('resolves canonical group-landing and legacy flat alias redirects safely', () => {
    expect(resolveAdminAliasRedirect('/admin/dashboard')).toBe('/admin');
    expect(resolveAdminAliasRedirect('/admin/catalog', '', 'editor')).toBe('/admin/catalog/products');
    expect(resolveAdminAliasRedirect('/admin/assets', '', 'editor')).toBe('/admin/assets/media');
    expect(resolveAdminAliasRedirect('/admin/content', '', 'editor')).toBe('/admin/content/solutions');
    expect(resolveAdminAliasRedirect('/admin/sales', '', 'sales')).toBe('/admin/sales/inquiries');
    expect(resolveAdminAliasRedirect('/admin/system', '', 'super_admin')).toBe('/admin/system/users');
    expect(resolveAdminAliasRedirect('/admin/system', '', 'editor')).toBe('/admin/system/ui-kit');
    expect(resolveAdminAliasRedirect('/admin/products', '?page=2')).toBe('/admin/catalog/products?page=2');
    expect(resolveAdminAliasRedirect('/admin/products/new')).toBe('/admin/catalog/products/new');
    expect(resolveAdminAliasRedirect('/admin/inquiries/abc-123', '?status=saved')).toBe(
      '/admin/sales/inquiries/abc-123?status=saved',
    );
    expect(resolveAdminAliasRedirect('/admin/catalog/products')).toBeNull();
    // Blocks traversal / malformed encodings in legacy suffixes
    expect(resolveAdminAliasRedirect('/admin/products/%2e%2e/system/users')).toBeNull();
    expect(resolveAdminAliasRedirect('/admin/products/%E0%A4%A')).toBeNull();
  });

  it('builds dynamic breadcrumbs and user monogram initials cleanly', () => {
    expect(buildAdminBreadcrumbs('/admin')).toEqual([
      { label: 'Overview', href: '/admin' },
      { label: 'Dashboard', current: true },
    ]);
    expect(buildAdminBreadcrumbs('/admin/catalog/products')).toEqual([
      { label: 'Catalog', href: '/admin/catalog' },
      { label: 'Products', current: true },
    ]);
    expect(buildAdminBreadcrumbs('/admin/catalog/products/new', 'New Product')).toEqual([
      { label: 'Catalog', href: '/admin/catalog' },
      { label: 'Products', href: '/admin/catalog/products' },
      { label: 'New Product', current: true },
    ]);
    expect(getUserInitials('Sam Sales')).toBe('SS');
    expect(getUserInitials('Admin')).toBe('AD');
  });
});

describe('M2.1 — Login Form Schema & Redirect Safety', () => {
  it('validates and normalizes login input', () => {
    const ok = loginFormSchema.safeParse({ email: '  Admin@DMO.test ', password: 'x' });
    expect(ok.success && ok.data.email).toBe('admin@dmo.test');
    expect(loginFormSchema.safeParse({ email: 'not-an-email', password: 'x' }).success).toBe(false);
    expect(loginFormSchema.safeParse({ email: 'a@b.co', password: '' }).success).toBe(false);
    expect(loginFormSchema.safeParse({ email: 'a@b.co', password: 'x'.repeat(129) }).success).toBe(false);
  });

  it('only honours in-admin, same-origin `next` targets', () => {
    expect(resolvePostLoginTarget('/admin/catalog/products?page=2')).toBe('/admin/catalog/products?page=2');
    expect(resolvePostLoginTarget('/admin/products?page=2')).toBe('/admin/products?page=2');
    expect(resolvePostLoginTarget('/admin')).toBe('/admin');
    for (const bad of ['//evil.example', 'https://evil.example', '/\\evil', '/products', '/admin/login', '/admin/forbidden', '/api/admin/upload', '', null, undefined, '/admin\r\nSet-Cookie: x=1']) {
      expect(resolvePostLoginTarget(bad as string | null | undefined)).toBe('/admin');
    }
  });

  it('applies a coarse per-IP policy only to POST /admin/login', () => {
    expect(resolveRouteRateLimitPolicy('/admin/login', 'POST')).toBe('loginIp');
    expect(resolveRouteRateLimitPolicy('/admin/login', 'GET')).toBeNull();
    expect(resolveRouteRateLimitPolicy('/admin/login')).toBeNull();
  });
});

describe('M2.1 — Role-Scoped Dashboard Stats', () => {
  it('exposes catalog / leads / audit aggregates strictly per role', async () => {
    await db.insert(schema.inquiries).values({
      referenceNo: 'DMO-202601-0001',
      inquiryType: 'general',
      fullName: 'Jane Buyer',
      companyName: 'Acme',
      workEmail: 'jane@acme.test',
      country: 'ID',
      message: 'Hello',
    });
    await recordAuditLog(db, { action: 'test.dashboard' });

    const root = await getDashboardStats(db, 'super_admin');
    expect(root.maintenanceEnabled).toBe(false);
    expect(root.catalog).not.toBeNull();
    expect(root.leads).toMatchObject({ inquiriesNew: 1, inquiriesTotal: 1 });
    expect(root.leads?.recentInquiries).toHaveLength(1);
    expect(root.leads?.recentInquiries[0]?.workEmailMasked).toBe('j***@acme.test');
    expect(JSON.stringify(root)).not.toContain('jane@acme.test');
    expect(root.recentAudit?.length).toBeGreaterThan(0);
    expect(root.recentAudit?.[0]?.actorName).toBe('System');

    expect(formatAuditEvent('auth.login_success')).toEqual({ label: 'Admin signed in', tone: 'success' });
    expect(formatAuditEvent('product.delete')).toEqual({ label: 'Deleted product', tone: 'destructive' });

    const editor = await getDashboardStats(db, 'editor');
    expect(editor.catalog).not.toBeNull();
    expect(editor.leads).toBeNull();
    expect(editor.recentAudit).toBeNull();

    const sales = await getDashboardStats(db, 'sales');
    expect(sales.catalog).toBeNull();
    expect(sales.leads).not.toBeNull();
    expect(sales.recentAudit).toBeNull();
    expect(JSON.stringify(sales)).not.toContain('jane@acme.test');

    // Role-scoped sidebar live badge counter
    expect(await getSidebarBadges(db, 'super_admin')).toEqual({ inquiriesNew: 1 });
    expect(await getSidebarBadges(db, 'sales')).toEqual({ inquiriesNew: 1 });
    expect(await getSidebarBadges(db, 'editor')).toEqual({ inquiriesNew: 0 });

    // Maintenance Mode status surfaces cleanly in sidebar badges when enabled
    await db.insert(schema.siteSettings).values({
      key: 'maintenance_mode',
      valueJson: { enabled: true },
    });
    expect(await getSidebarBadges(db, 'super_admin')).toEqual({ inquiriesNew: 1, maintenanceEnabled: true });
    expect(await getSidebarBadges(db, 'editor')).toEqual({ inquiriesNew: 0, maintenanceEnabled: true });
    await db.delete(schema.siteSettings).where(eq(schema.siteSettings.key, 'maintenance_mode'));
  });
});

describe('M2.1 — Middleware Session + RBAC Integration', () => {
  const testEnv = {
    NODE_ENV: 'test',
    CSRF_PUBLIC_SECRET: '0123456789abcdef0123456789abcdef0123456789abcdef',
  };

  function createContext(options: {
    url: string;
    method?: string;
    cookies?: Record<string, string>;
    headers?: Record<string, string>;
  }) {
    const jar = new Map<string, { value: string; options?: Record<string, unknown> }>();
    for (const [k, v] of Object.entries(options.cookies ?? {})) jar.set(k, { value: v });
    const request = new Request(options.url, {
      method: options.method ?? 'GET',
      headers: options.headers,
    });
    const cookies = {
      get: (name: string) => (jar.has(name) ? { value: jar.get(name)!.value } : undefined),
      set: (name: string, value: string, opts?: Record<string, unknown>) => {
        jar.set(name, { value, options: opts });
      },
      delete: (name: string) => jar.delete(name),
      has: (name: string) => jar.has(name),
    };
    const context = {
      request,
      url: new URL(options.url),
      clientAddress: '127.0.0.1',
      cookies,
      locals: {},
    } as unknown as APIContext;
    return { context, jar };
  }

  function middlewareFor(role: AdminRole | null, onLookup?: (token: string) => void) {
    return createSecurityMiddleware({
      env: testEnv,
      isDev: false,
      rateLimiter: new SlidingWindowRateLimiter(),
      resolveSession: async (token) => {
        onLookup?.(token);
        if (token === 'dead-token') return null;
        if (!role) return null;
        return {
          user: { id: 'u-1', email: 'x@dmo.test', fullName: 'X', role },
          session: { id: 's-1', csrfSecret: 'a'.repeat(64), expiresAt: new Date(Date.now() + 60_000) },
        };
      },
    });
  }

  const next = async () => new Response('page-ok', { status: 200 });

  it('redirects anonymous visitors from /admin to /admin/login?next=… with no-store headers', async () => {
    const { context } = createContext({ url: 'http://127.0.0.1:4321/admin/products?page=2' });
    const res = await middlewareFor(null)(context, next);
    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toBe('/admin/login?next=%2Fadmin%2Fproducts%3Fpage%3D2');
    expect(res.headers.get('Cache-Control')).toContain('no-store');
  });

  it('answers anonymous admin POST / admin API requests with 401 instead of redirecting', async () => {
    const post = createContext({ url: 'http://127.0.0.1:4321/admin/products', method: 'POST' });
    expect((await middlewareFor(null)(post.context, next)).status).toBe(401);

    const api = createContext({
      url: 'http://127.0.0.1:4321/api/admin/upload',
      method: 'POST',
      headers: { accept: 'application/json' },
    });
    const apiRes = await middlewareFor(null)(api.context, next);
    expect(apiRes.status).toBe(401);
    expect(await apiRes.json()).toEqual({ error: { code: 'UNAUTHENTICATED', message: 'Authentication required.' } });
  });

  it('serves the login page anonymously but bounces authenticated users to the dashboard', async () => {
    const anon = createContext({ url: 'http://127.0.0.1:4321/admin/login' });
    const anonRes = await middlewareFor(null)(anon.context, next);
    expect(anonRes.status).toBe(200);
    expect(anon.jar.has('dmo_local_csrf')).toBe(true);

    const signedIn = createContext({
      url: 'http://127.0.0.1:4321/admin/login',
      cookies: { dmo_local_session: 'valid-token' },
    });
    const res = await middlewareFor('editor')(signedIn.context, next);
    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toBe('/admin');
  });

  it('enforces role access before canonical alias redirects: editor blocked from users/inquiries, authorized users pass or redirect', async () => {
    const run = async (role: AdminRole, url: string) => {
      const { context } = createContext({ url, cookies: { dmo_local_session: 'valid-token' } });
      const res = await middlewareFor(role)(context, next);
      return { status: res.status, location: res.headers.get('Location'), locals: context.locals };
    };

    // Unauthorized roles receive 403 on BOTH canonical and legacy paths (never redirected before RBAC)
    expect((await run('editor', 'http://127.0.0.1:4321/admin/users')).status).toBe(403);
    expect((await run('editor', 'http://127.0.0.1:4321/admin/system/users')).status).toBe(403);
    expect((await run('editor', 'http://127.0.0.1:4321/admin/inquiries')).status).toBe(403);
    expect((await run('editor', 'http://127.0.0.1:4321/admin/sales/inquiries')).status).toBe(403);
    expect((await run('sales', 'http://127.0.0.1:4321/admin/products')).status).toBe(403);
    expect((await run('sales', 'http://127.0.0.1:4321/admin/catalog/products')).status).toBe(403);

    // Authorized roles on canonical domain-grouped routes reach downstream (200)
    expect((await run('sales', 'http://127.0.0.1:4321/admin/sales/inquiries')).status).toBe(200);
    const root = await run('super_admin', 'http://127.0.0.1:4321/admin/system/users');
    expect(root.status).toBe(200);
    expect(root.locals.user?.role).toBe('super_admin');
    expect(root.locals.session?.csrfSecret).toBe('a'.repeat(64));

    // Authorized roles on legacy flat routes or group indices get 302 to canonical grouped URL
    const legacySales = await run('sales', 'http://127.0.0.1:4321/admin/inquiries?status=new');
    expect(legacySales.status).toBe(302);
    expect(legacySales.location).toBe('/admin/sales/inquiries?status=new');

    const groupRoot = await run('super_admin', 'http://127.0.0.1:4321/admin/system');
    expect(groupRoot.status).toBe(302);
    expect(groupRoot.location).toBe('/admin/system/users');

    const groupEditor = await run('editor', 'http://127.0.0.1:4321/admin/system');
    expect(groupEditor.status).toBe(302);
    expect(groupEditor.location).toBe('/admin/system/ui-kit');
  });

  it('clears an invalid session cookie and never looks up sessions for static assets', async () => {
    const lookups: string[] = [];
    const stale = createContext({
      url: 'http://127.0.0.1:4321/admin',
      cookies: { dmo_local_session: 'dead-token' },
    });
    const res = await middlewareFor('editor', (t) => lookups.push(t))(stale.context, next);
    expect(res.status).toBe(302);
    expect(stale.jar.get('dmo_local_session')).toMatchObject({ value: '', options: { maxAge: 0, httpOnly: true } });

    const asset = createContext({
      url: 'http://127.0.0.1:4321/_astro/app.css',
      cookies: { dmo_local_session: 'valid-token' },
    });
    await middlewareFor('editor', (t) => lookups.push(t))(asset.context, next);
    expect(lookups).toEqual(['dead-token']);
  });

  it('fails closed (anonymous) but keeps the cookie when the session store is down', async () => {
    const middleware = createSecurityMiddleware({
      env: testEnv,
      isDev: false,
      rateLimiter: new SlidingWindowRateLimiter(),
      resolveSession: async () => {
        throw new Error('db down');
      },
    });
    const { context, jar } = createContext({
      url: 'http://127.0.0.1:4321/admin',
      cookies: { dmo_local_session: 'valid-token' },
    });
    const res = await middleware(context, next);
    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toContain('/admin/login');
    expect(jar.get('dmo_local_session')?.value).toBe('valid-token');
  });

  it('exposes the hardened session cookie spec to pages (HttpOnly, SameSite=Lax, 12h max-age)', async () => {
    const { context } = createContext({ url: 'http://127.0.0.1:4321/admin/login' });
    await middlewareFor(null)(context, next);
    expect(context.locals.sessionCookie).toEqual({
      name: 'dmo_local_session',
      options: { httpOnly: true, secure: false, sameSite: 'lax', path: '/', maxAge: 43_200 },
    });

    const prod = createSecurityMiddleware({
      env: { ...testEnv, NODE_ENV: 'production', SESSION_SECRET: 's'.repeat(48) },
      isDev: false,
      rateLimiter: new SlidingWindowRateLimiter(),
      resolveSession: async () => null,
    });
    const prodCtx = createContext({ url: 'https://dmoengineering.com/admin/login' });
    await prod(prodCtx.context, next);
    expect(prodCtx.context.locals.sessionCookie?.name).toBe('__Host-session');
    expect(prodCtx.context.locals.sessionCookie?.options.secure).toBe(true);
  });
});

describe('M2.1 — Admin Page Rendering', () => {
  it('renders the login form with CSRF token, nonce, no-store and no spinner', async () => {
    const container = await AstroContainer.create();
    const res = await container.renderToResponse(LoginPage, {
      request: new Request('http://127.0.0.1:4321/admin/login?next=%2Fadmin%2Fproducts'),
      locals: { cspNonce: 'n-login', csrfToken: 'salt.mac' },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const html = await res.text();
    expect(html).toContain('action="/admin/login"');
    expect(html).toContain('name="csrf_token" value="salt.mac"');
    expect(html).toContain('name="next" value="/admin/products"');
    expect(html).toContain('autocomplete="current-password"');
    expect(html).not.toContain('Sign out');
    expect(html).not.toContain('animate-spin');
  });

  it('drops unsafe `next` values and returns a generic 400 for malformed credentials (no DB hit)', async () => {
    const container = await AstroContainer.create();
    const body = new URLSearchParams({ email: 'nope', password: '', next: '//evil.example' });
    const res = await container.renderToResponse(LoginPage, {
      request: new Request('http://127.0.0.1:4321/admin/login', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body,
      }),
      locals: { cspNonce: 'n', csrfToken: 't' },
    });
    expect(res.status).toBe(400);
    const html = await res.text();
    expect(html).toContain('Invalid email or password.');
    expect(html).not.toContain('evil.example');
  });

  it('returns a graceful 503 banner on POST /admin/login when the database is unavailable (no raw 500 crash)', async () => {
    const container = await AstroContainer.create();
    const body = new URLSearchParams({ email: 'admin@dmo.test', password: 'valid-length-password' });
    const res = await container.renderToResponse(LoginPage, {
      request: new Request('http://127.0.0.1:4321/admin/login', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body,
      }),
      locals: {
        cspNonce: 'n-503',
        csrfToken: 'tok',
        sessionCookie: {
          name: 'dmo_local_session',
          options: { httpOnly: true, secure: false, sameSite: 'lax', path: '/', maxAge: 43_200 },
        },
      },
    });
    expect(res.status).toBe(503);
    const html = await res.text();
    expect(html).toContain('Authentication service is temporarily unavailable.');
    expect(html).not.toContain('DATABASE_URL');
    expect(html).not.toContain('ECONNREFUSED');
  });

  it('renders the grouped role-filtered sidebar, breadcrumbs, user card, and CSRF-protected logout form', async () => {
    const container = await AstroContainer.create();
    const res = await container.renderToResponse(DashboardPage, {
      request: new Request('http://127.0.0.1:4321/admin'),
      locals: {
        cspNonce: 'n-dash',
        csrfToken: 'csrf.value',
        user: { id: 'u1', email: 's@dmo.test', fullName: 'Sam Sales', role: 'sales' },
      },
    });
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('Sam Sales');
    expect(html).toContain('action="/admin/logout"');
    expect(html).toContain('name="csrf_token" value="csrf.value"');
    expect(html).toContain('data-nav-group="overview"');
    expect(html).toContain('data-nav-group="sales"');
    expect(html).toContain('data-nav-group="system"');
    expect(html).not.toContain('data-nav-group="catalog"');
    expect(html).not.toContain('data-nav-group="assets"');
    expect(html).not.toContain('data-nav-group="content"');
    expect(html).toContain('href="/admin/sales/inquiries"');
    expect(html).toContain('B2B Inquiries');
    expect(html).toContain('aria-label="Breadcrumb"');
    expect(html).not.toContain('>Products<');
    expect(html).not.toContain('>Users<');
    expect(html).not.toContain('animate-spin');

    // Live inquiry badge + maintenance pill + command palette + collapsible sidebar render cleanly
    const withBadge = await container.renderToResponse(AdminLayout, {
      request: new Request('http://127.0.0.1:4321/admin/sales/inquiries'),
      props: { title: 'B2B Inquiries', sidebarBadges: { inquiriesNew: 120, maintenanceEnabled: true } },
      locals: {
        cspNonce: 'n-badge',
        csrfToken: 'csrf.value',
        user: { id: 'u1', email: 's@dmo.test', fullName: 'Sam Sales', role: 'sales' },
      },
    });
    const badgeHtml = await withBadge.text();
    expect(badgeHtml).toContain('data-admin-theme="console"');
    expect(badgeHtml).toContain('data-admin-sidebar-collapse="true"');
    expect(badgeHtml).toContain('data-open-command-palette="true"');
    expect(badgeHtml).toContain('data-admin-command-palette="true"');
    expect(badgeHtml).toContain('data-topbar-maintenance="true"');
    expect(badgeHtml).toContain('data-sidebar-badge="inquiriesNew"');
    expect(badgeHtml).toContain('99+');
    expect(badgeHtml).toContain('aria-label="120 new inquiries"');
    expect(badgeHtml).toContain('aria-current="page"');
  });

  it('renders dedicated Admin 403 and Admin 404 screens inside AdminLayout and keeps GET /admin/logout safe', async () => {
    const container = await AstroContainer.create();
    const editorUser = { id: 'u2', email: 'e@dmo.test', fullName: 'Ed Editor', role: 'editor' as const };

    const res403 = await container.renderToResponse(ForbiddenPage, {
      request: new Request('http://127.0.0.1:4321/admin/forbidden'),
      locals: { cspNonce: 'n-403', csrfToken: 'tok', user: editorUser },
    });
    expect(res403.status).toBe(403);
    const html403 = await res403.text();
    expect(html403).toContain('HTTP 403');
    expect(html403).toContain('Return to Dashboard');
    expect(html403).toContain('data-nav-group="catalog"');
    expect(html403).not.toContain('animate-spin');

    const res404 = await container.renderToResponse(AdminNotFoundPage, {
      params: { slug: 'catalog/does-not-exist' },
      request: new Request('http://127.0.0.1:4321/admin/catalog/does-not-exist'),
      locals: { cspNonce: 'n-404', csrfToken: 'tok', user: editorUser },
    });
    expect(res404.status).toBe(404);
    const html404 = await res404.text();
    expect(html404).toContain('HTTP 404');
    expect(html404).toContain('/admin/catalog/does-not-exist');
    expect(html404).toContain('Return to Dashboard');
    expect(html404).not.toContain('animate-spin');

    // GET /admin/logout never destroys session; redirects safely based on auth state
    const getOutAuthed = await logoutGet({
      locals: { user: editorUser },
      redirect: (loc: string, status = 302) => new Response(null, { status, headers: { Location: loc } }),
    } as unknown as APIContext);
    expect(getOutAuthed.status).toBe(302);
    expect(getOutAuthed.headers.get('Location')).toBe(ADMIN_ROUTES.dashboard);

    const getOutAnon = await logoutGet({
      locals: {},
      redirect: (loc: string, status = 302) => new Response(null, { status, headers: { Location: loc } }),
    } as unknown as APIContext);
    expect(getOutAnon.status).toBe(302);
    expect(getOutAnon.headers.get('Location')).toBe(ADMIN_ROUTES.login);
  });

  it('redirects to the login page when the dashboard is rendered without a user (defense in depth)', async () => {
    const container = await AstroContainer.create();
    const res = await container.renderToResponse(DashboardPage, {
      request: new Request('http://127.0.0.1:4321/admin'),
      locals: { cspNonce: 'n' },
    });
    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toBe('/admin/login');
  });
});

describe('M2.1 — Page & Layering Static Checks', () => {
  const read = (rel: string) => fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8');

  it('keeps raw DB access out of .astro pages and layouts', () => {
    for (const rel of [
      'src/pages/admin/login.astro',
      'src/pages/admin/index.astro',
      'src/pages/admin/forbidden.astro',
      'src/pages/admin/[...slug].astro',
      'src/layouts/AdminLayout.astro',
      'src/components/admin/AdminNavIcon.astro',
      'src/components/admin/AdminErrorState.astro',
    ]) {
      const source = read(rel);
      expect(source).not.toMatch(/drizzle-orm|from ['"][^'"]*\/db\//);
      expect(source).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|set:html/);
    }
  });

  it('never stores tokens in web storage and logout form carries a CSRF token', () => {
    const layout = read('src/layouts/AdminLayout.astro');
    expect(layout).toContain('action="/admin/logout"');
    expect(layout).toContain('name="csrf_token"');
    for (const rel of ['src/lib/auth/session.ts', 'src/pages/admin/login.astro', 'src/pages/admin/logout.ts']) {
      expect(read(rel)).not.toMatch(/localStorage|sessionStorage/);
    }
    expect(read('src/pages/admin/login.astro')).toContain('name="csrf_token"');
  });
});
