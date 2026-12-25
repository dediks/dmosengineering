import { count, desc, eq, sql } from 'drizzle-orm';
import type { AppDatabase } from '../../db/index.ts';
import {
  auditLogs,
  inquiries,
  mediaAssets,
  productCategories,
  productDocuments,
  products,
  siteSettings,
  users,
} from '../../db/schema/index.ts';
import { hasAnyRole, type AdminRole } from '../auth/rbac.ts';
import { MAINTENANCE_SETTING_KEY } from '../operations/maintenance.ts';
import { maskEmail } from '../security/pii-masker.ts';

export interface AdminSidebarBadges {
  readonly inquiriesNew: number;
  readonly maintenanceEnabled?: boolean;
}

export interface DashboardRecentInquiry {
  readonly id: string;
  readonly referenceNo: string;
  readonly companyName: string;
  readonly fullName: string;
  readonly workEmailMasked: string;
  readonly inquiryType: string;
  readonly status: 'new' | 'in_progress' | 'replied' | 'closed';
  readonly createdAt: Date;
}

export interface DashboardAuditEntry {
  readonly id: string;
  readonly action: string;
  readonly entityType: string | null;
  readonly actorName: string;
  readonly createdAt: Date;
}

export interface DashboardStats {
  readonly maintenanceEnabled: boolean;
  readonly catalog: {
    readonly productsTotal: number;
    readonly productsPublished: number;
    readonly productsDraft: number;
    readonly productsArchived: number;
    readonly categoriesTotal: number;
    readonly mediaTotal: number;
    readonly documentsTotal: number;
    readonly totalDownloads: number;
  } | null;
  readonly leads: {
    readonly inquiriesNew: number;
    readonly inquiriesInProgress: number;
    readonly inquiriesTotal: number;
    readonly recentInquiries: readonly DashboardRecentInquiry[];
  } | null;
  readonly recentAudit: readonly DashboardAuditEntry[] | null;
}

export interface FormattedAuditEvent {
  readonly label: string;
  readonly tone: 'success' | 'warning' | 'destructive' | 'accent' | 'neutral';
}

const AUDIT_LABELS: Readonly<Record<string, FormattedAuditEvent>> = {
  'auth.login_success': { label: 'Admin signed in', tone: 'success' },
  'auth.login_failed': { label: 'Failed sign-in attempt', tone: 'destructive' },
  'auth.login_blocked': { label: 'Sign-in rate-limited', tone: 'destructive' },
  'auth.logout': { label: 'Admin signed out', tone: 'neutral' },
  'user.create': { label: 'Created admin user', tone: 'accent' },
  'user.role_change': { label: 'Changed user role', tone: 'warning' },
  'user.activate': { label: 'Activated admin user', tone: 'success' },
  'user.deactivate': { label: 'Deactivated admin user', tone: 'destructive' },
  'product.create': { label: 'Created product', tone: 'success' },
  'product.update': { label: 'Updated product', tone: 'accent' },
  'product.upsert': { label: 'Saved product', tone: 'accent' },
  'product.delete': { label: 'Deleted product', tone: 'destructive' },
  'category.create': { label: 'Created category', tone: 'success' },
  'category.update': { label: 'Updated category', tone: 'accent' },
  'category.upsert': { label: 'Saved category', tone: 'accent' },
  'category.delete': { label: 'Deleted category', tone: 'destructive' },
  'spec_group.upsert': { label: 'Saved spec group', tone: 'accent' },
  'spec_group.delete': { label: 'Deleted spec group', tone: 'destructive' },
  'media.upload': { label: 'Uploaded media asset', tone: 'success' },
  'media.delete': { label: 'Deleted media asset', tone: 'destructive' },
  'document.upload': { label: 'Uploaded technical document', tone: 'success' },
  'document.visibility': { label: 'Updated document visibility', tone: 'accent' },
  'document.delete': { label: 'Deleted technical document', tone: 'destructive' },
  'solution.upsert': { label: 'Saved solution page', tone: 'accent' },
  'solution.delete': { label: 'Deleted solution page', tone: 'destructive' },
  'article.upsert': { label: 'Saved insight article', tone: 'accent' },
  'article.delete': { label: 'Deleted insight article', tone: 'destructive' },
  'content_page.upsert': { label: 'Saved policy page', tone: 'accent' },
  'content_page.delete': { label: 'Deleted policy page', tone: 'destructive' },
  'inquiry.update': { label: 'Updated inquiry workflow', tone: 'accent' },
  'inquiry.delete': { label: 'Deleted B2B inquiry', tone: 'destructive' },
  'settings.update': { label: 'Updated site settings', tone: 'accent' },
  'settings.maintenance_toggle': { label: 'Toggled Maintenance Mode', tone: 'warning' },
  'settings.maintenance_key_update': { label: 'Updated preview access key', tone: 'warning' },
  'settings.maintenance_key_revoke': { label: 'Revoked preview access key', tone: 'destructive' },
};

/**
 * Formats dot-delimited audit codes (`product.update`) into concise human-readable activity
 * labels and semantic tones for the Dashboard timeline and Audit Trail.
 */
export function formatAuditEvent(action: string): FormattedAuditEvent {
  const known = AUDIT_LABELS[action];
  if (known) return known;

  const lower = action.toLowerCase();
  const tone: FormattedAuditEvent['tone'] =
    lower.includes('delete') || lower.includes('failed') || lower.includes('blocked') || lower.includes('revoke')
      ? 'destructive'
      : lower.includes('maintenance') || lower.includes('deactivate')
        ? 'warning'
        : lower.includes('create') || lower.includes('upload') || lower.includes('success')
          ? 'success'
          : 'neutral';

  const label = action
    .replaceAll(/[._]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());

  return { label: label || 'System event', tone };
}

async function readMaintenanceEnabled(db: AppDatabase): Promise<boolean> {
  try {
    const rows = await db
      .select({ valueJson: siteSettings.valueJson })
      .from(siteSettings)
      .where(eq(siteSettings.key, MAINTENANCE_SETTING_KEY))
      .limit(1);
    const val = rows[0]?.valueJson;
    return Boolean(val && typeof val === 'object' && (val as { enabled?: unknown }).enabled === true);
  } catch {
    return false;
  }
}

/**
 * Role-scoped dashboard aggregates: catalog (super_admin/editor), leads (super_admin/sales),
 * audit trail (super_admin). Never returns raw PII or inquiry bodies.
 */
export async function getDashboardStats(db: AppDatabase, role: AdminRole): Promise<DashboardStats> {
  const maintenanceEnabled = await readMaintenanceEnabled(db);

  let catalog: DashboardStats['catalog'] = null;
  if (hasAnyRole(role, ['super_admin', 'editor'])) {
    const [byStatus, docs, cats, media] = await Promise.all([
      db.select({ status: products.status, total: count() }).from(products).groupBy(products.status),
      db
        .select({
          total: count(),
          downloads: sql<string>`coalesce(sum(${productDocuments.downloadCount}), 0)`,
        })
        .from(productDocuments),
      db.select({ total: count() }).from(productCategories),
      db.select({ total: count() }).from(mediaAssets),
    ]);

    const statusCount = (status: string) => byStatus.find((row) => row.status === status)?.total ?? 0;
    catalog = {
      productsTotal: byStatus.reduce((sum, row) => sum + row.total, 0),
      productsPublished: statusCount('published'),
      productsDraft: statusCount('draft'),
      productsArchived: statusCount('archived'),
      categoriesTotal: Number(cats[0]?.total ?? 0),
      mediaTotal: Number(media[0]?.total ?? 0),
      documentsTotal: Number(docs[0]?.total ?? 0),
      totalDownloads: Number(docs[0]?.downloads ?? 0),
    };
  }

  let leads: DashboardStats['leads'] = null;
  if (hasAnyRole(role, ['super_admin', 'sales'])) {
    const [byStatus, recentRows] = await Promise.all([
      db.select({ status: inquiries.status, total: count() }).from(inquiries).groupBy(inquiries.status),
      db
        .select({
          id: inquiries.id,
          referenceNo: inquiries.referenceNo,
          companyName: inquiries.companyName,
          fullName: inquiries.fullName,
          workEmail: inquiries.workEmail,
          inquiryType: inquiries.inquiryType,
          status: inquiries.status,
          createdAt: inquiries.createdAt,
        })
        .from(inquiries)
        .orderBy(desc(inquiries.createdAt))
        .limit(5),
    ]);

    leads = {
      inquiriesNew: byStatus.find((row) => row.status === 'new')?.total ?? 0,
      inquiriesInProgress: byStatus.find((row) => row.status === 'in_progress')?.total ?? 0,
      inquiriesTotal: byStatus.reduce((sum, row) => sum + row.total, 0),
      recentInquiries: recentRows.map((row) => ({
        id: row.id,
        referenceNo: row.referenceNo,
        companyName: row.companyName,
        fullName: row.fullName,
        workEmailMasked: maskEmail(row.workEmail),
        inquiryType: row.inquiryType,
        status: row.status,
        createdAt: row.createdAt,
      })),
    };
  }

  let recentAudit: DashboardStats['recentAudit'] = null;
  if (role === 'super_admin') {
    const auditRows = await db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        actorName: users.fullName,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorUserId, users.id))
      .orderBy(desc(auditLogs.createdAt))
      .limit(8);

    recentAudit = auditRows.map((row) => ({
      id: row.id,
      action: row.action,
      entityType: row.entityType,
      actorName: row.actorName ?? 'System',
      createdAt: row.createdAt,
    }));
  }

  return { maintenanceEnabled, catalog, leads, recentAudit };
}

/**
 * Lightweight role-scoped live badge counters for the Admin sidebar & topbar.
 * Queries only aggregate counts (zero PII) and skips inquiry access entirely for `editor`.
 */
export async function getSidebarBadges(
  db: AppDatabase,
  role: AdminRole,
): Promise<AdminSidebarBadges> {
  const maintenanceEnabled = await readMaintenanceEnabled(db);
  let inquiriesNew = 0;

  if (hasAnyRole(role, ['super_admin', 'sales'])) {
    const rows = await db
      .select({ total: count() })
      .from(inquiries)
      .where(eq(inquiries.status, 'new'));
    inquiriesNew = Number(rows[0]?.total ?? 0);
  }

  return maintenanceEnabled ? { inquiriesNew, maintenanceEnabled: true } : { inquiriesNew };
}
