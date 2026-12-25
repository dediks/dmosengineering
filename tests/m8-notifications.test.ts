import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppDatabase } from '../src/db/index.ts';
import * as schema from '../src/db/schema/index.ts';
import { notificationRecipients, notifications, users } from '../src/db/schema/index.ts';
import { buildAdminBreadcrumbs, ADMIN_ROUTES } from '../src/lib/admin/navigation.ts';
import { hashPassword } from '../src/lib/auth/password.ts';
import { canAccessAdminPath, evaluateAdminAccess } from '../src/lib/auth/rbac.ts';
import { authenticateAdmin } from '../src/lib/auth/service.ts';
import { submitInquiry, updateInquiry } from '../src/lib/operations/inquiries.ts';
import { setMaintenanceEnabled } from '../src/lib/operations/maintenance.ts';
import {
  countUnreadNotifications,
  getAllowedNotificationCategoriesForRole,
  getNotificationSummary,
  listUserNotifications,
  LOGIN_BLOCKED_DEDUPE_WINDOW_MS,
  markAllNotificationsRead,
  NOTIFICATION_EVENT_KEYS,
  pruneExpiredReadNotifications,
  resolveNotificationActionUrl,
  setNotificationReadState,
} from '../src/lib/operations/notifications.ts';
import { changeAdminUserRole, createAdminUser, toggleAdminUserActive } from '../src/lib/operations/users.ts';
import { SlidingWindowRateLimiter } from '../src/lib/security/rate-limiter.ts';
import { isSafeInternalHref } from '../src/scripts/admin-toasts.ts';

const { mockOpsRuntime, mockAuthRuntime } = vi.hoisted(() => ({
  mockOpsRuntime: {
    countUnreadNotifications: vi.fn(),
    getNotificationSummary: vi.fn(),
    listUserNotifications: vi.fn(),
    setNotificationReadState: vi.fn(),
    markAllNotificationsRead: vi.fn(),
  },
  mockAuthRuntime: {
    sidebarBadges: vi.fn(),
  },
}));

vi.mock('../src/lib/operations/runtime', () => ({ operationsRuntime: mockOpsRuntime }));
vi.mock('../src/lib/auth/runtime', () => ({ authRuntime: mockAuthRuntime }));

import AdminNotificationBell from '../src/components/admin/AdminNotificationBell.astro';
import AdminToastHost from '../src/components/admin/AdminToastHost.astro';
import AdminCommandPalette from '../src/components/admin/AdminCommandPalette.astro';
import FlashBanner from '../src/components/admin/FlashBanner.astro';
import AdminLayout from '../src/layouts/AdminLayout.astro';
import { GET as getSummaryApi } from '../src/pages/api/admin/notifications/summary.ts';
import { POST as postReadApi } from '../src/pages/api/admin/notifications/read.ts';

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'drizzle');
const FAST_ARGON = { memoryKiB: 256, passes: 1 } as const;

async function createTestDb() {
  const client = new PGlite();
  const db = drizzle(client, { schema }) as unknown as AppDatabase;
  await migrate(db as unknown as Parameters<typeof migrate>[0], {
    migrationsFolder: MIGRATIONS_DIR,
  });
  return { client, db };
}

async function seedUsers(db: AppDatabase) {
  const pwHash = await hashPassword('StrongPass!2026', FAST_ARGON);
  const [rootA] = await db
    .insert(users)
    .values({
      email: 'root-a@dmosengineering.com',
      fullName: 'Root Alpha',
      role: 'super_admin',
      passwordHash: pwHash,
      isActive: true,
    })
    .returning();
  const [rootB] = await db
    .insert(users)
    .values({
      email: 'root-b@dmosengineering.com',
      fullName: 'Root Beta',
      role: 'super_admin',
      passwordHash: pwHash,
      isActive: true,
    })
    .returning();
  const [salesA] = await db
    .insert(users)
    .values({
      email: 'sales-a@dmosengineering.com',
      fullName: 'Sales Alpha',
      role: 'sales',
      passwordHash: pwHash,
      isActive: true,
    })
    .returning();
  const [salesB] = await db
    .insert(users)
    .values({
      email: 'sales-b@dmosengineering.com',
      fullName: 'Sales Beta',
      role: 'sales',
      passwordHash: pwHash,
      isActive: true,
    })
    .returning();
  const [editorA] = await db
    .insert(users)
    .values({
      email: 'editor-a@dmosengineering.com',
      fullName: 'Editor Alpha',
      role: 'editor',
      passwordHash: pwHash,
      isActive: true,
    })
    .returning();

  return { rootA: rootA!, rootB: rootB!, salesA: salesA!, salesB: salesB!, editorA: editorA! };
}

describe('M8 — Admin Notification System (RBAC, PII Safety, Lifecycle & Deduplication)', () => {
  it('routes inquiry creation & SMTP failure strictly by RBAC without leaking raw PII', async () => {
    const { client, db } = await createTestDb();
    try {
      const { rootA, salesA, editorA } = await seedUsers(db);

      await submitInquiry(
        db,
        {
          inquiryType: 'request_quote',
          productId: null,
          solutionId: null,
          fullName: 'Budi Santoso',
          companyName: 'PT Pro Audio Nusantara',
          workEmail: 'budi.santoso@proaudio.co.id',
          phone: '+62-812-3456-7890',
          country: 'Indonesia',
          estimatedQty: '500 units',
          message: 'Requesting OEM pricing for DMO-X2500-DSP modules.',
          sourceLocale: 'en',
          website: '',
        },
        {
          ipAddress: '127.0.0.1',
          mailer: async () => ({ sent: false, reason: 'send_failed' }),
        },
      );

      const summary = await getNotificationSummary(db, { userId: rootA.id, role: 'super_admin' });
      expect(summary.unreadCount).toBe(2);
      expect(summary.badges.inquiriesNew).toBe(1);

      const rootFeed = await listUserNotifications(db, { userId: rootA.id, role: 'super_admin' });
      const salesFeed = await listUserNotifications(db, { userId: salesA.id, role: 'sales' });
      const editorFeed = await listUserNotifications(db, { userId: editorA.id, role: 'editor' });

      // Super Admin receives both inquiry.created and system.smtp_failed
      expect(rootFeed.items.map((i) => i.eventKey).sort()).toEqual([
        NOTIFICATION_EVENT_KEYS.inquiryCreated,
        NOTIFICATION_EVENT_KEYS.smtpFailed,
      ]);
      // Sales receives inquiry.created ONLY (never system.smtp_failed)
      expect(salesFeed.items.map((i) => i.eventKey)).toEqual([
        NOTIFICATION_EVENT_KEYS.inquiryCreated,
      ]);
      // Editor receives ZERO inquiry or SMTP alerts
      expect(editorFeed.items).toHaveLength(0);

      // Strict PII hygiene: raw email and phone NEVER appear in notification titles/bodies
      const serialized = JSON.stringify(rootFeed.items);
      expect(serialized).not.toContain('budi.santoso@proaudio.co.id');
      expect(serialized).not.toContain('+62-812-3456-7890');
      expect(rootFeed.items[0]?.actionUrl).toMatch(/^\/admin\/sales\/inquiries\/[0-9a-f-]{36}$/);
    } finally {
      await client.close();
    }
  });

  it('routes inquiry assignment & status updates with smart assignee targeting and skips self-notifications', async () => {
    const { client, db } = await createTestDb();
    try {
      const { rootA, rootB, salesA, salesB, editorA } = await seedUsers(db);

      await submitInquiry(
        db,
        {
          inquiryType: 'oem_custom_project',
          productId: null,
          solutionId: null,
          fullName: 'Clara Tan',
          companyName: 'Acoustica Labs',
          workEmail: 'clara@acoustica.sg',
          phone: '',
          country: 'Singapore',
          estimatedQty: '',
          message: 'Custom 4-channel plate amplifier requirement.',
          sourceLocale: 'en',
          website: '',
        },
        { mailer: async () => ({ sent: true }) },
      );

      const [inq] = await db.select().from(schema.inquiries).limit(1);
      expect(inq).toBeDefined();

      // Clear initial inquiry.created notifications to isolate assignment + status updates
      await markAllNotificationsRead(db, { userId: rootA.id, role: 'super_admin' });
      await markAllNotificationsRead(db, { userId: rootB.id, role: 'super_admin' });
      await markAllNotificationsRead(db, { userId: salesA.id, role: 'sales' });
      await markAllNotificationsRead(db, { userId: salesB.id, role: 'sales' });

      // RootA assigns to SalesA and moves status to in_progress
      await updateInquiry(
        db,
        {
          id: inq!.id,
          status: 'in_progress',
          assignedTo: salesA.id,
          internalNotes: 'Assigned for pricing sheet.',
        },
        { userId: rootA.id, ipAddress: '127.0.0.1' },
      );

      // Actor (RootA) receives NO self-notifications
      expect(await countUnreadNotifications(db, rootA.id, 'super_admin')).toBe(0);
      // Other Super Admin (RootB) receives both assigned & status_changed
      expect(await countUnreadNotifications(db, rootB.id, 'super_admin')).toBe(2);
      // Assigned rep (SalesA) receives both assigned & status_changed
      expect(await countUnreadNotifications(db, salesA.id, 'sales')).toBe(2);
      // Unassigned rep (SalesB) receives NEITHER
      expect(await countUnreadNotifications(db, salesB.id, 'sales')).toBe(0);
      // Editor receives NEITHER
      expect(await countUnreadNotifications(db, editorA.id, 'editor')).toBe(0);
    } finally {
      await client.close();
    }
  });

  it('notifies all roles on maintenance toggle with role-safe action links (no 403 links for editor/sales)', async () => {
    const { client, db } = await createTestDb();
    try {
      const { rootA, rootB, salesA, editorA } = await seedUsers(db);

      await setMaintenanceEnabled(db, true, { userId: rootA.id, ipAddress: '127.0.0.1' });

      expect(await countUnreadNotifications(db, rootA.id, 'super_admin')).toBe(0); // actor skipped
      const rootBFeed = await listUserNotifications(db, { userId: rootB.id, role: 'super_admin' });
      const salesFeed = await listUserNotifications(db, { userId: salesA.id, role: 'sales' });
      const editorFeed = await listUserNotifications(db, { userId: editorA.id, role: 'editor' });

      expect(rootBFeed.items).toHaveLength(1);
      expect(rootBFeed.items[0]?.actionUrl).toBe('/admin/system/settings?tab=maintenance');
      expect(salesFeed.items).toHaveLength(1);
      expect(salesFeed.items[0]?.actionUrl).toBe('/admin');
      expect(editorFeed.items).toHaveLength(1);
      expect(editorFeed.items[0]?.actionUrl).toBe('/admin');
    } finally {
      await client.close();
    }
  });

  it('deduplicates login lockout alerts within 15 minutes and masks emails', async () => {
    const { client, db } = await createTestDb();
    try {
      const { rootA, salesA } = await seedUsers(db);
      const limiter = new SlidingWindowRateLimiter();
      const t0 = new Date('2026-12-26T00:00:00.000Z');

      // Exhaust 5 failed login attempts
      for (let i = 0; i < 5; i += 1) {
        const res = await authenticateAdmin(
          db,
          limiter,
          { email: 'root-a@dmosengineering.com', password: 'WrongPassword!', ipAddress: '127.0.0.1' },
          new Date(t0.getTime() + i * 1000),
        );
        expect(res.ok).toBe(false);
      }

      // 6th and 7th blocked attempts within the same 15-minute window
      const blocked1 = await authenticateAdmin(
        db,
        limiter,
        { email: 'root-a@dmosengineering.com', password: 'WrongPassword!', ipAddress: '127.0.0.1' },
        new Date(t0.getTime() + 10_000),
      );
      const blocked2 = await authenticateAdmin(
        db,
        limiter,
        { email: 'root-a@dmosengineering.com', password: 'WrongPassword!', ipAddress: '127.0.0.1' },
        new Date(t0.getTime() + 20_000),
      );
      expect(blocked1).toMatchObject({ ok: false, reason: 'rate_limited' });
      expect(blocked2).toMatchObject({ ok: false, reason: 'rate_limited' });

      const rootFeed = await listUserNotifications(db, { userId: rootA.id, role: 'super_admin' });
      expect(rootFeed.items).toHaveLength(1); // deduplicated!
      expect(rootFeed.items[0]?.eventKey).toBe(NOTIFICATION_EVENT_KEYS.loginBlocked);
      expect(rootFeed.items[0]?.body).not.toContain('root-a@dmosengineering.com');
      expect(rootFeed.items[0]?.body).toContain('r***@dmosengineering.com');
      expect(rootFeed.items[0]?.actionUrl).toBe('/admin/system/audit-logs?action=auth.login_blocked');
      expect(await countUnreadNotifications(db, salesA.id, 'sales')).toBe(0);

      // Verify window constant is 15 minutes
      expect(LOGIN_BLOCKED_DEDUPE_WINDOW_MS).toBe(15 * 60_000);
    } finally {
      await client.close();
    }
  });

  it('notifies other super_admins on user create/role/deactivate and masks emails', async () => {
    const { client, db } = await createTestDb();
    try {
      const { rootA, rootB, salesA } = await seedUsers(db);

      const created = await createAdminUser(
        db,
        {
          fullName: 'New Engineer',
          email: 'engineer@dmosengineering.com',
          role: 'editor',
          password: 'ValidStrongPassword!2026',
        },
        { userId: rootA.id, ipAddress: '127.0.0.1' },
        { argon2MemoryKiB: 256 },
      );

      await changeAdminUserRole(db, {
        targetUserId: created.id,
        role: 'sales',
        actorUserId: rootA.id,
      });

      await toggleAdminUserActive(db, {
        targetUserId: created.id,
        isActive: false,
        actorUserId: rootA.id,
      });

      expect(await countUnreadNotifications(db, rootA.id, 'super_admin')).toBe(0);
      const rootBFeed = await listUserNotifications(db, { userId: rootB.id, role: 'super_admin' });
      expect(rootBFeed.items).toHaveLength(3);
      expect(JSON.stringify(rootBFeed.items)).not.toContain('engineer@dmosengineering.com');
      expect(JSON.stringify(rootBFeed.items)).toContain('e***@dmosengineering.com');
      expect(await countUnreadNotifications(db, salesA.id, 'sales')).toBe(0);
    } finally {
      await client.close();
    }
  });

  it('enforces per-user ownership on read updates and prunes read notifications older than 90 days', async () => {
    const { client, db } = await createTestDb();
    try {
      const { rootA, rootB } = await seedUsers(db);

      await submitInquiry(
        db,
        {
          inquiryType: 'general',
          productId: null,
          solutionId: null,
          fullName: 'Test Buyer',
          companyName: 'Acme Audio',
          workEmail: 'buyer@acme.example',
          phone: '',
          country: 'Germany',
          estimatedQty: '',
          message: 'Checking catalog specs.',
          sourceLocale: 'en',
          website: '',
        },
        { mailer: async () => ({ sent: true }) },
      );

      const feedA = await listUserNotifications(db, { userId: rootA.id, role: 'super_admin' });
      const notifId = feedA.items[0]!.id;

      // RootB marking it read MUST NOT change RootA's read state
      const resB = await setNotificationReadState(db, {
        userId: rootB.id,
        role: 'super_admin',
        notificationId: notifId,
        read: true,
      });
      expect(resB.updated).toBe(true);
      expect(resB.unreadCount).toBe(0);
      expect(await countUnreadNotifications(db, rootA.id, 'super_admin')).toBe(1);

      // Backdate RootB's readAt to 95 days ago and prune -> RootB delivery deleted, parent & RootA unread preserved
      const ninetyFiveDaysAgo = new Date(Date.now() - 95 * 24 * 60 * 60 * 1000);
      await db
        .update(notificationRecipients)
        .set({ readAt: ninetyFiveDaysAgo })
        .where(eq(notificationRecipients.userId, rootB.id));

      const firstPrune = await pruneExpiredReadNotifications(db, new Date(), 90);
      expect(firstPrune.deletedDeliveries).toBe(1);
      expect(firstPrune.deletedNotifications).toBe(0); // RootA still holds an unread delivery!
      expect(await countUnreadNotifications(db, rootA.id, 'super_admin')).toBe(1);

      // Once ALL remaining deliveries (RootA + SalesA + SalesB) are also read > 90 days ago,
      // every delivery and the parent notification row are pruned cleanly.
      await db
        .update(notificationRecipients)
        .set({ readAt: ninetyFiveDaysAgo })
        .where(eq(notificationRecipients.notificationId, notifId));

      const secondPrune = await pruneExpiredReadNotifications(db, new Date(), 90);
      expect(secondPrune.deletedDeliveries).toBe(3);
      expect(secondPrune.deletedNotifications).toBe(1);
      expect(await db.select().from(notifications)).toHaveLength(0);
    } finally {
      await client.close();
    }
  });

  it('enforces defense-in-depth RBAC categories and role-safe URLs', () => {
    expect(getAllowedNotificationCategoriesForRole('super_admin')).toEqual([
      'inquiry',
      'system',
      'security',
    ]);
    expect(getAllowedNotificationCategoriesForRole('sales')).toEqual(['inquiry', 'system']);
    expect(getAllowedNotificationCategoriesForRole('editor')).toEqual(['system']);

    const sampleId = '11111111-1111-4111-8111-111111111111';
    expect(resolveNotificationActionUrl(NOTIFICATION_EVENT_KEYS.inquiryCreated, sampleId, 'editor')).toBeNull();
    expect(resolveNotificationActionUrl(NOTIFICATION_EVENT_KEYS.loginBlocked, null, 'sales')).toBeNull();
    expect(resolveNotificationActionUrl(NOTIFICATION_EVENT_KEYS.maintenanceToggled, null, 'editor')).toBe('/admin');
    expect(resolveNotificationActionUrl(NOTIFICATION_EVENT_KEYS.maintenanceToggled, null, 'super_admin')).toBe(
      '/admin/system/settings?tab=maintenance',
    );
  });
});

describe('M8 — RBAC Rules, Notification APIs, SSR Components & Client Security Audit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthRuntime.sidebarBadges.mockResolvedValue({ inquiriesNew: 0, maintenanceEnabled: false });
    mockOpsRuntime.countUnreadNotifications.mockResolvedValue(2);
  });

  it('allows all authenticated admin roles to access /admin/notifications and /api/admin/notifications/*', () => {
    for (const role of ['super_admin', 'editor', 'sales'] as const) {
      expect(canAccessAdminPath(role, ADMIN_ROUTES.notifications)).toBe(true);
      expect(canAccessAdminPath(role, `${ADMIN_ROUTES.notificationsApi}/summary`)).toBe(true);
      expect(canAccessAdminPath(role, `${ADMIN_ROUTES.notificationsApi}/read`)).toBe(true);
    }

    expect(
      evaluateAdminAccess({ pathname: ADMIN_ROUTES.notifications, method: 'GET', role: null }),
    ).toEqual({ kind: 'redirect-login' });
    expect(
      evaluateAdminAccess({
        pathname: `${ADMIN_ROUTES.notificationsApi}/summary`,
        method: 'GET',
        role: null,
      }),
    ).toEqual({ kind: 'unauthenticated' });

    expect(buildAdminBreadcrumbs('/admin/notifications')).toEqual([
      { label: 'Overview', href: '/admin' },
      { label: 'Notifications', current: true },
    ]);
  });

  it('validates auth, payloads, and Cache-Control: no-store on summary & read API endpoints', async () => {
    const unauthSummary = await getSummaryApi({
      url: new URL('http://127.0.0.1:4321/api/admin/notifications/summary'),
      locals: {},
    } as unknown as Parameters<typeof getSummaryApi>[0]);
    expect(unauthSummary.status).toBe(401);

    mockOpsRuntime.getNotificationSummary.mockResolvedValue({
      unreadCount: 3,
      items: [],
      badges: { inquiriesNew: 2, maintenanceEnabled: false },
      serverTime: '2026-12-26T00:00:00.000Z',
    });

    const authedSummary = await getSummaryApi({
      url: new URL('http://127.0.0.1:4321/api/admin/notifications/summary?limit=10&unreadOnly=1'),
      locals: { user: { id: '11111111-1111-4111-8111-111111111111', role: 'sales' } },
    } as unknown as Parameters<typeof getSummaryApi>[0]);
    expect(authedSummary.status).toBe(200);
    expect(authedSummary.headers.get('Cache-Control')).toBe('no-store');
    expect(await authedSummary.json()).toMatchObject({ unreadCount: 3 });

    mockOpsRuntime.markAllNotificationsRead.mockResolvedValue({ updatedCount: 3, unreadCount: 0 });
    const markAllRes = await postReadApi({
      request: new Request('http://127.0.0.1:4321/api/admin/notifications/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ all: true }),
      }),
      locals: { user: { id: '11111111-1111-4111-8111-111111111111', role: 'super_admin' } },
    } as unknown as Parameters<typeof postReadApi>[0]);
    expect(markAllRes.status).toBe(200);
    expect(markAllRes.headers.get('Cache-Control')).toBe('no-store');
    expect(await markAllRes.json()).toEqual({ ok: true, updatedCount: 3, unreadCount: 0 });

    const invalidPayloadRes = await postReadApi({
      request: new Request('http://127.0.0.1:4321/api/admin/notifications/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'not-a-uuid' }),
      }),
      locals: { user: { id: '11111111-1111-4111-8111-111111111111', role: 'super_admin' } },
    } as unknown as Parameters<typeof postReadApi>[0]);
    expect(invalidPayloadRes.status).toBe(400);
  });

  it('renders bell popover, toast host, hybrid FlashBanner, and command palette link safely', async () => {
    const container = await AstroContainer.create();

    const bellHtml = await container.renderToString(AdminNotificationBell, {
      props: { unreadCount: 4, serverTime: '2026-12-26T00:00:00.000Z', csrfToken: 'tok_test' },
    });
    expect(bellHtml).toContain('data-admin-notifications="true"');
    expect(bellHtml).toContain('data-notif-trigger="true"');
    expect(bellHtml).toContain('4 unread');
    expect(bellHtml).toContain('/admin/notifications');
    expect(bellHtml).not.toContain('animate-spin');

    const toastHtml = await container.renderToString(AdminToastHost);
    expect(toastHtml).toContain('data-admin-toast-host="true"');
    expect(toastHtml).toContain('aria-live="polite"');

    // Hybrid FlashBanner: dismissible without field errors promotes to toast; field errors stay inline
    const transientFlash = await container.renderToString(FlashBanner, {
      props: { tone: 'success', message: 'Product saved.', dismissible: true },
    });
    expect(transientFlash).toContain('data-promote-toast="true"');

    const validationFlash = await container.renderToString(FlashBanner, {
      props: {
        tone: 'error',
        message: 'Validation failed.',
        errors: { skuCode: 'SKU is required' },
        dismissible: true,
      },
    });
    expect(validationFlash).not.toContain('data-promote-toast="true"');

    const paletteHtml = await container.renderToString(AdminCommandPalette, {
      props: { role: 'editor' },
    });
    expect(paletteHtml).toContain('/admin/notifications');

    // AdminLayout includes bell & toast host, while keeping sidebar minimal (no Notifications nav item)
    const layoutHtml = await container.renderToString(AdminLayout, {
      props: { title: 'Dashboard', sidebarBadges: { inquiriesNew: 1 }, unreadNotifications: 5 },
      locals: {
        user: { id: '11111111-1111-4111-8111-111111111111', email: 'a@b.com', fullName: 'Admin', role: 'super_admin' },
        csrfToken: 'csrf_test',
      },
    });
    expect(layoutHtml).toContain('data-admin-notifications="true"');
    expect(layoutHtml).toContain('data-admin-toast-host="true"');
    expect(layoutHtml).not.toContain('data-nav-item="notifications"');
  });

  it('passes static XSS, storage, spinner, and open-redirect safety checks on new client scripts', () => {
    expect(isSafeInternalHref('/admin/sales/inquiries/123')).toBe(true);
    expect(isSafeInternalHref('https://evil.example/phish')).toBe(false);
    expect(isSafeInternalHref('//evil.example/phish')).toBe(false);
    expect(isSafeInternalHref('javascript:alert(1)')).toBe(false);

    const files = [
      'src/scripts/admin-toasts.ts',
      'src/scripts/admin-notifications.ts',
    ];
    for (const rel of files) {
      const raw = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
      const codeOnly = raw
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
      expect(codeOnly).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
      expect(codeOnly).not.toMatch(/\b(alert|confirm|prompt)\s*\(/);
      expect(codeOnly).not.toMatch(/localStorage|sessionStorage/);
      expect(codeOnly).not.toContain('animate-spin');
    }
  });
});
