import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { eq } from 'drizzle-orm';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AppDatabase } from '../src/db/index.ts';
import * as schema from '../src/db/schema/index.ts';
import {
  createMaintenanceBypassToken,
  DEFAULT_MAINTENANCE_MODE,
  generateMaintenancePreviewKey,
  getCachedMaintenanceMode,
  getMaintenanceMode,
  invalidateMaintenanceCache,
  revokeMaintenanceBypassKey,
  setMaintenanceBypassKey,
  setMaintenanceEnabled,
  updateMaintenanceContent,
  verifyMaintenanceAccessKey,
  verifyMaintenanceBypassToken,
} from '../src/lib/operations/maintenance.ts';
import {
  createCsrfToken,
  generateCsrfSeed,
  resolveHardenedCookieSpec,
} from '../src/lib/security/csrf.ts';
import { SlidingWindowRateLimiter } from '../src/lib/security/rate-limiter.ts';
import { resolveSecret } from '../src/lib/security/secrets.ts';
import { createSecurityMiddleware } from '../src/middleware.ts';
import MaintenancePage from '../src/pages/maintenance.astro';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const TEST_ENV = {
  NODE_ENV: 'test',
  SESSION_SECRET: 's'.repeat(64),
  CSRF_PUBLIC_SECRET: 'c'.repeat(64),
  PUBLIC_SITE_URL: 'http://127.0.0.1:4321',
} as const;

function createMockCookies(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  const setCalls: Array<{ name: string; value: string; options: Record<string, unknown> }> = [];
  return {
    get: (name: string) => {
      const val = store.get(name);
      return val !== undefined ? { value: val } : undefined;
    },
    set: (name: string, value: string, options: Record<string, unknown> = {}) => {
      setCalls.push({ name, value, options });
      if (options.maxAge === 0) {
        store.delete(name);
      } else {
        store.set(name, value);
      }
    },
    has: (name: string) => store.has(name),
    delete: (name: string) => store.delete(name),
    _setCalls: setCalls,
  };
}

describe('M7.2 — Maintenance Mode Crypto, Bypass Cookies & Key Generation', () => {
  it('generates high-entropy unambiguous CSPRNG preview keys', () => {
    const k1 = generateMaintenancePreviewKey();
    const k2 = generateMaintenancePreviewKey();
    expect(k1).not.toBe(k2);
    expect(k1).toMatch(/^DMO-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{5}(?:-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{5}){3}$/);
    expect(k1.slice(4)).not.toMatch(/[0O1I]/);
  });

  it('signs and verifies HMAC bypass tokens and fails closed on expiry, tamper, or rotated keyVersion', () => {
    const secret = Buffer.from(TEST_ENV.SESSION_SECRET, 'utf8');
    const keyVersion = crypto.randomUUID();
    const now = Date.now();
    const token = createMaintenanceBypassToken(keyVersion, secret, now, 3600);

    expect(verifyMaintenanceBypassToken(token, keyVersion, secret, now + 1000)).toBe(true);
    // Expired
    expect(verifyMaintenanceBypassToken(token, keyVersion, secret, now + 3601_000)).toBe(false);
    // Rotated / revoked keyVersion immediately invalidates old token
    expect(verifyMaintenanceBypassToken(token, crypto.randomUUID(), secret, now + 1000)).toBe(false);
    expect(verifyMaintenanceBypassToken(token, null, secret, now + 1000)).toBe(false);
    // Tampered signature
    const tampered = `${token.slice(0, -2)}00`;
    expect(verifyMaintenanceBypassToken(tampered, keyVersion, secret, now + 1000)).toBe(false);
    // Wrong secret
    expect(verifyMaintenanceBypassToken(token, keyVersion, Buffer.from('x'.repeat(64), 'utf8'), now + 1000)).toBe(
      false,
    );
  });

  it('hardens maint_bypass cookie spec with __Host- prefix in HTTPS/prod and rejects non-localhost HTTP', () => {
    const prodSpec = resolveHardenedCookieSpec(
      'maint_bypass',
      new URL('https://dmoengineering.com/'),
      true,
      43_200,
    );
    expect(prodSpec.name).toBe('__Host-maint_bypass');
    expect(prodSpec.options).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 43_200,
    });

    expect(() =>
      resolveHardenedCookieSpec('maint_bypass', new URL('http://example.com/'), false, 43_200),
    ).toThrow(/insecure non-localhost/i);
  });
});

describe('M7.2 — Maintenance Mode Persistence, Argon2id Hashing & Audit Logs (PGlite)', () => {
  let client: PGlite;
  let db: AppDatabase;
  let adminId: string;

  beforeAll(async () => {
    client = new PGlite();
    db = drizzlePglite(client, { schema }) as unknown as AppDatabase;
    await migratePglite(db as never, { migrationsFolder: path.join(ROOT_DIR, 'drizzle') });

    const [admin] = await db
      .insert(schema.users)
      .values({
        email: 'maint-admin@dmo.test',
        passwordHash: '$argon2id$v=19$m=1024,t=1,p=1$AAAAAAAAAAAAAAAAAAAAAA$BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
        fullName: 'Maintenance Admin',
        role: 'super_admin',
        isActive: true,
      })
      .returning();
    adminId = admin!.id;
  });

  beforeEach(() => {
    invalidateMaintenanceCache();
  });

  afterAll(async () => {
    await client.close();
  });

  it('persists toggle, bilingual content, Argon2id-hashed preview key, rotation, and revocation without logging plaintext', async () => {
    const initial = await getMaintenanceMode(db);
    expect(initial.enabled).toBe(false);
    expect(initial.bypassKeyHash).toBeNull();

    const updated = await updateMaintenanceContent(
      db,
      {
        titleEn: 'Pre-Launch Verification',
        titleId: 'Verifikasi Pra-Peluncuran',
        messageEn: 'Catalog verification in progress.',
        messageId: 'Verifikasi katalog sedang berlangsung.',
        retryAfterSeconds: 1800,
      },
      { userId: adminId, ipAddress: '127.0.0.1' },
    );
    expect(updated.titleEn).toBe('Pre-Launch Verification');
    expect(updated.retryAfterSeconds).toBe(1800);

    const enabled = await setMaintenanceEnabled(db, true, { userId: adminId, ipAddress: '127.0.0.1' });
    expect(enabled.enabled).toBe(true);

    const secretKey = 'DMO-CLIENT-PREVIEW-2026';
    const withKey = await setMaintenanceBypassKey(
      db,
      secretKey,
      { userId: adminId, ipAddress: '127.0.0.1' },
      { argon2MemoryKiB: 1024 },
    );
    expect(withKey.bypassKeyHash).toMatch(/^\$argon2id\$v=19\$/);
    expect(withKey.bypassKeyHash).not.toContain(secretKey);
    expect(withKey.bypassKeyVersion).toBeTruthy();

    // Verify valid vs wrong key
    expect(await verifyMaintenanceAccessKey(secretKey, withKey)).toBe(true);
    expect(await verifyMaintenanceAccessKey('WRONG-PREVIEW-KEY', withKey)).toBe(false);

    // Verify raw DB row & audit logs never contain plaintext key
    const [settingRow] = await db
      .select()
      .from(schema.siteSettings)
      .where(eq(schema.siteSettings.key, 'maintenance_mode'))
      .limit(1);
    expect(JSON.stringify(settingRow)).not.toContain(secretKey);

    const logs = await db.select().from(schema.auditLogs);
    expect(JSON.stringify(logs)).not.toContain(secretKey);
    expect(logs.some((l) => l.action === 'maintenance.enable')).toBe(true);
    expect(logs.some((l) => l.action === 'maintenance.key_set')).toBe(true);

    // Rotate key invalidates old keyVersion
    const rotated = await setMaintenanceBypassKey(
      db,
      'DMO-ROTATED-KEY-9999',
      { userId: adminId, ipAddress: '127.0.0.1' },
      { argon2MemoryKiB: 1024 },
    );
    expect(rotated.bypassKeyVersion).not.toBe(withKey.bypassKeyVersion);
    expect(await verifyMaintenanceAccessKey(secretKey, rotated)).toBe(false);
    expect(await verifyMaintenanceAccessKey('DMO-ROTATED-KEY-9999', rotated)).toBe(true);

    // Cache helper returns cached value until invalidated
    let loads = 0;
    const loader = async () => {
      loads += 1;
      return getMaintenanceMode(db);
    };
    await getCachedMaintenanceMode(loader, 1_000_000);
    await getCachedMaintenanceMode(loader, 1_005_000);
    expect(loads).toBe(1);

    // Revoke key clears hash & version and busts cache
    const revoked = await revokeMaintenanceBypassKey(db, { userId: adminId, ipAddress: '127.0.0.1' });
    expect(revoked.bypassKeyHash).toBeNull();
    expect(revoked.bypassKeyVersion).toBeNull();
    expect(await verifyMaintenanceAccessKey('DMO-ROTATED-KEY-9999', revoked)).toBe(false);

    await getCachedMaintenanceMode(loader, 1_006_000);
    expect(loads).toBe(2);
  });
});

describe('M7.2 — Maintenance Middleware Gate, Preview Bypass & Rate Limiting', () => {
  const activeKeyVersion = crypto.randomUUID();
  const activeMaintenance = {
    ...DEFAULT_MAINTENANCE_MODE,
    enabled: true,
    retryAfterSeconds: 1800,
    bypassKeyHash: '$argon2id$v=19$m=1024,t=1,p=1$AAAAAAAAAAAAAAAAAAAAAA$BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
    bypassKeyVersion: activeKeyVersion,
    bypassKeyUpdatedAt: '2026-12-23T12:00:00.000Z',
  };

  it('blocks anonymous public HTML & API with HTTP 503 + Retry-After + no-store, while keeping /admin exempt', async () => {
    const mw = createSecurityMiddleware({
      env: TEST_ENV,
      isDev: false,
      rateLimiter: new SlidingWindowRateLimiter(),
      resolveMaintenanceMode: async () => activeMaintenance,
    });

    // 1. Anonymous browser GET / -> rewrites to /maintenance with HTTP 503 + CSRF token populated
    const localsHtml: Record<string, unknown> = {};
    const htmlCookies = createMockCookies();
    let rewrittenTo = '';
    const htmlRes = await mw(
      {
        request: new Request('http://127.0.0.1:4321/products', {
          headers: { Accept: 'text/html' },
        }),
        cookies: htmlCookies,
        locals: localsHtml,
        clientAddress: '127.0.0.1',
        rewrite: async (target: string) => {
          rewrittenTo = target;
          return new Response('<h1>Maintenance</h1>', {
            status: 200,
            headers: { 'Content-Type': 'text/html' },
          });
        },
      } as never,
      async () => new Response('Public OK', { status: 200 }),
    );
    expect(htmlRes.status).toBe(503);
    expect(rewrittenTo).toBe('/maintenance');
    expect(htmlRes.headers.get('Retry-After')).toBe('1800');
    expect(htmlRes.headers.get('Cache-Control')).toContain('no-store');
    expect(htmlRes.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    expect(typeof localsHtml.csrfToken).toBe('string');
    expect(localsHtml.maintenanceNext).toBe('/products');

    // 2. Anonymous API GET /api/search -> HTTP 503 JSON
    const apiRes = await mw(
      {
        request: new Request('http://127.0.0.1:4321/api/search?q=x2500', {
          headers: { Accept: 'application/json' },
        }),
        cookies: createMockCookies(),
        locals: {},
        clientAddress: '127.0.0.1',
      } as never,
      async () => new Response('{"results":[]}', { status: 200 }),
    );
    expect(apiRes.status).toBe(503);
    expect(apiRes.headers.get('Retry-After')).toBe('1800');
    const apiBody = (await apiRes.json()) as { error: { code: string } };
    expect(apiBody.error.code).toBe('MAINTENANCE_MODE');

    // 3. /admin/login remains accessible even during Maintenance Mode
    const adminLoginRes = await mw(
      {
        request: new Request('http://127.0.0.1:4321/admin/login', {
          headers: { Accept: 'text/html' },
        }),
        cookies: createMockCookies(),
        locals: {},
        clientAddress: '127.0.0.1',
      } as never,
      async () => new Response('Admin Login Form', { status: 200 }),
    );
    expect(adminLoginRes.status).toBe(200);
  });

  it('allows valid signed maint_bypass cookie and logged-in admins with private no-store headers, and clears revoked cookies', async () => {
    const signingSecret = resolveSecret('SESSION_SECRET', TEST_ENV);
    const validBypass = createMaintenanceBypassToken(activeKeyVersion, signingSecret);
    const revokedBypass = createMaintenanceBypassToken(crypto.randomUUID(), signingSecret);

    const mw = createSecurityMiddleware({
      env: TEST_ENV,
      isDev: false,
      rateLimiter: new SlidingWindowRateLimiter(),
      resolveMaintenanceMode: async () => activeMaintenance,
      resolveSession: async (tok) =>
        tok === 'valid-admin-session'
          ? {
              user: { id: 'u1', email: 'a@dmo.test', fullName: 'Admin', role: 'super_admin' },
              session: {
                id: 's1',
                csrfSecret: generateCsrfSeed(),
                expiresAt: new Date(Date.now() + 3600_000),
              },
            }
          : null,
    });

    // 1. Valid preview cookie unlocks public page with anti-CDN private no-store
    const keyLocals: Record<string, unknown> = {};
    const keyRes = await mw(
      {
        request: new Request('http://127.0.0.1:4321/products', {
          headers: { Accept: 'text/html' },
        }),
        cookies: createMockCookies({ dmo_local_maint_bypass: validBypass }),
        locals: keyLocals,
        clientAddress: '127.0.0.1',
      } as never,
      async () => new Response('Unlocked Catalog', { status: 200 }),
    );
    expect(keyRes.status).toBe(200);
    expect(keyLocals.maintenancePreview).toEqual({ active: true, reason: 'key' });
    expect(keyRes.headers.get('Cache-Control')).toContain('private');
    expect(keyRes.headers.get('Cache-Control')).toContain('no-store');
    expect(keyRes.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');

    // 2. Revoked preview cookie is rejected with 503 AND cleared (maxAge: 0)
    const revokedCookies = createMockCookies({ dmo_local_maint_bypass: revokedBypass });
    const revokedRes = await mw(
      {
        request: new Request('http://127.0.0.1:4321/products', {
          headers: { Accept: 'text/html' },
        }),
        cookies: revokedCookies,
        locals: {},
        clientAddress: '127.0.0.1',
      } as never,
      async () => new Response('Should Not Render', { status: 200 }),
    );
    expect(revokedRes.status).toBe(503);
    expect(
      revokedCookies._setCalls.some(
        (c) => c.name === 'dmo_local_maint_bypass' && c.options.maxAge === 0,
      ),
    ).toBe(true);

    // 3. Authenticated admin bypasses maintenance automatically
    const adminLocals: Record<string, unknown> = {};
    const adminRes = await mw(
      {
        request: new Request('http://127.0.0.1:4321/', {
          headers: { Accept: 'text/html' },
        }),
        cookies: createMockCookies({ dmo_local_session: 'valid-admin-session' }),
        locals: adminLocals,
        clientAddress: '127.0.0.1',
      } as never,
      async () => new Response('Admin Preview Home', { status: 200 }),
    );
    expect(adminRes.status).toBe(200);
    expect(adminLocals.maintenancePreview).toEqual({ active: true, reason: 'admin' });
    expect(adminRes.headers.get('Cache-Control')).toContain('private');
  });

  it('enforces CSRF, Origin, and 5-attempt / 15-min rate limiting on POST /api/maintenance/unlock', async () => {
    const limiter = new SlidingWindowRateLimiter();
    const mw = createSecurityMiddleware({
      env: TEST_ENV,
      isDev: false,
      rateLimiter: limiter,
      resolveMaintenanceMode: async () => activeMaintenance,
    });

    const csrfSeed = generateCsrfSeed();
    const csrfKey = resolveSecret('CSRF_PUBLIC_SECRET', TEST_ENV);

    // Missing CSRF rejected with 403
    const noCsrf = await mw(
      {
        request: new Request('http://127.0.0.1:4321/api/maintenance/unlock', {
          method: 'POST',
          headers: {
            Origin: 'http://127.0.0.1:4321',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ accessKey: 'wrong-key-123' }),
        }),
        cookies: createMockCookies({ dmo_local_csrf: csrfSeed }),
        locals: {},
        clientAddress: '127.0.0.1',
      } as never,
      async () => new Response('OK', { status: 200 }),
    );
    expect(noCsrf.status).toBe(403);

    // Remaining 4 attempts pass middleware; 6th total attempt hits 429 rate limit
    for (let i = 0; i < 4; i += 1) {
      const token = createCsrfToken(csrfSeed, csrfKey);
      const res = await mw(
        {
          request: new Request('http://127.0.0.1:4321/api/maintenance/unlock', {
            method: 'POST',
            headers: {
              Origin: 'http://127.0.0.1:4321',
              'X-CSRF-Token': token,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ accessKey: 'wrong-key-123' }),
          }),
          cookies: createMockCookies({ dmo_local_csrf: csrfSeed }),
          locals: {},
          clientAddress: '127.0.0.1',
        } as never,
        async () => new Response('{"error":"invalid"}', { status: 401 }),
      );
      expect(res.status).toBe(401);
    }

    const token6 = createCsrfToken(csrfSeed, csrfKey);
    const throttled = await mw(
      {
        request: new Request('http://127.0.0.1:4321/api/maintenance/unlock', {
          method: 'POST',
          headers: {
            Origin: 'http://127.0.0.1:4321',
            'X-CSRF-Token': token6,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ accessKey: 'wrong-key-123' }),
        }),
        cookies: createMockCookies({ dmo_local_csrf: csrfSeed }),
        locals: {},
        clientAddress: '127.0.0.1',
      } as never,
      async () => new Response('OK', { status: 200 }),
    );
    expect(throttled.status).toBe(429);
    expect(throttled.headers.get('Retry-After')).toBeTruthy();
  });
});

describe('M7.2 — Maintenance 503 Page Rendering & Static Security Invariants', () => {
  it('renders bilingual 503 page with CSRF-protected Preview Key form and redirects home when disabled', async () => {
    const container = await AstroContainer.create();

    const activeState = {
      ...DEFAULT_MAINTENANCE_MODE,
      enabled: true,
      bypassKeyHash: '$argon2id$v=19$m=1024,t=1,p=1$AAAAAAAAAAAAAAAAAAAAAA$BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
      bypassKeyVersion: crypto.randomUUID(),
      bypassKeyUpdatedAt: '2026-12-23T12:00:00.000Z',
    };

    const resId = await container.renderToResponse(MaintenancePage, {
      request: new Request('http://127.0.0.1:4321/maintenance?lang=id'),
      locals: {
        cspNonce: 'test-nonce-123456',
        csrfToken: 'csrf-token-value',
        locale: 'id',
        maintenanceState: activeState,
        maintenanceNext: '/id/products',
      },
    });
    expect(resId.status).toBe(503);
    expect(resId.headers.get('Retry-After')).toBe('3600');
    const htmlId = await resId.text();
    expect(htmlId).toContain('lang="id"');
    expect(htmlId).toContain('noindex, nofollow');
    expect(htmlId).toContain('action="/api/maintenance/unlock"');
    expect(htmlId).toContain('name="csrf_token"');
    expect(htmlId).toContain('type="password"');
    expect(htmlId).toContain('Punya Preview Key?');
    expect(htmlId).toContain('href="/id/products"');
    expect(htmlId).toContain('data-toggle-key-visibility="true"');
    expect(htmlId).not.toContain('<details');
    expect(htmlId).not.toContain('~1 jam');
    expect(htmlId).not.toContain('~60');

    // Invalid key error renders inline alert right above the visible preview key input
    const resInvalid = await container.renderToResponse(MaintenancePage, {
      request: new Request('http://127.0.0.1:4321/maintenance?lang=en&error=invalid'),
      locals: {
        cspNonce: 'test-nonce-123456',
        csrfToken: 'csrf-token-value',
        locale: 'en',
        maintenanceState: { ...activeState, retryAfterSeconds: 1800 },
        maintenanceNext: '/products',
      },
    });
    expect(resInvalid.status).toBe(503);
    const htmlInvalid = await resInvalid.text();
    expect(htmlInvalid).toContain('id="maintenance-key-error"');
    expect(htmlInvalid).toContain('id="maintenance-access-key"');
    expect(htmlInvalid).not.toContain('~30 min');

    // Without bypass key configured, form is hidden
    const resNoKey = await container.renderToResponse(MaintenancePage, {
      request: new Request('http://127.0.0.1:4321/maintenance?lang=en'),
      locals: {
        cspNonce: 'test-nonce-123456',
        csrfToken: 'csrf-token-value',
        locale: 'en',
        maintenanceState: { ...DEFAULT_MAINTENANCE_MODE, enabled: true },
      },
    });
    expect(resNoKey.status).toBe(503);
    const htmlNoKey = await resNoKey.text();
    expect(htmlNoKey).not.toContain('/api/maintenance/unlock');
    expect(htmlNoKey).not.toContain('data-toggle-key-visibility');

    // When disabled, redirects to /
    const resOff = await container.renderToResponse(MaintenancePage, {
      request: new Request('http://127.0.0.1:4321/maintenance'),
      locals: {
        cspNonce: 'test-nonce-123456',
        locale: 'en',
        maintenanceState: DEFAULT_MAINTENANCE_MODE,
      },
    });
    expect(resOff.status).toBe(302);
    expect(resOff.headers.get('Location')).toBe('/');
  });

  it('enforces zero unsafe DOM sinks, browser dialogs, or direct DB imports in new maintenance UI files', () => {
    const files = [
      'src/pages/maintenance.astro',
      'src/pages/admin/system/settings.astro',
      'src/layouts/PublicLayout.astro',
      'src/scripts/ui-controls.ts',
    ];
    for (const rel of files) {
      const raw = fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8');
      const withoutComments = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      expect(withoutComments).not.toMatch(/\b(innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/);
      expect(withoutComments).not.toMatch(/\b(alert|confirm|prompt)\s*\(/);
      expect(withoutComments).not.toContain('animate-spin');
      if (rel.endsWith('.astro')) {
        expect(withoutComments).not.toMatch(/from\s+['"][^'"]*\/db\//);
      }
    }

    // Compact single-row Maintenance Preview status pill invariants (mobile-first, role-safe, Monochrome + Action Blue)
    const publicLayoutSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/layouts/PublicLayout.astro'), 'utf8');
    expect(publicLayoutSrc).toContain('data-maintenance-preview-bar="true"');
    expect(publicLayoutSrc).toContain('flex-nowrap items-center');
    expect(publicLayoutSrc).toContain('bottom-[calc(0.625rem+env(safe-area-inset-bottom))]');
    expect(publicLayoutSrc).toContain('/admin/system/settings?tab=maintenance');
    expect(publicLayoutSrc).toContain('bg-[var(--brand-accent)]');
    expect(publicLayoutSrc).not.toContain('bg-[#A3D9B1]');
  });
});
