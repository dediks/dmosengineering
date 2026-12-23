import fs from 'node:fs';
import path from 'node:path';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AppDatabase } from '../src/db/index.ts';
import * as schema from '../src/db/schema/index.ts';
import { seedDatabase } from '../src/db/seed.ts';
import {
  formatApplicationTag,
  formatArticleType,
  formatDocCategory,
  formatSolutionKind,
  localePath,
  stripLocalePrefix,
} from '../src/lib/public/i18n.ts';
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
import { calculateContrastRatio } from '../src/lib/theme/tokens.ts';
import SolutionCard from '../src/components/public/SolutionCard.astro';
import ProductCard from '../src/components/public/ProductCard.astro';
import AmpModule3D from '../src/components/public/AmpModule3D.astro';
import ArticleCard from '../src/components/public/ArticleCard.astro';
import PageSection from '../src/components/public/PageSection.astro';
import PublicStateCard from '../src/components/public/PublicStateCard.astro';
import FilterChipRail from '../src/components/public/FilterChipRail.astro';
import SearchToolbar from '../src/components/public/SearchToolbar.astro';
import TechnicalDocumentsTable from '../src/components/public/TechnicalDocumentsTable.astro';
import PartnershipStepper from '../src/components/public/PartnershipStepper.astro';
import ClosingCtaSection from '../src/components/public/ClosingCtaSection.astro';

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
    expect(formatArticleType('engineering_insight', 'en')).toBe('Engineering Insight');
    expect(formatArticleType('engineering_insight', 'id')).toBe('Catatan Rekayasa');
    expect(formatArticleType('whitepaper', 'id')).toBe('Whitepaper Teknis');
    expect(formatArticleType('company_news', 'id')).toBe('Berita Perusahaan');
    expect(formatDocCategory('user_manual', 'en')).toBe('User Manual');
    expect(formatDocCategory('user_manual', 'id')).toBe('Panduan Pengguna');
    expect(formatDocCategory('cad_drawing', 'id')).toBe('Gambar CAD');
    expect(formatDocCategory('software', 'id')).toBe('Perangkat Lunak');
    expect(formatApplicationTag('residential', 'en')).toBe('Residential Audio');
    expect(formatApplicationTag('residential', 'id')).toBe('Audio Residensial');
    expect(formatApplicationTag('live', 'id')).toBe('Pertunjukan Langsung');
    expect(formatSolutionKind('partnership_model', 'en')).toBe('Partnership Model');
    expect(formatSolutionKind('partnership_model', 'id')).toBe('Model Kemitraan');
    expect(formatSolutionKind('application', 'id')).toBe('Aplikasi Industri');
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

  it('returns catalog rollup, facet counts, sorting, datasheet badges, and Side-by-Side Comparison Matrix columns', async () => {
    const all = await getCatalogProducts(db, 'en');
    expect(all.products.length).toBeGreaterThanOrEqual(4);
    expect(all.totalMatchingAllCategories).toBe(all.products.length);
    expect(all.applicationCounts.all).toBe(all.products.length);
    expect(all.categories.some((c) => c.slug === 'amplifier-modules' && c.productCount >= 2)).toBe(true);
    expect(all.products.some((p) => Boolean(p.datasheetId) && p.documentCount >= 1)).toBe(true);
    expect(all.matrixColumns.length).toBeGreaterThan(0);

    const bySku = await getCatalogProducts(db, 'en', { sort: 'sku' });
    const skus = bySku.products.map((p) => p.skuCode);
    const sortedSkus = [...skus].sort((a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' }));
    expect(skus).toEqual(sortedSkus);

    const byParent = await getCatalogProducts(db, 'en', { categorySlug: 'amplifier-modules' });
    expect(byParent.activeCategory?.slug).toBe('amplifier-modules');
    expect(byParent.products.length).toBeGreaterThanOrEqual(2);
    expect(byParent.applicationCounts.all).toBe(byParent.products.length);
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
      path.join(ROOT_DIR, 'src/scripts/amp-3d-viewer.ts'),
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

  it('keeps unified design tokens, reusable primitives, and 12px floor across ALL public pages and chrome', () => {
    const homeSource = fs.readFileSync(path.join(ROOT_DIR, 'src/components/public/views/HomeView.astro'), 'utf8');
    expect((homeSource.match(/<h1[\s>]/g) ?? []).length).toBe(1);
    expect(homeSource).toContain('role="tabpanel"');
    expect(homeSource).toContain('aria-controls={`hero-slide-${slide.id}`}');
    expect(homeSource).toContain('data-hero-toggle="true"');
    expect(homeSource).toContain('dmo-hero-nameplate');
    expect(homeSource).toContain('dmo-display-1');
    expect(homeSource).toContain('dmo-lead');

    const allPublicFiles = [
      path.join(ROOT_DIR, 'src/layouts/PublicLayout.astro'),
      path.join(ROOT_DIR, 'src/scripts/public-nav.ts'),
      ...walk(path.join(ROOT_DIR, 'src/components/public')),
    ];
    for (const file of allPublicFiles) {
      const rel = path.relative(ROOT_DIR, file);
      const content = fs.readFileSync(file, 'utf8');
      expect(content, rel).not.toMatch(/#CDE0D4|#6BC48E|#3A403E|#383E3C|#4A524F|#323836|#2E2B26|#D9D5CE/);
      expect(content, rel).not.toMatch(/text-\[10px\]|text-\[10\.5px\]|text-\[11px\]/);
      expect(content, rel).not.toMatch(/variant="sage"|variant="mist"|variant="outline-sage"/);
      expect(content, rel).not.toMatch(/rounded-(xl|2xl|3xl)/);
      expect(content, rel).not.toContain('shape="pill"');
      expect(content, rel).not.toContain('DMOS //');
      expect(content, rel).not.toContain('TECH NOTE');
    }

    // Homepage follows pascal-audio.com's exact 6-section structure and sequence:
    // 1. Hero Slider -> 2. Text+Media Intro (White) -> 3. Solutions Segments (Dark) ->
    // 4. Company + 4 Featured Blocks (Dark) -> 5. Explore Our Products 4-Col (Grey) -> 6. Proof Text+Media (Dark)
    expect(homeSource).not.toContain('emptyCatalogNote');
    expect(homeSource).toContain('fallbackShowcase');
    expect(homeSource).toContain('featuredBlocks');
    expect(homeSource).toContain('dmo-editorial-scrim');
    expect(homeSource).toContain('footerTopSpacing={false}');
    expect(homeSource).toContain('<PageSection');
    expect(homeSource).toContain('<SolutionCard');
    expect(homeSource).toContain('variant="editorial"');
    expect(homeSource).toContain('auto-cols-[78%]');
    expect(homeSource).toContain('snap-x snap-mandatory');
    expect(homeSource).toContain('variant="link"');
    expect(homeSource).toContain('variant="outline-dark"');
    expect(homeSource).toContain('lg:grid-cols-4');
    expect(homeSource).toContain('<AmpModule3D');
    expect(homeSource).toContain('aspect-[16/10] w-full object-cover object-center lg:aspect-[5/4]');
    expect(homeSource).toContain('grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4');
    expect(homeSource).not.toContain('quoteCite');
    expect(homeSource).not.toContain('Regional Pro-Audio Manufacturer');
    expect(homeSource).not.toContain('border-t-2 border-t-[var(--brand-accent)]');
    expect(homeSource).not.toContain('Repeatable Batch QA');
    expect(homeSource).not.toContain('catalog taxonomy');
    expect(homeSource).not.toContain('articleType.replaceAll');
    // Verify strict top-to-bottom 6-section ordering matching pascal-audio.com
    const idxHero = homeSource.indexOf('data-hero-carousel="true"');
    const idxIntro = homeSource.indexOf('id="home-intro-heading"');
    const idxSegments = homeSource.indexOf('id="home-segments-heading"');
    const idxCompany = homeSource.indexOf('id="home-company-heading"');
    const idxProducts = homeSource.indexOf('id="home-products-heading"');
    const idxProof = homeSource.indexOf('id="home-proof-heading"');
    expect(idxHero).toBeGreaterThan(-1);
    expect(idxHero).toBeLessThan(idxIntro);
    expect(idxIntro).toBeLessThan(idxSegments);
    expect(idxSegments).toBeLessThan(idxCompany);
    expect(idxCompany).toBeLessThan(idxProducts);
    expect(idxProducts).toBeLessThan(idxProof);
    // Hardware-first slide 1
    expect(homeSource.indexOf("id: 'class-d-modules'")).toBeLessThan(homeSource.indexOf("id: 'global-reach'"));

    // Sub-pages share the exact same reusable primitives with zero inline toolbar scripts.
    const catalogView = fs.readFileSync(path.join(ROOT_DIR, 'src/components/public/views/CatalogView.astro'), 'utf8');
    expect(catalogView).toContain('<PageSection');
    expect(catalogView).toContain('<aside');
    expect(catalogView).toContain('lg:col-span-3');
    expect(catalogView).toContain('lg:col-span-9');
    expect(catalogView).toContain('data-search-toolbar-form="true"');
    expect(catalogView).toContain('data-auto-submit-select="true"');
    expect(catalogView).toContain('headerTone="obsidian"');
    expect(catalogView).toContain('layout="list"');
    expect(catalogView).not.toContain('dmo-filter-console');
    expect(catalogView).toContain('<PublicStateCard');
    expect(catalogView).toContain('<ClosingCtaSection');
    expect(catalogView).toContain('footerTopSpacing={false}');
    expect(catalogView).not.toContain('<script');

    const solutionsView = fs.readFileSync(path.join(ROOT_DIR, 'src/components/public/views/SolutionsIndexView.astro'), 'utf8');
    expect(solutionsView).toContain('<PageSection');
    expect(solutionsView).toContain('<SolutionCard');
    expect(solutionsView).toContain('variant="editorial"');
    expect(solutionsView).toContain('<PartnershipStepper');
    expect(solutionsView).toContain('<ClosingCtaSection');
    expect(solutionsView).toContain('footerTopSpacing={false}');

    const productDetailView = fs.readFileSync(path.join(ROOT_DIR, 'src/components/public/views/ProductDetailView.astro'), 'utf8');
    expect(productDetailView).toContain('<TechnicalDocumentsTable');
    expect(productDetailView).toContain('formatApplicationTag(');
    expect(productDetailView).toContain('<ClosingCtaSection');

    const downloadsView = fs.readFileSync(path.join(ROOT_DIR, 'src/components/public/views/DownloadsView.astro'), 'utf8');
    expect(downloadsView).toContain('<FilterChipRail');
    expect(downloadsView).toContain('<SearchToolbar');
    expect(downloadsView).toContain('<TechnicalDocumentsTable');
    expect(downloadsView).toContain('<ClosingCtaSection');

    const partnershipStepper = fs.readFileSync(path.join(ROOT_DIR, 'src/components/public/PartnershipStepper.astro'), 'utf8');
    expect(partnershipStepper).toContain("'standard-oem': 'OEM'");
    expect(partnershipStepper).not.toContain("'standard-oem': 'ODM'");
    expect(partnershipStepper).toContain('Joint Co-Development (JDM)');

    const publicLayout = fs.readFileSync(path.join(ROOT_DIR, 'src/layouts/PublicLayout.astro'), 'utf8');
    expect(publicLayout).toContain('footerTopSpacing = true');
    expect(publicLayout).toContain('data-public-theme="monochrome-blue"');
    // Desktop navbar places Products before Partnering to match mobile & visitor intent.
    expect(publicLayout.indexOf('data-mega-menu="products"')).toBeLessThan(
      publicLayout.indexOf('data-mega-menu="partnering"'),
    );

    // Admin CMS intentionally remains untouched on Soft Green (:root), without the public theme override.
    const adminLayout = fs.readFileSync(path.join(ROOT_DIR, 'src/layouts/AdminLayout.astro'), 'utf8');
    expect(adminLayout).not.toContain('data-public-theme=');

    const globalCss = fs.readFileSync(path.join(ROOT_DIR, 'src/styles/global.css'), 'utf8');
    const placeholderMatch = globalCss.match(/\.dmo-media-placeholder\s*\{[^}]*\}/);
    expect(placeholderMatch?.[0]).not.toContain('background-size: 24px 24px');
    expect(globalCss).toContain("html[data-public-theme='monochrome-blue']");
    expect(globalCss).toContain('--brand-accent: #0071E3;');
    expect(globalCss).toContain('--brand-accent-hover: #0066CC;');
    expect(globalCss).toContain('--brand-accent-soft: #F5F5F7;');
    expect(globalCss).toContain('--brand-accent-on-dark: #2997FF;');
    expect(globalCss).toContain('--brand-eucalyptus: #5C5C60;');
    expect(globalCss).toContain('--primary-foreground: #FFFFFF;');
    expect(globalCss).toContain('--surface-charcoal: #121213;');
    expect(globalCss).toContain('--surface-stone: #F5F5F7;');
    expect(globalCss).toContain('--radius: 1.25rem;');
    expect(globalCss).toContain('--radius-sm: 0.75rem;');
    expect(globalCss).toContain('--radius-md: 1rem;');
    expect(globalCss).toContain('--radius-lg: 1.75rem;');
    expect(globalCss).toContain("html[data-public-theme='monochrome-blue'] .dmo-btn");
    expect(globalCss).not.toContain('.dmo-page-hero::before');
    expect(globalCss).not.toContain('rgb(163 217 177');
    expect(globalCss).not.toContain('rgb(74 99 83');
    expect(globalCss).not.toContain('rgb(37 99 235');
    expect(globalCss).not.toContain('#1D4ED8');
    expect(globalCss).not.toContain('#60A5FA');
    expect(globalCss).not.toContain('#242C28');
    expect(globalCss).not.toContain('#E5B97C');
    expect(globalCss).not.toContain('#984B1D');
    expect(globalCss).toContain('.dmo-panel');
    expect(globalCss).toContain('.dmo-card-interactive');
    expect(globalCss).toContain('.dmo-editorial-tile');
    expect(globalCss).toMatch(/@utility dmo-display-1\s*\{[^}]*font-weight:\s*700/);
    expect(globalCss).toMatch(/@utility dmo-page-title\s*\{[^}]*font-weight:\s*700/);
    expect(globalCss).toMatch(/@utility dmo-display-2\s*\{[^}]*font-weight:\s*700/);
    expect(globalCss).toMatch(/@utility dmo-eyebrow\s*\{[^}]*font-weight:\s*500/);
    // Keep laptop-calibrated display caps (prevent regression back to oversized 72px/50px/46px caps).
    expect(globalCss).toContain('clamp(2.125rem, 1.35rem + 2.2vw, 3.625rem)');
    expect(globalCss).toContain('clamp(1.625rem, 1.15rem + 1.35vw, 2.5rem)');
    expect(globalCss).toContain('clamp(1.45rem, 1.1rem + 1vw, 2.125rem)');
    expect(globalCss).toContain('clamp(0.9375rem, 0.89rem + 0.14vw, 1.0625rem)');

    // Verify WCAG accessibility ratios for the Architectural Monochrome + Apple Action Blue system.
    expect(calculateContrastRatio('#FFFFFF', '#0071E3')).toBeGreaterThanOrEqual(4.5);
    expect(calculateContrastRatio('#FFFFFF', '#0066CC')).toBeGreaterThanOrEqual(5.5);
    expect(calculateContrastRatio('#0066CC', '#FFFFFF')).toBeGreaterThanOrEqual(5.5);
    expect(calculateContrastRatio('#0066CC', '#F5F5F7')).toBeGreaterThanOrEqual(5.0);
    expect(calculateContrastRatio('#2997FF', '#121213')).toBeGreaterThanOrEqual(6.0);
    expect(calculateContrastRatio('#1D1D1F', '#FFFFFF')).toBeGreaterThanOrEqual(16.0);
    expect(calculateContrastRatio('#5C5C60', '#F5F5F7')).toBeGreaterThanOrEqual(6.0);

    const sectionHeader = fs.readFileSync(path.join(ROOT_DIR, 'src/components/public/SectionHeader.astro'), 'utf8');
    expect(sectionHeader).toContain('text-[var(--brand-eucalyptus)]');
    expect(sectionHeader).toContain('mt-2.5');

    const navScript = fs.readFileSync(path.join(ROOT_DIR, 'src/scripts/public-nav.ts'), 'utf8');
    expect(navScript).toContain("addEventListener('animationend'");
    expect(navScript).toContain('IntersectionObserver');
    expect(navScript).toContain('initSearchToolbars');
    expect(navScript).toContain('initAmp3DLoaders');
    expect(navScript).not.toContain('setInterval');
    // Hero carousel loops continuously and never pauses on hover or focus — only explicit stop / offscreen.
    expect(navScript).not.toContain("addEventListener('mouseenter'");
    expect(navScript).not.toContain("addEventListener('mouseleave'");
    expect(navScript).not.toContain("addEventListener('focusin'");
  });

  it('renders reusable public primitives (PageSection, PublicStateCard, FilterChipRail, SearchToolbar, TechnicalDocumentsTable, PartnershipStepper, ClosingCtaSection)', async () => {
    const container = await AstroContainer.create();

    const sectionHtml = await container.renderToString(PageSection, {
      props: { surface: 'stone', spacing: 'default', borderTop: true },
      slots: { default: '<p>Section Body</p>' },
    });
    expect(sectionHtml).toContain('bg-[var(--surface-stone)]');
    expect(sectionHtml).toContain('dmo-container');
    expect(sectionHtml).toContain('Section Body');

    const stateHtml = await container.renderToString(PublicStateCard, {
      props: {
        variant: 'not-found',
        badge: 'HTTP 404',
        headingLevel: 'h1',
        title: 'Product not found',
        message: 'Could not locate model.',
        actionHref: '/products',
        actionLabel: 'All Products',
      },
    });
    expect(stateHtml).toContain('<h1');
    expect(stateHtml).toContain('HTTP 404');
    expect(stateHtml).toContain('All Products');

    const railHtml = await container.renderToString(FilterChipRail, {
      props: { ariaLabel: 'Category filter' },
      slots: { default: '<a href="/products">All</a>' },
    });
    expect(railHtml).toContain('dmo-no-scrollbar');
    expect(railHtml).toContain('aria-label="Category filter"');

    const toolbarHtml = await container.renderToString(SearchToolbar, {
      props: {
        action: '/products',
        inputId: 'cat-q',
        inputLabel: 'Search model',
        placeholder: 'Search model or SKU…',
        submitLabel: 'Apply',
        drawerFilterCount: 1,
      },
      slots: { filters: '<select name="app"><option value="">All</option></select>' },
    });
    expect(toolbarHtml).toContain('data-search-toolbar-form="true"');
    expect(toolbarHtml).toContain('data-toolbar-filter-toggle="true"');
    expect(toolbarHtml).toContain('bg-[var(--surface-charcoal)]');

    const docsHtml = await container.renderToString(TechnicalDocumentsTable, {
      props: {
        locale: 'id',
        showProductLink: true,
        showDownloadCount: true,
        documents: [
          {
            id: 'doc-1',
            title: 'DMO-X2500 Panduan',
            docCategory: 'user_manual',
            versionLabel: '1.2',
            originalFilename: 'dmo-x2500-manual.pdf',
            fileSizeBytes: 204800,
            sha256Hash: 'abcdef1234567890abcdef',
            downloadCount: 12,
            productSku: 'DMO-X2500-DSP',
            productHref: '/products/x-pro-series/dmo-x2500-dsp',
          },
        ],
      },
    });
    expect(docsHtml).toContain('Panduan Pengguna');
    expect(docsHtml).toContain('/id/products/x-pro-series/dmo-x2500-dsp');
    expect(docsHtml).toContain('/api/downloads/doc-1');
    expect(docsHtml).not.toContain('text-[11px]');

    const stepperHtml = await container.renderToString(PartnershipStepper, {
      props: {
        locale: 'en',
        showHighlights: true,
        items: [
          { slug: 'how-we-partner', title: 'How We Partner', subtitle: 'Full JDM engineering.', highlights: ['EMC lab validation'] },
          { slug: 'standard-oem', title: 'Standard OEM', subtitle: 'Ready modules.', highlights: ['CAD ready'] },
          { slug: 'custom-solutions', title: 'Custom Solutions', subtitle: 'Adapted cores.', highlights: ['Custom I/O'] },
        ],
      },
    });
    expect(stepperHtml).toContain('Joint Co-Development (JDM)');
    expect(stepperHtml).toContain('Best for: fast product launch');
    expect(stepperHtml).toContain('EMC lab validation');
    expect(stepperHtml.indexOf('Standard OEM')).toBeLessThan(stepperHtml.indexOf('Custom Solutions'));
    expect(stepperHtml.indexOf('Custom Solutions')).toBeLessThan(stepperHtml.indexOf('Joint Co-Development (JDM)'));

    const ctaHtml = await container.renderToString(ClosingCtaSection, {
      props: { locale: 'en' },
    });
    expect(ctaHtml).toContain('bg-[var(--surface-stone)]');
    expect(ctaHtml).toContain('/contact?type=oem_custom_project');

    const editorialSolHtml = await container.renderToString(SolutionCard, {
      props: {
        variant: 'editorial',
        slug: 'commercial-audio',
        kind: 'application',
        title: 'Commercial Audio',
        subtitle: 'Multi-zone networked amplification.',
        heroMediaId: null,
        highlights: ['70V/100V mixed mode'],
        locale: 'en',
      },
    });
    expect(editorialSolHtml).toContain('aspect-[4/5]');
    expect(editorialSolHtml).toContain('dmo-editorial-scrim');
    expect(editorialSolHtml).toContain('70V/100V mixed mode');
    expect(editorialSolHtml).toContain('href="/solutions/commercial-audio"');
    expect(editorialSolHtml).toContain('after:absolute after:inset-0 after:z-10');
    // Single full-card overlay wrapper ensures stretched link covers the entire card including the bottom Explore pill.
    expect((editorialSolHtml.match(/relative z-10/g) ?? []).length).toBe(1);

    const featuredArtHtml = await container.renderToString(ArticleCard, {
      props: {
        variant: 'featured',
        slug: 'pfc-thermal',
        articleType: 'engineering_insight',
        title: 'Thermal Margin in Active Cabinets',
        excerpt: 'Practical thermal guidelines.',
        readingMinutes: 5,
        coverMediaId: null,
        locale: 'en',
      },
    });
    expect(featuredArtHtml).toContain('dmo-card-interactive');
    expect(featuredArtHtml).toContain('lg:col-span-7');

    const amp3dHtml = await container.renderToString(AmpModule3D, {
      props: { locale: 'en' },
    });
    expect(amp3dHtml).toContain('data-amp3d-viewer="true"');
    expect(amp3dHtml).toContain('data-amp3d-stage="true"');
    expect(amp3dHtml).toContain('data-amp3d-explode="true"');
    expect(amp3dHtml).toContain('Exploded View');
    expect(amp3dHtml).toContain('/images/about-engineering.webp');
    expect(amp3dHtml).toContain('aspect-[4/3]');
  });

  it('renders clean SVG fallback emblems with zero wireframe labels when card media is missing', async () => {
    const container = await AstroContainer.create();

    const solHtml = await container.renderToString(SolutionCard, {
      props: {
        slug: 'residential-audio',
        kind: 'application',
        title: 'Residential Audio',
        subtitle: 'Low-noise amplification for architectural spaces.',
        heroMediaId: null,
        locale: 'en',
      },
    });
    expect(solHtml).not.toContain('DMOS //');
    expect(solHtml).not.toMatch(/>\s*APP\s*</);
    expect(solHtml).toContain('Application');
    expect(solHtml).toContain('<svg');

    const prodHtml = await container.renderToString(ProductCard, {
      props: {
        product: {
          id: 'prod-test-1',
          slug: 'dmo-x2500-dsp',
          skuCode: 'DMO-X2500-DSP',
          name: 'Dual-Channel OEM Module',
          shortTagline: 'Compact Class-D OEM module.',
          categorySlug: 'x-pro-series',
          categoryName: 'X-Pro Series',
          heroMediaId: null,
          heroWidth: null,
          heroHeight: null,
          highlights: [],
        },
        locale: 'en',
      },
    });
    // SKU appears only once in the metadata row, never duplicated inside the media placeholder.
    expect((prodHtml.match(/DMO-X2500-DSP/g) ?? []).length).toBe(1);
    expect(prodHtml).toContain('<svg');

    const prodListHtml = await container.renderToString(ProductCard, {
      props: {
        product: {
          id: 'prod-test-2',
          slug: 'dmo-r4800-dante',
          skuCode: 'DMO-R4800-DANTE',
          name: '1U 4-Channel Dante Rack Amplifier',
          shortTagline: 'Redundant Dante & 70V/100V rack amp.',
          categorySlug: 'rack-amplifiers',
          categoryName: 'Rack Amplifiers',
          heroMediaId: null,
          heroWidth: null,
          heroHeight: null,
          applicationTags: ['commercial', 'live'],
          isFeatured: true,
          datasheetId: '60000000-0000-4000-8000-000000000002',
          documentCount: 2,
          highlights: [
            { key: 'power', label: 'Output Power', value: '4 × 1200', unit: 'W' },
            { key: 'dsp', label: 'DSP', value: '96', unit: 'kHz' },
            { key: 'psu', label: 'Mains Input', value: '85–265', unit: 'VAC' },
            { key: 'form', label: 'Form Factor', value: '1U', unit: '' },
          ],
          matrixSpecs: [],
        },
        locale: 'en',
        layout: 'list',
      },
    });
    expect(prodListHtml).toContain('DMO-R4800-DANTE');
    expect(prodListHtml).toContain('Commercial Audio');
    expect(prodListHtml).toContain('4 × 1200 W');
    expect(prodListHtml).toContain('/api/downloads/60000000-0000-4000-8000-000000000002');
    expect(prodListHtml).toContain('Request Quote');

    const artHtml = await container.renderToString(ArticleCard, {
      props: {
        slug: 'thermal-headroom',
        articleType: 'engineering_note',
        title: 'Thermal Headroom in Class-D Modules',
        excerpt: 'Practical thermal budgeting for OEM cabinets.',
        readingMinutes: 6,
        coverMediaId: null,
        publishedAt: new Date('2026-01-15T00:00:00Z'),
        locale: 'en',
      },
    });
    expect(artHtml).not.toContain('TECH NOTE');
    expect(artHtml).not.toContain('text-[11px]');
    expect(artHtml).toContain('6 min read');
    expect(artHtml).toContain('<svg');

    const artIdHtml = await container.renderToString(ArticleCard, {
      props: {
        slug: 'thermal-headroom',
        articleType: 'engineering_insight',
        title: 'Desain Termal Modul OEM',
        excerpt: 'Panduan margin termal untuk kabinet aktif.',
        readingMinutes: 6,
        coverMediaId: null,
        publishedAt: new Date('2026-01-15T00:00:00Z'),
        locale: 'id',
      },
    });
    expect(artIdHtml).toContain('Catatan Rekayasa');
    expect(artIdHtml).not.toContain('engineering insight');
  });
});
