import { and, count, desc, eq, ilike } from 'drizzle-orm';
import type { AppDatabase } from '../../db/index.ts';
import { auditLogs, users } from '../../db/schema/index.ts';
import { maskEmail } from '../security/pii-masker.ts';

export const AUDIT_PAGE_SIZE = 40;

export interface AuditLogListItem {
  readonly id: string;
  readonly actorName: string;
  readonly actorEmailMasked: string;
  readonly action: string;
  readonly entityType: string | null;
  readonly entityId: string | null;
  readonly metadataJson: Record<string, unknown>;
  readonly ipAddress: string | null;
  readonly createdAt: Date;
}

export async function listAuditLogs(
  db: AppDatabase,
  options: { readonly page?: number; readonly actionFilter?: string; readonly entityType?: string } = {},
): Promise<{ readonly items: AuditLogListItem[]; readonly total: number; readonly page: number }> {
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const filters = [];

  const actionFilter = (options.actionFilter ?? '').trim();
  if (actionFilter) {
    const escaped = actionFilter.replace(/[%_\\]/g, '\\$&');
    filters.push(ilike(auditLogs.action, `%${escaped}%`));
  }
  const entityType = (options.entityType ?? '').trim();
  if (entityType) {
    filters.push(eq(auditLogs.entityType, entityType));
  }
  const whereClause = filters.length > 0 ? and(...filters) : undefined;

  const [totalRows, rows] = await Promise.all([
    db.select({ total: count() }).from(auditLogs).where(whereClause),
    db
      .select({
        id: auditLogs.id,
        actorName: users.fullName,
        actorEmail: users.email,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        metadataJson: auditLogs.metadataJson,
        ipAddress: auditLogs.ipAddress,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.actorUserId))
      .where(whereClause)
      .orderBy(desc(auditLogs.createdAt))
      .limit(AUDIT_PAGE_SIZE)
      .offset((page - 1) * AUDIT_PAGE_SIZE),
  ]);

  return {
    total: totalRows[0]?.total ?? 0,
    page,
    items: rows.map((r) => ({
      id: r.id,
      actorName: r.actorName ?? 'System / Public',
      actorEmailMasked: r.actorEmail ? maskEmail(r.actorEmail) : '—',
      action: r.action,
      entityType: r.entityType,
      entityId: r.entityId,
      metadataJson: r.metadataJson ?? {},
      ipAddress: r.ipAddress,
      createdAt: r.createdAt,
    })),
  };
}
