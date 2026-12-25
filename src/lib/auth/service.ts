import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { AppDatabase } from '../../db/index.ts';
import { users } from '../../db/schema/index.ts';
import { RATE_LIMIT_POLICIES, type SlidingWindowRateLimiter } from '../security/rate-limiter.ts';
import { notifyLoginBlocked } from '../operations/notifications.ts';
import { AUDIT_ACTIONS, recordAuditLog } from './audit.ts';
import { hashPassword, verifyPassword } from './password.ts';
import {
  createSession,
  revokeSessionByToken,
  type SessionInfo,
  type SessionUser,
} from './session.ts';

export interface LoginInput {
  readonly email: string;
  readonly password: string;
  readonly ipAddress: string;
  readonly userAgent?: string | null;
  /** Raw token of a pre-existing session cookie; revoked to force session-ID rotation. */
  readonly previousRawToken?: string | null;
}

export type LoginResult =
  | {
      readonly ok: true;
      readonly user: SessionUser;
      readonly rawToken: string;
      readonly session: SessionInfo;
    }
  | { readonly ok: false; readonly reason: 'invalid_credentials' }
  | { readonly ok: false; readonly reason: 'rate_limited'; readonly retryAfterSeconds: number };

let dummyHashPromise: Promise<string> | null = null;

/**
 * Lazily computed Argon2id hash verified when the e-mail is unknown or the account is inactive,
 * so response time does not reveal whether an account exists.
 */
function getDummyHash(): Promise<string> {
  dummyHashPromise ??= hashPassword(crypto.randomBytes(24).toString('base64url'));
  return dummyHashPromise;
}

function failureKey(ipAddress: string, email: string): string {
  const emailDigest = crypto.createHash('sha256').update(email, 'utf8').digest('hex').slice(0, 32);
  return `login-fail:${ipAddress}:${emailDigest}`;
}

/**
 * Authenticates an internal admin account.
 * - Max 5 *failed* attempts per IP+email per 15 minutes (successful login clears the counter).
 * - Constant-work Argon2id verification, generic failure reason (no account enumeration).
 * - Always issues a brand-new session (rotation) and audits success/failure without credentials.
 */
export async function authenticateAdmin(
  db: AppDatabase,
  limiter: SlidingWindowRateLimiter,
  input: LoginInput,
  now: Date = new Date(),
): Promise<LoginResult> {
  const email = input.email.trim().toLowerCase();
  const key = failureKey(input.ipAddress, email);
  const policy = RATE_LIMIT_POLICIES.login;

  const gate = limiter.peekCustom(policy, key, now.getTime());
  if (!gate.allowed) {
    await recordAuditLog(db, {
      action: AUDIT_ACTIONS.loginBlocked,
      entityType: 'user',
      metadata: { email },
      ipAddress: input.ipAddress,
    });
    await notifyLoginBlocked(db, { email, ipAddress: input.ipAddress, now });
    return { ok: false, reason: 'rate_limited', retryAfterSeconds: gate.retryAfterSeconds };
  }

  const found = await db
    .select({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      role: users.role,
      isActive: users.isActive,
      passwordHash: users.passwordHash,
    })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  const user = found[0] ?? null;
  const passwordOk = await verifyPassword(input.password, user?.passwordHash ?? (await getDummyHash()));

  if (!user || !user.isActive || !passwordOk) {
    limiter.consumeCustom(policy, key, now.getTime());
    await recordAuditLog(db, {
      actorUserId: user?.id ?? null,
      action: AUDIT_ACTIONS.loginFailed,
      entityType: 'user',
      entityId: user?.id ?? null,
      metadata: {
        email,
        reason: !user ? 'unknown_user' : !user.isActive ? 'inactive' : 'bad_password',
      },
      ipAddress: input.ipAddress,
    });
    return { ok: false, reason: 'invalid_credentials' };
  }

  limiter.clearKey(key);

  if (input.previousRawToken) {
    await revokeSessionByToken(db, input.previousRawToken);
  }

  const { rawToken, session } = await createSession(db, {
    userId: user.id,
    ipAddress: input.ipAddress,
    userAgent: input.userAgent,
    now,
  });

  await db.update(users).set({ lastLoginAt: now, updatedAt: now }).where(eq(users.id, user.id));

  await recordAuditLog(db, {
    actorUserId: user.id,
    action: AUDIT_ACTIONS.loginSuccess,
    entityType: 'user',
    entityId: user.id,
    metadata: { role: user.role },
    ipAddress: input.ipAddress,
  });

  return {
    ok: true,
    user: { id: user.id, email: user.email, fullName: user.fullName, role: user.role },
    rawToken,
    session,
  };
}

/** Destroys the server-side session (full invalidation) and audits the logout. */
export async function logoutAdmin(
  db: AppDatabase,
  input: { readonly rawToken: string; readonly ipAddress?: string | null },
): Promise<void> {
  const userId = await revokeSessionByToken(db, input.rawToken);
  if (userId) {
    await recordAuditLog(db, {
      actorUserId: userId,
      action: AUDIT_ACTIONS.logout,
      entityType: 'user',
      entityId: userId,
      ipAddress: input.ipAddress ?? null,
    });
  }
}
