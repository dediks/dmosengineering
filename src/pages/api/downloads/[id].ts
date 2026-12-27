import type { APIRoute } from 'astro';
import { adminRuntime } from '../../../lib/admin/runtime';
import { hasAnyRole } from '../../../lib/auth/rbac';
import { appLogger } from '../../../lib/logging';
import { isUuidV4, objectKeyFor } from '../../../lib/storage';
import { buildAttachmentDisposition } from '../../../lib/uploads/filename';

export const prerender = false;

const SERVED_MIME_TYPES: ReadonlySet<string> = new Set(['application/pdf', 'application/zip']);

function notFound(): Response {
  return new Response('Not found', {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/**
 * GET /api/downloads/[id] — streams a technical document as an attachment through the server so
 * `download_count` stays accurate. Unpublished documents are visible to content admins only
 * (everyone else receives 404). Rate limit (30/min/IP) is applied by the middleware.
 */
export const GET: APIRoute = async ({ params, request, locals }) => {
  const id = params.id;
  if (!isUuidV4(id)) return notFound();

  try {
    const target = await adminRuntime.findDownload(id);
    if (!target) return notFound();

    const isContentAdmin = hasAnyRole(locals.user?.role, ['super_admin', 'editor']);
    if (!target.isPublished && !isContentAdmin) return notFound();

    const object = await adminRuntime.storage().get(objectKeyFor('documents', target.storedUuidName));
    if (!object) return notFound();

    // Admin previews and HEAD probes do not inflate public download statistics.
    if (request.method === 'GET' && !locals.user) {
      await adminRuntime.countDownload(target.id);
    }

    const headers: Record<string, string> = {
      'Content-Type': SERVED_MIME_TYPES.has(target.mimeType) ? target.mimeType : 'application/octet-stream',
      'Content-Disposition': buildAttachmentDisposition(target.originalFilename),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    };
    if (object.contentLength !== null) headers['Content-Length'] = String(object.contentLength);
    return new Response(object.body, { status: 200, headers });
  } catch (err) {
    appLogger.error(
      '[downloads] Failed to serve document',
      { requestId: locals.requestId, documentId: id },
      err,
    );
    return new Response('Internal Server Error', { status: 500 });
  }
};
