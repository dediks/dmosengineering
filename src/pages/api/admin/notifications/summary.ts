import type { APIRoute } from 'astro';
import { z } from 'astro/zod';
import { appLogger } from '../../../../lib/logging';
import { operationsRuntime } from '../../../../lib/operations/runtime';
import { jsonError, jsonResponse } from '../../../../lib/uploads/http';

export const prerender = false;

const summaryQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(30).default(15),
  unreadOnly: z
    .enum(['1', 'true', '0', 'false'])
    .optional()
    .transform((v) => v === '1' || v === 'true'),
  since: z.string().trim().max(64).optional(),
});

/**
 * GET /api/admin/notifications/summary — authenticated per-user notification feed & badge poll.
 * Enforces session authentication, role-filtered categories, and `Cache-Control: no-store`.
 */
export const GET: APIRoute = async ({ url, locals }) => {
  const user = locals.user;
  if (!user) {
    return jsonError(401, 'UNAUTHENTICATED', 'Authentication required.');
  }

  const parsed = summaryQuerySchema.safeParse({
    limit: url.searchParams.get('limit') ?? undefined,
    unreadOnly: url.searchParams.get('unreadOnly') ?? undefined,
    since: url.searchParams.get('since') ?? undefined,
  });

  if (!parsed.success) {
    return jsonError(400, 'INVALID_QUERY', 'Invalid notification query parameters.');
  }

  let sinceDate: Date | null = null;
  if (parsed.data.since) {
    const candidate = new Date(parsed.data.since);
    if (Number.isNaN(candidate.getTime())) {
      return jsonError(400, 'INVALID_QUERY', 'Invalid since timestamp.');
    }
    sinceDate = candidate;
  }

  try {
    const summary = await operationsRuntime.getNotificationSummary({
      userId: user.id,
      role: user.role,
      limit: parsed.data.limit,
      unreadOnly: parsed.data.unreadOnly,
      since: sinceDate,
    });
    return jsonResponse(summary, 200, { 'Cache-Control': 'no-store' });
  } catch (err) {
    appLogger.error(
      '[notifications] Summary query failed',
      { requestId: locals.requestId, userId: user.id },
      err,
    );
    return jsonError(500, 'INTERNAL_SERVER_ERROR', 'Unable to load notifications.');
  }
};
