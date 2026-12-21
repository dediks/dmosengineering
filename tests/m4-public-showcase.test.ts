import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AppDatabase } from '../src/db/index.ts';
import * as schema from '../src/db/schema/index.ts';
import { seedDatabase } from '../src/db/seed.ts';
import { localePath, stripLocalePrefix } from '../src/lib/public/i18n.ts';
import {
  getCatalogProducts,
  getPublicArticleBySlug,
  getPublicDownloadsCenter,
  getPublicPageBySlug,
  getPublicProductDetail,
  getPublicSolutionBySlug,
  getSiteShellData,
  getSitemapEntries,
} from '../src/lib/public/queries.ts';
import { sanitizeSearchQuery, searchPublicCatalog } from '../src/lib/public/search.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

describe('M4 — Locale Routing & Query Sanitization Helpers', () => {
  it('formats EN unprefixed and ID /id/* paths cleanly', () => {
    expect(localePath('en', '/')).toBe('/');
    expect(localePath('id', '/')).toBe('/id');
    expect(localePath('en', '/products/x-pro-series')).toBe('/products/x-pro-series');
    expect(localePath('id', '/products/x-pro-series')).toBe('/id/products/x-pro-series');
    expect(stripLocalePrefix('/id')).toBe('/');
    expect(stripLocalePrefix('/id/products/x-pro-series')).toBe('/products/x-pro-series');
    expect(stripLocalePrefix('/products')).toBe('/products');
    expect(sanitizeSearchQuery('  X2500\x00  ').length).toBe(5);
    expect(sanitizeSearchQuery('a'.repeat(200)).length).toBe(80);
  });
});

describe('M4 — Seeded Public Showcase Queries & Global Search (PostgreSQL PGlite)', () => {
  let client: PGlite;
  let db: AppDatabase;

  beforeAll(async () => {
    client = new PGlite();
    const pg = drizzlePglite(client, { schema });
    await migratePglite(pg, { migrationsFolder: path.join(ROOT_DIR, 'drizzle') });
    db = pg as unknown as AppDatabase;
    await seedDatabase(db, { argon2MemoryKiB: 256 });
  }, 60_000);

  afterAll(async () => {
    await client.close();
  });

  it('loads Mega-Menu & Enterprise Footer shell data in EN and ID', async () => {
    const enShell = await getSiteShellData(db, 'en');
    const idShell = await getSiteShellData(db, 'id');
    expect(enShell.categories.length).toBeGreaterThanOrEqual(4);
    expect(enShell.applications.length).toBeGreaterThanOrEqual(3);
    expect(enShell.partnerships.length).toBeGreaterThanOrEqual(3);
    expect(enShell.latestArticles.length).toBeGreaterThanOrEqual(2);
    expect(enShell.footerPolicies.some((p) => p.slug === 'oem-warranty-policy')).toBe(true);
    expect(idShell.categories.length).toBe(enShell.categories.length);
  });

  it('runs safe Global Search across products, documents, solutions, and articles (max 5/group, LIKE escaped)', async () => {
    expect((await searchPublicCatalog(db, 'x', 'en')).products).toEqual([]);
    // SQL LIKE wildcard characters must not match everything!
    const wild = await searchPublicCatalog(db, '%%', 'en');
    expect(wild.products).toEqual([]);

    const hit = await searchPublicCatalog(db, 'X2500', 'en');
    expect(hit.products.length).toBeGreaterThanOrEqual(1);
    expect(hit.products[0]!.href).toMatch(/^\/products\/.+\/dmo-x2500-dsp$/);

    const hitId = await searchPublicCatalog(db, 'Dante', 'id');
    expect(hitId.articles.length).toBeGreaterThanOrEqual(1);
    expect(hitId.articles[0]!.href.startsWith('/id/insights/')).toBe(true);
  });

  it('returns catalog rollup, application filtering, and Side-by-Side Comparison Matrix columns', async () => {
    const all = await getCatalogProducts(db, 'en');
    expect(all.products.length).toBeGreaterThanOrEqual(4);
    expect(all.matrixColumns.length).toBeGreaterThan(0);

    const byParent = await getCatalogProducts(db, 'en', { categorySlug: 'amplifier-modules' });
    expect(byParent.activeCategory?.slug).toBe('amplifier-modules');
    expect(byParent.products.length).toBeGreaterThanOrEqual(2);
    expect(byParent.matrixColumns.length).toBeGreaterThan(0);

    const byUnknown = await getCatalogProducts(db, 'en', { categorySlug: 'does-not-exist' });
    expect(byUnknown.activeCategory).toBeNull();
    expect(byUnknown.products).toEqual([]);
  });

  it('returns grouped product details, documents, solutions, articles, policy pages, and sitemap entries', async () => {
    const prod = await getPublicProductDetail(db, 'x-pro-series', 'dmo-x2500-dsp', 'id');
    expect(prod).not.toBeNull();
    expect(prod?.specGroups.length).toBeGreaterThan(0);
    expect(prod?.documents.length).toBeGreaterThan(0);

    const sol = await getPublicSolutionBySlug(db, 'custom-solutions', 'en');
    expect(sol?.solutionKind).toBe('partnership_model');

    const art = await getPublicArticleBySlug(db, 'dante-aes67-oem-integration', 'id');
    expect(art?.bodyMarkdown.length).toBeGreaterThan(0);

    const about = await getPublicPageBySlug(db, 'about', 'en');
    expect(about).not.toBeNull();
    const rma = await getPublicPageBySlug(db, 'rma-claim-procedure', 'id');
    expect(rma).not.toBeNull();

    const downloads = await getPublicDownloadsCenter(db, 'en', { category: 'datasheet' });
    expect(downloads.length).toBeGreaterThan(0);

    const sitemap = await getSitemapEntries(db);
    expect(sitemap.some((e) => e.path === '/products/x-pro-series/dmo-x2500-dsp')).toBe(true);
    expect(sitemap.some((e) => e.path === '/about')).toBe(true);
    expect(sitemap.some((e) => e.path === '/policies/rma-claim-procedure')).toBe(true);
  });
});

describe('M4 — Public Frontend Static Security & UX Invariants', () => {
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return walk(full);
      return /\.(astro|ts)$/.test(entry.name) ? [full] : [];
    });

  it('keeps zero innerHTML/alert/spinner/DB-queries across public components and client scripts', () => {
    const files = [
      path.join(ROOT_DIR, 'src/scripts/public-nav.ts'),
      path.join(ROOT_DIR, 'src/layouts/PublicLayout.astro'),
      ...walk(path.join(ROOT_DIR, 'src/components/public')),
    ];
    for (const file of files) {
      const code = fs
        .readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/^\s*\/\/.*$/gm, '');
      const rel = path.relative(ROOT_DIR, file);
      expect(code, rel).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
      expect(code, rel).not.toMatch(/\balert\(|\bconfirm\(|\bprompt\(/);
      expect(code, rel).not.toMatch(/drizzle-orm|from ['"][^'"]*\/db\//);
      expect(code, rel).not.toMatch(/animate-spin/);
      expect(code, rel).not.toContain('set:html');
    }
  });
});
