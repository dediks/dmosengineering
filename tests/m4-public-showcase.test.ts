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
  formatMediaRole,
  formatSolutionKind,
  formatTelHref,
  formatWhatsAppHref,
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
import {
  getApplicationFallbackMetadata,
  getApplicationShowcase,
  getSoftwareShowcase,
  resolveCategoryHeroImage,
  resolveSafeMediaPath,
  resolveSolutionHeroImage,
  sortApplicationsByOrder,
} from '../src/lib/public/page-heroes.ts';
import {
  getPartneringFallbackMetadata,
  getPartneringShowcase,
} from '../src/lib/public/partnering-showcase.ts';
import { parseSafeCatalogUrl } from '../src/scripts/catalog-live.ts';
import {
  computeAsymmetricChannelShares,
  computePwmDutyCycle,
  evaluateAudioWave,
} from '../src/scripts/hero-amp-motion.ts';
import { calculateContrastRatio } from '../src/lib/theme/tokens.ts';
import SolutionCard from '../src/components/public/SolutionCard.astro';
import ProductCard from '../src/components/public/ProductCard.astro';
import AmpModule3D from '../src/components/public/AmpModule3D.astro';
import HeroAmpMotion from '../src/components/public/HeroAmpMotion.astro';
import ArticleCard from '../src/components/public/ArticleCard.astro';
import PageSection from '../src/components/public/PageSection.astro';
import PublicStateCard from '../src/components/public/PublicStateCard.astro';
import FilterChipRail from '../src/components/public/FilterChipRail.astro';
import SearchToolbar from '../src/components/public/SearchToolbar.astro';
import TechnicalDocumentsTable from '../src/components/public/TechnicalDocumentsTable.astro';
import PartnershipStepper from '../src/components/public/PartnershipStepper.astro';
import ClosingCtaSection from '../src/components/public/ClosingCtaSection.astro';
import SoftwareShowcaseView from '../src/components/public/views/SoftwareShowcaseView.astro';
import SolutionDetailView from '../src/components/public/views/SolutionDetailView.astro';
import ProductDetailView from '../src/components/public/views/ProductDetailView.astro';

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
    expect(formatMediaRole('primary', 'en')).toBe('Primary View');
    expect(formatMediaRole('primary', 'id')).toBe('Tampilan Utama');
    expect(formatMediaRole('dimension_diagram', 'en')).toBe('Dimension Diagram');
    expect(formatMediaRole('dimension_diagram', 'id')).toBe('Diagram Dimensi');
    expect(formatMediaRole('block_diagram', 'id')).toBe('Diagram Blok');
    expect(formatApplicationTag('residential', 'en')).toBe('Residential Audio');
    expect(formatApplicationTag('residential', 'id')).toBe('Audio Residensial');
    expect(formatApplicationTag('live', 'id')).toBe('Pertunjukan Langsung');
    expect(formatSolutionKind('partnership_model', 'en')).toBe('Partnership Model');
    expect(formatSolutionKind('partnership_model', 'id')).toBe('Model Kemitraan');
    expect(formatSolutionKind('application', 'id')).toBe('Aplikasi Industri');
    expect(formatTelHref('+62 857-0200-2636')).toBe('tel:+6285702002636');
    expect(formatWhatsAppHref('+62 812-2967-2600')).toBe('https://wa.me/6281229672600');
    expect(formatTelHref('javascript:alert(1)')).toBeNull();
    expect(formatWhatsAppHref('123')).toBeNull();

    // Catalog live-filter URL allow-list strictly accepts same-origin catalog routes only.
    const origin = 'https://dmosengineering.com';
    expect(parseSafeCatalogUrl('/products', origin)?.pathname).toBe('/products');
    expect(parseSafeCatalogUrl('/products/amplifier-modules?app=live&sort=sku', origin)?.search).toBe(
      '?app=live&sort=sku',
    );
    expect(parseSafeCatalogUrl('/id/products/x-pro-series?view=list', origin)?.pathname).toBe(
      '/id/products/x-pro-series',
    );
    // Rejects product detail routes (2 segments), external origins, non-http schemes, and non-catalog routes.
    expect(parseSafeCatalogUrl('/products/x-pro-series/dmo-x2500-dsp', origin)).toBeNull();
    expect(parseSafeCatalogUrl('https://evil.example/products', origin)).toBeNull();
    expect(parseSafeCatalogUrl('javascript:alert(1)', origin)).toBeNull();
    expect(parseSafeCatalogUrl('/admin/products', origin)).toBeNull();
    expect(parseSafeCatalogUrl('/api/downloads/123', origin)).toBeNull();
    expect(parseSafeCatalogUrl('/', origin)).toBeNull();

    // Per-category & per-application hero media resolver + strict path allow-list
    expect(resolveSafeMediaPath('/images/hero-software.webp')).toBe('/images/hero-software.webp');
    expect(resolveSafeMediaPath('/api/media/99999999-0000-4000-8000-000000000001')).toBe(
      '/api/media/99999999-0000-4000-8000-000000000001',
    );
    expect(resolveSafeMediaPath('https://evil.example/a.webp')).toBeNull();
    expect(resolveSafeMediaPath('javascript:alert(1)')).toBeNull();
    expect(resolveSafeMediaPath('/images/../secret.webp')).toBeNull();

    // Distinct default heroes exist on disk for every category & application
    const catHeroMap = [
      resolveCategoryHeroImage(null, null),
      resolveCategoryHeroImage('amplifier-modules', null),
      resolveCategoryHeroImage('rack-amplifiers', null),
      resolveCategoryHeroImage('controllers', null),
      resolveCategoryHeroImage('software', null),
    ];
    expect(new Set(catHeroMap).size).toBe(5);
    for (const heroPath of catHeroMap) {
      expect(fs.existsSync(path.join(ROOT_DIR, 'public', heroPath)), heroPath).toBe(true);
    }

    const customUuid = '99999999-1111-4222-8333-444444444444';
    expect(resolveCategoryHeroImage('controllers', customUuid)).toBe(`/api/media/${customUuid}`);
    expect(resolveSolutionHeroImage('residential-audio', customUuid)).toBe(`/api/media/${customUuid}`);

    const appHeroMap = [
      resolveSolutionHeroImage('residential-audio', null),
      resolveSolutionHeroImage('commercial-audio', null),
      resolveSolutionHeroImage('live-performance', null),
    ];
    expect(appHeroMap).toEqual([
      '/images/solution-residential-audio.webp',
      '/images/solution-commercial-audio.webp',
      '/images/solution-live-performance.webp',
    ]);
    for (const heroPath of appHeroMap) {
      expect(heroPath).not.toBeNull();
      expect(fs.existsSync(path.join(ROOT_DIR, 'public', heroPath!)), heroPath!).toBe(true);
    }

    // Canonical Pascal-aligned ordering: Residential -> Commercial -> Live Performance
    expect(
      sortApplicationsByOrder([
        { slug: 'live-performance' },
        { slug: 'residential-audio' },
        { slug: 'commercial-audio' },
      ]).map((a) => a.slug),
    ).toEqual(['residential-audio', 'commercial-audio', 'live-performance']);

    // Application 4-block Pascal showcases (Hero + Highlight Card -> 1-Sentence Intro -> 4 Spaces -> 4 Highlighted Products)
    for (const appSlug of ['residential-audio', 'commercial-audio', 'live-performance'] as const) {
      for (const loc of ['en', 'id'] as const) {
        const cfg = getApplicationShowcase(appSlug, loc);
        expect(cfg, `${appSlug}:${loc}`).not.toBeNull();
        expect(cfg!.highlight.title.length).toBeGreaterThan(5);
        expect(cfg!.highlight.description.length).toBeGreaterThan(10);
        expect(cfg!.highlight.href.startsWith('/products/')).toBe(true);
        expect(cfg!.introHeading.length).toBeGreaterThan(5);
        expect(cfg!.introLead.length).toBeGreaterThan(20);
        expect(cfg!.spaces.length).toBe(4);
        expect(cfg!.highlightedProducts.length).toBe(4);
        for (const prod of cfg!.highlightedProducts) {
          expect(prod.specLine).toContain('•');
          expect(prod.href.startsWith('/products/')).toBe(true);
        }
        // Every referenced showcase image must be allow-listed and exist under public/
        const assetPaths = [
          cfg!.highlight.image,
          ...cfg!.highlightedProducts.map((p) => p.image),
        ];
        for (const imgPath of assetPaths) {
          expect(resolveSafeMediaPath(imgPath), imgPath).toBe(imgPath);
          expect(fs.existsSync(path.join(ROOT_DIR, 'public', imgPath)), imgPath).toBe(true);
        }
        expect(getApplicationFallbackMetadata(appSlug, loc)?.slug).toBe(appSlug);
      }
    }
    expect(getSoftwareShowcase('en').benefits.length).toBe(5);
    expect(getSoftwareShowcase('en').suites.length).toBe(3);
    expect(getSoftwareShowcase('id').suites.length).toBe(3);

    // Partnering 4-page showcase configs & distinct studio hero images exist in EN + ID
    const partneringSlugs = ['custom-solutions', 'standard-oem', 'how-we-partner', 'pricing'] as const;
    const partneringHeroes = partneringSlugs.map((s) => resolveSolutionHeroImage(s, null));
    expect(new Set(partneringHeroes).size).toBe(4);
    for (const heroPath of partneringHeroes) {
      expect(heroPath).not.toBeNull();
      expect(fs.existsSync(path.join(ROOT_DIR, 'public', heroPath!)), heroPath!).toBe(true);
    }
    for (const pSlug of partneringSlugs) {
      expect(getPartneringShowcase(pSlug, 'en')).not.toBeNull();
      expect(getPartneringShowcase(pSlug, 'id')).not.toBeNull();
      expect(getPartneringFallbackMetadata(pSlug, 'en')?.slug).toBe(pSlug);
      expect(getPartneringFallbackMetadata(pSlug, 'id')?.slug).toBe(pSlug);
    }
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
    expect(byParent.activeCategory?.coverMediaId).toBeTruthy();
    expect(byParent.products.length).toBeGreaterThanOrEqual(2);
    expect(byParent.applicationCounts.all).toBe(byParent.products.length);
    expect(byParent.channelCounts.some((c) => c.value === '2' && c.count >= 2)).toBe(true);
    expect(byParent.matrixColumns.length).toBeGreaterThan(0);

    // Technical channel facet filtering + injection-safe validation
    const byTwoCh = await getCatalogProducts(db, 'en', { ch: '2' });
    expect(byTwoCh.products.length).toBeGreaterThanOrEqual(2);
    expect(byTwoCh.products.every((p) => p.highlights.some((h) => h.key === 'channels' && h.value === '2'))).toBe(true);

    const byInvalidCh = await getCatalogProducts(db, 'en', { ch: "2' OR 1=1--" });
    expect(byInvalidCh.products.length).toBe(all.products.length);

    const byUnknown = await getCatalogProducts(db, 'en', { categorySlug: 'does-not-exist' });
    expect(byUnknown.activeCategory).toBeNull();
    expect(byUnknown.products).toEqual([]);
  });

  it('returns grouped product details, documents, solutions, articles, policy pages, and sitemap entries', async () => {
    const prod = await getPublicProductDetail(db, 'x-pro-series', 'dmo-x2500-dsp', 'id');
    expect(prod).not.toBeNull();
    expect(prod?.specGroups.length).toBeGreaterThan(0);
    expect(prod?.documents.length).toBeGreaterThan(0);
    expect(prod?.relatedProducts.length).toBeGreaterThan(0);
    expect(prod?.relatedProducts.length).toBeLessThanOrEqual(3);
    expect(prod?.relatedProducts.some((p) => p.slug === 'dmo-x2500-dsp')).toBe(false);
    expect(prod?.relatedProducts[0]?.skuCode).toBe('DMO-X1200-PFC');
    expect(prod?.relatedSolutions.length).toBeGreaterThan(0);
    expect(prod?.relatedSolutions.every((s) => s.kind === 'application' || s.kind === 'partnership_model')).toBe(true);

    const sol = await getPublicSolutionBySlug(db, 'custom-solutions', 'en');
    expect(sol?.solutionKind).toBe('partnership_model');

    const pricingSol = await getPublicSolutionBySlug(db, 'pricing', 'id');
    expect(pricingSol?.solutionKind).toBe('partnership_model');
    expect(pricingSol?.title).toContain('Harga');

    // Every promoted category + application filter pair on By-Application pages resolves matching hardware
    const resRacks = await getCatalogProducts(db, 'en', { categorySlug: 'rack-amplifiers', app: 'residential' });
    expect(resRacks.products.some((p) => p.skuCode === 'DMO-R4800-DANTE')).toBe(true);
    const liveControllers = await getCatalogProducts(db, 'en', { categorySlug: 'controllers', app: 'live' });
    expect(liveControllers.products.some((p) => p.skuCode === 'DMO-C88-DSP')).toBe(true);
    const resSol = await getPublicSolutionBySlug(db, 'residential-audio', 'en');
    expect(resSol?.title).toBe('Residential Audio');
    expect(resSol?.recommendedProducts.map((p) => p.skuCode)).toEqual([
      'DMO-M800-SUB',
      'DMO-C88-DSP',
      'DMO-R4800-DANTE',
    ]);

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
      path.join(ROOT_DIR, 'src/scripts/catalog-live.ts'),
      path.join(ROOT_DIR, 'src/scripts/amp-3d-viewer.ts'),
      path.join(ROOT_DIR, 'src/scripts/hero-amp-motion.ts'),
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
    expect(homeSource).toContain('dmo-hero-eyebrow');
    expect(homeSource).toContain('dmo-hero-dot hidden');
    expect(homeSource).toContain('dmo-hero-title');
    expect(homeSource).toContain('dmo-hero-actions mt-7 flex flex-row flex-wrap items-center');
    expect(homeSource).not.toContain('data-hero-reveal="4" class="mt-5 flex flex-col');
    expect(homeSource).toContain('inline-block border-b border-[var(--border)] pb-1.5 text-sm font-normal text-[var(--foreground)] sm:text-base');
    expect(homeSource).toContain('inline-block border-b border-white/20 pb-1.5 text-sm font-normal text-white/90 sm:text-base');
    expect(homeSource).toContain('min-h-svh sm:min-h-[42rem]');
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
    for (const featuredImg of [
      '/images/featured-about-us.webp',
      '/images/featured-how-we-partner.webp',
      '/images/featured-custom-solutions.webp',
      '/images/featured-contact-us.webp',
    ]) {
      expect(homeSource).toContain(featuredImg);
      expect(fs.existsSync(path.join(ROOT_DIR, 'public', featuredImg)), featuredImg).toBe(true);
    }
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
    expect(homeSource).toContain('<HeroAmpMotion');
    expect(homeSource).toContain("motionBackground: 'rack-dante'");
    expect(homeSource).toContain("scrimTone: 'motion'");
    expect(homeSource).toContain('aspect-[16/10] w-full object-cover object-center lg:aspect-[5/4]');
    expect(homeSource).toContain('auto-cols-[82%]');
    expect(homeSource).toContain('sm:grid-cols-2 sm:gap-5');
    expect(homeSource).toContain('data-product-rail="true"');
    expect(homeSource).toContain('data-product-rail-dot=');
    expect(homeSource).toContain('dmo-product-showcase-card');
    expect(homeSource).not.toContain('dmo-product-stage-scrim');
    expect(homeSource).toContain('dmo-product-media');
    expect(homeSource).toContain('dmo-product-card-arrow');
    expect(homeSource).toContain('data-media-focus={card.mediaFocus}');
    expect(homeSource).toContain("prodCatalogLabel: 'Product Catalog'");
    expect((homeSource.match(/\{t\.prodCatalogLabel\}/g) ?? []).length).toBe(1);
    expect(homeSource).toContain('col-start-2 row-start-3 mt-4 justify-self-end sm:row-start-1');
    expect(homeSource).not.toContain('Explore Product Catalog');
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
    expect(catalogView).toContain('surface="stone"');
    expect(catalogView).toContain('<aside');
    expect(catalogView).toContain('lg:col-span-3');
    expect(catalogView).toContain('lg:col-span-9');
    expect(catalogView).toContain('activeParentSlug');
    expect(catalogView).toContain('data-catalog-root="true"');
    expect(catalogView).toContain('data-catalog-controls="true"');
    expect(catalogView).toContain('data-catalog-progress="true"');
    // Top command bar search sits above the 12-column sidebar + product grid.
    expect(catalogView.indexOf('data-catalog-search-form="true"')).toBeLessThan(
      catalogView.indexOf('<aside'),
    );
    expect(catalogView).toContain('dmo-linear-scanner-bar');
    expect(catalogView).toContain("hasFacetQueryParams ? 'noindex, follow' : 'index, follow'");
    expect(catalogView).toContain('data-search-toolbar-form="true"');
    expect(catalogView).toContain('data-auto-submit-select="true"');
    expect(catalogView).toContain('aria-expanded="false"');
    expect(catalogView).not.toContain('data-catalog-mobile-cats');
    expect(catalogView).toContain('data-catalog-category-select="true"');
    expect(catalogView).toContain('data-catalog-floating-filter="true"');
    expect(catalogView).toContain(
      'hidden h-9 items-center rounded-full border border-[var(--border)] bg-[var(--surface-stone)] p-0.5 sm:inline-flex lg:h-10',
    );
    expect(catalogView).toContain('grid grid-cols-2 gap-1.5 lg:block');
    expect(catalogView).toContain('text-base text-[var(--foreground)]');
    expect(catalogView).toContain('data-toolbar-filter-drawer="true"');
    expect(catalogView).toContain('data-toolbar-filter-backdrop="true"');
    expect(catalogView).toContain('data-toolbar-filter-sheet="true"');
    expect(catalogView).toContain('data-catalog-drawer-progress="true"');
    expect(catalogView).toContain('data-catalog-mobile-drawer-footer="true"');
    expect(catalogView).toContain('data-toolbar-filter-close="true"');
    expect(catalogView).not.toContain('series-matrix-heading');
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
    expect(productDetailView).toContain('transparentAtTop={Boolean(product)}');
    expect(productDetailView).toContain('<PageHero');
    expect(productDetailView).toContain('data-product-studio-stage="true"');
    expect(productDetailView).toContain('data-product-quick-specs="true"');
    expect(productDetailView).toContain('data-product-subnav="true"');
    expect(productDetailView).toContain('data-product-spec-sheet="true"');
    expect(productDetailView).toContain('data-product-lightbox="true"');
    expect(productDetailView).toContain('formatMediaRole(');
    expect(productDetailView).toContain('<ProductCard');
    expect(productDetailView).toContain('<TechnicalDocumentsTable');
    expect(productDetailView).toContain('formatApplicationTag(');
    expect(productDetailView).toContain('<ClosingCtaSection');
    expect(productDetailView).not.toContain('<script');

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
    // Partnering mega menu + mobile drawer + footer expose all 4 core partnering pages including Pricing.
    expect(publicLayout).toContain('/solutions/custom-solutions');
    expect(publicLayout).toContain('/solutions/standard-oem');
    expect(publicLayout).toContain('/solutions/how-we-partner');
    expect(publicLayout).toContain('/solutions/pricing');
    // Mobile top navbar uses compact wordmark sizing and a borderless, background-free icon-only menu toggle.
    expect(publicLayout).toContain('dmo-site-header-bar');
    expect(publicLayout).toContain('dmo-nav-wordmark');
    expect(publicLayout).toContain('h-7 w-7 shrink-0 object-contain sm:h-9 sm:w-9');
    expect(publicLayout).toContain('h-10 w-10 shrink-0 cursor-pointer items-center justify-center bg-transparent');
    expect(publicLayout).not.toContain('nav-control-bg');
    expect(publicLayout).not.toContain('nav-control-border');
    expect(publicLayout).not.toContain('data-mobile-nav-label');
    // Enterprise footer separates Direct Contact from Policies and uses collapsible accordions on mobile (< 640px).
    expect(publicLayout).toContain('data-site-footer="true"');
    expect(publicLayout).toContain('data-footer-lang-top="true"');
    expect(publicLayout).toContain('data-footer-contact="true"');
    expect(publicLayout.indexOf('data-footer-lang-top="true"')).toBeLessThan(
      publicLayout.indexOf('data-footer-accordion="products"'),
    );
    expect(publicLayout).toContain('data-footer-accordion="products"');
    expect(publicLayout).toContain('data-footer-accordion="partnering"');
    expect(publicLayout).toContain('data-footer-accordion="policies"');
    expect(publicLayout).toContain('data-footer-accordion-trigger="true"');
    expect(publicLayout).toContain('data-footer-accordion-panel="true"');

    // Admin CMS intentionally remains untouched on Soft Green (:root), without the public theme override.
    const adminLayout = fs.readFileSync(path.join(ROOT_DIR, 'src/layouts/AdminLayout.astro'), 'utf8');
    expect(adminLayout).not.toContain('data-public-theme=');

    const globalCss = fs.readFileSync(path.join(ROOT_DIR, 'src/styles/global.css'), 'utf8');
    const placeholderMatch = globalCss.match(/\.dmo-media-placeholder\s*\{[^}]*\}/);
    expect(placeholderMatch?.[0]).not.toContain('background-size: 24px 24px');
    expect(globalCss).toContain("html[data-public-theme='monochrome-blue']");
    expect(globalCss).toContain('--brand-accent: #0071E3;');
    expect(globalCss).toContain('--brand-accent-hover: #0066CC;');
    expect(globalCss).toContain('--brand-accent-soft: #ECECEF;');
    expect(globalCss).toContain('--brand-accent-on-dark: #2997FF;');
    expect(globalCss).toContain('--brand-eucalyptus: #5C5C60;');
    expect(globalCss).toContain('--primary-foreground: #FFFFFF;');
    expect(globalCss).toContain('--surface-charcoal: #121213;');
    expect(globalCss).toContain('--surface-stone: #ECECEF;');
    expect(globalCss).toContain('--radius: 1.25rem;');
    expect(globalCss).toContain('--radius-sm: 0.75rem;');
    expect(globalCss).toContain('--radius-md: 1rem;');
    expect(globalCss).toContain('--radius-lg: 1.75rem;');
    expect(globalCss).toContain('--radius-lg: 0.875rem;');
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
    expect(globalCss).toContain('.dmo-site-header-bar');
    expect(globalCss).toContain('.dmo-nav-wordmark');
    expect(globalCss).toContain('.dmo-hero-title');
    expect(globalCss).toContain('.dmo-hero-eyebrow');
    expect(globalCss).toMatch(/\.dmo-hero-eyebrow\s*\{[^}]*text-transform:\s*none/);
    expect(globalCss).toMatch(/\.dmo-hero-eyebrow\s*\{[^}]*color:\s*var\(--on-dark-muted\)/);
    expect(globalCss).toMatch(/@media\s*\(max-width:\s*639px\)\s*\{\s*\.dmo-hero-eyebrow\s*\{[^}]*font-size:\s*0\.8125rem/);
    expect(globalCss).toContain('.dmo-company-heading');
    expect(globalCss).toContain('.dmo-hero-actions .dmo-btn');
    expect(globalCss).not.toContain('--leading-relaxed:');
    expect(globalCss).toContain('.dmo-product-showcase-card');
    expect(globalCss).toContain('.dmo-product-media');
    expect(globalCss).toContain('.dmo-product-card-arrow');
    expect(globalCss).toContain('.dmo-product-rail-pill');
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
    expect(calculateContrastRatio('#0066CC', '#ECECEF')).toBeGreaterThanOrEqual(4.5);
    expect(calculateContrastRatio('#2997FF', '#121213')).toBeGreaterThanOrEqual(6.0);
    expect(calculateContrastRatio('#1D1D1F', '#FFFFFF')).toBeGreaterThanOrEqual(16.0);
    expect(calculateContrastRatio('#5C5C60', '#ECECEF')).toBeGreaterThanOrEqual(5.5);

    const sectionHeader = fs.readFileSync(path.join(ROOT_DIR, 'src/components/public/SectionHeader.astro'), 'utf8');
    expect(sectionHeader).toContain('text-[var(--brand-eucalyptus)]');
    expect(sectionHeader).toContain('mt-2.5');

    const navScript = fs.readFileSync(path.join(ROOT_DIR, 'src/scripts/public-nav.ts'), 'utf8');
    expect(navScript).toContain("addEventListener('animationend'");
    expect(navScript).toContain("addEventListener(\n    'touchstart'");
    expect(navScript).toContain('IntersectionObserver');
    expect(navScript).toContain('initSearchToolbars');
    expect(navScript).toContain('initAmp3DLoaders');
    expect(navScript).toContain("import('./hero-amp-motion')");
    expect(navScript).toContain('[data-hero-amp-motion]');
    expect(navScript).toContain('WebGLRenderingContext');
    expect(navScript).toContain('saveData');
    expect(navScript).toContain("viewer.dataset.amp3dState = 'fallback'");
    expect(navScript).toContain('initProductShowcaseRail');
    expect(navScript).toContain('initFooterAccordions');
    expect(navScript).toContain('initProductSubnav');
    expect(navScript).toContain('isSafeMediaSrc');
    expect(navScript).toContain('data-product-lightbox');
    expect(navScript).toContain("mobileToggle.setAttribute('aria-label', ariaLabel)");
    expect(navScript).not.toContain('mobileToggle.textContent =');
    expect(navScript).not.toContain('setInterval');
    // Hero carousel loops continuously and never pauses on hover or focus — only explicit stop / offscreen.
    expect(navScript).not.toContain("addEventListener('mouseenter'");
    expect(navScript).not.toContain("addEventListener('mouseleave'");
    expect(navScript).not.toContain("addEventListener('focusin'");

    // Three.js viewer uses explicit named imports and client-scoped Rolldown vendor chunk splitting
    // while keeping Vite's 500 kB chunkSizeWarningLimit guardrail intact.
    const amp3dScript = fs.readFileSync(path.join(ROOT_DIR, 'src/scripts/amp-3d-viewer.ts'), 'utf8');
    expect(amp3dScript).not.toMatch(/import\s+\*\s+as\s+THREE\s+from\s+['"]three['"]/);
    expect(amp3dScript).toContain("from 'three'");

    const astroConfig = fs.readFileSync(path.join(ROOT_DIR, 'astro.config.mjs'), 'utf8');
    expect(astroConfig).toContain('codeSplitting:');
    expect(astroConfig).toContain("name: 'three-core'");
    expect(astroConfig).toContain("name: 'three-webgl'");
    expect(astroConfig).toContain("name: 'three-addons'");
    expect(astroConfig).not.toContain('chunkSizeWarningLimit');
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
    expect(docsHtml).toContain('data-tech-docs-mobile="true"');
    expect(docsHtml).toContain('data-tech-docs-desktop="true"');
    expect(docsHtml).toContain('md:hidden');
    expect(docsHtml).toContain('hidden md:block');
    expect(docsHtml).not.toContain('text-[11px]');

    // Product Detail view renders Light Studio Hero, quick-specs, sticky subnav, editorial spec sheet,
    // mobile-safe documents, related models & solutions, concise SKU CTA, and native lightbox dialog.
    const productDetailHtml = await container.renderToString(ProductDetailView, {
      props: {
        categorySlug: 'x-pro-series',
        productSlug: 'dmo-x2500-dsp',
        locale: 'en',
        product: {
          id: '50000000-0000-4000-8000-000000000001',
          skuCode: 'DMO-X2500-DSP',
          slug: 'dmo-x2500-dsp',
          categorySlug: 'x-pro-series',
          categoryName: 'X-PRO High-Density Series',
          name: 'DMO-X2500-DSP Dual-Channel OEM Amplifier Module',
          shortTagline: '2 x 1250 W @ 4Ω Class-D power stage with universal PFC.',
          summary: 'Flagship self-powered loudspeaker module.',
          descriptionMarkdown: '## Engineered for Active Line Arrays\n\nIntegrated PFC and DSP.',
          keyFeatures: ['2 x 1250 W @ 4Ω', '96 kHz FIR DSP'],
          seoTitle: '',
          seoDescription: '',
          applicationTags: ['live', 'commercial'],
          heroMediaId: '20000000-0000-4000-8000-000000000002',
          heroWidth: 1600,
          heroHeight: 1000,
          gallery: [
            {
              mediaId: '20000000-0000-4000-8000-000000000003',
              role: 'dimension_diagram',
              alt: 'Mechanical drawing',
              width: 1600,
              height: 1000,
            },
          ],
          specGroups: [
            {
              code: 'output_power',
              name: 'Output Power & Load',
              specs: [
                { key: 'channels', label: 'Output Channels', value: '2', unit: 'ch', isHighlight: true },
                { key: 'max_power', label: 'Max Output Power @ 4Ω', value: '2 x 1250', unit: 'W', isHighlight: true },
              ],
            },
          ],
          documents: [
            {
              id: '60000000-0000-4000-8000-000000000001',
              title: 'DMO-X2500-DSP Technical Datasheet',
              docCategory: 'datasheet',
              versionLabel: 'v2.4',
              originalFilename: 'DMO-X2500-DSP_Datasheet_v2.4.pdf',
              fileSizeBytes: 2458624,
              sha256Hash: '5ab5729bd71890abcdef1234',
              downloadCount: 4,
            },
          ],
          relatedSolutions: [
            {
              slug: 'live-performance',
              kind: 'application',
              title: 'Live Performance',
              subtitle: 'High-headroom touring arrays.',
            },
          ],
          relatedProducts: [
            {
              id: '50000000-0000-4000-8000-000000000002',
              skuCode: 'DMO-X1200-PFC',
              slug: 'dmo-x1200-pfc',
              categorySlug: 'x-pro-series',
              categoryName: 'X-PRO High-Density Series',
              name: 'DMO-X1200-PFC Compact Touring Module',
              shortTagline: '2 x 600 W @ 4Ω bi-amp OEM module.',
              heroMediaId: null,
              heroWidth: null,
              heroHeight: null,
              applicationTags: ['live'],
              isFeatured: true,
              datasheetId: null,
              documentCount: 0,
              highlights: [],
              matrixSpecs: [],
            },
          ],
          isFallbackUsed: false,
        },
      },
    });
    expect(productDetailHtml).toContain('dmo-page-hero');
    expect(productDetailHtml).toContain('data-product-studio-stage="true"');
    expect(productDetailHtml).toContain('data-product-quick-specs="true"');
    expect(productDetailHtml).toContain('data-product-subnav="true"');
    expect(productDetailHtml).toContain('data-product-spec-sheet="true"');
    expect(productDetailHtml).toContain('data-product-related-models="true"');
    expect(productDetailHtml).toContain('data-product-related-solutions="true"');
    expect(productDetailHtml).toContain('data-product-lightbox="true"');
    expect(productDetailHtml).toContain('Dimension Diagram');
    expect(productDetailHtml).toContain('DMO-X1200-PFC Compact Touring Module');
    expect(productDetailHtml).toContain('Evaluate DMO-X2500-DSP for Your Platform');
    expect(productDetailHtml).not.toContain('Evaluate DMO-X2500-DSP Dual-Channel OEM Amplifier Module for Your Platform');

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
    expect(ctaHtml).toContain('border-b border-[var(--border)] pb-1.5');
    expect(ctaHtml).toContain('flex-col gap-2.5 sm:flex-row');
    expect(ctaHtml).toContain('w-full justify-center px-4 sm:w-auto sm:px-6');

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

    // Dedicated Software Showcase renders editorial sections (Why It Matters, What You Get, Suites) with cinematic hero
    const softwareHtml = await container.renderToString(SoftwareShowcaseView, {
      props: {
        locale: 'en',
        category: {
          slug: 'software',
          name: 'Control & Telemetry Software',
          tagline: 'Cross-platform firmware suites and monitoring SDKs.',
          description: '',
          seoTitle: 'Software — DMOS Engineering',
          seoDescription: '',
          coverMediaId: null,
        },
        products: [],
        siblingCategories: [
          { slug: 'amplifier-modules', name: 'OEM Amplifier Modules', productCount: 3 },
          { slug: 'software', name: 'Control & Telemetry Software', productCount: 0 },
        ],
      },
    });
    expect(softwareHtml).toContain('src="/images/hero-software.webp"');
    expect(softwareHtml).toContain('data-hero-density="cinematic"');
    expect(softwareHtml).toContain('Why It Matters');
    expect(softwareHtml).toContain('What You Get');
    expect(softwareHtml).toContain('DMOS ZoneCore WebUI');
    expect(softwareHtml).toContain('DMOS ArrayLink Control Suite');
    expect(softwareHtml).not.toContain('No matching platforms');

    // By-Application pages (Residential, Commercial, Live Performance) render Pascal's concise 4-block structure in EN & ID
    const residentialHtml = await container.renderToString(SolutionDetailView, {
      props: { slug: 'residential-audio', locale: 'en', solution: null },
    });
    expect(residentialHtml).toContain('src="/images/solution-residential-audio.webp"');
    expect(residentialHtml).toContain('Meet the DMO-M800-SUB');
    expect(residentialHtml).toContain('Residential Audio');
    expect(residentialHtml).toContain('Audio Designed for Your Everyday');
    expect(residentialHtml).toContain('Designed for Every Space');
    expect(residentialHtml).toContain('Everyday Living');
    expect(residentialHtml).toContain('Home Cinema');
    expect(residentialHtml).toContain('Outdoor Living');
    expect(residentialHtml).toContain('Active Speakers');
    expect(residentialHtml).toContain('Highlighted Products');
    expect(residentialHtml).toContain('View All');
    expect(residentialHtml).toContain('DMO-M800-SUB');
    expect(residentialHtml).toContain('ZoneCore WebUI');
    expect(residentialHtml).toContain('/products?app=residential');
    expect(residentialHtml).not.toContain('Explore Categories');
    expect(residentialHtml).not.toContain('Engineering Challenge');

    const appDetailHtml = await container.renderToString(SolutionDetailView, {
      props: {
        slug: 'commercial-audio',
        locale: 'en',
        solution: {
          id: '70000000-0000-4000-8000-000000000001',
          slug: 'commercial-audio',
          solutionKind: 'application',
          heroMediaId: null,
          title: 'Commercial Audio',
          subtitle: '24/7 operational uptime for venues.',
          challengeMarkdown: 'Commercial venues need thermal reliability.',
          approachMarkdown: 'Networked 1U rack platforms simplify zoning.',
          highlights: ['70V/100V direct drive', 'Dual redundant Dante/AES67'],
          seoTitle: 'Commercial Audio — DMOS Engineering',
          seoDescription: '',
          recommendedProducts: [],
          isFallbackUsed: false,
        },
      },
    });
    expect(appDetailHtml).toContain('src="/images/solution-commercial-audio.webp"');
    expect(appDetailHtml).toContain('data-hero-density="cinematic"');
    expect(appDetailHtml).toContain('Introducing DMO-R4800-DANTE');
    expect(appDetailHtml).toContain('Commercial Audio');
    expect(appDetailHtml).toContain('Audio Built for Business');
    expect(appDetailHtml).toContain('Designed for Every Space');
    expect(appDetailHtml).toContain('Hospitality');
    expect(appDetailHtml).toContain('Leisure &amp; Wellness');
    expect(appDetailHtml).toContain('Corporate Spaces');
    expect(appDetailHtml).toContain('Retail &amp; Public Venues');
    expect(appDetailHtml).toContain('Highlighted Products');
    expect(appDetailHtml).toContain('DMO-R4800-DANTE');
    expect(appDetailHtml).toContain('ZoneCore Desktop &amp; API');
    expect(appDetailHtml).toContain('/products?app=commercial');
    expect(appDetailHtml).not.toContain('Explore Categories');
    expect(appDetailHtml).not.toContain('Engineering Challenge');

    const liveIdHtml = await container.renderToString(SolutionDetailView, {
      props: { slug: 'live-performance', locale: 'id', solution: null },
    });
    expect(liveIdHtml).toContain('src="/images/solution-live-performance.webp"');
    expect(liveIdHtml).toContain('Kenali DMO-X2500-DSP');
    expect(liveIdHtml).toContain('Pertunjukan Langsung');
    expect(liveIdHtml).toContain('Menghidupkan Setiap Panggung &amp; Pertunjukan');
    expect(liveIdHtml).toContain('Dirancang untuk Setiap Ruang');
    expect(liveIdHtml).toContain('Konser &amp; Tur Langsung');
    expect(liveIdHtml).toContain('Teater &amp; Gedung Pertunjukan');
    expect(liveIdHtml).toContain('Studio &amp; Monitor Referensi');
    expect(liveIdHtml).toContain('Sistem PA Portabel');
    expect(liveIdHtml).toContain('Produk Unggulan');
    expect(liveIdHtml).toContain('Lihat Semua');
    expect(liveIdHtml).toContain('DMO-X2500-DSP');
    expect(liveIdHtml).toContain('ArrayLink Suite');
    expect(liveIdHtml).toContain('/id/products?app=live');
    expect(liveIdHtml).not.toContain('Jelajahi Kategori Produk');

    const contactSource = fs.readFileSync(path.join(ROOT_DIR, 'src/components/public/views/ContactView.astro'), 'utf8');
    expect(contactSource).toContain('briefPlaceholder');
    expect(contactSource).toContain('Selected context:');
    expect(contactSource).toContain('Konteks diskusi:');

    // Partnering 4 pages render rich structured editorial sections in EN & ID (and pricing works even via fallback)
    const customHtml = await container.renderToString(SolutionDetailView, {
      props: { slug: 'custom-solutions', locale: 'en', solution: null },
    });
    expect(customHtml).toContain('ODM+');
    expect(customHtml).toContain('Joint Development Manufacturing');
    expect(customHtml).toContain('The level of customization changes.');

    const oemHtml = await container.renderToString(SolutionDetailView, {
      props: { slug: 'standard-oem', locale: 'en', solution: null },
    });
    expect(oemHtml).toContain('High-Density Class-D Amplification Stage');
    expect(oemHtml).toContain('85–265 VAC');
    expect(oemHtml).toContain('Built-in Hardware Protection');
    expect(oemHtml).toContain('X-Pro Series');

    const modelHtml = await container.renderToString(SolutionDetailView, {
      props: { slug: 'how-we-partner', locale: 'en', solution: null },
    });
    expect(modelHtml).toContain('Four structured milestones');
    expect(modelHtml).toContain('Automated End-of-Line Verification');
    expect(modelHtml).toContain('/solutions/pricing');

    const pricingIdHtml = await container.renderToString(SolutionDetailView, {
      props: { slug: 'pricing', locale: 'id', solution: null },
    });
    expect(pricingIdHtml).toContain('Struktur Harga B2B Transparan');
    expect(pricingIdHtml).toContain('Kolaborasi Target Biaya');
    expect(pricingIdHtml).toContain('Tanpa Asumsi Tersembunyi');
    expect(pricingIdHtml).toContain('/id/contact?solution=pricing&amp;type=request_quote');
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
          applicationTags: ['commercial', 'touring'],
          datasheetId: '60000000-0000-4000-8000-000000000001',
          highlights: [
            { key: 'power', label: 'Output Power', value: '2 × 1250', unit: 'W' },
            { key: 'dsp', label: 'DSP', value: '96', unit: 'kHz' },
          ],
        },
        locale: 'en',
      },
    });
    // SKU appears only once in the metadata row, never duplicated inside the media placeholder.
    expect((prodHtml.match(/DMO-X2500-DSP/g) ?? []).length).toBe(1);
    expect(prodHtml).toContain('<svg');
    expect(prodHtml).toContain('dmo-product-card-arrow');
    // Mobile (< 640px) keeps only Photo + Category + Title; desktop (sm+) retains full details & footer.
    expect(prodHtml).toContain('flex flex-1 flex-col p-3.5 sm:p-5');
    expect(prodHtml).toContain('hidden shrink-0 rounded-xs bg-[var(--surface-stone)] px-2 py-0.5 text-xs font-medium text-[var(--foreground)] sm:inline-flex');
    expect(prodHtml).toContain('mt-1.5 hidden text-sm leading-relaxed text-[var(--foreground-muted)] sm:line-clamp-2');
    expect(prodHtml).toContain('mt-4 hidden grid-cols-2');
    expect(prodHtml).toContain('sm:grid');
    expect(prodHtml).toContain('mt-3 hidden flex-wrap');
    expect(prodHtml).toContain('sm:flex');
    expect(prodHtml).toContain('mt-auto hidden pt-4 sm:block');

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
    // On < 640px even ?view=list collapses to the same simplified mobile card while sm+ keeps full Spec List layout.
    expect(prodListHtml).toContain('relative flex flex-col overflow-hidden sm:grid sm:grid-cols-[13rem_minmax(0,1fr)]');
    expect(prodListHtml).toContain('aspect-[16/10] w-full');
    expect(prodListHtml).toContain('sm:after:hidden');
    expect(prodListHtml).not.toContain('aspect-[21/9]');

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

    // Slide 2 Amplifier Technology Motion Graphic (zero-LCP-impact CSP-safe backdrop + math invariants)
    const ampMotionHtml = await container.renderToString(HeroAmpMotion, {
      props: { variant: 'rack-dante' },
    });
    expect(ampMotionHtml).toContain('data-hero-amp-motion="rack-dante"');
    expect(ampMotionHtml).toContain('data-motion-state="idle"');
    expect(ampMotionHtml).toContain('data-hero-amp-canvas="true"');
    expect(ampMotionHtml).toContain('aria-hidden="true"');
    expect(ampMotionHtml).not.toContain('<script');
    expect(ampMotionHtml).not.toContain('style="');

    const powerSample = computeAsymmetricChannelShares(4.25);
    const shareSum = powerSample.shares.reduce((acc, value) => acc + value, 0);
    expect(shareSum).toBeCloseTo(1, 5);
    expect(powerSample.totalWatts).toBeGreaterThan(3200);
    expect(powerSample.totalWatts).toBeLessThanOrEqual(4800);
    expect(Math.abs(evaluateAudioWave(0, 4.25))).toBeLessThan(1e-6);
    expect(Math.abs(evaluateAudioWave(1, 4.25))).toBeLessThan(1e-6);
    expect(computePwmDutyCycle(-1)).toBeCloseTo(0.14, 5);
    expect(computePwmDutyCycle(0)).toBeCloseTo(0.5, 5);
    expect(computePwmDutyCycle(1)).toBeCloseTo(0.86, 5);
  });
});
