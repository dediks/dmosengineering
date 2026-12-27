import type { APIRoute } from 'astro';
import { adminRuntime } from '../../../lib/admin/runtime';
import { appLogger } from '../../../lib/logging';
import { isUuidV4, objectKeyFor } from '../../../lib/storage';

export const prerender = false;

function notFound(): Response {
  return new Response('Not found', {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/**
 * GET /api/media/[id] — serves optimized WebP images.
 * Production (R2 + CDN): 302 to the public CDN origin. Otherwise streams from the storage driver.
 */
export const GET: APIRoute = async ({ params, locals }) => {
  const id = params.id;
  if (!isUuidV4(id)) return notFound();

  try {
    const target = await adminRuntime.findMedia(id);
    if (!target) return notFound();

    const storage = adminRuntime.storage();
    const key = objectKeyFor('media', target.storedUuidName);

    const cdnUrl = storage.publicUrl(key);
    if (cdnUrl) {
      return new Response(null, {
        status: 302,
        headers: { Location: cdnUrl, 'Cache-Control': 'public, max-age=86400' },
      });
    }

    const object = await storage.get(key);
    if (!object) return notFound();

    const headers: Record<string, string> = {
      // Stored media is always re-encoded WebP; anything else is served as an opaque download.
      'Content-Type': target.mimeType === 'image/webp' ? 'image/webp' : 'application/octet-stream',
      'Content-Disposition': 'inline',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=31536000, immutable',
    };
    if (object.contentLength !== null) headers['Content-Length'] = String(object.contentLength);
    return new Response(object.body, { status: 200, headers });
  } catch (err) {
    appLogger.error(
      '[media] Failed to serve media asset',
      { requestId: locals.requestId, mediaId: id },
      err,
    );
    return new Response('Internal Server Error', { status: 500 });
  }
};
