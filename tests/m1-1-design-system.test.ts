import fs from 'node:fs';
import path from 'node:path';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it } from 'vitest';
import { PASCAL_SOFT_GREEN_TOKENS, calculateContrastRatio } from '../src/lib/theme/tokens';
import Button from '../src/components/ui/Button.astro';
import Badge from '../src/components/ui/Badge.astro';
import Table from '../src/components/ui/Table.astro';
import ProgressTrack from '../src/components/ui/ProgressTrack.astro';
import LinearActivityBar from '../src/components/ui/LinearActivityBar.astro';
import ImpactModal from '../src/components/admin/ImpactModal.astro';
import HomeEnPage from '../src/pages/index.astro';
import HomeIdPage from '../src/pages/id/index.astro';
import UiKitAdminPage from '../src/pages/admin/ui-kit.astro';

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

describe('M1.1 — Pascal Audio + Soft Green Design Tokens & Self-Hosted Fonts', () => {
  it('achieves WCAG AAA (8.31:1) contrast for Soft Green (#A3D9B1) with Warm Ink (#332F29)', () => {
    const ctaContrast = calculateContrastRatio('#332F29', '#A3D9B1');
    expect(ctaContrast).toBe(8.31);
    expect(ctaContrast).toBeGreaterThanOrEqual(7.0);

    const lightBodyContrast = calculateContrastRatio('#332F29', '#FFFFFF');
    const darkBodyContrast = calculateContrastRatio('#F4F4F4', '#0D0D0C');
    expect(lightBodyContrast).toBeGreaterThan(12.5);
    expect(darkBodyContrast).toBeGreaterThan(16.0);
  });

  it('defines all official Pascal + Soft Green CSS tokens for Light and Dark modes', () => {
    const globalCss = fs.readFileSync(path.join(ROOT_DIR, 'src/styles/global.css'), 'utf-8');

    for (const token of PASCAL_SOFT_GREEN_TOKENS) {
      expect(globalCss).toContain(token.cssVar);
      expect(globalCss.toUpperCase()).toContain(token.lightValue.toUpperCase());
    }

    expect(globalCss).toContain('.dark');
    expect(globalCss).toContain('tabular-nums');
    expect(globalCss).not.toContain('#EBF260'); // Pascal yellow replaced by #A3D9B1
  });

  it('serves genuine self-hosted WOFF2 binaries from public/fonts without external font CDNs', () => {
    const expectedFonts = [
      'lato-latin-300-normal.woff2',
      'lato-latin-400-normal.woff2',
      'lato-latin-700-normal.woff2',
      'lato-latin-900-normal.woff2',
      'jetbrains-mono-latin-400-normal.woff2',
      'jetbrains-mono-latin-600-normal.woff2',
    ];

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
    expect(primaryHtml).toContain('Request Quote');
    expect(primaryHtml).toContain('2/5');
    expect(primaryHtml).not.toContain('animate-spin');

    const jadeHtml = await container.renderToString(Button, {
      props: { variant: 'secondary', href: '/products' },
      slots: { default: 'Explore Series' },
    });
    expect(jadeHtml).toContain('href="/products"');
    expect(jadeHtml).toContain('btn-secondary');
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

  it('SSR-renders /, /id, and /admin/ui-kit with proper headers, hreflang, and zero spinners', async () => {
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
      request: new Request('http://127.0.0.1:4321/admin/ui-kit'),
      locals: { cspNonce: 'admin-nonce-789' },
    });
    expect(uiKitRes.status).toBe(200);
    expect(uiKitRes.headers.get('Cache-Control')).toBe('no-store');
    const uiKitHtml = await uiKitRes.text();
    expect(uiKitHtml).toContain('DMO Engineering — Living UI Kit');
    expect(uiKitHtml).toContain('CTA Contrast 8.31:1 (WCAG AAA)');
    expect(uiKitHtml).toContain('id="demo-upload-progress"');
    expect(uiKitHtml).toContain('id="demo-linear-scanner"');
    expect(uiKitHtml).toContain('id="demo-impact-modal"');
    expect(uiKitHtml).toContain('nonce="admin-nonce-789"');
    expect(uiKitHtml).not.toContain('animate-spin');
  });
});
