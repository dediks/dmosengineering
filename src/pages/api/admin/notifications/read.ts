import type { APIRoute } from 'astro';
import { z } from 'astro/zod';
import { appLogger } from '../../../../lib/logging';
import { operationsRuntime } from '../../../../lib/operations/runtime';
import { jsonError, jsonResponse } from '../../../../lib/uploads/http';

export const prerender = false;

const markReadBodySchema = z.union([
  z.object({
    all: z.literal(true),
  }),
  z.object({
    id: z.uuid(),
    read: z.boolean().default(true),
  }),
]);

/**
 * POST /api/admin/notifications/read — marks one or all notifications read/unread for the active user.
 * Session, RBAC, Origin, CSRF (`X-CSRF-Token`), and rate limiting are enforced by middleware.
 * Ownership is strictly scoped to `locals.user.id`.
 */
export const POST: APIRoute = async ({ request, locals }) => {
  const user = locals.user;
  if (!user) {
    return jsonError(401, 'UNAUTHENTICATED', 'Authentication required.');
  }

  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return jsonError(415, 'UNSUPPORTED_TYPE', 'Expected application/json.');
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonError(400, 'INVALID_BODY', 'Malformed JSON payload.');
  }

  const parsed = markReadBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonError(400, 'INVALID_BODY', 'Invalid notification read request.');
  }

  try {
    if ('all' in parsed.data) {
      const result = await operationsRuntime.markAllNotificationsRead({
        userId: user.id,
        role: user.role,
      });
      return jsonResponse(
        { ok: true, updatedCount: result.updatedCount, unreadCount: result.unreadCount },
        200,
        { 'Cache-Control': 'no-store' },
      );
    }

    const result = await operationsRuntime.setNotificationReadState({
      userId: user.id,
      role: user.role,
      notificationId: parsed.data.id,
      read: parsed.data.read,
    });
    return jsonResponse(
      { ok: true, updated: result.updated, unreadCount: result.unreadCount },
      200,
      { 'Cache-Control': 'no-store' },
    );
  } catch (err) {
    appLogger.error(
      '[notifications] Read state update failed',
      { requestId: locals.requestId, userId: user.id },
      err,
    );
    return jsonError(500, 'INTERNAL_SERVER_ERROR', 'Unable to update notification status.');
  }
};
