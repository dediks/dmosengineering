import { and, asc, count, eq } from 'drizzle-orm';
import type { AppDatabase } from '../../db/index.ts';
import {
  mediaAssets,
  productCategories,
  productCategoryTranslations,
  products,
} from '../../db/schema/index.ts';
import { recordAuditLog } from '../auth/audit.ts';
import type { ImpactRelation } from '../admin/media.ts';
import { CatalogError } from './errors.ts';
import { extractPgErrorCode } from './pg-errors.ts';
import { recordPathChanges, type PathChange } from './redirects.ts';
import type { CategoryFormInput } from './schemas.ts';
import { categoryPath, productPath } from './slug.ts';

export interface CategoryActor {
  readonly userId: string;
  readonly ipAddress?: string | null;
}

export interface CategoryTranslationFields {
  readonly name: string;
  readonly tagline: string;
  readonly description: string;
  readonly seoTitle: string;
  readonly seoDescription: string;
}

export interface CategoryListItem {
  readonly id: string;
  readonly parentId: string | null;
  readonly parentName: string | null;
  readonly depth: number;
  readonly slug: string;
  readonly nameEn: string;
  readonly nameId: string | null;
  readonly hasIdTranslation: boolean;
  readonly sortOrder: number;
  readonly isActive: boolean;
  readonly childCount: number;
  readonly productCount: number;
  readonly impacts: readonly ImpactRelation[];
  readonly blockedDelete: boolean;
}

export interface CategoryDetail {
  readonly id: string;
  readonly parentId: string | null;
  readonly slug: string;
  readonly coverMediaId: string | null;
  readonly sortOrder: number;
  readonly isActive: boolean;
  readonly en: CategoryTranslationFields;
  readonly id_: CategoryTranslationFields;
  readonly impacts: readonly ImpactRelation[];
  readonly blockedDelete: boolean;
}

export interface CategoryOption {
  readonly id: string;
  readonly label: string;
  readonly slug: string;
  readonly depth: number;
}

function emptyTranslation(): CategoryTranslationFields {
  return { name: '', tagline: '', description: '', seoTitle: '', seoDescription: '' };
}

function buildCategoryImpacts(childCount: number, productCount: number): ImpactRelation[] {
  const impacts: ImpactRelation[] = [];
  if (childCount > 0) {
    impacts.push({
      relation: 'Sub-categories (blocks delete)',
      count: childCount,
      detail: 'Move or delete sub-categories first.',
    });
  }
  if (productCount > 0) {
    impacts.push({
      relation: 'Assigned products (blocks delete)',
      count: productCount,
      detail: 'Reassign or delete products in this category first.',
    });
  }
  return impacts;
}

function computeDepths(rows: readonly { id: string; parentId: string | null }[]): Map<string, number> {
  const parentMap = new Map<string, string | null>(rows.map((r) => [r.id, r.parentId]));
  const depthMap = new Map<string, number>();

  const resolveDepth = (id: string, stack = new Set<string>()): number => {
    const cached = depthMap.get(id);
    if (cached !== undefined) return cached;
    if (stack.has(id)) return 0; // Guard against corrupt cycles
    stack.add(id);
    const parentId = parentMap.get(id) ?? null;
    const depth = parentId && parentMap.has(parentId) ? resolveDepth(parentId, stack) + 1 : 0;
    depthMap.set(id, depth);
    return depth;
  };

  for (const row of rows) {
    resolveDepth(row.id);
  }
  return depthMap;
}

function flattenTreeOrder<T extends { id: string; parentId: string | null; sortOrder: number; slug: string }>(
  rows: readonly T[],
): T[] {
  const ids = new Set(rows.map((r) => r.id));
  const childrenByParent = new Map<string | null, T[]>();
  for (const row of rows) {
    const key = row.parentId && ids.has(row.parentId) ? row.parentId : null;
    const list = childrenByParent.get(key) ?? [];
    list.push(row);
    childrenByParent.set(key, list);
  }
  for (const list of childrenByParent.values()) {
    list.sort((a, b) => a.sortOrder - b.sortOrder || a.slug.localeCompare(b.slug));
  }

  const ordered: T[] = [];
  const visited = new Set<string>();
  const walk = (parentId: string | null) => {
    for (const node of childrenByParent.get(parentId) ?? []) {
      if (visited.has(node.id)) continue;
      visited.add(node.id);
      ordered.push(node);
      walk(node.id);
    }
  };
  walk(null);
  // Append any unreachable rows (safety net against malformed cycles)
  for (const row of rows) {
    if (!visited.has(row.id)) ordered.push(row);
  }
  return ordered;
}

/** Lists all categories in hierarchical tree order with child & product impact counts. */
export async function listCategories(db: AppDatabase): Promise<CategoryListItem[]> {
  const [cats, translations, childCounts, prodCounts] = await Promise.all([
    db
      .select()
      .from(productCategories)
      .orderBy(asc(productCategories.sortOrder), asc(productCategories.slug)),
    db.select().from(productCategoryTranslations),
    db
      .select({ parentId: productCategories.parentId, total: count() })
      .from(productCategories)
      .groupBy(productCategories.parentId),
    db
      .select({ categoryId: products.categoryId, total: count() })
      .from(products)
      .groupBy(products.categoryId),
  ]);

  const transMap = new Map<string, { en?: typeof translations[number]; id?: typeof translations[number] }>();
  for (const tr of translations) {
    const entry = transMap.get(tr.categoryId) ?? {};
    entry[tr.locale] = tr;
    transMap.set(tr.categoryId, entry);
  }

  const childMap = new Map<string, number>();
  for (const row of childCounts) {
    if (row.parentId) childMap.set(row.parentId, row.total);
  }
  const prodMap = new Map<string, number>(prodCounts.map((r) => [r.categoryId, r.total]));
  const depthMap = computeDepths(cats);
  const ordered = flattenTreeOrder(cats);

  return ordered.map((cat) => {
    const trans = transMap.get(cat.id);
    const parentTrans = cat.parentId ? transMap.get(cat.parentId) : undefined;
    const childCount = childMap.get(cat.id) ?? 0;
    const productCount = prodMap.get(cat.id) ?? 0;
    const impacts = buildCategoryImpacts(childCount, productCount);
    return {
      id: cat.id,
      parentId: cat.parentId,
      parentName: parentTrans?.en?.name ?? null,
      depth: depthMap.get(cat.id) ?? 0,
      slug: cat.slug,
      nameEn: trans?.en?.name ?? cat.slug,
      nameId: trans?.id?.name ?? null,
      hasIdTranslation: Boolean(trans?.id?.name),
      sortOrder: cat.sortOrder,
      isActive: cat.isActive,
      childCount,
      productCount,
      impacts,
      blockedDelete: childCount > 0 || productCount > 0,
    };
  });
}

/** Category dropdown options formatted by tree depth, optionally excluding a category & its descendants. */
export async function listCategoryOptions(
  db: AppDatabase,
  excludeSubtreeOf?: string,
): Promise<CategoryOption[]> {
  const items = await listCategories(db);
  const excluded = new Set<string>();
  if (excludeSubtreeOf) {
    excluded.add(excludeSubtreeOf);
    let added = true;
    while (added) {
      added = false;
      for (const item of items) {
        if (item.parentId && excluded.has(item.parentId) && !excluded.has(item.id)) {
          excluded.add(item.id);
          added = true;
        }
      }
    }
  }
  return items
    .filter((item) => !excluded.has(item.id))
    .map((item) => ({
      id: item.id,
      slug: item.slug,
      depth: item.depth,
      label: `${item.depth > 0 ? `${'— '.repeat(item.depth)}` : ''}${item.nameEn}`,
    }));
}

export async function getCategoryDetail(db: AppDatabase, id: string): Promise<CategoryDetail | null> {
  const [cat] = await db
    .select()
    .from(productCategories)
    .where(eq(productCategories.id, id))
    .limit(1);
  if (!cat) return null;

  const [translations, children, prodRows] = await Promise.all([
    db.select().from(productCategoryTranslations).where(eq(productCategoryTranslations.categoryId, id)),
    db.select({ total: count() }).from(productCategories).where(eq(productCategories.parentId, id)),
    db.select({ total: count() }).from(products).where(eq(products.categoryId, id)),
  ]);

  const toFields = (row?: typeof translations[number]): CategoryTranslationFields =>
    row
      ? {
          name: row.name,
          tagline: row.tagline ?? '',
          description: row.description ?? '',
          seoTitle: row.seoTitle ?? '',
          seoDescription: row.seoDescription ?? '',
        }
      : emptyTranslation();

  const childCount = children[0]?.total ?? 0;
  const productCount = prodRows[0]?.total ?? 0;

  return {
    id: cat.id,
    parentId: cat.parentId,
    slug: cat.slug,
    coverMediaId: cat.coverMediaId,
    sortOrder: cat.sortOrder,
    isActive: cat.isActive,
    en: toFields(translations.find((t) => t.locale === 'en')),
    id_: toFields(translations.find((t) => t.locale === 'id')),
    impacts: buildCategoryImpacts(childCount, productCount),
    blockedDelete: childCount > 0 || productCount > 0,
  };
}

/**
 * Checks whether setting `categoryId.parentId = candidateParentId` would create a hierarchy cycle.
 */
async function assertNoCategoryCycle(
  db: AppDatabase,
  categoryId: string | null,
  candidateParentId: string | null,
): Promise<void> {
  if (!candidateParentId) return;
  if (categoryId && candidateParentId === categoryId) {
    throw new CatalogError('VALIDATION', 'A category cannot be its own parent.', {
      parentId: 'Choose a different parent category.',
    });
  }

  const all = await db
    .select({ id: productCategories.id, parentId: productCategories.parentId })
    .from(productCategories);
  const parentMap = new Map<string, string | null>(all.map((r) => [r.id, r.parentId]));
  if (!parentMap.has(candidateParentId)) {
    throw new CatalogError('INVALID_REFERENCE', 'Selected parent category does not exist.', {
      parentId: 'Parent category not found.',
    });
  }

  if (!categoryId) return;
  let cursor: string | null = candidateParentId;
  const visited = new Set<string>();
  while (cursor) {
    if (cursor === categoryId) {
      throw new CatalogError('VALIDATION', 'This parent assignment would create a circular hierarchy.', {
        parentId: 'Cannot move a category under one of its descendants.',
      });
    }
    if (visited.has(cursor)) break;
    visited.add(cursor);
    cursor = parentMap.get(cursor) ?? null;
  }
}

export async function upsertCategory(
  db: AppDatabase,
  input: CategoryFormInput,
  actor: CategoryActor,
): Promise<{ readonly id: string; readonly slug: string; readonly redirectsRecorded: number }> {
  await assertNoCategoryCycle(db, input.id, input.parentId);

  if (input.coverMediaId) {
    const [media] = await db
      .select({ id: mediaAssets.id })
      .from(mediaAssets)
      .where(eq(mediaAssets.id, input.coverMediaId))
      .limit(1);
    if (!media) {
      throw new CatalogError('INVALID_REFERENCE', 'Selected cover image does not exist.', {
        coverMediaId: 'Media asset not found.',
      });
    }
  }

  try {
    return await db.transaction(async (tx) => {
      const txDb = tx as unknown as AppDatabase;
      let existing: typeof productCategories.$inferSelect | undefined;

      if (input.id) {
        const [found] = await tx
          .select()
          .from(productCategories)
          .where(eq(productCategories.id, input.id))
          .limit(1);
        if (!found) {
          throw new CatalogError('NOT_FOUND', 'Category not found.');
        }
        existing = found;
      }

      const duplicate = await tx
        .select({ id: productCategories.id })
        .from(productCategories)
        .where(eq(productCategories.slug, input.slug))
        .limit(2);
      if (duplicate.some((row) => row.id !== input.id)) {
        throw new CatalogError('DUPLICATE', 'A category with this slug already exists.', {
          slug: 'Slug is already in use.',
        });
      }

      const now = new Date();
      let categoryId: string;
      let redirectsRecorded = 0;

      if (existing) {
        await tx
          .update(productCategories)
          .set({
            parentId: input.parentId,
            slug: input.slug,
            coverMediaId: input.coverMediaId,
            sortOrder: input.sortOrder,
            isActive: input.isActive,
            updatedAt: now,
          })
          .where(eq(productCategories.id, existing.id));
        categoryId = existing.id;

        if (existing.slug !== input.slug && existing.isActive) {
          const changes: PathChange[] = [
            {
              entityType: 'category',
              oldPath: categoryPath(existing.slug),
              newPath: categoryPath(input.slug),
            },
          ];

          const childProducts = await tx
            .select({
              slug: products.slug,
              status: products.status,
              publishedAt: products.publishedAt,
            })
            .from(products)
            .where(eq(products.categoryId, existing.id));

          for (const prod of childProducts) {
            if (prod.status === 'published' || prod.publishedAt !== null) {
              changes.push({
                entityType: 'product' as const,
                oldPath: productPath(existing.slug, prod.slug),
                newPath: productPath(input.slug, prod.slug),
              });
            }
          }

          redirectsRecorded = await recordPathChanges(txDb, changes);
        }
      } else {
        const [inserted] = await tx
          .insert(productCategories)
          .values({
            parentId: input.parentId,
            slug: input.slug,
            coverMediaId: input.coverMediaId,
            sortOrder: input.sortOrder,
            isActive: input.isActive,
            createdAt: now,
            updatedAt: now,
          })
          .returning({ id: productCategories.id });
        categoryId = inserted!.id;
      }

      const enValues = {
        name: input.en.name,
        tagline: input.en.tagline || null,
        description: input.en.description || null,
        seoTitle: input.en.seoTitle || null,
        seoDescription: input.en.seoDescription || null,
      };
      await tx
        .insert(productCategoryTranslations)
        .values({ categoryId, locale: 'en', ...enValues })
        .onConflictDoUpdate({
          target: [productCategoryTranslations.categoryId, productCategoryTranslations.locale],
          set: enValues,
        });

      const hasId = Object.values(input.id_).some((v) => v !== '');
      if (hasId && input.id_.name) {
        const idValues = {
          name: input.id_.name,
          tagline: input.id_.tagline || null,
          description: input.id_.description || null,
          seoTitle: input.id_.seoTitle || null,
          seoDescription: input.id_.seoDescription || null,
        };
        await tx
          .insert(productCategoryTranslations)
          .values({ categoryId, locale: 'id', ...idValues })
          .onConflictDoUpdate({
            target: [productCategoryTranslations.categoryId, productCategoryTranslations.locale],
            set: idValues,
          });
      } else {
        await tx
          .delete(productCategoryTranslations)
          .where(
            and(
              eq(productCategoryTranslations.categoryId, categoryId),
              eq(productCategoryTranslations.locale, 'id'),
            ),
          );
      }

      await recordAuditLog(txDb, {
        actorUserId: actor.userId,
        action: existing ? 'category.update' : 'category.create',
        entityType: 'product_category',
        entityId: categoryId,
        metadata: {
          slug: input.slug,
          previousSlug: existing && existing.slug !== input.slug ? existing.slug : undefined,
          redirectsRecorded,
          isActive: input.isActive,
        },
        ipAddress: actor.ipAddress ?? null,
      });

      return { id: categoryId, slug: input.slug, redirectsRecorded };
    });
  } catch (err) {
    if (err instanceof CatalogError) throw err;
    if (extractPgErrorCode(err) === '23505') {
      throw new CatalogError('DUPLICATE', 'A category with this slug already exists.', {
        slug: 'Slug is already in use.',
      });
    }
    throw err;
  }
}

export async function deleteCategory(
  db: AppDatabase,
  input: { readonly id: string; readonly actorUserId: string; readonly ipAddress?: string | null },
): Promise<void> {
  const [existing] = await db
    .select({ id: productCategories.id, slug: productCategories.slug })
    .from(productCategories)
    .where(eq(productCategories.id, input.id))
    .limit(1);
  if (!existing) {
    throw new CatalogError('NOT_FOUND', 'Category not found.');
  }

  const [childRows, productRows] = await Promise.all([
    db.select({ total: count() }).from(productCategories).where(eq(productCategories.parentId, input.id)),
    db.select({ total: count() }).from(products).where(eq(products.categoryId, input.id)),
  ]);
  const childCount = childRows[0]?.total ?? 0;
  const productCount = productRows[0]?.total ?? 0;
  if (childCount > 0 || productCount > 0) {
    throw new CatalogError(
      'IN_USE',
      `Cannot delete "${existing.slug}": ${childCount} sub-category and ${productCount} product link(s) still exist.`,
    );
  }

  try {
    await db.transaction(async (tx) => {
      await tx.delete(productCategories).where(eq(productCategories.id, input.id));
      await recordAuditLog(tx as unknown as AppDatabase, {
        actorUserId: input.actorUserId,
        action: 'category.delete',
        entityType: 'product_category',
        entityId: input.id,
        metadata: { slug: existing.slug },
        ipAddress: input.ipAddress ?? null,
      });
    });
  } catch (err) {
    if (extractPgErrorCode(err) === '23503') {
      throw new CatalogError('IN_USE', 'This category still has linked sub-categories or products.');
    }
    throw err;
  }
}
