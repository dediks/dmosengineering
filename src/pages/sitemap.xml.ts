import type { APIRoute } from 'astro';
import { publicRuntime } from '../lib/public/runtime';

export const prerender = false;

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export const GET: APIRoute = async () => {
  const siteOrigin = (
    process.env.PUBLIC_SITE_URL ||
    import.meta.env.PUBLIC_SITE_URL ||
    'http://127.0.0.1:4321'
  ).replace(/\/$/, '');

  let entries: { path: string; lastmod?: string }[] = [
    { path: '/' },
    { path: '/products' },
    { path: '/solutions' },
    { path: '/downloads' },
    { path: '/insights' },
    { path: '/contact' },
  ];

  if (process.env.DATABASE_URL?.trim()) {
    try {
      entries = await publicRuntime.getSitemapEntries();
    } catch {
      // Fall back to core static routes if DB is temporarily unreachable.
    }
  }

  const urls = entries.flatMap((entry) => {
    const enUrl = `${siteOrigin}${entry.path}`;
    const idUrl = `${siteOrigin}${entry.path === '/' ? '/id' : `/id${entry.path}`}`;
    const lastmodTag = entry.lastmod ? `<lastmod>${escapeXml(entry.lastmod)}</lastmod>` : '';
    const alternates = [
      `<xhtml:link rel="alternate" hreflang="en" href="${escapeXml(enUrl)}" />`,
      `<xhtml:link rel="alternate" hreflang="id" href="${escapeXml(idUrl)}" />`,
      `<xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(enUrl)}" />`,
    ].join('');

    return [
      `<url><loc>${escapeXml(enUrl)}</loc>${lastmodTag}${alternates}</url>`,
      `<url><loc>${escapeXml(idUrl)}</loc>${lastmodTag}${alternates}</url>`,
    ];
  });

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>\n`;

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
