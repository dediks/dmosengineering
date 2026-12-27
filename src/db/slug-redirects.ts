import { eq } from 'drizzle-orm';
import { appLogger } from '../lib/logging/index.ts';
import type { SlugRedirectLookup } from '../lib/security/redirects.ts';
import { hasSlugRedirectLookup, setSlugRedirectLookup } from '../lib/security/redirects.ts';
import { getDb, schema, type AppDatabase } from './index.ts';

/**
 * Parameterized Drizzle ORM lookup against `slug_redirects` (`FR-01`).
 */
export function createDbSlugRedirectLookup(db: AppDatabase): SlugRedirectLookup {
  return async (normalizedOldPath: string): Promise<string | null> => {
    const rows = await db
      .select({ newPath: schema.slugRedirects.newPath })
      .from(schema.slugRedirects)
      .where(eq(schema.slugRedirects.oldPath, normalizedOldPath))
      .limit(1);

    return rows[0]?.newPath ?? null;
  };
}

/**
 * Registers the PostgreSQL-backed `slug_redirects` resolver when `DATABASE_URL` is configured
 * and no custom test lookup is already active. Degrades gracefully to `null` if DB is unreachable.
 */
export function registerDefaultDbSlugRedirects(
  envSource: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  if (hasSlugRedirectLookup()) {
    return false;
  }

  const databaseUrl = (envSource.DATABASE_URL ?? '').trim();
  if (!databaseUrl) {
    return false;
  }

  setSlugRedirectLookup(async (normalizedOldPath: string) => {
    try {
      const db = getDb(envSource);
      const lookup = createDbSlugRedirectLookup(db);
      return await lookup(normalizedOldPath);
    } catch (err) {
      appLogger.error(
        '[db] Slug redirect lookup unavailable; continuing without redirect',
        { path: normalizedOldPath },
        err,
      );
      return null;
    }
  });

  return true;
}
