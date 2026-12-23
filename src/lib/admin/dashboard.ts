import { count, desc, eq, sql } from 'drizzle-orm';
import type { AppDatabase } from '../../db/index.ts';
import { auditLogs, inquiries, productDocuments, products } from '../../db/schema/index.ts';
import { hasAnyRole, type AdminRole } from '../auth/rbac.ts';

export interface AdminSidebarBadges {
  readonly inquiriesNew: number;
}

export interface DashboardStats {
  readonly catalog: {
    readonly productsTotal: number;
    readonly productsPublished: number;
    readonly productsDraft: number;
    readonly documentsTotal: number;
    readonly totalDownloads: number;
  } | null;
  readonly leads: {
    readonly inquiriesNew: number;
    readonly inquiriesTotal: number;
  } | null;
  readonly recentAudit: readonly {
    readonly id: string;
    readonly action: string;
    readonly entityType: string | null;
    readonly createdAt: Date;
  }[] | null;
}

/**
 * Role-scoped dashboard aggregates: catalog (super_admin/editor), leads (super_admin/sales),
 * audit trail (super_admin). Never returns raw PII or inquiry bodies.
 */
export async function getDashboardStats(db: AppDatabase, role: AdminRole): Promise<DashboardStats> {
  let catalog: DashboardStats['catalog'] = null;
  if (hasAnyRole(role, ['super_admin', 'editor'])) {
    const byStatus = await db
      .select({ status: products.status, total: count() })
      .from(products)
      .groupBy(products.status);
    const docs = await db
      .select({
        total: count(),
        downloads: sql<string>`coalesce(sum(${productDocuments.downloadCount}), 0)`,
      })
      .from(productDocuments);

    const statusCount = (status: string) => byStatus.find((row) => row.status === status)?.total ?? 0;
    catalog = {
      productsTotal: byStatus.reduce((sum, row) => sum + row.total, 0),
      productsPublished: statusCount('published'),
      productsDraft: statusCount('draft'),
      documentsTotal: docs[0]?.total ?? 0,
      totalDownloads: Number(docs[0]?.downloads ?? 0),
    };
  }

  let leads: DashboardStats['leads'] = null;
  if (hasAnyRole(role, ['super_admin', 'sales'])) {
    const byStatus = await db
      .select({ status: inquiries.status, total: count() })
      .from(inquiries)
      .groupBy(inquiries.status);
    leads = {
      inquiriesNew: byStatus.find((row) => row.status === 'new')?.total ?? 0,
      inquiriesTotal: byStatus.reduce((sum, row) => sum + row.total, 0),
    };
  }

  let recentAudit: DashboardStats['recentAudit'] = null;
  if (role === 'super_admin') {
    recentAudit = await db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(8);
  }

  return { catalog, leads, recentAudit };
}

/**
 * Lightweight role-scoped live badge counters for the Admin sidebar.
 * Queries only aggregate counts (zero PII) and skips inquiry access entirely for `editor`.
 */
export async function getSidebarBadges(
  db: AppDatabase,
  role: AdminRole,
): Promise<AdminSidebarBadges> {
  if (!hasAnyRole(role, ['super_admin', 'sales'])) {
    return { inquiriesNew: 0 };
  }

  const rows = await db
    .select({ total: count() })
    .from(inquiries)
    .where(eq(inquiries.status, 'new'));

  return {
    inquiriesNew: Number(rows[0]?.total ?? 0),
  };
}
