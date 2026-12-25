import type { APIRoute } from 'astro';

export const prerender = false;

export const GET: APIRoute = async () => {
  const siteOrigin = (
    process.env.PUBLIC_SITE_URL ||
    import.meta.env.PUBLIC_SITE_URL ||
    'http://127.0.0.1:4321'
  ).replace(/\/$/, '');

  const body = [
    'User-agent: *',
    'Allow: /',
    'Allow: /api/media/',
    'Disallow: /admin/',
    'Disallow: /api/',
    'Disallow: /_actions/',
    'Disallow: /maintenance',
    `Sitemap: ${siteOrigin}/sitemap.xml`,
    '',
  ].join('\n');

  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
