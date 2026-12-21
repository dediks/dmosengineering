import type { AppDatabase } from '../../db/index.ts';
import { auditLogs } from '../../db/schema/index.ts';
import { redactSensitiveData } from '../security/pii-masker.ts';

export const AUDIT_ACTIONS = {
  loginSuccess: 'auth.login_success',
  loginFailed: 'auth.login_failed',
  loginBlocked: 'auth.login_blocked',
  logout: 'auth.logout',
  userDeactivate: 'user.deactivate',
  userActivate: 'user.activate',
} as const;

export interface AuditEntry {
  readonly actorUserId?: string | null;
  readonly action: string;
  readonly entityType?: string | null;
  readonly entityId?: string | null;
  readonly metadata?: Record<string, unknown>;
  readonly ipAddress?: string | null;
}

/**
 * Appends an immutable audit row. Metadata is passed through `redactSensitiveData`
 * so credentials, tokens, hashes are `[REDACTED]` and email/phone values are masked.
 */
export async function recordAuditLog(db: AppDatabase, entry: AuditEntry): Promise<void> {
  const metadata = (redactSensitiveData(entry.metadata ?? {}) ?? {}) as Record<string, unknown>;

  await db.insert(auditLogs).values({
    actorUserId: entry.actorUserId ?? null,
    action: entry.action.slice(0, 120),
    entityType: entry.entityType?.slice(0, 80) ?? null,
    entityId: entry.entityId?.slice(0, 120) ?? null,
    metadataJson: metadata,
    ipAddress: entry.ipAddress?.slice(0, 64) ?? null,
  });
}
