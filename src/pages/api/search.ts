import type { APIRoute } from 'astro';
import { publicRuntime } from '../../lib/public/runtime';
import { sanitizeSearchQuery } from '../../lib/public/search';
import { normalizeLocale } from '../../i18n/config';

export const prerender = false;

/**
 * GET /api/search?q=...&locale=en|id
 * Rate-limited (`60 req / min / IP`) in `src/middleware.ts`.
 */
export const GET: APIRoute = async ({ url }) => {
  const q = sanitizeSearchQuery(url.searchParams.get('q'));
  const locale = normalizeLocale(url.searchParams.get('locale'));

  if (q.length < 2) {
    return new Response(
      JSON.stringify({ query: q, locale, products: [], documents: [], solutions: [], articles: [] }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      },
    );
  }

  try {
    const results = await publicRuntime.search(q, locale);
    return new Response(JSON.stringify(results), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  } catch {
    console.error('[search] Global search query failed.');
    return new Response(
      JSON.stringify({ error: { code: 'SEARCH_UNAVAILABLE', message: 'Search is temporarily unavailable.' } }),
      { status: 500, headers: { 'Content-Type': 'application/json; charset=utf-8' } },
    );
  }
};
