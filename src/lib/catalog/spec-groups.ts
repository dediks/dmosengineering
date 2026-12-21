import { asc, count, eq } from 'drizzle-orm';
import type { AppDatabase } from '../../db/index.ts';
import {
  productSpecifications,
  specGroupTranslations,
  specGroups,
} from '../../db/schema/index.ts';
import { recordAuditLog } from '../auth/audit.ts';
import type { ImpactRelation } from '../admin/media.ts';
import { CatalogError } from './errors.ts';
import { extractPgErrorCode } from './pg-errors.ts';
import type { SpecGroupFormInput } from './schemas.ts';

export interface SpecGroupActor {
  readonly userId: string;
  readonly ipAddress?: string | null;
}

export interface SpecGroupListItem {
  readonly id: string;
  readonly code: string;
  readonly sortOrder: number;
  readonly nameEn: string;
  readonly nameId: string;
  readonly usageCount: number;
  readonly impacts: readonly ImpactRelation[];
  readonly blockedDelete: boolean;
}

export async function listSpecGroups(db: AppDatabase): Promise<SpecGroupListItem[]> {
  const [groups, translations, usages] = await Promise.all([
    db.select().from(specGroups).orderBy(asc(specGroups.sortOrder), asc(specGroups.code)),
    db.select().from(specGroupTranslations),
    db
      .select({ specGroupId: productSpecifications.specGroupId, total: count() })
      .from(productSpecifications)
      .groupBy(productSpecifications.specGroupId),
  ]);

  const transMap = new Map<string, { en?: string; id?: string }>();
  for (const tr of translations) {
    const entry = transMap.get(tr.specGroupId) ?? {};
    entry[tr.locale] = tr.name;
    transMap.set(tr.specGroupId, entry);
  }
  const usageMap = new Map<string, number>(usages.map((u) => [u.specGroupId, u.total]));

  return groups.map((group) => {
    const usageCount = usageMap.get(group.id) ?? 0;
    const impacts: ImpactRelation[] =
      usageCount > 0
        ? [
            {
              relation: 'Product specification rows (blocks delete)',
              count: usageCount,
              detail: 'Reassign or delete those product specifications first.',
            },
          ]
        : [];
    return {
      id: group.id,
      code: group.code,
      sortOrder: group.sortOrder,
      nameEn: transMap.get(group.id)?.en ?? group.code,
      nameId: transMap.get(group.id)?.id ?? '',
      usageCount,
      impacts,
      blockedDelete: usageCount > 0,
    };
  });
}

export async function upsertSpecGroup(
  db: AppDatabase,
  input: SpecGroupFormInput,
  actor: SpecGroupActor,
): Promise<{ readonly id: string; readonly code: string }> {
  try {
    return await db.transaction(async (tx) => {
      const txDb = tx as unknown as AppDatabase;
      let existing: typeof specGroups.$inferSelect | undefined;
      if (input.id) {
        const [found] = await tx
          .select()
          .from(specGroups)
          .where(eq(specGroups.id, input.id))
          .limit(1);
        if (!found) {
          throw new CatalogError('NOT_FOUND', 'Specification group not found.');
        }
        existing = found;
      }

      const duplicates = await tx
        .select({ id: specGroups.id })
        .from(specGroups)
        .where(eq(specGroups.code, input.code))
        .limit(2);
      if (duplicates.some((row) => row.id !== input.id)) {
        throw new CatalogError('DUPLICATE', 'A specification group with this code already exists.', {
          code: 'Code is already in use.',
        });
      }

      let groupId: string;
      if (existing) {
        await tx
          .update(specGroups)
          .set({ code: input.code, sortOrder: input.sortOrder })
          .where(eq(specGroups.id, existing.id));
        groupId = existing.id;
      } else {
        const [inserted] = await tx
          .insert(specGroups)
          .values({ code: input.code, sortOrder: input.sortOrder })
          .returning({ id: specGroups.id });
        groupId = inserted!.id;
      }

      await tx
        .delete(specGroupTranslations)
        .where(eq(specGroupTranslations.specGroupId, groupId));
      await tx.insert(specGroupTranslations).values([
        { specGroupId: groupId, locale: 'en', name: input.nameEn },
        ...(input.nameId ? [{ specGroupId: groupId, locale: 'id' as const, name: input.nameId }] : []),
      ]);

      await recordAuditLog(txDb, {
        actorUserId: actor.userId,
        action: existing ? 'spec_group.update' : 'spec_group.create',
        entityType: 'spec_group',
        entityId: groupId,
        metadata: { code: input.code },
        ipAddress: actor.ipAddress ?? null,
      });

      return { id: groupId, code: input.code };
    });
  } catch (err) {
    if (err instanceof CatalogError) throw err;
    if (extractPgErrorCode(err) === '23505') {
      throw new CatalogError('DUPLICATE', 'A specification group with this code already exists.', {
        code: 'Code is already in use.',
      });
    }
    throw err;
  }
}

export async function deleteSpecGroup(
  db: AppDatabase,
  input: { readonly id: string; readonly actorUserId: string; readonly ipAddress?: string | null },
): Promise<void> {
  const [existing] = await db
    .select({ id: specGroups.id, code: specGroups.code })
    .from(specGroups)
    .where(eq(specGroups.id, input.id))
    .limit(1);
  if (!existing) {
    throw new CatalogError('NOT_FOUND', 'Specification group not found.');
  }

  const [usage] = await db
    .select({ total: count() })
    .from(productSpecifications)
    .where(eq(productSpecifications.specGroupId, input.id));
  const total = usage?.total ?? 0;
  if (total > 0) {
    throw new CatalogError(
      'IN_USE',
      `Cannot delete "${existing.code}": used by ${total} product specification row(s).`,
    );
  }

  try {
    await db.transaction(async (tx) => {
      await tx.delete(specGroups).where(eq(specGroups.id, input.id));
      await recordAuditLog(tx as unknown as AppDatabase, {
        actorUserId: input.actorUserId,
        action: 'spec_group.delete',
        entityType: 'spec_group',
        entityId: input.id,
        metadata: { code: existing.code },
        ipAddress: input.ipAddress ?? null,
      });
    });
  } catch (err) {
    if (extractPgErrorCode(err) === '23503') {
      throw new CatalogError('IN_USE', 'This specification group is still referenced by products.');
    }
    throw err;
  }
}
