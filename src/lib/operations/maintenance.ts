import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { AppDatabase } from '../../db/index.ts';
import { siteSettings } from '../../db/schema/index.ts';
import { recordAuditLog } from '../auth/audit.ts';
import { hashPassword, verifyPassword } from '../auth/password.ts';
import { notifyMaintenanceToggled } from './notifications.ts';
import {
  maintenanceModeSettingSchema,
  type MaintenanceContentUpdate,
  type MaintenanceModeSetting,
} from './schemas.ts';

export const MAINTENANCE_SETTING_KEY = 'maintenance_mode';
export const MAINTENANCE_BYPASS_TTL_SECONDS = 60 * 60 * 12; // 12 hours
export const MAINTENANCE_CACHE_TTL_MS = 10_000; // 10 seconds

const BYPASS_TOKEN_RE = /^v1\.(\d{10,12})\.([0-9a-f-]{36})\.([0-9a-f]{64})$/;
const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 unambiguous chars (5 bits/char)

export const DEFAULT_MAINTENANCE_MODE: MaintenanceModeSetting = {
  enabled: false,
  titleEn: 'Scheduled System Maintenance',
  titleId: 'Pemeliharaan Sistem Terjadwal',
  messageEn:
    'DMOS Engineering is currently performing platform updates and catalog verification. Public access will resume shortly.',
  messageId:
    'DMOS Engineering sedang melakukan pembaruan sistem dan verifikasi katalog produk. Akses publik akan segera kembali normal.',
  retryAfterSeconds: 3600,
  bypassKeyHash: null,
  bypassKeyVersion: null,
  bypassKeyUpdatedAt: null,
};

/**
 * Generates a high-entropy CSPRNG preview key formatted for easy sharing (`DMO-XXXXX-XXXXX-XXXXX-XXXXX`).
 * 20 random characters over a 32-char alphabet = 100 bits of entropy.
 */
export function generateMaintenancePreviewKey(): string {
  const bytes = crypto.randomBytes(20);
  const chars: string[] = [];
  for (let i = 0; i < 20; i += 1) {
    chars.push(KEY_ALPHABET[(bytes[i] ?? 0) & 31] ?? 'A');
  }
  return `DMO-${chars.slice(0, 5).join('')}-${chars.slice(5, 10).join('')}-${chars.slice(10, 15).join('')}-${chars.slice(15, 20).join('')}`;
}

function signBypassPayload(keyVersion: string, expiresAtSec: number, secret: Buffer): Buffer {
  return crypto
    .createHmac('sha256', secret)
    .update(`maint-bypass:v1:${keyVersion}:${expiresAtSec}`, 'utf8')
    .digest();
}

/**
 * Issues a signed, time-limited HMAC token stored in a hardened `HttpOnly` cookie
 * (`__Host-maint_bypass` in HTTPS production). Bound to `keyVersion` so key rotation or
 * revocation immediately invalidates all previously issued preview cookies.
 */
export function createMaintenanceBypassToken(
  keyVersion: string,
  signingSecret: Buffer,
  nowMs: number = Date.now(),
  ttlSeconds: number = MAINTENANCE_BYPASS_TTL_SECONDS,
): string {
  if (!keyVersion || keyVersion.length !== 36) {
    throw new Error('[maintenance] Invalid bypass key version.');
  }
  const expiresAtSec = Math.floor(nowMs / 1000) + ttlSeconds;
  const macHex = signBypassPayload(keyVersion, expiresAtSec, signingSecret).toString('hex');
  return `v1.${expiresAtSec}.${keyVersion}.${macHex}`;
}

export function verifyMaintenanceBypassToken(
  token: string | null | undefined,
  activeKeyVersion: string | null | undefined,
  signingSecret: Buffer,
  nowMs: number = Date.now(),
): boolean {
  if (!token || !activeKeyVersion || activeKeyVersion.length !== 36) {
    return false;
  }

  const match = BYPASS_TOKEN_RE.exec(token.trim());
  if (!match) {
    return false;
  }

  const expiresAtSec = Number.parseInt(match[1] ?? '', 10);
  const tokenKeyVersion = match[2] ?? '';
  const providedMacHex = match[3] ?? '';

  if (!Number.isFinite(expiresAtSec) || expiresAtSec <= Math.floor(nowMs / 1000)) {
    return false;
  }

  const versionA = Buffer.from(tokenKeyVersion, 'utf8');
  const versionB = Buffer.from(activeKeyVersion, 'utf8');
  if (versionA.length !== versionB.length || !crypto.timingSafeEqual(versionA, versionB)) {
    return false;
  }

  const expectedMac = signBypassPayload(activeKeyVersion, expiresAtSec, signingSecret);
  const providedMac = Buffer.from(providedMacHex, 'hex');
  if (providedMac.length !== expectedMac.length) {
    return false;
  }

  return crypto.timingSafeEqual(providedMac, expectedMac);
}

export function parseMaintenanceSetting(raw: unknown): MaintenanceModeSetting {
  const parsed = maintenanceModeSettingSchema.safeParse({
    ...DEFAULT_MAINTENANCE_MODE,
    ...(raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}),
  });
  return parsed.success ? parsed.data : DEFAULT_MAINTENANCE_MODE;
}

export async function getMaintenanceMode(db: AppDatabase): Promise<MaintenanceModeSetting> {
  const [row] = await db
    .select()
    .from(siteSettings)
    .where(eq(siteSettings.key, MAINTENANCE_SETTING_KEY))
    .limit(1);
  return parseMaintenanceSetting(row?.valueJson);
}

// Lightweight in-memory TTL cache to avoid querying PostgreSQL on every public SSR request.
let cachedState: { value: MaintenanceModeSetting; expiresAtMs: number } | null = null;

export function invalidateMaintenanceCache(): void {
  cachedState = null;
}

export async function getCachedMaintenanceMode(
  loader: () => Promise<MaintenanceModeSetting>,
  nowMs: number = Date.now(),
): Promise<MaintenanceModeSetting> {
  if (cachedState && cachedState.expiresAtMs > nowMs) {
    return cachedState.value;
  }
  const fresh = await loader();
  cachedState = { value: fresh, expiresAtMs: nowMs + MAINTENANCE_CACHE_TTL_MS };
  return fresh;
}

async function saveMaintenanceRow(
  db: AppDatabase,
  next: MaintenanceModeSetting,
  auditAction: string,
  metadata: Record<string, unknown>,
  actor: { readonly userId: string; readonly ipAddress?: string | null },
): Promise<MaintenanceModeSetting> {
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .insert(siteSettings)
      .values({ key: MAINTENANCE_SETTING_KEY, valueJson: next, updatedAt: now })
      .onConflictDoUpdate({
        target: siteSettings.key,
        set: { valueJson: next, updatedAt: now },
      });

    await recordAuditLog(tx as unknown as AppDatabase, {
      actorUserId: actor.userId,
      action: auditAction,
      entityType: 'site_settings',
      metadata,
      ipAddress: actor.ipAddress ?? null,
    });
  });

  invalidateMaintenanceCache();
  return next;
}

export async function updateMaintenanceContent(
  db: AppDatabase,
  input: MaintenanceContentUpdate,
  actor: { readonly userId: string; readonly ipAddress?: string | null },
): Promise<MaintenanceModeSetting> {
  const current = await getMaintenanceMode(db);
  const next: MaintenanceModeSetting = {
    ...current,
    titleEn: input.titleEn,
    titleId: input.titleId,
    messageEn: input.messageEn,
    messageId: input.messageId,
    retryAfterSeconds: input.retryAfterSeconds,
  };
  return saveMaintenanceRow(
    db,
    next,
    'maintenance.update_content',
    { retryAfterSeconds: next.retryAfterSeconds },
    actor,
  );
}

export async function setMaintenanceEnabled(
  db: AppDatabase,
  enabled: boolean,
  actor: { readonly userId: string; readonly ipAddress?: string | null },
): Promise<MaintenanceModeSetting> {
  const current = await getMaintenanceMode(db);
  const next: MaintenanceModeSetting = {
    ...current,
    enabled,
  };
  const saved = await saveMaintenanceRow(
    db,
    next,
    enabled ? 'maintenance.enable' : 'maintenance.disable',
    { enabled, hasBypassKey: Boolean(next.bypassKeyHash) },
    actor,
  );
  if (current.enabled !== enabled) {
    await notifyMaintenanceToggled(db, { enabled, actorUserId: actor.userId });
  }
  return saved;
}

/**
 * Sets or rotates the preview access key. Stores ONLY an Argon2id PHC hash and a new
 * random `bypassKeyVersion` UUID (immediately revoking any previously issued preview cookies).
 * Never logs or persists the plaintext key.
 */
export async function setMaintenanceBypassKey(
  db: AppDatabase,
  plainKey: string,
  actor: { readonly userId: string; readonly ipAddress?: string | null },
  options?: { readonly argon2MemoryKiB?: number },
): Promise<MaintenanceModeSetting> {
  const current = await getMaintenanceMode(db);
  const hash = await hashPassword(plainKey, options ? { memoryKiB: options.argon2MemoryKiB } : undefined);
  const next: MaintenanceModeSetting = {
    ...current,
    bypassKeyHash: hash,
    bypassKeyVersion: crypto.randomUUID(),
    bypassKeyUpdatedAt: new Date().toISOString(),
  };
  return saveMaintenanceRow(
    db,
    next,
    'maintenance.key_set',
    { keyVersion: next.bypassKeyVersion },
    actor,
  );
}

export async function revokeMaintenanceBypassKey(
  db: AppDatabase,
  actor: { readonly userId: string; readonly ipAddress?: string | null },
): Promise<MaintenanceModeSetting> {
  const current = await getMaintenanceMode(db);
  const next: MaintenanceModeSetting = {
    ...current,
    bypassKeyHash: null,
    bypassKeyVersion: null,
    bypassKeyUpdatedAt: null,
  };
  return saveMaintenanceRow(
    db,
    next,
    'maintenance.key_revoke',
    { revoked: true },
    actor,
  );
}

/** Verifies a submitted plaintext preview key against the active Argon2id hash. */
export async function verifyMaintenanceAccessKey(
  submittedKey: string | null | undefined,
  state: MaintenanceModeSetting,
): Promise<boolean> {
  if (!state.enabled || !state.bypassKeyHash || !state.bypassKeyVersion) {
    return false;
  }
  return verifyPassword(submittedKey ?? '', state.bypassKeyHash);
}
