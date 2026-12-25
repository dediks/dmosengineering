import { and, asc, count, eq } from 'drizzle-orm';
import type { AppDatabase } from '../../db/index.ts';
import { sessions, users } from '../../db/schema/index.ts';
import { recordAuditLog } from '../auth/audit.ts';
import { hashPassword } from '../auth/password.ts';
import type { AdminRole } from '../auth/rbac.ts';
import { revokeAllUserSessions } from '../auth/session.ts';
import { CatalogError } from '../catalog/errors.ts';
import { extractPgErrorCode } from '../catalog/pg-errors.ts';
import { maskEmail } from '../security/pii-masker.ts';
import { notifyUserChanged } from './notifications.ts';
import type { CreateUserInput } from './schemas.ts';

export interface MaskedUserListItem {
  readonly id: string;
  readonly emailMasked: string;
  readonly fullName: string;
  readonly role: AdminRole;
  readonly isActive: boolean;
  readonly lastLoginAt: Date | null;
  readonly activeSessionCount: number;
}

export async function listAdminUsers(db: AppDatabase): Promise<MaskedUserListItem[]> {
  const [rows, sessionCounts] = await Promise.all([
    db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        isActive: users.isActive,
        lastLoginAt: users.lastLoginAt,
      })
      .from(users)
      .orderBy(asc(users.role), asc(users.fullName)),
    db
      .select({ userId: sessions.userId, total: count() })
      .from(sessions)
      .groupBy(sessions.userId),
  ]);

  const sMap = new Map<string, number>(sessionCounts.map((s) => [s.userId, s.total]));

  return rows.map((row) => ({
    id: row.id,
    emailMasked: maskEmail(row.email),
    fullName: row.fullName,
    role: row.role,
    isActive: row.isActive,
    lastLoginAt: row.lastLoginAt,
    activeSessionCount: sMap.get(row.id) ?? 0,
  }));
}

export async function listAssignableUsers(db: AppDatabase): Promise<{ readonly id: string; readonly fullName: string; readonly role: AdminRole }[]> {
  return db
    .select({ id: users.id, fullName: users.fullName, role: users.role })
    .from(users)
    .where(eq(users.isActive, true))
    .orderBy(asc(users.fullName));
}

export async function createAdminUser(
  db: AppDatabase,
  input: CreateUserInput,
  actor: { readonly userId: string; readonly ipAddress?: string | null },
  options?: { readonly argon2MemoryKiB?: number },
): Promise<{ readonly id: string }> {
  const passwordHash = await hashPassword(
    input.password,
    options?.argon2MemoryKiB ? { memoryKiB: options.argon2MemoryKiB, passes: 1 } : undefined,
  );

  try {
    const created = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(users)
        .values({
          email: input.email,
          fullName: input.fullName,
          role: input.role,
          passwordHash,
          isActive: true,
        })
        .returning({ id: users.id });

      await recordAuditLog(tx as unknown as AppDatabase, {
        actorUserId: actor.userId,
        action: 'user.create',
        entityType: 'user',
        entityId: inserted!.id,
        metadata: { email: input.email, role: input.role },
        ipAddress: actor.ipAddress ?? null,
      });

      return { id: inserted!.id };
    });

    await notifyUserChanged(db, {
      targetUserId: created.id,
      fullName: input.fullName,
      email: input.email,
      changeKind: 'created',
      role: input.role,
      actorUserId: actor.userId,
    });

    return created;
  } catch (err) {
    if (extractPgErrorCode(err) === '23505') {
      throw new CatalogError('DUPLICATE', 'An account with this email already exists.', {
        email: 'Email is already registered.',
      });
    }
    throw err;
  }
}

export async function changeAdminUserRole(
  db: AppDatabase,
  input: {
    readonly targetUserId: string;
    readonly role: AdminRole;
    readonly actorUserId: string;
    readonly ipAddress?: string | null;
  },
): Promise<void> {
  const [target] = await db.select().from(users).where(eq(users.id, input.targetUserId)).limit(1);
  if (!target) throw new CatalogError('NOT_FOUND', 'User not found.');

  if (target.role === 'super_admin' && input.role !== 'super_admin') {
    const [activeRoots] = await db
      .select({ total: count() })
      .from(users)
      .where(and(eq(users.role, 'super_admin'), eq(users.isActive, true)));
    if ((activeRoots?.total ?? 0) <= 1 && target.isActive) {
      throw new CatalogError('IN_USE', 'Cannot demote the last active super_admin account.');
    }
  }

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ role: input.role, updatedAt: new Date() })
      .where(eq(users.id, input.targetUserId));
    await recordAuditLog(tx as unknown as AppDatabase, {
      actorUserId: input.actorUserId,
      action: 'user.role_change',
      entityType: 'user',
      entityId: input.targetUserId,
      metadata: { previousRole: target.role, nextRole: input.role },
      ipAddress: input.ipAddress ?? null,
    });
  });

  if (target.role !== input.role) {
    await notifyUserChanged(db, {
      targetUserId: target.id,
      fullName: target.fullName,
      email: target.email,
      changeKind: 'role_changed',
      role: input.role,
      previousRole: target.role,
      actorUserId: input.actorUserId,
    });
  }
}

export async function toggleAdminUserActive(
  db: AppDatabase,
  input: {
    readonly targetUserId: string;
    readonly isActive: boolean;
    readonly actorUserId: string;
    readonly ipAddress?: string | null;
  },
): Promise<{ readonly revokedSessions: number }> {
  const [target] = await db.select().from(users).where(eq(users.id, input.targetUserId)).limit(1);
  if (!target) throw new CatalogError('NOT_FOUND', 'User not found.');

  if (!input.isActive && target.id === input.actorUserId) {
    throw new CatalogError('VALIDATION', 'You cannot deactivate your own active session.');
  }
  if (!input.isActive && target.role === 'super_admin') {
    const [activeRoots] = await db
      .select({ total: count() })
      .from(users)
      .where(and(eq(users.role, 'super_admin'), eq(users.isActive, true)));
    if ((activeRoots?.total ?? 0) <= 1) {
      throw new CatalogError('IN_USE', 'Cannot deactivate the last active super_admin account.');
    }
  }

  await db
    .update(users)
    .set({ isActive: input.isActive, updatedAt: new Date() })
    .where(eq(users.id, input.targetUserId));

  const revokedSessions = input.isActive ? 0 : await revokeAllUserSessions(db, input.targetUserId);

  await recordAuditLog(db, {
    actorUserId: input.actorUserId,
    action: input.isActive ? 'user.activate' : 'user.deactivate',
    entityType: 'user',
    entityId: input.targetUserId,
    metadata: { revokedSessions },
    ipAddress: input.ipAddress ?? null,
  });

  if (target.isActive !== input.isActive) {
    await notifyUserChanged(db, {
      targetUserId: target.id,
      fullName: target.fullName,
      email: target.email,
      changeKind: input.isActive ? 'activated' : 'deactivated',
      role: target.role,
      actorUserId: input.actorUserId,
    });
  }

  return { revokedSessions };
}
