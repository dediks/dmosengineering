import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { Pool } from 'pg';
import * as schema from './schema/index.ts';

export type AppDatabase = PgDatabase<PgQueryResultHKT, typeof schema>;
export type LivePgDatabase = NodePgDatabase<typeof schema>;

const SUPERUSER_ROLES = new Set(['postgres', 'root', 'admin', 'superuser']);
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const VALID_SSL_MODES = new Set(['require', 'verify-ca', 'verify-full']);

/**
 * Validates `DATABASE_URL` against project security & local binding invariants:
 * - Rejects missing/malformed URLs or non-PostgreSQL protocols.
 * - Rejects `0.0.0.0` in all environments.
 * - Enforces loopback-only (`127.0.0.1` / `localhost`) in `development` and `test`.
 * - Rejects superuser DB accounts (`postgres`, `root`, `admin`) in `production`.
 * - Requires TLS (`sslmode=require|verify-ca|verify-full`) for non-loopback `production` hosts.
 */
export function validateDatabaseUrl(
  rawUrl: string | undefined,
  nodeEnv: string = process.env.NODE_ENV ?? 'development',
): URL {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed) {
    throw new Error('[db] DATABASE_URL is required and cannot be empty.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('[db] DATABASE_URL is not a valid PostgreSQL connection URL.');
  }

  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new Error('[db] DATABASE_URL must use the postgresql:// or postgres:// protocol.');
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || host === '0.0.0.0') {
    throw new Error('[db] Refusing to connect to invalid or wildcard host (0.0.0.0 is forbidden).');
  }

  const isLocalHost = LOOPBACK_HOSTS.has(host);

  if ((nodeEnv === 'development' || nodeEnv === 'test') && !isLocalHost) {
    throw new Error(
      `[db] Local development/test database connections must target 127.0.0.1 or localhost (received: ${host}).`,
    );
  }

  if (nodeEnv === 'production') {
    const username = decodeURIComponent(parsed.username).trim().toLowerCase();
    if (!username || SUPERUSER_ROLES.has(username)) {
      throw new Error(
        '[db] Production DATABASE_URL must use a dedicated least-privilege application user (never postgres/root/admin).',
      );
    }

    if (!isLocalHost) {
      const sslMode = (parsed.searchParams.get('sslmode') ?? '').toLowerCase();
      if (!VALID_SSL_MODES.has(sslMode)) {
        throw new Error(
          '[db] Remote production PostgreSQL connections must enforce TLS via sslmode=verify-full (or require).',
        );
      }
    }
  }

  return parsed;
}

let singletonPool: Pool | null = null;
let singletonDb: LivePgDatabase | null = null;

export function getDb(envOverrides?: Readonly<Record<string, string | undefined>>): LivePgDatabase {
  if (singletonDb && !envOverrides) {
    return singletonDb;
  }

  const nodeEnv = envOverrides?.NODE_ENV ?? process.env.NODE_ENV ?? 'development';
  const rawUrl = envOverrides?.DATABASE_URL ?? process.env.DATABASE_URL;
  const validated = validateDatabaseUrl(rawUrl, nodeEnv);

  const isRemoteProd = nodeEnv === 'production' && !LOOPBACK_HOSTS.has(validated.hostname.toLowerCase());

  // TODO(security): Configure client certificate mTLS paths (`cert`, `key`, `ca`) when PostgreSQL runs outside 127.0.0.1.
  const pool = new Pool({
    connectionString: validated.toString(),
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    ...(isRemoteProd ? { ssl: { rejectUnauthorized: true } } : {}),
  });

  const dbInstance = drizzle(pool, { schema });

  if (!envOverrides) {
    singletonPool = pool;
    singletonDb = dbInstance;
  }

  return dbInstance;
}

export async function closeDb(): Promise<void> {
  if (singletonPool) {
    const poolToClose = singletonPool;
    singletonPool = null;
    singletonDb = null;
    await poolToClose.end();
  }
}

export { schema };
