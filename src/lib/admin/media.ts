import { count, desc, eq, inArray } from 'drizzle-orm';
import type { AppDatabase } from '../../db/index.ts';
import {
  articles,
  mediaAssets,
  productCategories,
  productMedia,
  products,
  solutions,
} from '../../db/schema/index.ts';
import { recordAuditLog } from '../auth/audit.ts';
import { appLogger } from '../logging/index.ts';
import { objectKeyFor, type StorageProvider } from '../storage/index.ts';
import { UploadError } from '../uploads/errors.ts';

export interface ImpactRelation {
  readonly relation: string;
  readonly count: number;
  readonly detail?: string;
}

export interface MediaListItem {
  readonly id: string;
  readonly originalFilename: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly width: number | null;
  readonly height: number | null;
  readonly altEn: string;
  readonly altId: string;
  readonly createdAt: Date;
  readonly impacts: readonly ImpactRelation[];
}

export const MEDIA_PAGE_SIZE = 24;

type UsageCounts = Map<string, number>;

async function countBy(
  rows: Promise<{ id: string | null; total: number }[]>,
): Promise<UsageCounts> {
  const map: UsageCounts = new Map();
  for (const row of await rows) {
    if (row.id) map.set(row.id, row.total);
  }
  return map;
}

/** Builds the per-asset "affected relations" preview shown in the Impact Confirmation Modal. */
export async function getMediaImpacts(
  db: AppDatabase,
  ids: readonly string[],
): Promise<Map<string, ImpactRelation[]>> {
  const result = new Map<string, ImpactRelation[]>();
  if (ids.length === 0) return result;
  const idList = [...ids];

  const [categories, productHeroes, gallery, solutionHeroes, articleCovers] = await Promise.all([
    countBy(
      db
        .select({ id: productCategories.coverMediaId, total: count() })
        .from(productCategories)
        .where(inArray(productCategories.coverMediaId, idList))
        .groupBy(productCategories.coverMediaId),
    ),
    countBy(
      db
        .select({ id: products.heroMediaId, total: count() })
        .from(products)
        .where(inArray(products.heroMediaId, idList))
        .groupBy(products.heroMediaId),
    ),
    countBy(
      db
        .select({ id: productMedia.mediaId, total: count() })
        .from(productMedia)
        .where(inArray(productMedia.mediaId, idList))
        .groupBy(productMedia.mediaId),
    ),
    countBy(
      db
        .select({ id: solutions.heroMediaId, total: count() })
        .from(solutions)
        .where(inArray(solutions.heroMediaId, idList))
        .groupBy(solutions.heroMediaId),
    ),
    countBy(
      db
        .select({ id: articles.coverMediaId, total: count() })
        .from(articles)
        .where(inArray(articles.coverMediaId, idList))
        .groupBy(articles.coverMediaId),
    ),
  ]);

  for (const id of idList) {
    const relations: ImpactRelation[] = [];
    const push = (map: UsageCounts, relation: string, detail: string) => {
      const total = map.get(id) ?? 0;
      if (total > 0) relations.push({ relation, count: total, detail });
    };
    push(categories, 'Category covers', 'Cover image will be cleared.');
    push(productHeroes, 'Product hero images', 'Hero image will be cleared.');
    push(gallery, 'Product gallery / diagram slots', 'Slot will be removed from the product.');
    push(solutionHeroes, 'Solution hero images', 'Hero image will be cleared.');
    push(articleCovers, 'Article covers', 'Cover image will be cleared.');
    result.set(id, relations);
  }
  return result;
}

export async function listMediaAssets(
  db: AppDatabase,
  options: { readonly page?: number } = {},
): Promise<{ readonly items: MediaListItem[]; readonly total: number; readonly page: number }> {
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const totalRows = await db.select({ total: count() }).from(mediaAssets);
  const rows = await db
    .select()
    .from(mediaAssets)
    .orderBy(desc(mediaAssets.createdAt))
    .limit(MEDIA_PAGE_SIZE)
    .offset((page - 1) * MEDIA_PAGE_SIZE);

  const impacts = await getMediaImpacts(
    db,
    rows.map((row) => row.id),
  );

  return {
    total: totalRows[0]?.total ?? 0,
    page,
    items: rows.map((row) => ({
      id: row.id,
      originalFilename: row.originalFilename,
      mimeType: row.mimeType,
      sizeBytes: row.sizeBytes,
      width: row.width,
      height: row.height,
      altEn: row.altEn,
      altId: row.altId,
      createdAt: row.createdAt,
      impacts: impacts.get(row.id) ?? [],
    })),
  };
}

/** Deletes the asset row (FKs null/cascade dependants) and then its stored object. */
export async function deleteMediaAsset(
  db: AppDatabase,
  storage: StorageProvider,
  input: { readonly id: string; readonly actorUserId: string; readonly ipAddress?: string | null },
): Promise<{ readonly impacts: readonly ImpactRelation[] }> {
  const found = await db
    .select({ id: mediaAssets.id, storedUuidName: mediaAssets.storedUuidName })
    .from(mediaAssets)
    .where(eq(mediaAssets.id, input.id))
    .limit(1);
  const asset = found[0];
  if (!asset) {
    throw new UploadError('NOT_FOUND', 'Media asset not found.');
  }

  const impacts = (await getMediaImpacts(db, [asset.id])).get(asset.id) ?? [];
  await db.delete(mediaAssets).where(eq(mediaAssets.id, asset.id));

  await recordAuditLog(db, {
    actorUserId: input.actorUserId,
    action: 'media.delete',
    entityType: 'media_asset',
    entityId: asset.id,
    metadata: { impacts: impacts.map((item) => ({ relation: item.relation, count: item.count })) },
    ipAddress: input.ipAddress ?? null,
  });

  try {
    await storage.delete(objectKeyFor('media', asset.storedUuidName));
  } catch (err) {
    appLogger.error(
      '[media] Stored object could not be removed; row already deleted',
      { mediaId: asset.id },
      err,
    );
  }

  return { impacts };
}

export interface MediaTarget {
  readonly id: string;
  readonly storedUuidName: string;
  readonly mimeType: string;
}

export async function findMediaTarget(db: AppDatabase, id: string): Promise<MediaTarget | null> {
  const rows = await db
    .select({
      id: mediaAssets.id,
      storedUuidName: mediaAssets.storedUuidName,
      mimeType: mediaAssets.mimeType,
    })
    .from(mediaAssets)
    .where(eq(mediaAssets.id, id))
    .limit(1);
  return rows[0] ?? null;
}
