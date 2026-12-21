import crypto from 'node:crypto';
import { eq, lt, or } from 'drizzle-orm';
import type { AppDatabase } from '../../db/index.ts';
import { sessions, users } from '../../db/schema/index.ts';
import { generateCsrfSeed } from '../security/csrf.ts';
import type { AdminRole } from './rbac.ts';

/** Idle timeout: session dies after 2 hours without an authenticated request. */
export const SESSION_IDLE_TIMEOUT_MS = 2 * 60 * 60 * 1000;
/** Absolute lifetime: session dies 12 hours after login regardless of activity. */
export const SESSION_ABSOLUTE_TIMEOUT_MS = 12 * 60 * 60 * 1000;
export const SESSION_ABSOLUTE_TIMEOUT_SECONDS = SESSION_ABSOLUTE_TIMEOUT_MS / 1000;
/** `last_activity_at` is refreshed at most once per interval to avoid a write per request. */
export const SESSION_ACTIVITY_TOUCH_INTERVAL_MS = 60 * 1000;

const RAW_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const MAX_USER_AGENT_LENGTH = 512;

export interface SessionUser {
  readonly id: string;
  readonly email: string;
  readonly fullName: string;
  readonly role: AdminRole;
}

export interface SessionInfo {
  readonly id: string;
  readonly csrfSecret: string;
  readonly expiresAt: Date;
}

export interface ResolvedSession {
  readonly user: SessionUser;
  readonly session: SessionInfo;
}

/** SHA-256 of the raw cookie token; only this digest is ever stored in `sessions.id`. */
export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function isWellFormedSessionToken(rawToken: unknown): rawToken is string {
  return typeof rawToken === 'string' && RAW_TOKEN_RE.test(rawToken);
}

export async function createSession(
  db: AppDatabase,
  input: {
    readonly userId: string;
    readonly ipAddress?: string | null;
    readonly userAgent?: string | null;
    readonly now?: Date;
  },
): Promise<{ readonly rawToken: string; readonly session: SessionInfo }> {
  const now = input.now ?? new Date();
  const rawToken = generateSessionToken();
  const id = hashSessionToken(rawToken);
  const csrfSecret = generateCsrfSeed();
  const expiresAt = new Date(now.getTime() + SESSION_ABSOLUTE_TIMEOUT_MS);

  await db.insert(sessions).values({
    id,
    userId: input.userId,
    csrfSecret,
    ipAddress: input.ipAddress?.slice(0, 64) ?? null,
    userAgent: input.userAgent?.slice(0, MAX_USER_AGENT_LENGTH) ?? null,
    lastActivityAt: now,
    expiresAt,
    createdAt: now,
  });

  return { rawToken, session: { id, csrfSecret, expiresAt } };
}

/**
 * Resolves the raw cookie token to an active session + user, enforcing:
 * absolute expiry, idle timeout, and `users.is_active`. Dead sessions are deleted eagerly.
 */
export async function validateSession(
  db: AppDatabase,
  rawToken: string | null | undefined,
  now: Date = new Date(),
): Promise<ResolvedSession | null> {
  if (!isWellFormedSessionToken(rawToken)) {
    return null;
  }

  const id = hashSessionToken(rawToken);
  const rows = await db
    .select({
      sessionId: sessions.id,
      csrfSecret: sessions.csrfSecret,
      lastActivityAt: sessions.lastActivityAt,
      expiresAt: sessions.expiresAt,
      userId: users.id,
      email: users.email,
      fullName: users.fullName,
      role: users.role,
      isActive: users.isActive,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.id, id))
    .limit(1);

  const row = rows[0];
  if (!row) {
    return null;
  }

  const nowMs = now.getTime();
  const absoluteExpired = row.expiresAt.getTime() <= nowMs;
  const idleExpired = row.lastActivityAt.getTime() + SESSION_IDLE_TIMEOUT_MS <= nowMs;

  if (!row.isActive || absoluteExpired || idleExpired) {
    await db.delete(sessions).where(eq(sessions.id, id));
    return null;
  }

  if (nowMs - row.lastActivityAt.getTime() >= SESSION_ACTIVITY_TOUCH_INTERVAL_MS) {
    await db.update(sessions).set({ lastActivityAt: now }).where(eq(sessions.id, id));
  }

  return {
    user: { id: row.userId, email: row.email, fullName: row.fullName, role: row.role },
    session: { id: row.sessionId, csrfSecret: row.csrfSecret, expiresAt: row.expiresAt },
  };
}

/** Deletes the session identified by the raw token. Returns the owning user id, if it existed. */
export async function revokeSessionByToken(
  db: AppDatabase,
  rawToken: string | null | undefined,
): Promise<string | null> {
  if (!isWellFormedSessionToken(rawToken)) {
    return null;
  }
  const removed = await db
    .delete(sessions)
    .where(eq(sessions.id, hashSessionToken(rawToken)))
    .returning({ userId: sessions.userId });
  return removed[0]?.userId ?? null;
}

export async function revokeAllUserSessions(db: AppDatabase, userId: string): Promise<number> {
  const removed = await db
    .delete(sessions)
    .where(eq(sessions.userId, userId))
    .returning({ id: sessions.id });
  return removed.length;
}

/** Housekeeping: removes sessions past their absolute or idle deadline. */
export async function purgeExpiredSessions(
  db: AppDatabase,
  now: Date = new Date(),
): Promise<number> {
  const removed = await db
    .delete(sessions)
    .where(
      or(
        lt(sessions.expiresAt, now),
        lt(sessions.lastActivityAt, new Date(now.getTime() - SESSION_IDLE_TIMEOUT_MS)),
      ),
    )
    .returning({ id: sessions.id });
  return removed.length;
}
