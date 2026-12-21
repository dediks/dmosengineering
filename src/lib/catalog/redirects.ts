import { and, eq } from 'drizzle-orm';
import type { AppDatabase } from '../../db/index.ts';
import { redirectEntityTypeEnum, slugRedirects } from '../../db/schema/index.ts';
import { localizedVariants } from './slug.ts';

type RedirectEntityType = (typeof redirectEntityTypeEnum.enumValues)[number];

export interface PathChange {
  readonly entityType: RedirectEntityType;
  readonly oldPath: string;
  readonly newPath: string;
}

/**
 * Records `301` mappings (EN + `/id` variants) for renamed public URLs (FR-01):
 * - a path that is re-used as a new target drops any redirect that started from it (no loops),
 * - older redirects pointing at the renamed path are re-pointed to the final target (no chains),
 * - the new mapping is upserted (`old_path` is unique).
 */
export async function recordPathChanges(
  db: AppDatabase,
  changes: readonly PathChange[],
): Promise<number> {
  let recorded = 0;
  for (const change of changes) {
    if (change.oldPath === change.newPath) continue;
    const oldVariants = localizedVariants(change.oldPath);
    const newVariants = localizedVariants(change.newPath);

    for (let i = 0; i < oldVariants.length; i += 1) {
      const oldPath = oldVariants[i]!;
      const newPath = newVariants[i]!;

      await db.delete(slugRedirects).where(eq(slugRedirects.oldPath, newPath));
      await db
        .update(slugRedirects)
        .set({ newPath })
        .where(eq(slugRedirects.newPath, oldPath));
      await db
        .insert(slugRedirects)
        .values({ entityType: change.entityType, oldPath, newPath })
        .onConflictDoUpdate({
          target: slugRedirects.oldPath,
          set: { newPath, entityType: change.entityType },
        });
      recorded += 1;
    }
  }
  return recorded;
}

export async function listRedirectsFor(db: AppDatabase, entityType: RedirectEntityType) {
  return db
    .select({ oldPath: slugRedirects.oldPath, newPath: slugRedirects.newPath })
    .from(slugRedirects)
    .where(and(eq(slugRedirects.entityType, entityType)));
}
