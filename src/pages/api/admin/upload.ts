import type { APIRoute } from 'astro';
import { z } from 'astro/zod';
import { hasAnyRole } from '../../../lib/auth/rbac';
import { adminRuntime } from '../../../lib/admin/runtime';
import { appLogger } from '../../../lib/logging';
import { UploadError } from '../../../lib/uploads/errors';
import { jsonError, jsonResponse } from '../../../lib/uploads/http';
import { MULTIPART_OVERHEAD_BYTES, resolveUploadLimits } from '../../../lib/uploads/limits';

export const prerender = false;

const kindSchema = z.enum(['media', 'document']);

function textField(form: FormData, name: string): string | undefined {
  const value = form.get(name);
  return typeof value === 'string' ? value : undefined;
}

/**
 * POST /api/admin/upload — multipart upload (XHR with byte progress).
 * Session + RBAC (super_admin/editor) + CSRF (`X-CSRF-Token`) are enforced by the middleware and
 * re-checked here. The server validates magic bytes, size caps, and optimizes images to WebP.
 */
export const POST: APIRoute = async ({ request, locals }) => {
  const user = locals.user;
  if (!user) {
    return jsonError(401, 'UNAUTHENTICATED', 'Authentication required.');
  }
  if (!hasAnyRole(user.role, ['super_admin', 'editor'])) {
    return jsonError(403, 'FORBIDDEN', 'You do not have permission to upload files.');
  }

  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().startsWith('multipart/form-data')) {
    return jsonError(415, 'UNSUPPORTED_TYPE', 'Expected multipart/form-data.');
  }

  // Reject oversize bodies BEFORE buffering them (chunked bodies without a length are refused).
  const limits = resolveUploadLimits();
  const declaredLength = Number(request.headers.get('content-length'));
  if (!Number.isFinite(declaredLength) || declaredLength <= 0) {
    return jsonError(411, 'LENGTH_REQUIRED', 'Content-Length is required.');
  }
  const absoluteCap = Math.max(limits.maxImageBytes, limits.maxDocumentBytes) + MULTIPART_OVERHEAD_BYTES;
  if (declaredLength > absoluteCap) {
    return jsonError(413, 'FILE_TOO_LARGE', 'The upload exceeds the maximum allowed size.');
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError(400, 'INVALID_FIELD', 'Malformed multipart body.');
  }

  const kind = kindSchema.safeParse(textField(form, 'kind'));
  if (!kind.success) {
    return jsonError(400, 'INVALID_FIELD', 'Unknown upload kind.');
  }

  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) {
    return jsonError(400, 'FILE_REQUIRED', 'A non-empty file is required.');
  }

  const actor = { userId: user.id, ipAddress: locals.clientIp ?? null };
  const bytes = Buffer.from(await file.arrayBuffer());

  try {
    if (kind.data === 'media') {
      const created = await adminRuntime.uploadMedia(actor, {
        filename: file.name,
        bytes,
        altEn: textField(form, 'altEn'),
        altId: textField(form, 'altId'),
      });
      return jsonResponse(created, 201, { 'Cache-Control': 'no-store' });
    }

    const created = await adminRuntime.uploadDocument(actor, {
      filename: file.name,
      bytes,
      docCategory: textField(form, 'docCategory') ?? '',
      versionLabel: textField(form, 'versionLabel'),
      titleEn: textField(form, 'titleEn'),
      titleId: textField(form, 'titleId'),
      productId: textField(form, 'productId') || null,
      isPublished: textField(form, 'isPublished') !== 'false',
    });
    return jsonResponse(created, 201, { 'Cache-Control': 'no-store' });
  } catch (err) {
    if (err instanceof UploadError) {
      return jsonError(err.status, err.code, err.message);
    }
    appLogger.error(
      '[upload] Unexpected upload processing failure',
      { requestId: locals.requestId, kind: kind.data, actorUserId: user.id },
      err,
    );
    return jsonError(500, 'INTERNAL_SERVER_ERROR', 'The upload could not be processed.');
  }
};
