import fs from 'node:fs';
import path from 'node:path';
import type { APIContext } from 'astro';
import { PGlite } from '@electric-sql/pglite';
import { eq, sql } from 'drizzle-orm';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { afterEach, describe, expect, it } from 'vitest';
import { validateDatabaseUrl } from '../src/db/index.ts';
import { SCHEMA_TABLE_NAMES } from '../src/db/schema/index.ts';
import * as schema from '../src/db/schema/index.ts';
import { seedDatabase } from '../src/db/seed.ts';
import { createDbSlugRedirectLookup } from '../src/db/slug-redirects.ts';
import { pickTranslation, resolveLocalizedText } from '../src/i18n/config.ts';
import { hashPassword, verifyPassword } from '../src/lib/auth/password.ts';
import { resetSlugRedirectLookup, setSlugRedirectLookup } from '../src/lib/security/redirects.ts';
import { createSecurityMiddleware } from '../src/middleware.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const MIGRATIONS_DIR = path.join(ROOT_DIR, 'drizzle');

async function createMigratedTestDb() {
  const client = new PGlite();
  const db = drizzlePglite(client, { schema });
  await migratePglite(db, { migrationsFolder: MIGRATIONS_DIR });
  return { client, db };
}

afterEach(() => {
  resetSlugRedirectLookup();
});

describe('M1.3 — DATABASE_URL Security & Localhost Binding Validation', () => {
  it('enforces localhost binding in dev/test, blocks 0.0.0.0, blocks prod superusers, and enforces remote TLS', () => {
    expect(() => validateDatabaseUrl('', 'development')).toThrow(/DATABASE_URL is required/);
    expect(() =>
      validateDatabaseUrl('postgresql://dmos_app:pass@0.0.0.0:5432/dmosengineering', 'development'),
    ).toThrow(/0\.0\.0\.0 is forbidden/);
    expect(() =>
      validateDatabaseUrl('postgresql://dmos_app:pass@10.0.0.5:5432/dmosengineering', 'development'),
    ).toThrow(/must target 127\.0\.0\.1 or localhost/);
    expect(() =>
      validateDatabaseUrl('postgresql://dmos_app:pass@10.0.0.5:5432/dmosengineering', 'test'),
    ).toThrow(/must target 127\.0\.0\.1 or localhost/);
    expect(() =>
      validateDatabaseUrl('postgresql://postgres:pass@127.0.0.1:5432/dmosengineering', 'production'),
    ).toThrow(/least-privilege application user/);
    expect(() =>
      validateDatabaseUrl('postgresql://root:pass@127.0.0.1:5432/dmosengineering', 'production'),
    ).toThrow(/least-privilege application user/);
    expect(() =>
      validateDatabaseUrl('postgresql://dmos_app:pass@db.internal:5432/dmosengineering', 'production'),
    ).toThrow(/must enforce TLS/);

    const validLocal = validateDatabaseUrl(
      'postgresql://dmos_app:strongpass@127.0.0.1:5432/dmosengineering',
      'development',
    );
    expect(validLocal.hostname).toBe('127.0.0.1');

    const validRemoteProd = validateDatabaseUrl(
      'postgresql://dmos_app:strongpass@db.internal:5432/dmosengineering?sslmode=verify-full',
      'production',
    );
    expect(validRemoteProd.searchParams.get('sslmode')).toBe('verify-full');
  });
});

describe('M1.3 — Native Node 26 Argon2id Password Hashing', () => {
  it('enforces 8-128 char policy, emits PHC Argon2id format, and verifies passwords in constant time', async () => {
    await expect(hashPassword('short7!')).rejects.toThrow(/at least 8 characters/);
    await expect(hashPassword('a'.repeat(129))).rejects.toThrow(/must not exceed 128 characters/);

    const password = 'Dmo-Engineering#2026!Ω';
    const hash = await hashPassword(password, { memoryKiB: 16_384, passes: 2, parallelism: 1 });
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=16384,t=2,p=1\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/);

    expect(await verifyPassword(password, hash)).toBe(true);
    expect(await verifyPassword('Wrong-Password#2026!', hash)).toBe(false);
    // Mutate a non-padding character (the final base64 char of a 32-byte digest has 2 trailing unused bits).
    const tamperedHash = `${hash.slice(0, -2)}${hash.at(-2) === 'A' ? 'B' : 'A'}${hash.at(-1)}`;
    expect(await verifyPassword(password, tamperedHash)).toBe(false);
    expect(await verifyPassword(password, 'not-a-valid-phc-string')).toBe(false);
  });
});

describe('M1.3 — Drizzle 25-Table Migration, Bilingual Seeder & Real PostgreSQL Constraints', () => {
  it('applies generated SQL migrations cleanly creating all 25 tables in PostgreSQL', async () => {
    const { client, db } = await createMigratedTestDb();
    try {
      expect(SCHEMA_TABLE_NAMES).toHaveLength(25);

      const res = await db.execute<{ table_name: string }>(
        sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name`,
      );
      const createdTables = res.rows.map((r) => r.table_name);

      for (const expectedTable of SCHEMA_TABLE_NAMES) {
        expect(createdTables, `Missing migrated SQL table: ${expectedTable}`).toContain(
          expectedTable,
        );
      }
      expect(createdTables).toHaveLength(25);
    } finally {
      await client.close();
    }
  });

  it('seeds realistic EN + ID catalog/CMS data idempotently and supports graceful EN fallback', async () => {
    const { client, db } = await createMigratedTestDb();
    try {
      const firstRun = await seedDatabase(db, { argon2MemoryKiB: 16_384 });
      const secondRun = await seedDatabase(db, { argon2MemoryKiB: 16_384 });
      expect(secondRun).toEqual(firstRun);

      // Relational query checks across products, categories, specs, documents, solutions, pages, articles
      const allProducts = await db.query.products.findMany({
        with: {
          category: { with: { parent: true, translations: true } },
          translations: true,
          specifications: { with: { specGroup: { with: { translations: true } }, translations: true } },
          documents: { with: { translations: true } },
        },
      });
      expect(allProducts).toHaveLength(5);

      const flagship = allProducts.find((p) => p.skuCode === 'DMO-X2500-DSP');
      expect(flagship).toBeDefined();
      expect(flagship?.category.slug).toBe('x-pro-series');
      expect(flagship?.category.parent?.slug).toBe('amplifier-modules');
      expect(flagship?.translations.map((t) => t.locale).sort()).toEqual(['en', 'id']);
      expect(flagship?.specifications.length).toBeGreaterThanOrEqual(4);
      expect(flagship?.documents.length).toBeGreaterThanOrEqual(2);

      const allSolutions = await db.query.solutions.findMany({
        with: { translations: true, productLinks: true },
      });
      expect(allSolutions).toHaveLength(7);
      for (const solution of allSolutions) {
        expect(solution.translations.map((t) => t.locale).sort()).toEqual(['en', 'id']);
      }

      const allPages = await db.query.contentPages.findMany({ with: { translations: true } });
      expect(allPages).toHaveLength(5);

      const allArticles = await db.query.articles.findMany({ with: { translations: true } });
      expect(allArticles).toHaveLength(2);

      // Bilingual fallback check (`id` empty -> falls back gracefully to `en`)
      const picked = pickTranslation(flagship!.translations, 'id');
      expect(picked.active?.locale).toBe('id');
      expect(resolveLocalizedText('', picked.fallbackEn?.name)).toBe(picked.fallbackEn?.name);
      expect(resolveLocalizedText('   ', picked.fallbackEn?.shortTagline)).toBe(
        picked.fallbackEn?.shortTagline,
      );
    } finally {
      await client.close();
    }
  });

  it('enforces real PostgreSQL ON DELETE RESTRICT, CASCADE, and SET NULL foreign-key constraints', async () => {
    const { client, db } = await createMigratedTestDb();
    try {
      await seedDatabase(db, { argon2MemoryKiB: 16_384 });

      // 1. ON DELETE RESTRICT: Cannot delete parent category (`amplifier-modules`) that has child categories
      await expect(
        db
          .delete(schema.productCategories)
          .where(eq(schema.productCategories.slug, 'amplifier-modules')),
      ).rejects.toThrow();

      // 2. ON DELETE RESTRICT: Cannot delete category (`x-pro-series`) that still owns products
      await expect(
        db
          .delete(schema.productCategories)
          .where(eq(schema.productCategories.slug, 'x-pro-series')),
      ).rejects.toThrow();

      // 3. ON DELETE CASCADE (`sessions`) & ON DELETE SET NULL (`audit_logs`) when deleting a user
      const adminUser = await db.query.users.findFirst({
        where: eq(schema.users.role, 'super_admin'),
      });
      expect(adminUser).toBeDefined();

      const sessionHash = 'a'.repeat(64);
      await db.insert(schema.sessions).values({
        id: sessionHash,
        userId: adminUser!.id,
        csrfSecret: 'b'.repeat(64),
        expiresAt: new Date(Date.now() + 3_600_000),
      });

      await db.delete(schema.users).where(eq(schema.users.id, adminUser!.id));

      const remainingSessions = await db
        .select()
        .from(schema.sessions)
        .where(eq(schema.sessions.id, sessionHash));
      expect(remainingSessions).toHaveLength(0);

      const retainedAudit = await db.query.auditLogs.findFirst({
        where: eq(schema.auditLogs.action, 'system.seed_completed'),
      });
      expect(retainedAudit).toBeDefined();
      expect(retainedAudit?.actorUserId).toBeNull();
    } finally {
      await client.close();
    }
  });

  it('wires PostgreSQL slug_redirects lookup cleanly into Astro security middleware (301)', async () => {
    const { client, db } = await createMigratedTestDb();
    try {
      await seedDatabase(db, { argon2MemoryKiB: 16_384 });
      setSlugRedirectLookup(createDbSlugRedirectLookup(db));

      const middleware = createSecurityMiddleware({
        env: {
          NODE_ENV: 'test',
          CSRF_PUBLIC_SECRET: '0123456789abcdef0123456789abcdef0123456789abcdef',
        },
        isDev: false,
      });

      const req = new Request('http://127.0.0.1:4321/products/x2000-legacy?ref=brochure');
      const mockContext = {
        request: req,
        url: new URL(req.url),
        clientAddress: '127.0.0.1',
        cookies: {
          get: () => undefined,
          set: () => {},
          delete: () => {},
          has: () => false,
        },
        locals: {},
      } as unknown as APIContext;

      const res = await middleware(mockContext, async () => new Response('not-called'));
      expect(res.status).toBe(301);
      expect(res.headers.get('Location')).toBe('/products/x-pro-series/dmo-x2500-dsp?ref=brochure');
      expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    } finally {
      await client.close();
    }
  });
});

describe('M1.3 — Secrets Hygiene Across .env.example & Seeder Source', () => {
  it('ensures .env.example exists without real secrets and seed.ts has no hardcoded passwords or credential logs', () => {
    const envExamplePath = path.join(ROOT_DIR, '.env.example');
    expect(fs.existsSync(envExamplePath)).toBe(true);
    const envExample = fs.readFileSync(envExamplePath, 'utf-8');

    expect(envExample).toContain('DATABASE_URL=postgresql://dmos_app:CHANGE_ME@127.0.0.1:5432/dmosengineering');
    expect(envExample).toContain('SESSION_SECRET=');
    expect(envExample).toContain('CSRF_PUBLIC_SECRET=');
    expect(envExample).toContain('STORAGE_DRIVER=');
    expect(envExample).toContain('R2_BUCKET_NAME=');
    expect(envExample).not.toMatch(/^SESSION_SECRET=.+/m);
    expect(envExample).not.toMatch(/^CSRF_PUBLIC_SECRET=.+/m);
    expect(envExample).not.toMatch(/^SEED_ADMIN_PASSWORD=.+/m);

    const seedSource = fs.readFileSync(path.join(ROOT_DIR, 'src/db/seed.ts'), 'utf-8');
    expect(seedSource).not.toMatch(/Admin123|password123|secret123/i);
    expect(seedSource).not.toMatch(/console\.log\(/);
  });
});
