import { eq } from 'drizzle-orm';
import type { AppDatabase } from '../../db/index.ts';
import { users } from '../../db/schema/index.ts';
import { AUDIT_ACTIONS, recordAuditLog } from './audit.ts';
import { revokeAllUserSessions } from './session.ts';

/**
 * Activates / deactivates an admin account. Deactivation immediately revokes
 * every server-side session of that user (no waiting for idle/absolute expiry).
 * Admin UI for this lands in M3.2 (`/admin/users`).
 */
export async function setUserActive(
  db: AppDatabase,
  input: {
    readonly targetUserId: string;
    readonly actorUserId: string | null;
    readonly isActive: boolean;
    readonly ipAddress?: string | null;
  },
): Promise<{ readonly revokedSessions: number }> {
  const updated = await db
    .update(users)
    .set({ isActive: input.isActive, updatedAt: new Date() })
    .where(eq(users.id, input.targetUserId))
    .returning({ id: users.id });

  if (updated.length === 0) {
    throw new Error('User not found.');
  }

  const revokedSessions = input.isActive ? 0 : await revokeAllUserSessions(db, input.targetUserId);

  await recordAuditLog(db, {
    actorUserId: input.actorUserId,
    action: input.isActive ? AUDIT_ACTIONS.userActivate : AUDIT_ACTIONS.userDeactivate,
    entityType: 'user',
    entityId: input.targetUserId,
    metadata: { revokedSessions },
    ipAddress: input.ipAddress ?? null,
  });

  return { revokedSessions };
}
