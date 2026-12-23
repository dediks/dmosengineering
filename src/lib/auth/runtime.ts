import { getDb } from '../../db/index.ts';
import {
  getDashboardStats,
  getSidebarBadges,
  type AdminSidebarBadges,
  type DashboardStats,
} from '../admin/dashboard.ts';
import { globalRateLimiter } from '../security/rate-limiter.ts';
import type { AdminRole } from './rbac.ts';
import { authenticateAdmin, logoutAdmin, type LoginInput, type LoginResult } from './service.ts';
import { validateSession, type ResolvedSession } from './session.ts';

/**
 * Runtime facade binding the auth/admin domain services to the live PostgreSQL pool and the
 * process-wide rate limiter. `.astro` pages and middleware call this; they never touch the DB.
 */
export const authRuntime = {
  resolveSession(rawToken: string): Promise<ResolvedSession | null> {
    return validateSession(getDb(), rawToken);
  },
  login(input: LoginInput): Promise<LoginResult> {
    return authenticateAdmin(getDb(), globalRateLimiter, input);
  },
  logout(input: { readonly rawToken: string; readonly ipAddress?: string | null }): Promise<void> {
    return logoutAdmin(getDb(), input);
  },
  dashboard(role: AdminRole): Promise<DashboardStats> {
    return getDashboardStats(getDb(), role);
  },
  sidebarBadges(role: AdminRole): Promise<AdminSidebarBadges> {
    return getSidebarBadges(getDb(), role);
  },
};
