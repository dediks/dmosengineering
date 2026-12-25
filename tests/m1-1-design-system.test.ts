import fs from 'node:fs';
import path from 'node:path';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it } from 'vitest';
import { MONOCHROME_BLUE_TOKENS, calculateContrastRatio } from '../src/lib/theme/tokens';
import Button from '../src/components/ui/Button.astro';
import Badge from '../src/components/ui/Badge.astro';
import SelectField from '../src/components/ui/SelectField.astro';
import FilterChip from '../src/components/public/FilterChip.astro';
import PageHero from '../src/components/public/PageHero.astro';
import CtaBand from '../src/components/public/CtaBand.astro';
import SectionHeader from '../src/components/public/SectionHeader.astro';
import Table from '../src/components/ui/Table.astro';
import ProgressTrack from '../src/components/ui/ProgressTrack.astro';
import LinearActivityBar from '../src/components/ui/LinearActivityBar.astro';
import ImpactModal from '../src/components/ui/ImpactModal.astro';
import AdminPageHeader from '../src/components/admin/AdminPageHeader.astro';
import AdminCard from '../src/components/admin/AdminCard.astro';
import AdminCommandPalette from '../src/components/admin/AdminCommandPalette.astro';
import EditorActionBar from '../src/components/admin/EditorActionBar.astro';
import FileUploader from '../src/components/admin/FileUploader.astro';
import FilterBar from '../src/components/admin/FilterBar.astro';
import FlashBanner from '../src/components/admin/FlashBanner.astro';
import FormField from '../src/components/admin/FormField.astro';
import MediaSelectField from '../src/components/admin/MediaSelectField.astro';
import SlugField from '../src/components/admin/SlugField.astro';
import LocaleTabs from '../src/components/admin/LocaleTabs.astro';
import Pagination from '../src/components/admin/Pagination.astro';
import EmptyState from '../src/components/admin/EmptyState.astro';
import RepeaterRowActions from '../src/components/admin/RepeaterRowActions.astro';
import RowActionsMenu from '../src/components/admin/RowActionsMenu.astro';
import HomeEnPage from '../src/pages/index.astro';
import HomeIdPage from '../src/pages/id/index.astro';
import UiKitAdminPage from '../src/pages/admin/system/ui-kit.astro';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

function collectFiles(dirPath: string, extensions: readonly string[]): string[] {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const collected: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      collected.push(...collectFiles(fullPath, extensions));
    } else if (extensions.some((ext) => entry.name.endsWith(ext))) {
      collected.push(fullPath);
    }
  }
  return collected;
}

describe('M1.1 — Localhost Binding & Project Security Configuration', () => {
  it('binds Astro dev, preview, and start scripts exclusively to 127.0.0.1 and never 0.0.0.0', () => {
    const astroConfig = fs.readFileSync(path.join(ROOT_DIR, 'astro.config.mjs'), 'utf-8');
    const pkgJson = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf-8')) as {
      scripts: Record<string, string>;
    };

    expect(astroConfig).toContain("output: 'server'");
    expect(astroConfig).toContain("mode: 'standalone'");
    expect(astroConfig).toContain("host: '127.0.0.1'");
    expect(astroConfig).toContain('checkOrigin: true');
    expect(astroConfig).not.toContain('0.0.0.0');

    expect(pkgJson.scripts.dev).toContain('127.0.0.1');
    expect(pkgJson.scripts.preview).toContain('127.0.0.1');
    expect(pkgJson.scripts.start).toContain('HOST=127.0.0.1');
    expect(JSON.stringify(pkgJson.scripts)).not.toContain('0.0.0.0');
  });
});

describe('M1.1 — Unified Monochrome + Action Blue Design Tokens & Self-Hosted Fonts', () => {
  it('achieves WCAG AA (4.70:1) primary CTA contrast and AAA Light/Dark body contrast', () => {
    const ctaContrast = calculateContrastRatio('#FFFFFF', '#0071E3');
    expect(ctaContrast).toBe(4.7);
    expect(ctaContrast).toBeGreaterThanOrEqual(4.5);

    const hoverContrast = calculateContrastRatio('#FFFFFF', '#0066CC');
    expect(hoverContrast).toBeGreaterThanOrEqual(5.5);

    const lightBodyContrast = calculateContrastRatio('#1D1D1F', '#FFFFFF');
    const darkBodyContrast = calculateContrastRatio('#F5F5F7', '#0B0B0D');
    expect(lightBodyContrast).toBeGreaterThan(16.0);
    expect(darkBodyContrast).toBeGreaterThan(17.5);
  });

  it('defines all official Monochrome + Action Blue CSS tokens for Light and Dark modes', () => {
    const globalCss = fs.readFileSync(path.join(ROOT_DIR, 'src/styles/global.css'), 'utf-8');

    for (const token of MONOCHROME_BLUE_TOKENS) {
      expect(globalCss).toContain(token.cssVar);
      expect(globalCss.toUpperCase()).toContain(token.lightValue.toUpperCase());
    }

    expect(globalCss).toContain('.dark');
    expect(globalCss).toContain('tabular-nums');
    expect(globalCss).toContain("html[data-sidebar-collapsed='true']");
    expect(globalCss).not.toContain('#EBF260');
  });

  it('serves genuine self-hosted WOFF2 binaries from public/fonts without external font CDNs', () => {
    // Strictly 1 UI font (Lato 300/400/700 with tabular-nums) + 1 Brand wordmark font (Michroma); system ui-monospace for code.
    const expectedFonts = [
      'lato-latin-300-normal.woff2',
      'lato-latin-400-normal.woff2',
      'lato-latin-700-normal.woff2',
      'michroma-latin-400-normal.woff2',
    ];

    const actualFonts = fs.readdirSync(path.join(ROOT_DIR, 'public/fonts')).sort();
    expect(actualFonts).toEqual([...expectedFonts].sort());

    const globalCss = fs.readFileSync(path.join(ROOT_DIR, 'src/styles/global.css'), 'utf-8');
    expect(globalCss).not.toContain('JetBrains Mono');
    expect(globalCss).toMatch(/\.tabular-specs\s*\{[^}]*font-family:\s*var\(--font-sans\);[^}]*font-variant-numeric:\s*tabular-nums;/);
    expect(globalCss).toContain('--font-mono: ui-monospace,');

    for (const fileName of expectedFonts) {
      const fontPath = path.join(ROOT_DIR, 'public/fonts', fileName);
      expect(fs.existsSync(fontPath), `Missing font file: ${fileName}`).toBe(true);
      const header = fs.readFileSync(fontPath).subarray(0, 4).toString('ascii');
      expect(header).toBe('wOF2');
    }

    const srcFiles = collectFiles(path.join(ROOT_DIR, 'src'), ['.astro', '.ts', '.css']);
    for (const file of srcFiles) {
      const content = fs.readFileSync(file, 'utf-8');
      expect(content).not.toContain('fonts.googleapis.com');
      expect(content).not.toContain('fonts.gstatic.com');
    }
  });
});

describe('M1.1 — Core UI Components & Mandatory UX Rules', () => {
  it('renders Button safely with default type="button", primary/jade variants, and compact status badge', async () => {
    const container = await AstroContainer.create();

    const primaryHtml = await container.renderToString(Button, {
      props: { variant: 'primary', statusText: '2/5' },
      slots: { default: 'Request Quote' },
    });
    expect(primaryHtml).toContain('type="button"');
    expect(primaryHtml).toContain('btn-primary');
    expect(primaryHtml).toContain('rounded-md');
    expect(primaryHtml).toContain('Request Quote');
    expect(primaryHtml).toContain('2/5');
    expect(primaryHtml).not.toContain('animate-spin');

    const jadeHtml = await container.renderToString(Button, {
      props: { variant: 'secondary', href: '/products' },
      slots: { default: 'Explore Series' },
    });
    expect(jadeHtml).toContain('href="/products"');
    expect(jadeHtml).toContain('btn-secondary');

    const mistHeroHtml = await container.renderToString(Button, {
      props: { variant: 'mist', shape: 'pill', size: 'hero', arrow: 'chevron', href: '/contact' },
      slots: { default: 'Start Project' },
    });
    expect(mistHeroHtml).toContain('rounded-full');
    expect(mistHeroHtml).toContain('bg-[var(--brand-accent)]');
    expect(mistHeroHtml).toContain('text-[var(--primary-foreground)]');
    expect(mistHeroHtml).toContain('h-12');
    expect(mistHeroHtml).toContain('<svg');

    const ghostDarkHtml = await container.renderToString(Button, {
      props: { variant: 'ghost-dark', shape: 'pill', arrow: 'right', href: '/products' },
      slots: { default: 'Browse Catalog' },
    });
    expect(ghostDarkHtml).toContain('bg-transparent');
    expect(ghostDarkHtml).toContain('border-transparent');
    expect(ghostDarkHtml).toContain('underline-offset-4');

    const sageSubmitHtml = await container.renderToString(Button, {
      props: { variant: 'sage', shape: 'pill', size: 'cta', type: 'submit' },
      slots: { default: 'Submit' },
    });
    expect(sageSubmitHtml).toContain('type="submit"');
    expect(sageSubmitHtml).toContain('bg-[var(--brand-accent)]');
    expect(sageSubmitHtml).toContain('text-[var(--primary-foreground)]');

    const navHtml = await container.renderToString(Button, {
      props: { variant: 'nav', shape: 'pill', size: 'compact', href: '/contact', icon: 'mail' },
      slots: { default: 'Get in Touch' },
    });
    expect(navHtml).toContain('var(--nav-cta-bg)');
    expect(navHtml).toContain('m2.5 4.25 5.5 4.25 5.5-4.25');

    const charcoalHtml = await container.renderToString(Button, {
      props: { variant: 'charcoal', shape: 'pill', size: 'compact', type: 'submit' },
      slots: { default: 'Filter' },
    });
    expect(charcoalHtml).toContain('bg-[var(--surface-charcoal)]');
    expect(charcoalHtml).toContain('text-white');

    const obsidianHtml = await container.renderToString(Button, {
      props: { variant: 'obsidian', shape: 'pill', size: 'compact', arrow: 'right', href: '/products' },
      slots: { default: 'Explore Product Catalog' },
    });
    expect(obsidianHtml).toContain('bg-[var(--surface-charcoal)]');
    expect(obsidianHtml).toContain('hover:border-[var(--brand-accent-on-dark)]/45');
    expect(obsidianHtml).toContain('text-[var(--brand-accent-on-dark)]');

    const surfaceHtml = await container.renderToString(Button, {
      props: { variant: 'surface', shape: 'pill', size: 'compact', arrow: 'right', href: '/solutions' },
      slots: { default: 'All Solutions' },
    });
    expect(surfaceHtml).toContain('bg-[var(--card)]');
    expect(surfaceHtml).toContain('hover:border-[var(--brand-eucalyptus)]/45');

    const outlineAccentHtml = await container.renderToString(Button, {
      props: { variant: 'outline-accent', shape: 'pill', size: 'sm', href: '/api/downloads/1', icon: 'download' },
      slots: { default: 'Download' },
    });
    expect(outlineAccentHtml).toContain('hover:bg-[var(--brand-accent)]');
    expect(outlineAccentHtml).toContain('<svg');
    expect(outlineAccentHtml).toContain('M8 2.5v7.5');

    const sendButtonHtml = await container.renderToString(Button, {
      props: { variant: 'primary', size: 'cta', type: 'submit', icon: 'send' },
      slots: { default: 'Submit Inquiry' },
    });
    expect(sendButtonHtml).toContain('<svg');
    expect(sendButtonHtml).toContain('M13.75 2.25');

    const catalogObsidianHtml = await container.renderToString(Button, {
      props: { variant: 'obsidian', size: 'compact', href: '/products', icon: 'catalog' },
      slots: { default: 'Explore Product Catalog' },
    });
    expect(catalogObsidianHtml).toContain('text-[var(--brand-accent-on-dark)]');
    const catalogLinkHtml = await container.renderToString(Button, {
      props: { variant: 'link', size: 'compact', href: '/products', arrow: 'right' },
      slots: { default: 'Explore Product Catalog' },
    });
    expect(catalogLinkHtml).toContain('bg-transparent');
    expect(catalogLinkHtml).toContain('text-[var(--brand-accent-hover)]');
    expect(catalogLinkHtml).toContain('underline-offset-4');
    expect(catalogLinkHtml).toContain('M3 8h10M9 4l4 4-4 4');
  });

  it('renders shared public primitives (FilterChip, SelectField, PageHero, CtaBand, SectionHeader)', async () => {
    const container = await AstroContainer.create();

    const activeChip = await container.renderToString(FilterChip, {
      props: { href: '/products', active: true, ariaCurrent: 'page' },
      slots: { default: 'All' },
    });
    expect(activeChip).toContain('bg-[var(--surface-charcoal)]');
    expect(activeChip).not.toContain('#3A403E');
    expect(activeChip).toContain('aria-current="page"');

    const inactiveChip = await container.renderToString(FilterChip, {
      props: { href: '/products/rack', active: false },
      slots: { default: 'Rack' },
    });
    expect(inactiveChip).not.toContain('aria-current');

    const selectHtml = await container.renderToString(SelectField, {
      props: { id: 'cat-sel', name: 'category', label: 'Category', variant: 'toolbar' },
      slots: { default: '<option value="">All</option>' },
    });
    expect(selectHtml).toContain('appearance-none');
    expect(selectHtml).toContain('for="cat-sel"');
    expect(selectHtml).toContain('<select');

    const heroHtml = await container.renderToString(PageHero, {
      props: {
        locale: 'en',
        title: 'Product Catalog',
        subtitle: 'Class-D amplifier platforms.',
        breadcrumbs: [{ label: 'Home', href: '/' }, { label: 'Products' }],
      },
    });
    expect(heroHtml).toContain('dmo-page-hero');
    expect(heroHtml).toContain('dmo-page-title');
    expect(heroHtml).not.toContain('dmo-eyebrow');
    expect(heroHtml).toContain('bg-[var(--surface-stone)]');
    expect(heroHtml).toContain('aria-label="Breadcrumb"');
    expect(heroHtml).toContain('Product Catalog');
    expect(heroHtml).toContain('data-hero-has-media="false"');

    const mediaHeroHtml = await container.renderToString(PageHero, {
      props: {
        locale: 'en',
        density: 'cinematic',
        backgroundImage: '/images/hero-software.webp',
        title: 'Control & Telemetry Software',
        subtitle: 'Turnkey DSP commissioning suites.',
        breadcrumbs: [{ label: 'Home', href: '/' }, { label: 'Software' }],
      },
    });
    expect(mediaHeroHtml).toContain('data-hero-has-media="true"');
    expect(mediaHeroHtml).toContain('data-hero-density="cinematic"');
    expect(mediaHeroHtml).toContain('src="/images/hero-software.webp"');
    expect(mediaHeroHtml).toContain('dmo-page-hero-scrim');

    // Untrusted external or script hero image URLs must be rejected cleanly.
    const unsafeHeroHtml = await container.renderToString(PageHero, {
      props: {
        locale: 'en',
        backgroundImage: 'javascript:alert(1)',
        title: 'Unsafe Hero Test',
        breadcrumbs: [{ label: 'Home', href: '/' }],
      },
    });
    expect(unsafeHeroHtml).toContain('data-hero-has-media="false"');
    expect(unsafeHeroHtml).not.toContain('javascript:');

    const ctaHtml = await container.renderToString(CtaBand, {
      props: { eyebrow: 'OEM Desk', heading: 'Start a Project', description: 'Talk to engineers.' },
      slots: { actions: '<a href="/contact">Contact</a>' },
    });
    expect(ctaHtml).toContain('bg-[var(--surface-charcoal)]');
    expect(ctaHtml).toContain('dmo-display-2');
    expect(ctaHtml).toContain('Start a Project');

    const headerHtml = await container.renderToString(SectionHeader, {
      props: { eyebrow: 'Lineup', heading: 'Explore Products', description: 'All series.' },
    });
    expect(headerHtml).toContain('dmo-eyebrow');
    expect(headerHtml).toContain('dmo-display-2');
    expect(headerHtml).toContain('Explore Products');
  });

  it('renders ProgressTrack as a deterministic % progress bar with zero rotating spinners', async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(ProgressTrack, {
      props: {
        id: 'upload-bar',
        label: 'Datasheet_v1.pdf',
        percent: 78.4,
        detailText: '19.6 MB / 25.0 MB',
      },
    });

    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="78"');
    expect(html).toContain('max="100"');
    expect(html).toContain('value="78"');
    expect(html).toContain('78%');
    expect(html).toContain('19.6 MB / 25.0 MB');
    expect(html).not.toContain('animate-spin');
    expect(html).not.toContain('<svg');
    expect(html).not.toContain('style=');
  });

  it('renders LinearActivityBar as a pure horizontal scanner bar with zero rotating spinners', async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(LinearActivityBar, {
      props: {
        id: 'catalog-scanner',
        label: 'Filtering catalog',
        active: true,
      },
    });

    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('dmo-linear-scanner-bar');
    expect(html).not.toContain('animate-spin');
    expect(html).not.toContain('<svg');
  });

  it('renders Table and Badge with clean borders and tabular-nums alignment', async () => {
    const container = await AstroContainer.create();
    const badgeHtml = await container.renderToString(Badge, {
      props: { variant: 'mono' },
      slots: { default: 'DMO-X2500' },
    });
    expect(badgeHtml).toContain('tabular-specs');
    expect(badgeHtml).toContain('DMO-X2500');

    const tableHtml = await container.renderToString(Table, {
      props: {
        caption: 'Technical Specs',
        headers: [
          { label: 'Parameter', align: 'left' },
          { label: 'Value', align: 'right', mono: true },
        ],
      },
      slots: { default: '<tr><td>Power</td><td>1250 W</td></tr>' },
    });
    expect(tableHtml).toContain('Technical Specs');
    expect(tableHtml).toContain('tabular-specs');
  });

  it('renders ImpactModal with explicit affected-relations preview and separated cancel/confirm controls', async () => {
    const container = await AstroContainer.create();
    const modalHtml = await container.renderToString(ImpactModal, {
      props: {
        id: 'delete-category-modal',
        title: 'Delete Product Category?',
        entityName: 'OEM Amplifier Modules',
        description: 'Verify downstream relations before confirming deletion.',
        impacts: [
          { relation: 'Linked Products', count: 5 },
          { relation: 'Solution References', count: 2 },
        ],
      },
    });

    expect(modalHtml).toContain('<dialog');
    expect(modalHtml).toContain('OEM Amplifier Modules');
    expect(modalHtml).toContain('7 linked records');
    expect(modalHtml).toContain('Linked Products');
    expect(modalHtml).toContain('data-close-impact-modal="delete-category-modal"');
    expect(modalHtml).toContain('data-action="confirm-impact:delete-category-modal"');
  });

  it('renders shared admin primitives with accessible attributes and catalog-admin script hooks', async () => {
    const container = await AstroContainer.create();

    const headerHtml = await container.renderToString(AdminPageHeader, {
      props: {
        title: 'Products',
        subtitle: 'Manage catalog entries.',
        backHref: '/admin',
        backLabel: 'Dashboard',
      },
      slots: { actions: '<button type="button">New</button>' },
    });
    expect(headerHtml).toContain('Products');
    expect(headerHtml).toContain('href="/admin"');
    expect(headerHtml).toContain('Dashboard');

    const cardHtml = await container.renderToString(AdminCard, {
      props: { as: 'form', method: 'GET', action: '/admin/products', padding: 'sm' },
      slots: { default: '<span>Filters</span>' },
    });
    expect(cardHtml).toContain('<form');
    expect(cardHtml).toContain('action="/admin/products"');
    expect(cardHtml).toContain('p-4');

    const flashHtml = await container.renderToString(FlashBanner, {
      props: {
        tone: 'error',
        role: 'alert',
        message: 'Validation failed.',
        errors: { skuCode: 'Required field' },
      },
    });
    expect(flashHtml).toContain('role="alert"');
    expect(flashHtml).toContain('Validation failed.');
    expect(flashHtml).toContain('skuCode');

    const inputHtml = await container.renderToString(FormField, {
      props: {
        id: 'sku-in',
        name: 'skuCode',
        label: 'SKU *',
        mono: true,
        error: 'Invalid SKU',
      },
    });
    expect(inputHtml).toContain('aria-invalid="true"');
    expect(inputHtml).toContain('aria-describedby="sku-in-error"');
    expect(inputHtml).toContain('tabular-specs');

    const selectHtml = await container.renderToString(FormField, {
      props: { as: 'select', id: 'status-in', name: 'status', label: 'Status' },
      slots: { default: '<option value="draft">Draft</option>' },
    });
    expect(selectHtml).toContain('<select');
    expect(selectHtml).toContain('appearance-none');

    const textareaHtml = await container.renderToString(FormField, {
      props: {
        as: 'textarea',
        id: 'body-in',
        name: 'body',
        label: 'Body',
        mono: true,
        value: '# Title',
      },
    });
    expect(textareaHtml).toContain('<textarea');
    expect(textareaHtml).toContain('# Title');

    const slugHtml = await container.renderToString(SlugField, {
      props: { id: 'item-slug', value: 'amp-x2500', slugifyFrom: 'item-name' },
    });
    expect(slugHtml).toContain('data-slugify-from="item-name"');
    expect(slugHtml).toContain('data-slugify-target="item-slug"');

    const tabsHtml = await container.renderToString(LocaleTabs, {
      props: { title: 'Localized Copy', ariaLabel: 'Language' },
      slots: { en: '<p>EN fields</p>', id: '<p>ID fields</p>' },
    });
    expect(tabsHtml).toContain('data-locale-tabs="true"');
    expect(tabsHtml).toContain('data-tab-target="en"');
    expect(tabsHtml).toContain('data-tab-target="id"');
    expect(tabsHtml).toContain('data-tab-panel="en"');
    expect(tabsHtml).toContain('data-tab-panel="id"');

    const paginationHtml = await container.renderToString(Pagination, {
      props: {
        page: 2,
        lastPage: 4,
        basePath: '/admin/products',
        params: { q: 'DMO', statusFilter: '' },
      },
    });
    expect(paginationHtml).toContain('Page 2 of 4');
    expect(paginationHtml).toContain('/admin/products?page=1&amp;q=DMO');
    expect(paginationHtml).toContain('/admin/products?page=3&amp;q=DMO');
    expect(paginationHtml).not.toContain('statusFilter');

    const singlePageHtml = await container.renderToString(Pagination, {
      props: { page: 1, lastPage: 1, basePath: '/admin/products' },
    });
    expect(singlePageHtml.trim()).toBe('');

    const emptyHtml = await container.renderToString(EmptyState, {
      props: { variant: 'dashed', dataRepeaterEmpty: 'true', message: 'No rows yet.' },
    });
    expect(emptyHtml).toContain('data-repeater-empty="true"');
    expect(emptyHtml).toContain('No rows yet.');

    const rowActionsHtml = await container.renderToString(RepeaterRowActions, {
      props: { entityLabel: 'spec row', compact: true },
    });
    expect(rowActionsHtml).toContain('data-row-move="up"');
    expect(rowActionsHtml).toContain('data-row-move="down"');
    expect(rowActionsHtml).toContain('data-row-remove="true"');

    // Modernized Admin Console Primitives: outline-destructive, semantic Badge dot, Password revealToggle,
    // MediaSelectField (UUID allow-list), EditorActionBar, FilterBar, FileUploader dropzone, CommandPalette RBAC.
    const calmDeleteBtn = await container.renderToString(Button, {
      props: { variant: 'outline-destructive', size: 'sm' },
      slots: { default: 'Delete…' },
    });
    expect(calmDeleteBtn).toContain('text-[var(--destructive)]');
    expect(calmDeleteBtn).toContain('bg-transparent');

    const dotBadge = await container.renderToString(Badge, {
      props: { variant: 'success', dot: true },
      slots: { default: 'Published' },
    });
    expect(dotBadge).toContain('--status-success-dot');
    expect(dotBadge).toContain('Published');

    const pwField = await container.renderToString(FormField, {
      props: { id: 'pw-test', name: 'password', label: 'Password', type: 'password', revealToggle: true },
    });
    expect(pwField).toContain('data-password-toggle="pw-test"');
    expect(pwField).toContain('aria-label="Show password"');

    const validUuid = '0b1f6f0e-8a3c-4f5e-9d3a-1c2b3d4e5f60';
    const mediaSelectHtml = await container.renderToString(MediaSelectField, {
      props: {
        id: 'hero-pick',
        name: 'heroMediaId',
        label: 'Hero Image',
        value: validUuid,
        options: [{ id: validUuid, originalFilename: 'amp.webp', altEn: 'Amp', width: 1200, height: 800 }],
      },
    });
    expect(mediaSelectHtml).toContain(`src="/api/media/${validUuid}"`);
    expect(mediaSelectHtml).toContain('data-media-preview-select="true"');

    const unsafeMediaSelect = await container.renderToString(MediaSelectField, {
      props: {
        id: 'bad-pick',
        name: 'heroMediaId',
        label: 'Hero Image',
        value: '../etc/passwd',
        options: [],
      },
    });
    expect(unsafeMediaSelect).not.toContain('etc/passwd');

    const actionBarHtml = await container.renderToString(EditorActionBar, {
      props: { cancelHref: '/admin/catalog/products', submitLabel: 'Save changes', liveHref: '/products/amp' },
    });
    expect(actionBarHtml).toContain('data-editor-action-bar="true"');
    expect(actionBarHtml).toContain('data-editor-dirty-indicator="true"');
    expect(actionBarHtml).toContain('href="/products/amp"');

    const filterBarHtml = await container.renderToString(FilterBar, {
      props: { action: '/admin/catalog/products', activeCount: 2 },
      slots: { default: '<input name="q" />' },
    });
    expect(filterBarHtml).toContain('data-admin-filter-bar="true"');
    expect(filterBarHtml).toContain('data-filter-reset="true"');
    expect(filterBarHtml).toContain('Clear (2)');

    const uploaderHtml = await container.renderToString(FileUploader, {
      props: {
        id: 'test-upload',
        kind: 'media',
        accept: 'image/webp',
        csrfToken: 'tok',
        maxBytes: 5 * 1024 * 1024,
        submitLabel: 'Upload image',
        fileLabel: 'Image file',
      },
    });
    expect(uploaderHtml).toContain('data-upload-dropzone="true"');
    expect(uploaderHtml).toContain('data-upload-preview="true"');
    expect(uploaderHtml).toContain('data-upload-clear="true"');
    expect(uploaderHtml).not.toContain('animate-spin');

    const salesPalette = await container.renderToString(AdminCommandPalette, {
      props: { role: 'sales' },
    });
    expect(salesPalette).toContain('data-admin-command-palette="true"');
    expect(salesPalette).toContain('B2B Inquiries');
    expect(salesPalette).not.toContain('New Product');
    expect(salesPalette).not.toContain('/admin/system/users');

    const editorPalette = await container.renderToString(AdminCommandPalette, {
      props: { role: 'editor' },
    });
    expect(editorPalette).toContain('New Product');
    expect(editorPalette).not.toContain('B2B Inquiries');
    expect(editorPalette).not.toContain('/admin/system/users');

    const rowMenuHtml = await container.renderToString(RowActionsMenu, {
      props: {
        id: 'prod-1',
        entityLabel: 'DMO-X2500',
        primary: { label: 'Edit', href: '/admin/catalog/products/1', icon: 'edit' },
        items: [
          { kind: 'link', label: 'View live', href: '/products/amps/x2500', icon: 'external', external: true },
          { kind: 'modal', label: 'Delete…', modalId: 'delete-prod-1', icon: 'trash' },
        ],
      },
    });
    expect(rowMenuHtml).toContain('data-row-menu="true"');
    expect(rowMenuHtml).toContain('data-row-menu-trigger="true"');
    expect(rowMenuHtml).toContain('data-row-menu-panel="true"');
    expect(rowMenuHtml).toContain('data-open-impact-modal="delete-prod-1"');
    expect(rowMenuHtml).toContain('role="menu"');
    expect(rowMenuHtml).toContain('Edit');
    expect(rowMenuHtml).toContain('Delete…');
    expect(rowMenuHtml).not.toContain('style=');
  });
});

function extractExecutableCode(filePath: string, rawSource: string): string {
  const stripComments = (code: string): string =>
    code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  if (filePath.endsWith('.ts')) {
    return stripComments(rawSource);
  }

  const segments: string[] = [];
  const frontmatterMatch = rawSource.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (frontmatterMatch?.[1]) {
    segments.push(frontmatterMatch[1]);
  }
  const scriptMatches = rawSource.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi);
  for (const match of scriptMatches) {
    if (match[1]) {
      segments.push(match[1]);
    }
  }
  return stripComments(segments.join('\n'));
}

describe('M1.1 — Static Security & Localization Invariants Across Source Files', () => {
  it('prohibits unsafe DOM sinks, browser blocking dialogs, and credential storage in Web Storage', () => {
    const srcFiles = collectFiles(path.join(ROOT_DIR, 'src'), ['.astro', '.ts']);

    const forbiddenPatterns: readonly { pattern: RegExp; reason: string }[] = [
      { pattern: /\.(innerHTML|outerHTML)\s*=/, reason: 'Unsafe DOM HTML assignment (XSS sink)' },
      { pattern: /\binsertAdjacentHTML\s*\(/, reason: 'Unsafe insertAdjacentHTML call (XSS sink)' },
      { pattern: /\bdocument\.write\s*\(/, reason: 'Unsafe document.write call (XSS sink)' },
      { pattern: /\b(alert|confirm|prompt)\s*\(/, reason: 'Forbidden native browser dialog' },
      {
        pattern: /localStorage\.setItem\(\s*['"](token|auth|session|jwt)/i,
        reason: 'Forbidden auth/session token in localStorage',
      },
      {
        pattern: /sessionStorage\.setItem\(\s*['"](token|auth|session|jwt)/i,
        reason: 'Forbidden auth/session token in sessionStorage',
      },
    ];

    for (const filePath of srcFiles) {
      const rawSource = fs.readFileSync(filePath, 'utf-8');
      const executableCode = extractExecutableCode(filePath, rawSource);
      for (const { pattern, reason } of forbiddenPatterns) {
        expect(executableCode, `${reason} detected in ${filePath}`).not.toMatch(pattern);
      }
      // Also ensure set:html is never used unguarded in .astro templates
      // (permitted exclusively inside DOMPurify-backed SafeMarkdown.astro and escaped JsonLd.astro).
      if (filePath.endsWith('.astro')) {
        if (filePath.endsWith(path.join('src', 'components', 'ui', 'SafeMarkdown.astro'))) {
          expect(rawSource).toContain('renderSafeMarkdown');
        } else if (filePath.endsWith(path.join('src', 'components', 'ui', 'JsonLd.astro'))) {
          expect(rawSource).toContain('serializeJsonLd');
        } else {
          expect(rawSource, `Unguarded set:html in ${filePath}`).not.toContain('set:html');
        }
      }
    }
  });

  it('emits hreflang="en", hreflang="id", and hreflang="x-default" in PublicLayout and no-store + nonce in AdminLayout', () => {
    const publicLayout = fs.readFileSync(
      path.join(ROOT_DIR, 'src/layouts/PublicLayout.astro'),
      'utf-8',
    );
    expect(publicLayout).toContain('hreflang="en"');
    expect(publicLayout).toContain('hreflang="id"');
    expect(publicLayout).toContain('hreflang="x-default"');
    expect(publicLayout).toContain('nonce={cspNonce}');

    const adminLayout = fs.readFileSync(
      path.join(ROOT_DIR, 'src/layouts/AdminLayout.astro'),
      'utf-8',
    );
    expect(adminLayout).toContain("Astro.response.headers.set('Cache-Control', 'no-store')");
    expect(adminLayout).toContain('nonce={cspNonce}');
  });

  it('SSR-renders /, /id, and /admin/system/ui-kit with proper headers, hreflang, and zero spinners', async () => {
    const container = await AstroContainer.create();

    const enRes = await container.renderToResponse(HomeEnPage, {
      request: new Request('http://127.0.0.1:4321/'),
      locals: { cspNonce: 'test-nonce-123' },
    });
    expect(enRes.status).toBe(200);
    const enHtml = await enRes.text();
    expect(enHtml).toContain('lang="en"');
    expect(enHtml).toContain('hreflang="en"');
    expect(enHtml).toContain('hreflang="id"');
    expect(enHtml).toContain('hreflang="x-default"');
    expect(enHtml).toContain('nonce="test-nonce-123"');

    const idRes = await container.renderToResponse(HomeIdPage, {
      request: new Request('http://127.0.0.1:4321/id'),
      locals: { cspNonce: 'test-nonce-456' },
    });
    expect(idRes.status).toBe(200);
    const idHtml = await idRes.text();
    expect(idHtml).toContain('lang="id"');
    expect(idHtml).toContain('nonce="test-nonce-456"');

    const uiKitRes = await container.renderToResponse(UiKitAdminPage, {
      request: new Request('http://127.0.0.1:4321/admin/system/ui-kit'),
      locals: { cspNonce: 'admin-nonce-789' },
    });
    expect(uiKitRes.status).toBe(200);
    expect(uiKitRes.headers.get('Cache-Control')).toBe('no-store');
    const uiKitHtml = await uiKitRes.text();
    expect(uiKitHtml).toContain('DMOS Engineering — Living UI Kit');
    expect(uiKitHtml).toContain('CTA Contrast 4.70:1 (WCAG AA)');
    expect(uiKitHtml).toContain('id="demo-upload-progress"');
    expect(uiKitHtml).toContain('id="demo-linear-scanner"');
    expect(uiKitHtml).toContain('id="demo-impact-modal"');
    expect(uiKitHtml).toContain('nonce="admin-nonce-789"');
    expect(uiKitHtml).not.toContain('animate-spin');
  });
});
