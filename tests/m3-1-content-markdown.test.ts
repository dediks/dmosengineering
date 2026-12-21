import fs from 'node:fs';
import path from 'node:path';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { PGlite } from '@electric-sql/pglite';
import { eq, sql } from 'drizzle-orm';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AppDatabase } from '../src/db/index.ts';
import * as schema from '../src/db/schema/index.ts';
import SafeMarkdown from '../src/components/ui/SafeMarkdown.astro';
import { estimateReadingMinutes, renderSafeMarkdown } from '../src/lib/security/markdown.ts';
import { deleteArticle, getArticleDetail, listArticles, upsertArticle } from '../src/lib/content/articles.ts';
import { deleteContentPage, getContentPageDetail, listContentPages, upsertContentPage } from '../src/lib/content/pages.ts';
import { parseArticleForm, parseContentPageForm, parseSolutionForm } from '../src/lib/content/schemas.ts';
import { deleteSolution, getSolutionDetail, listSolutions, upsertSolution } from '../src/lib/content/solutions.ts';
import { getNavItemsForRole } from '../src/lib/auth/rbac.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const ACTOR = { userId: '10000000-0000-4000-8000-0000000000dd', ipAddress: '10.3.1.1' };

describe('M3.1 — Server-Side Markdown + DOMPurify XSS Security', () => {
  it('strips scripts, iframes, svgs, event handlers, styles, and dangerous URI schemes', () => {
    const hostile = [
      '## Safe Heading',
      '<script>alert(1)</script>',
      '<iframe src="https://evil.example"></iframe>',
      '<svg onload="alert(2)"><circle /></svg>',
      '<img src="x" onerror="alert(3)" />',
      '<p style="color:red" onclick="alert(4)">Hi</p>',
      '[click](javascript:alert(5))',
      '[obf](java\tscript:alert(6))',
      '[data](data:text/html,<script>alert(7)</script>)',
      '![bad](data:image/svg+xml;base64,PHN2Zz4=)',
      '[ok](https://dmoengineering.com/docs)',
      '[local](/products)',
    ].join('\n\n');

    const { html, toc } = renderSafeMarkdown(hostile);
    expect(html).not.toMatch(/<script|<iframe|<svg|<style|onerror=|onclick=|onload=|style=|javascript:|data:text\/html|data:image\/svg/i);
    expect(html).toContain('<h2 id="safe-heading">Safe Heading</h2>');
    expect(html).toContain('href="https://dmoengineering.com/docs"');
    expect(html).toContain('rel="noopener noreferrer nofollow"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('href="/products"');
    expect(toc).toEqual([{ id: 'safe-heading', text: 'Safe Heading', level: 2 }]);
  });

  it('builds unique deterministic TOC entries for duplicate h2/h3 headings and estimates read time', () => {
    const md = '## Overview\n\n### Details\n\n## Overview\n\n' + 'word '.repeat(450);
    const { toc } = renderSafeMarkdown(md);
    expect(toc).toEqual([
      { id: 'overview', text: 'Overview', level: 2 },
      { id: 'details', text: 'Details', level: 3 },
      { id: 'overview-2', text: 'Overview', level: 2 },
    ]);
    expect(estimateReadingMinutes(md)).toBeGreaterThanOrEqual(2);
    expect(estimateReadingMinutes('')).toBe(1);
  });

  it('renders SafeMarkdown.astro cleanly without leaking scripts', async () => {
    const container = await AstroContainer.create();
    const res = await container.renderToResponse(SafeMarkdown, {
      props: { markdown: '## Thermal Design\n\n<script>alert(1)</script>\n\n**Efficiency** > 92%.' },
    });
    const html = await res.text();
    expect(html).toContain('id="thermal-design"');
    expect(html).toContain('<strong>Efficiency</strong>');
    expect(html).not.toContain('<script');
  });

  it('forbids raw set:html everywhere except SafeMarkdown.astro', () => {
    const walk = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return walk(full);
        return entry.name.endsWith('.astro') ? [full] : [];
      });
    const astroFiles = walk(path.join(ROOT_DIR, 'src'));
    for (const file of astroFiles) {
      const rel = path.relative(ROOT_DIR, file).replace(/\\/g, '/');
      if (rel === 'src/components/ui/SafeMarkdown.astro' || rel === 'src/components/ui/JsonLd.astro') continue;
      const code = fs.readFileSync(file, 'utf8');
      expect(code, rel).not.toContain('set:html');
    }
  });

  it('enables Solutions, Insights, and Pages links for content roles', () => {
    for (const label of ['Solutions', 'Insights', 'Pages']) {
      expect(getNavItemsForRole('editor').find((i) => i.label === label)?.available).toBe(true);
    }
  });
});

describe('M3.1 — Extended CMS Domain Services (PostgreSQL PGlite)', () => {
  let client: PGlite;
  let db: AppDatabase;

  beforeAll(async () => {
    client = new PGlite();
    const pg = drizzlePglite(client, { schema });
    await migratePglite(pg, { migrationsFolder: path.join(ROOT_DIR, 'drizzle') });
    db = pg as unknown as AppDatabase;
  }, 60_000);

  afterAll(async () => {
    await client.close();
  });

  beforeEach(async () => {
    await db.execute(
      sql`TRUNCATE TABLE audit_logs, slug_redirects, solution_products, solutions, solution_translations, article_translations, articles, content_page_translations, content_pages, products, product_categories, users CASCADE`,
    );
    await db.insert(schema.users).values({
      id: ACTOR.userId,
      email: 'editor@dmo.test',
      fullName: 'Ed Editor',
      role: 'editor',
      passwordHash: 'x',
    });
  });

  it('CRUDs solutions with ordered recommended products and records 301 redirect on slug rename', async () => {
    const [cat] = await db.insert(schema.productCategories).values({ slug: 'amps' }).returning({ id: schema.productCategories.id });
    const [p1] = await db.insert(schema.products).values({ categoryId: cat!.id, skuCode: 'P1', slug: 'p1' }).returning({ id: schema.products.id });
    const [p2] = await db.insert(schema.products).values({ categoryId: cat!.id, skuCode: 'P2', slug: 'p2' }).returning({ id: schema.products.id });

    const form = new FormData();
    form.set('solutionKind', 'partnership_model');
    form.set('slug', 'custom-oem');
    form.set('isPublished', 'on');
    form.set('en.title', 'Custom OEM');
    form.set('en.challengeMarkdown', '## Challenge');
    form.set('en.highlights', 'Low thermal loss\nFast NPI');
    form.append('productIds', p2!.id);
    form.append('productIds', p1!.id);

    const parsed = parseSolutionForm(form);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    const created = await upsertSolution(db, parsed.data, ACTOR);
    const detail = await getSolutionDetail(db, created.id);
    expect(detail?.productIds).toEqual([p2!.id, p1!.id]);
    expect(detail?.en.highlights).toEqual(['Low thermal loss', 'Fast NPI']);

    const updated = await upsertSolution(db, { ...parsed.data, id: created.id, slug: 'custom-solutions' }, ACTOR);
    expect(updated.redirectsRecorded).toBe(2);
    const redirects = await db.select().from(schema.slugRedirects);
    expect(redirects.map((r) => [r.oldPath, r.newPath]).sort()).toEqual([
      ['/id/solutions/custom-oem', '/id/solutions/custom-solutions'],
      ['/solutions/custom-oem', '/solutions/custom-solutions'],
    ]);

    expect((await listSolutions(db))[0]?.productCount).toBe(2);
    await deleteSolution(db, { id: created.id, actorUserId: ACTOR.userId });
    expect(await listSolutions(db)).toEqual([]);
  });

  it('CRUDs articles with auto reading time, partial ID validation, and 301 redirect on rename', async () => {
    const badForm = new FormData();
    badForm.set('slug', 'test-art');
    badForm.set('en.title', 'Test');
    badForm.set('en.bodyMarkdown', 'Hello');
    badForm.set('id.title', 'Judul tanpa isi');
    expect(parseArticleForm(badForm).success).toBe(false);

    badForm.set('id.bodyMarkdown', 'Halo dunia');
    badForm.set('status', 'published');
    const parsed = parseArticleForm(badForm);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    const created = await upsertArticle(db, parsed.data, ACTOR);
    const detail = await getArticleDetail(db, created.id);
    expect(detail?.publishedAt).toBeInstanceOf(Date);
    expect(detail?.en.readingMinutes).toBe('1');

    const renamed = await upsertArticle(db, { ...parsed.data, id: created.id, slug: 'test-article-v2' }, ACTOR);
    expect(renamed.redirectsRecorded).toBe(2);
    const [redir] = await db.select().from(schema.slugRedirects).where(eq(schema.slugRedirects.oldPath, '/insights/test-art'));
    expect(redir?.newPath).toBe('/insights/test-article-v2');

    expect(await listArticles(db)).toHaveLength(1);
    await deleteArticle(db, { id: created.id, actorUserId: ACTOR.userId });
    expect(await listArticles(db)).toHaveLength(0);
  });

  it('CRUDs policy & company pages with /about vs /policies/* redirect mapping', async () => {
    const form = new FormData();
    form.set('pageGroup', 'policy');
    form.set('slug', 'warranty-v1');
    form.set('showInFooter', 'on');
    form.set('isPublished', 'on');
    form.set('en.title', 'OEM Warranty');
    form.set('en.bodyMarkdown', '## Warranty Terms');
    const parsed = parseContentPageForm(form);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    const created = await upsertContentPage(db, parsed.data, ACTOR);
    await upsertContentPage(db, { ...parsed.data, id: created.id, slug: 'oem-warranty-policy' }, ACTOR);
    const [redir] = await db.select().from(schema.slugRedirects).where(eq(schema.slugRedirects.oldPath, '/policies/warranty-v1'));
    expect(redir?.newPath).toBe('/policies/oem-warranty-policy');

    expect((await getContentPageDetail(db, created.id))?.showInFooter).toBe(true);
    expect(await listContentPages(db)).toHaveLength(1);
    await deleteContentPage(db, { id: created.id, actorUserId: ACTOR.userId });
    expect(await listContentPages(db)).toEqual([]);
  });
});
