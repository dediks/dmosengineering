import { getDb } from '../../db/index.ts';
import type { AdminRole } from '../auth/rbac.ts';
import { listAuditLogs } from './audit-view.ts';
import { deleteInquiry, getInquiryDetail, listInquiries, submitInquiry, updateInquiry } from './inquiries.ts';
import {
  getCachedMaintenanceMode,
  getMaintenanceMode,
  revokeMaintenanceBypassKey,
  setMaintenanceBypassKey,
  setMaintenanceEnabled,
  updateMaintenanceContent,
} from './maintenance.ts';
import {
  countUnreadNotifications,
  getNotificationSummary,
  listUserNotifications,
  markAllNotificationsRead,
  setNotificationReadState,
} from './notifications.ts';
import type {
  CompanyProfileSetting,
  CreateUserInput,
  InquiryRoutingSetting,
  InquirySubmitInput,
  InquiryUpdateInput,
  MaintenanceContentUpdate,
  SeoDefaultsSetting,
} from './schemas.ts';
import { getSiteSettings, updateSiteSettings } from './settings.ts';
import {
  changeAdminUserRole,
  createAdminUser,
  listAdminUsers,
  listAssignableUsers,
  toggleAdminUserActive,
} from './users.ts';

/**
 * Runtime facade binding B2B inquiry, mailer, user management, site settings, and audit logs
 * to PostgreSQL. `.astro` pages and Astro Actions call this instead of importing `src/db/*`.
 */
export const operationsRuntime = {
  submitInquiry: (input: InquirySubmitInput, ipAddress?: string | null) =>
    submitInquiry(getDb(), input, { ipAddress }),
  listInquiries: (options?: { page?: number; status?: string; type?: string }) =>
    listInquiries(getDb(), options),
  getInquiry: (id: string) => getInquiryDetail(getDb(), id),
  updateInquiry: (input: InquiryUpdateInput, actor: { userId: string; ipAddress?: string | null }) =>
    updateInquiry(getDb(), input, actor),
  deleteInquiry: (input: { id: string; actorUserId: string; ipAddress?: string | null }) =>
    deleteInquiry(getDb(), input),

  listUsers: () => listAdminUsers(getDb()),
  listAssignableUsers: () => listAssignableUsers(getDb()),
  createUser: (input: CreateUserInput, actor: { userId: string; ipAddress?: string | null }) =>
    createAdminUser(getDb(), input, actor),
  changeUserRole: (input: {
    targetUserId: string;
    role: AdminRole;
    actorUserId: string;
    ipAddress?: string | null;
  }) => changeAdminUserRole(getDb(), input),
  toggleUserActive: (input: {
    targetUserId: string;
    isActive: boolean;
    actorUserId: string;
    ipAddress?: string | null;
  }) => toggleAdminUserActive(getDb(), input),

  getSettings: () => getSiteSettings(getDb()),
  updateSettings: (
    input: {
      companyProfile?: CompanyProfileSetting;
      seoDefaults?: SeoDefaultsSetting;
      inquiryRouting?: InquiryRoutingSetting;
    },
    actor: { userId: string; ipAddress?: string | null },
  ) => updateSiteSettings(getDb(), input, actor),

  getMaintenanceMode: () => getMaintenanceMode(getDb()),
  getCachedMaintenanceMode: () => getCachedMaintenanceMode(() => getMaintenanceMode(getDb())),
  updateMaintenanceContent: (
    input: MaintenanceContentUpdate,
    actor: { userId: string; ipAddress?: string | null },
  ) => updateMaintenanceContent(getDb(), input, actor),
  setMaintenanceEnabled: (
    enabled: boolean,
    actor: { userId: string; ipAddress?: string | null },
  ) => setMaintenanceEnabled(getDb(), enabled, actor),
  setMaintenanceBypassKey: (
    plainKey: string,
    actor: { userId: string; ipAddress?: string | null },
  ) => setMaintenanceBypassKey(getDb(), plainKey, actor),
  revokeMaintenanceBypassKey: (actor: { userId: string; ipAddress?: string | null }) =>
    revokeMaintenanceBypassKey(getDb(), actor),

  listAuditLogs: (options?: { page?: number; actionFilter?: string; entityType?: string }) =>
    listAuditLogs(getDb(), options),

  countUnreadNotifications: (userId: string, role: AdminRole) =>
    countUnreadNotifications(getDb(), userId, role),
  getNotificationSummary: (input: {
    readonly userId: string;
    readonly role: AdminRole;
    readonly limit?: number;
    readonly unreadOnly?: boolean;
    readonly since?: Date | null;
  }) => getNotificationSummary(getDb(), input),
  listUserNotifications: (input: {
    readonly userId: string;
    readonly role: AdminRole;
    readonly page?: number;
    readonly status?: 'all' | 'unread';
    readonly category?: string;
  }) => listUserNotifications(getDb(), input),
  setNotificationReadState: (input: {
    readonly userId: string;
    readonly role: AdminRole;
    readonly notificationId: string;
    readonly read: boolean;
  }) => setNotificationReadState(getDb(), input),
  markAllNotificationsRead: (input: { readonly userId: string; readonly role: AdminRole }) =>
    markAllNotificationsRead(getDb(), input),
};
