import crypto from 'node:crypto';
import {
  and,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  notExists,
  or,
} from 'drizzle-orm';
import type { AppDatabase } from '../../db/index.ts';
import { notificationRecipients, notifications, users } from '../../db/schema/index.ts';
import { getSidebarBadges } from '../admin/dashboard.ts';
import type { AdminRole } from '../auth/rbac.ts';
import { maskEmail } from '../security/pii-masker.ts';

export const NOTIFICATION_EVENT_KEYS = {
  inquiryCreated: 'inquiry.created',
  inquiryAssigned: 'inquiry.assigned',
  inquiryStatusChanged: 'inquiry.status_changed',
  maintenanceToggled: 'system.maintenance_toggled',
  smtpFailed: 'system.smtp_failed',
  loginBlocked: 'security.login_blocked',
  userChanged: 'security.user_changed',
} as const;

export type NotificationEventKey =
  (typeof NOTIFICATION_EVENT_KEYS)[keyof typeof NOTIFICATION_EVENT_KEYS];

export const NOTIFICATION_CATEGORIES = ['inquiry', 'system', 'security'] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const NOTIFICATION_SEVERITIES = ['info', 'success', 'warning', 'critical'] as const;
export type NotificationSeverity = (typeof NOTIFICATION_SEVERITIES)[number];

export const NOTIFICATION_PAGE_SIZE = 20;
export const NOTIFICATION_RETENTION_DAYS = 90;
export const LOGIN_BLOCKED_DEDUPE_WINDOW_MS = 15 * 60_000;
const PRUNE_INTERVAL_MS = 60 * 60_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let lastPruneAttemptMs = 0;

export interface AdminNotificationItem {
  readonly id: string;
  readonly eventKey: string;
  readonly category: NotificationCategory;
  readonly severity: NotificationSeverity;
  readonly isHighPriority: boolean;
  readonly title: string;
  readonly body: string;
  readonly actionUrl: string | null;
  readonly readAt: string | null;
  readonly isRead: boolean;
  readonly createdAt: string;
}

export interface NotificationSummaryPayload {
  readonly unreadCount: number;
  readonly items: readonly AdminNotificationItem[];
  readonly badges: {
    readonly inquiriesNew: number;
    readonly maintenanceEnabled: boolean;
  };
  readonly serverTime: string;
}

export interface NotificationListResult {
  readonly items: readonly AdminNotificationItem[];
  readonly total: number;
  readonly unreadCount: number;
  readonly page: number;
}

export interface CreateNotificationInput {
  readonly eventKey: NotificationEventKey;
  readonly category: NotificationCategory;
  readonly severity?: NotificationSeverity;
  readonly isHighPriority?: boolean;
  readonly title: string;
  readonly body: string;
  readonly entityType?: string | null;
  readonly entityId?: string | null;
  readonly dedupeKey?: string | null;
  readonly dedupeWindowMs?: number;
  readonly actorUserId?: string | null;
  readonly targetRoles?: readonly AdminRole[];
  readonly includeUserIds?: readonly string[];
  readonly excludeUserId?: string | null;
  readonly now?: Date;
}

/**
 * Defense-in-depth RBAC category filter: even if a user's role is later downgraded,
 * they can never read notifications outside their current role's allowed categories.
 */
export function getAllowedNotificationCategoriesForRole(
  role: AdminRole,
): readonly NotificationCategory[] {
  if (role === 'super_admin') return ['inquiry', 'system', 'security'];
  if (role === 'sales') return ['inquiry', 'system'];
  return ['system'];
}

/**
 * Resolves a role-safe target URL at read time so no role ever receives a link that
 * leads to a `403 Forbidden` screen or leaks unauthorized routes.
 */
export function resolveNotificationActionUrl(
  eventKey: string,
  entityId: string | null | undefined,
  viewerRole: AdminRole,
): string | null {
  const safeEntityId = entityId && UUID_RE.test(entityId) ? entityId : null;

  switch (eventKey) {
    case NOTIFICATION_EVENT_KEYS.inquiryCreated:
    case NOTIFICATION_EVENT_KEYS.inquiryAssigned:
    case NOTIFICATION_EVENT_KEYS.inquiryStatusChanged:
    case NOTIFICATION_EVENT_KEYS.smtpFailed:
      if (viewerRole === 'super_admin' || viewerRole === 'sales') {
        return safeEntityId
          ? `/admin/sales/inquiries/${safeEntityId}`
          : '/admin/sales/inquiries';
      }
      return null;
    case NOTIFICATION_EVENT_KEYS.maintenanceToggled:
      return viewerRole === 'super_admin' ? '/admin/system/settings?tab=maintenance' : '/admin';
    case NOTIFICATION_EVENT_KEYS.loginBlocked:
      return viewerRole === 'super_admin'
        ? '/admin/system/audit-logs?action=auth.login_blocked'
        : null;
    case NOTIFICATION_EVENT_KEYS.userChanged:
      return viewerRole === 'super_admin' ? '/admin/system/users' : null;
    default:
      return null;
  }
}

function clampText(value: string, maxLength: number): string {
  const clean = value.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, Math.max(1, maxLength - 1)).trimEnd()}…`;
}

function formatInquiryTypeLabel(type: string): string {
  switch (type) {
    case 'request_quote':
      return 'quote request';
    case 'oem_custom_project':
      return 'OEM custom project inquiry';
    case 'technical_question':
      return 'technical question';
    default:
      return 'general inquiry';
  }
}

function formatInquiryStatusLabel(status: string): string {
  switch (status) {
    case 'new':
      return 'New';
    case 'in_progress':
      return 'In Progress';
    case 'replied':
      return 'Replied';
    case 'closed':
      return 'Closed';
    default:
      return status;
  }
}

function formatRoleLabel(role: AdminRole): string {
  switch (role) {
    case 'super_admin':
      return 'Super Admin';
    case 'editor':
      return 'Editor';
    case 'sales':
      return 'Sales';
  }
}

async function resolveRecipientUserIds(
  db: AppDatabase,
  input: {
    readonly targetRoles?: readonly AdminRole[];
    readonly includeUserIds?: readonly string[];
    readonly excludeUserId?: string | null;
  },
): Promise<string[]> {
  const roles = input.targetRoles?.length ? [...new Set(input.targetRoles)] : [];
  const explicitIds = input.includeUserIds?.length
    ? [...new Set(input.includeUserIds.filter((id) => UUID_RE.test(id)))]
    : [];

  if (roles.length === 0 && explicitIds.length === 0) {
    return [];
  }

  const scopeCondition =
    roles.length > 0 && explicitIds.length > 0
      ? or(inArray(users.role, roles), inArray(users.id, explicitIds))
      : roles.length > 0
        ? inArray(users.role, roles)
        : inArray(users.id, explicitIds);

  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.isActive, true), scopeCondition));

  const excludeId = input.excludeUserId ?? null;
  const uniqueIds = new Set<string>();
  for (const row of rows) {
    if (excludeId && row.id === excludeId) continue;
    uniqueIds.add(row.id);
  }
  return Array.from(uniqueIds);
}

/**
 * Deletes per-user read notification deliveries older than `NOTIFICATION_RETENTION_DAYS` (90 days),
 * then deletes parent `notifications` rows that no longer have any recipients.
 */
export async function pruneExpiredReadNotifications(
  db: AppDatabase,
  now: Date = new Date(),
  retentionDays: number = NOTIFICATION_RETENTION_DAYS,
): Promise<{ readonly deletedDeliveries: number; readonly deletedNotifications: number }> {
  const cutoff = new Date(now.getTime() - retentionDays * 24 * 60 * 60 * 1000);

  const removedDeliveries = await db
    .delete(notificationRecipients)
    .where(and(isNotNull(notificationRecipients.readAt), lt(notificationRecipients.readAt, cutoff)))
    .returning({ id: notificationRecipients.id });

  const removedParents = await db
    .delete(notifications)
    .where(
      notExists(
        db
          .select({ id: notificationRecipients.id })
          .from(notificationRecipients)
          .where(eq(notificationRecipients.notificationId, notifications.id)),
      ),
    )
    .returning({ id: notifications.id });

  return {
    deletedDeliveries: removedDeliveries.length,
    deletedNotifications: removedParents.length,
  };
}

function maybePruneReadNotifications(db: AppDatabase, now: Date): void {
  const nowMs = now.getTime();
  if (nowMs - lastPruneAttemptMs < PRUNE_INTERVAL_MS) return;
  lastPruneAttemptMs = nowMs;

  void pruneExpiredReadNotifications(db, now).catch((err) => {
    const errName = err instanceof Error ? err.name : 'PruneError';
    console.error(`[notifications] Retention prune skipped (${errName}).`);
  });
}

/**
 * Creates a normalized notification event and fans out per-user recipient rows atomically.
 * Honors optional `dedupeKey` + `dedupeWindowMs` and skips creating orphan events when
 * zero eligible recipients exist (e.g., solo admin self-action).
 */
export async function createNotification(
  db: AppDatabase,
  input: CreateNotificationInput,
): Promise<{ readonly created: boolean; readonly notificationId: string | null; readonly recipientCount: number }> {
  const now = input.now ?? new Date();
  const dedupeKey = input.dedupeKey ? clampText(input.dedupeKey, 160) : null;

  if (dedupeKey && input.dedupeWindowMs && input.dedupeWindowMs > 0) {
    const windowCutoff = new Date(now.getTime() - input.dedupeWindowMs);
    const existing = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(and(eq(notifications.dedupeKey, dedupeKey), gte(notifications.createdAt, windowCutoff)))
      .limit(1);
    if (existing.length > 0) {
      return { created: false, notificationId: null, recipientCount: 0 };
    }
  }

  const recipientIds = await resolveRecipientUserIds(db, {
    targetRoles: input.targetRoles,
    includeUserIds: input.includeUserIds,
    excludeUserId: input.excludeUserId,
  });

  if (recipientIds.length === 0) {
    return { created: false, notificationId: null, recipientCount: 0 };
  }

  const safeEntityId =
    input.entityId && UUID_RE.test(input.entityId) ? input.entityId : null;
  const safeActorId =
    input.actorUserId && UUID_RE.test(input.actorUserId) ? input.actorUserId : null;

  const notificationId = await db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(notifications)
      .values({
        eventKey: input.eventKey,
        category: input.category,
        severity: input.severity ?? 'info',
        isHighPriority: Boolean(input.isHighPriority),
        title: clampText(input.title, 180),
        body: clampText(input.body, 500),
        entityType: input.entityType ? clampText(input.entityType, 64) : null,
        entityId: safeEntityId,
        dedupeKey,
        actorUserId: safeActorId,
        createdAt: now,
      })
      .returning({ id: notifications.id });

    const createdId = inserted!.id;
    await tx.insert(notificationRecipients).values(
      recipientIds.map((userId) => ({
        notificationId: createdId,
        userId,
        createdAt: now,
      })),
    );
    return createdId;
  });

  maybePruneReadNotifications(db, now);
  return { created: true, notificationId, recipientCount: recipientIds.length };
}

/**
 * Fail-safe dispatcher used inside business workflows so notification errors never break
 * primary B2B inquiry persistence, authentication, maintenance toggles, or user management.
 */
export async function dispatchNotificationSafely(
  db: AppDatabase,
  input: CreateNotificationInput,
): Promise<void> {
  try {
    await createNotification(db, input);
  } catch (err) {
    const errName = err instanceof Error ? err.name : 'NotificationError';
    console.error(`[notifications] Dispatch skipped (${errName}).`);
  }
}

// ============================================================================
// Typed Domain Event Dispatchers (PII-Masked & RBAC-Scoped)
// ============================================================================

export async function notifyInquiryCreated(
  db: AppDatabase,
  input: {
    readonly inquiryId: string;
    readonly referenceNo: string;
    readonly companyName: string;
    readonly inquiryType: string;
    readonly country: string;
  },
): Promise<void> {
  await dispatchNotificationSafely(db, {
    eventKey: NOTIFICATION_EVENT_KEYS.inquiryCreated,
    category: 'inquiry',
    severity: 'info',
    isHighPriority: true,
    title: `New B2B inquiry · ${input.referenceNo}`,
    body: `${input.companyName} (${input.country}) submitted a ${formatInquiryTypeLabel(input.inquiryType)}.`,
    entityType: 'inquiry',
    entityId: input.inquiryId,
    targetRoles: ['super_admin', 'sales'],
  });
}

export async function notifyInquiryAssigned(
  db: AppDatabase,
  input: {
    readonly inquiryId: string;
    readonly referenceNo: string;
    readonly companyName: string;
    readonly assigneeUserId: string;
    readonly actorUserId: string;
  },
): Promise<void> {
  await dispatchNotificationSafely(db, {
    eventKey: NOTIFICATION_EVENT_KEYS.inquiryAssigned,
    category: 'inquiry',
    severity: 'info',
    isHighPriority: true,
    title: `Inquiry assigned · ${input.referenceNo}`,
    body: `${input.companyName} inquiry was assigned for follow-up.`,
    entityType: 'inquiry',
    entityId: input.inquiryId,
    actorUserId: input.actorUserId,
    targetRoles: ['super_admin'],
    includeUserIds: [input.assigneeUserId],
    excludeUserId: input.actorUserId,
  });
}

export async function notifyInquiryStatusChanged(
  db: AppDatabase,
  input: {
    readonly inquiryId: string;
    readonly referenceNo: string;
    readonly companyName: string;
    readonly previousStatus: string;
    readonly nextStatus: string;
    readonly assignedTo: string | null;
    readonly actorUserId: string;
  },
): Promise<void> {
  const prevLabel = formatInquiryStatusLabel(input.previousStatus);
  const nextLabel = formatInquiryStatusLabel(input.nextStatus);
  await dispatchNotificationSafely(db, {
    eventKey: NOTIFICATION_EVENT_KEYS.inquiryStatusChanged,
    category: 'inquiry',
    severity: input.nextStatus === 'replied' || input.nextStatus === 'closed' ? 'success' : 'info',
    isHighPriority: false,
    title: `Inquiry ${nextLabel.toLowerCase()} · ${input.referenceNo}`,
    body: `${input.companyName} changed from ${prevLabel} to ${nextLabel}.`,
    entityType: 'inquiry',
    entityId: input.inquiryId,
    actorUserId: input.actorUserId,
    targetRoles: ['super_admin'],
    includeUserIds: input.assignedTo ? [input.assignedTo] : [],
    excludeUserId: input.actorUserId,
  });
}

export async function notifyMaintenanceToggled(
  db: AppDatabase,
  input: {
    readonly enabled: boolean;
    readonly actorUserId: string;
  },
): Promise<void> {
  await dispatchNotificationSafely(db, {
    eventKey: NOTIFICATION_EVENT_KEYS.maintenanceToggled,
    category: 'system',
    severity: input.enabled ? 'warning' : 'success',
    isHighPriority: true,
    title: input.enabled ? 'Maintenance mode enabled (503)' : 'Maintenance mode disabled',
    body: input.enabled
      ? 'Public site requests now receive an HTTP 503 maintenance notice. Admin console stays online.'
      : 'Public website access has been restored to normal operation.',
    entityType: 'site_settings',
    actorUserId: input.actorUserId,
    targetRoles: ['super_admin', 'editor', 'sales'],
    excludeUserId: input.actorUserId,
  });
}

export async function notifySmtpDeliveryFailed(
  db: AppDatabase,
  input: {
    readonly inquiryId: string;
    readonly referenceNo: string;
    readonly companyName: string;
  },
): Promise<void> {
  await dispatchNotificationSafely(db, {
    eventKey: NOTIFICATION_EVENT_KEYS.smtpFailed,
    category: 'system',
    severity: 'warning',
    isHighPriority: true,
    title: `Inquiry email delivery failed · ${input.referenceNo}`,
    body: `Inquiry from ${input.companyName} was saved safely, but SMTP notification failed. Review it directly.`,
    entityType: 'inquiry',
    entityId: input.inquiryId,
    targetRoles: ['super_admin'],
  });
}

export async function notifyLoginBlocked(
  db: AppDatabase,
  input: {
    readonly email: string;
    readonly ipAddress: string;
    readonly now?: Date;
  },
): Promise<void> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const emailDigest = crypto
    .createHash('sha256')
    .update(normalizedEmail, 'utf8')
    .digest('hex')
    .slice(0, 16);
  const masked = maskEmail(normalizedEmail);
  const safeIp = clampText(input.ipAddress || 'unknown', 45);

  await dispatchNotificationSafely(db, {
    eventKey: NOTIFICATION_EVENT_KEYS.loginBlocked,
    category: 'security',
    severity: 'critical',
    isHighPriority: true,
    title: 'Sign-in rate limit triggered',
    body: `Blocked repeated failed sign-in attempts for ${masked} from ${safeIp}.`,
    entityType: 'user',
    dedupeKey: `login_blocked:${safeIp}:${emailDigest}`,
    dedupeWindowMs: LOGIN_BLOCKED_DEDUPE_WINDOW_MS,
    targetRoles: ['super_admin'],
    now: input.now,
  });
}

export async function notifyUserChanged(
  db: AppDatabase,
  input: {
    readonly targetUserId: string;
    readonly fullName: string;
    readonly email: string;
    readonly changeKind: 'created' | 'role_changed' | 'activated' | 'deactivated';
    readonly role: AdminRole;
    readonly previousRole?: AdminRole;
    readonly actorUserId: string;
  },
): Promise<void> {
  const masked = maskEmail(input.email);
  const roleLabel = formatRoleLabel(input.role);

  let title: string;
  let body: string;
  let severity: NotificationSeverity = 'info';

  if (input.changeKind === 'created') {
    title = `Admin user created · ${input.fullName}`;
    body = `Added ${roleLabel} account (${masked}).`;
    severity = 'success';
  } else if (input.changeKind === 'role_changed') {
    const prevLabel = input.previousRole ? formatRoleLabel(input.previousRole) : 'previous role';
    title = `Admin role updated · ${input.fullName}`;
    body = `${masked} role changed from ${prevLabel} to ${roleLabel}.`;
    severity = 'warning';
  } else if (input.changeKind === 'activated') {
    title = `Admin user activated · ${input.fullName}`;
    body = `${masked} (${roleLabel}) account access was restored.`;
    severity = 'success';
  } else {
    title = `Admin user deactivated · ${input.fullName}`;
    body = `${masked} (${roleLabel}) was deactivated and active sessions were revoked.`;
    severity = 'warning';
  }

  await dispatchNotificationSafely(db, {
    eventKey: NOTIFICATION_EVENT_KEYS.userChanged,
    category: 'security',
    severity,
    isHighPriority: false,
    title,
    body,
    entityType: 'user',
    entityId: input.targetUserId,
    actorUserId: input.actorUserId,
    targetRoles: ['super_admin'],
    excludeUserId: input.actorUserId,
  });
}

// ============================================================================
// Per-User Queries & Ownership-Locked Mutations
// ============================================================================

function mapNotificationRow(
  row: {
    readonly notificationId: string;
    readonly eventKey: string;
    readonly category: NotificationCategory;
    readonly severity: NotificationSeverity;
    readonly isHighPriority: boolean;
    readonly title: string;
    readonly body: string;
    readonly entityId: string | null;
    readonly readAt: Date | null;
    readonly createdAt: Date;
  },
  viewerRole: AdminRole,
): AdminNotificationItem {
  return {
    id: row.notificationId,
    eventKey: row.eventKey,
    category: row.category,
    severity: row.severity,
    isHighPriority: row.isHighPriority,
    title: row.title,
    body: row.body,
    actionUrl: resolveNotificationActionUrl(row.eventKey, row.entityId, viewerRole),
    readAt: row.readAt ? row.readAt.toISOString() : null,
    isRead: row.readAt !== null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function countUnreadNotifications(
  db: AppDatabase,
  userId: string,
  role: AdminRole,
): Promise<number> {
  const allowedCategories = getAllowedNotificationCategoriesForRole(role);
  const [row] = await db
    .select({ total: count() })
    .from(notificationRecipients)
    .innerJoin(notifications, eq(notificationRecipients.notificationId, notifications.id))
    .where(
      and(
        eq(notificationRecipients.userId, userId),
        isNull(notificationRecipients.readAt),
        inArray(notifications.category, [...allowedCategories]),
      ),
    );
  return row?.total ?? 0;
}

export async function getNotificationSummary(
  db: AppDatabase,
  input: {
    readonly userId: string;
    readonly role: AdminRole;
    readonly limit?: number;
    readonly unreadOnly?: boolean;
    readonly since?: Date | null;
  },
): Promise<NotificationSummaryPayload> {
  const limit = Math.min(30, Math.max(1, Math.floor(input.limit ?? 15)));
  const allowedCategories = getAllowedNotificationCategoriesForRole(input.role);

  const itemFilters = [
    eq(notificationRecipients.userId, input.userId),
    inArray(notifications.category, [...allowedCategories]),
  ];
  if (input.unreadOnly) {
    itemFilters.push(isNull(notificationRecipients.readAt));
  }
  if (input.since) {
    itemFilters.push(gt(notifications.createdAt, input.since));
  }

  const [unreadCount, rows, badges] = await Promise.all([
    countUnreadNotifications(db, input.userId, input.role),
    db
      .select({
        notificationId: notifications.id,
        eventKey: notifications.eventKey,
        category: notifications.category,
        severity: notifications.severity,
        isHighPriority: notifications.isHighPriority,
        title: notifications.title,
        body: notifications.body,
        entityId: notifications.entityId,
        readAt: notificationRecipients.readAt,
        createdAt: notifications.createdAt,
      })
      .from(notificationRecipients)
      .innerJoin(notifications, eq(notificationRecipients.notificationId, notifications.id))
      .where(and(...itemFilters))
      .orderBy(desc(notifications.createdAt))
      .limit(limit),
    getSidebarBadges(db, input.role),
  ]);

  return {
    unreadCount,
    items: rows.map((row) => mapNotificationRow(row, input.role)),
    badges: {
      inquiriesNew: badges.inquiriesNew,
      maintenanceEnabled: Boolean(badges.maintenanceEnabled),
    },
    serverTime: new Date().toISOString(),
  };
}

export async function listUserNotifications(
  db: AppDatabase,
  input: {
    readonly userId: string;
    readonly role: AdminRole;
    readonly page?: number;
    readonly status?: 'all' | 'unread';
    readonly category?: string;
  },
): Promise<NotificationListResult> {
  const page = Math.max(1, Math.floor(input.page ?? 1));
  const allowedCategories = getAllowedNotificationCategoriesForRole(input.role);

  const filters = [
    eq(notificationRecipients.userId, input.userId),
    inArray(notifications.category, [...allowedCategories]),
  ];

  if (input.status === 'unread') {
    filters.push(isNull(notificationRecipients.readAt));
  }

  if (
    input.category &&
    (allowedCategories as readonly string[]).includes(input.category)
  ) {
    filters.push(eq(notifications.category, input.category as NotificationCategory));
  }

  const whereClause = and(...filters);

  const [totalRows, unreadCount, rows] = await Promise.all([
    db
      .select({ total: count() })
      .from(notificationRecipients)
      .innerJoin(notifications, eq(notificationRecipients.notificationId, notifications.id))
      .where(whereClause),
    countUnreadNotifications(db, input.userId, input.role),
    db
      .select({
        notificationId: notifications.id,
        eventKey: notifications.eventKey,
        category: notifications.category,
        severity: notifications.severity,
        isHighPriority: notifications.isHighPriority,
        title: notifications.title,
        body: notifications.body,
        entityId: notifications.entityId,
        readAt: notificationRecipients.readAt,
        createdAt: notifications.createdAt,
      })
      .from(notificationRecipients)
      .innerJoin(notifications, eq(notificationRecipients.notificationId, notifications.id))
      .where(whereClause)
      .orderBy(desc(notifications.createdAt))
      .limit(NOTIFICATION_PAGE_SIZE)
      .offset((page - 1) * NOTIFICATION_PAGE_SIZE),
  ]);

  return {
    items: rows.map((row) => mapNotificationRow(row, input.role)),
    total: totalRows[0]?.total ?? 0,
    unreadCount,
    page,
  };
}

/**
 * Marks a single notification read/unread strictly for `userId` (per-user ownership enforced).
 */
export async function setNotificationReadState(
  db: AppDatabase,
  input: {
    readonly userId: string;
    readonly role: AdminRole;
    readonly notificationId: string;
    readonly read: boolean;
  },
): Promise<{ readonly updated: boolean; readonly unreadCount: number }> {
  if (!UUID_RE.test(input.notificationId)) {
    const unreadCount = await countUnreadNotifications(db, input.userId, input.role);
    return { updated: false, unreadCount };
  }

  const updatedRows = await db
    .update(notificationRecipients)
    .set({ readAt: input.read ? new Date() : null })
    .where(
      and(
        eq(notificationRecipients.userId, input.userId),
        eq(notificationRecipients.notificationId, input.notificationId),
      ),
    )
    .returning({ id: notificationRecipients.id });

  const unreadCount = await countUnreadNotifications(db, input.userId, input.role);
  return { updated: updatedRows.length > 0, unreadCount };
}

/**
 * Marks all unread notifications for `userId` as read (strictly per-user scoped).
 */
export async function markAllNotificationsRead(
  db: AppDatabase,
  input: { readonly userId: string; readonly role: AdminRole },
): Promise<{ readonly updatedCount: number; readonly unreadCount: number }> {
  const updatedRows = await db
    .update(notificationRecipients)
    .set({ readAt: new Date() })
    .where(
      and(eq(notificationRecipients.userId, input.userId), isNull(notificationRecipients.readAt)),
    )
    .returning({ id: notificationRecipients.id });

  const unreadCount = await countUnreadNotifications(db, input.userId, input.role);
  return { updatedCount: updatedRows.length, unreadCount };
}
