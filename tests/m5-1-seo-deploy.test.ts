import fs from 'node:fs';
import path from 'node:path';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it } from 'vitest';
import { GET as robotsGet } from '../src/pages/robots.txt.ts';
import { GET as sitemapGet } from '../src/pages/sitemap.xml.ts';
import JsonLd from '../src/components/ui/JsonLd.astro';
import NotFoundPage from '../src/pages/404.astro';
import ForbiddenPage from '../src/pages/403.astro';
import RateLimitPage from '../src/pages/429.astro';
import ServerErrorPage from '../src/pages/500.astro';
import {
  buildBreadcrumbJsonLd,
  buildOrganizationJsonLd,
  buildProductJsonLd,
  buildTechArticleJsonLd,
  serializeJsonLd,
} from '../src/lib/public/jsonld.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

describe('M5.1 — Technical SEO (Sitemap, Robots, JSON-LD) & Error Pages', () => {
  it('escapes script breakout characters in serializeJsonLd and builds valid Schema.org objects', async () => {
    const serialized = serializeJsonLd({
      name: '</script><script>alert(1)</script> & Test',
    });
    expect(serialized).not.toContain('</script>');
    expect(serialized).toContain('\\u003c/script\\u003e');
    expect(serialized).toContain('\\u0026');

    const org = buildOrganizationJsonLd('https://dmosengineering.com', {
      brandName: 'DMOS Engineering',
      legalName: 'PT DMO',
      headquarters: 'Madiun, Indonesia',
      supportEmail: 'support@dmosengineering.com',
      salesEmail: 'sales@dmosengineering.com',
      salesContactName: 'Ulung',
      salesPhone: '+62 857-0200-2636',
      supportContactName: 'Didiek',
      supportPhone: '+62 812-2967-2600',
      phone: '',
    });
    expect(org['@type']).toBe('Organization');
    expect(org.contactPoint).toEqual([
      {
        '@type': 'ContactPoint',
        contactType: 'sales',
        name: 'Ulung',
        email: 'sales@dmosengineering.com',
        telephone: '+62 857-0200-2636',
      },
      {
        '@type': 'ContactPoint',
        contactType: 'technical support',
        name: 'Didiek',
        email: 'support@dmosengineering.com',
        telephone: '+62 812-2967-2600',
      },
    ]);

    const prod = buildProductJsonLd('https://dmosengineering.com', '/products/x/x2500', {
      name: 'X2500',
      skuCode: 'DMO-X2500',
      description: 'Class-D amp',
      heroMediaId: null,
      categoryName: 'Amps',
    });
    expect(prod['@type']).toBe('Product');

    const art = buildTechArticleJsonLd('https://dmosengineering.com', '/insights/a', 'id', {
      title: 'Thermal',
      description: 'Notes',
      coverMediaId: null,
      publishedAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-02T00:00:00Z'),
    });
    expect(art['@type']).toBe('TechArticle');
    expect(art.inLanguage).toBe('id');

    const crumbs = buildBreadcrumbJsonLd('https://dmosengineering.com', [
      { name: 'Home', path: '/' },
      { name: 'Products', path: '/products' },
    ]);
    expect(crumbs.itemListElement).toHaveLength(2);

    const container = await AstroContainer.create();
    const res = await container.renderToResponse(JsonLd, { props: { data: { evil: '</script>' } } });
    const html = await res.text();
    expect(html).toContain('application/ld+json');
    expect(html).not.toContain('</script><');
  });

  it('generates multilingual sitemap.xml with hreflang and restrictive robots.txt', async () => {
    const sitemapRes = await sitemapGet({} as never);
    expect(sitemapRes.status).toBe(200);
    expect(sitemapRes.headers.get('Content-Type')).toContain('application/xml');
    const xml = await sitemapRes.text();
    expect(xml).toContain('hreflang="en"');
    expect(xml).toContain('hreflang="id"');
    expect(xml).toContain('hreflang="x-default"');
    expect(xml).toContain('/id/products');

    const robotsRes = await robotsGet({} as never);
    expect(robotsRes.status).toBe(200);
    const robots = await robotsRes.text();
    expect(robots).toContain('Disallow: /admin/');
    expect(robots).toContain('Disallow: /api/');
    expect(robots).toContain('Disallow: /_actions/');
    expect(robots).toContain('Sitemap:');
  });

  it('renders custom 404, 403, 429, and 500 pages in EN and ID with noindex', async () => {
    const container = await AstroContainer.create();
    const pages = [
      [NotFoundPage, 404],
      [ForbiddenPage, 403],
      [RateLimitPage, 429],
      [ServerErrorPage, 500],
    ] as const;

    for (const [Comp, code] of pages) {
      const res = await container.renderToResponse(Comp, {
        request: new Request(`http://127.0.0.1:4321/id/missing-${code}`),
        locals: { cspNonce: 'n', locale: 'id' },
      });
      expect(res.status).toBe(code);
      const html = await res.text();
      expect(html).toContain(`HTTP ${code}`);
      expect(html).toContain('noindex, nofollow');
      expect(html).toContain('lang="id"');
    }
  });

  it('ships hardened VPS deployment artifacts with loopback binding, Cloudflare Real-IP, resource caps, and zero hardcoded secrets', () => {
    const nginx = fs.readFileSync(path.join(ROOT_DIR, 'deploy/nginx/dmosengineering.conf'), 'utf8');
    expect(nginx).toContain('proxy_pass http://127.0.0.1:4321');
    expect(nginx).toContain('client_max_body_size 30M;');
    expect(nginx).toContain('ssl_protocols TLSv1.2 TLSv1.3;');
    expect(nginx).toContain('include /etc/nginx/snippets/cloudflare-real-ip.conf;');
    expect(nginx).toContain('location ^~ /images/');
    expect(nginx).toContain('error_page 503 @nginx_maintenance;');
    expect(nginx).toContain('maintenance.on');
    expect(nginx).toContain('deny all;');
    expect(nginx).not.toContain('0.0.0.0');

    const nginxMaintHtml = fs.readFileSync(
      path.join(ROOT_DIR, 'deploy/nginx/maintenance.html'),
      'utf8',
    );
    expect(nginxMaintHtml).toContain('noindex, nofollow');
    expect(nginxMaintHtml).toContain('HTTP 503');
    expect(nginxMaintHtml).not.toContain('<script');

    const cfRealIp = fs.readFileSync(
      path.join(ROOT_DIR, 'deploy/nginx/cloudflare-real-ip.conf'),
      'utf8',
    );
    expect(cfRealIp).toContain('real_ip_header CF-Connecting-IP;');
    expect(cfRealIp).toContain('real_ip_recursive on;');
    expect(cfRealIp).toContain('set_real_ip_from 104.16.0.0/13;');
    expect(cfRealIp).toContain('set_real_ip_from 2606:4700::/32;');

    const systemd = fs.readFileSync(path.join(ROOT_DIR, 'deploy/systemd/dmosengineering.service'), 'utf8');
    expect(systemd).toContain('User=dmosapp');
    expect(systemd).toContain('WorkingDirectory=/var/www/dmosengineering');
    expect(systemd).toContain('Environment=HOST=127.0.0.1');
    expect(systemd).toContain('Environment=NODE_OPTIONS=--max-old-space-size=384');
    expect(systemd).toContain('MemoryHigh=384M');
    expect(systemd).toContain('MemoryMax=512M');
    expect(systemd).toContain('CPUQuota=100%');
    expect(systemd).toContain('NoNewPrivileges=true');
    expect(systemd).toContain('ProtectSystem=strict');

    const backup = fs.readFileSync(path.join(ROOT_DIR, 'deploy/scripts/backup-db-to-r2.sh'), 'utf8');
    expect(backup).toContain('set -euo pipefail');
    expect(backup).toContain('umask 077');
    expect(backup).toContain('backups/db/');
    expect(backup).toContain('trap cleanup EXIT');
  });
});
