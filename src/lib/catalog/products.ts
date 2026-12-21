import { and, asc, count, desc, eq, ilike, inArray, isNull, or } from 'drizzle-orm';
import type { AppDatabase } from '../../db/index.ts';
import {
  inquiries,
  mediaAssets,
  productCategories,
  productCategoryTranslations,
  productDocumentTranslations,
  productDocuments,
  productMedia,
  productSpecTranslations,
  productSpecifications,
  productTranslations,
  products,
  solutionProducts,
  specGroups,
} from '../../db/schema/index.ts';
import { recordAuditLog } from '../auth/audit.ts';
import type { ImpactRelation } from '../admin/media.ts';
import { CatalogError } from './errors.ts';
import { extractPgErrorCode } from './pg-errors.ts';
import { recordPathChanges } from './redirects.ts';
import type { ProductFormInput } from './schemas.ts';
import { productPath } from './slug.ts';

export const PRODUCT_PAGE_SIZE = 20;

export interface ProductActor {
  readonly userId: string;
  readonly ipAddress?: string | null;
}

export interface ProductTranslationFields {
  readonly name: string;
  readonly shortTagline: string;
  readonly summary: string;
  readonly descriptionMarkdown: string;
  readonly keyFeatures: readonly string[];
  readonly seoTitle: string;
  readonly seoDescription: string;
}

export interface ProductSpecItem {
  readonly specGroupId: string;
  readonly specKey: string;
  readonly unit: string;
  readonly isHighlight: boolean;
  readonly showInMatrix: boolean;
  readonly labelEn: string;
  readonly valueEn: string;
  readonly labelId: string;
  readonly valueId: string;
}

export interface ProductGalleryItem {
  readonly mediaId: string;
  readonly role: 'gallery' | 'dimension_diagram' | 'block_diagram';
}

export interface ProductDocumentOption {
  readonly id: string;
  readonly title: string;
  readonly originalFilename: string;
  readonly docCategory: string;
  readonly versionLabel: string;
  readonly isPublished: boolean;
  readonly attached: boolean;
}

export interface ProductListItem {
  readonly id: string;
  readonly skuCode: string;
  readonly slug: string;
  readonly nameEn: string;
  readonly hasIdTranslation: boolean;
  readonly categoryName: string;
  readonly categorySlug: string;
  readonly heroMediaId: string | null;
  readonly status: 'draft' | 'published' | 'archived';
  readonly isFeatured: boolean;
  readonly sortOrder: number;
  readonly specCount: number;
  readonly docCount: number;
  readonly updatedAt: Date;
  readonly impacts: readonly ImpactRelation[];
}

export interface ProductDetail {
  readonly id: string;
  readonly skuCode: string;
  readonly slug: string;
  readonly categoryId: string;
  readonly heroMediaId: string | null;
  readonly applicationTags: readonly string[];
  readonly status: 'draft' | 'published' | 'archived';
  readonly isFeatured: boolean;
  readonly sortOrder: number;
  readonly publishedAt: Date | null;
  readonly en: ProductTranslationFields;
  readonly id_: ProductTranslationFields;
  readonly specs: readonly ProductSpecItem[];
  readonly gallery: readonly ProductGalleryItem[];
  readonly documents: readonly ProductDocumentOption[];
  readonly impacts: readonly ImpactRelation[];
}

export interface MediaOption {
  readonly id: string;
  readonly originalFilename: string;
  readonly altEn: string;
  readonly width: number | null;
  readonly height: number | null;
}

export function emptyProductTranslation(): ProductTranslationFields {
  return {
    name: '',
    shortTagline: '',
    summary: '',
    descriptionMarkdown: '',
    keyFeatures: [],
    seoTitle: '',
    seoDescription: '',
  };
}

function buildProductImpacts(counts: {
  specs: number;
  gallery: number;
  solutions: number;
  documents: number;
  inquiries: number;
}): ImpactRelation[] {
  const impacts: ImpactRelation[] = [];
  if (counts.specs > 0) {
    impacts.push({ relation: 'Technical specifications', count: counts.specs, detail: 'Permanently removed.' });
  }
  if (counts.gallery > 0) {
    impacts.push({ relation: 'Gallery & diagram slots', count: counts.gallery, detail: 'Links removed (media files stay in library).' });
  }
  if (counts.solutions > 0) {
    impacts.push({ relation: 'Solution recommendations', count: counts.solutions, detail: 'Product unlinked from solutions.' });
  }
  if (counts.documents > 0) {
    impacts.push({ relation: 'Linked technical documents', count: counts.documents, detail: 'Unlinked (PDF/ZIP files stay in library).' });
  }
  if (counts.inquiries > 0) {
    impacts.push({ relation: 'Linked B2B inquiries', count: counts.inquiries, detail: 'Kept in Sales inbox with product reference cleared.' });
  }
  return impacts;
}

export async function listMediaOptions(db: AppDatabase): Promise<MediaOption[]> {
  return db
    .select({
      id: mediaAssets.id,
      originalFilename: mediaAssets.originalFilename,
      altEn: mediaAssets.altEn,
      width: mediaAssets.width,
      height: mediaAssets.height,
    })
    .from(mediaAssets)
    .orderBy(desc(mediaAssets.createdAt))
    .limit(300);
}

/** Lists documents that can be linked to `productId` (already attached + currently unassigned). */
export async function listAssignableDocuments(
  db: AppDatabase,
  productId: string | null,
): Promise<ProductDocumentOption[]> {
  const whereClause = productId
    ? or(eq(productDocuments.productId, productId), isNull(productDocuments.productId))
    : isNull(productDocuments.productId);

  const rows = await db
    .select({
      id: productDocuments.id,
      productId: productDocuments.productId,
      originalFilename: productDocuments.originalFilename,
      docCategory: productDocuments.docCategory,
      versionLabel: productDocuments.versionLabel,
      isPublished: productDocuments.isPublished,
      titleEn: productDocumentTranslations.title,
    })
    .from(productDocuments)
    .leftJoin(
      productDocumentTranslations,
      and(
        eq(productDocumentTranslations.documentId, productDocuments.id),
        eq(productDocumentTranslations.locale, 'en'),
      ),
    )
    .where(whereClause)
    .orderBy(asc(productDocuments.docCategory), asc(productDocuments.originalFilename))
    .limit(300);

  return rows.map((row) => ({
    id: row.id,
    title: row.titleEn ?? row.originalFilename,
    originalFilename: row.originalFilename,
    docCategory: row.docCategory,
    versionLabel: row.versionLabel,
    isPublished: row.isPublished,
    attached: productId !== null && row.productId === productId,
  }));
}

export async function getProductImpacts(db: AppDatabase, productIds: readonly string[]) {
  const result = new Map<string, ImpactRelation[]>();
  if (productIds.length === 0) return result;
  const ids = [...productIds];

  const toMap = (rows: { id: string | null; total: number }[]) => {
    const map = new Map<string, number>();
    for (const r of rows) {
      if (r.id) map.set(r.id, r.total);
    }
    return map;
  };

  const [specs, gallery, sols, docs, inqs] = await Promise.all([
    db.select({ id: productSpecifications.productId, total: count() }).from(productSpecifications).where(inArray(productSpecifications.productId, ids)).groupBy(productSpecifications.productId),
    db.select({ id: productMedia.productId, total: count() }).from(productMedia).where(inArray(productMedia.productId, ids)).groupBy(productMedia.productId),
    db.select({ id: solutionProducts.productId, total: count() }).from(solutionProducts).where(inArray(solutionProducts.productId, ids)).groupBy(solutionProducts.productId),
    db.select({ id: productDocuments.productId, total: count() }).from(productDocuments).where(inArray(productDocuments.productId, ids)).groupBy(productDocuments.productId),
    db.select({ id: inquiries.productId, total: count() }).from(inquiries).where(inArray(inquiries.productId, ids)).groupBy(inquiries.productId),
  ]);

  const mSpecs = toMap(specs);
  const mGallery = toMap(gallery);
  const mSols = toMap(sols);
  const mDocs = toMap(docs);
  const mInqs = toMap(inqs);

  for (const id of ids) {
    result.set(
      id,
      buildProductImpacts({
        specs: mSpecs.get(id) ?? 0,
        gallery: mGallery.get(id) ?? 0,
        solutions: mSols.get(id) ?? 0,
        documents: mDocs.get(id) ?? 0,
        inquiries: mInqs.get(id) ?? 0,
      }),
    );
  }
  return result;
}

export async function listProducts(
  db: AppDatabase,
  options: {
    readonly page?: number;
    readonly query?: string;
    readonly status?: string;
    readonly categoryId?: string;
  } = {},
): Promise<{ readonly items: ProductListItem[]; readonly total: number; readonly page: number }> {
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const filters = [];

  if (options.status && ['draft', 'published', 'archived'].includes(options.status)) {
    filters.push(eq(products.status, options.status as 'draft' | 'published' | 'archived'));
  }
  if (options.categoryId) {
    filters.push(eq(products.categoryId, options.categoryId));
  }
  const q = (options.query ?? '').trim();
  if (q) {
    const escaped = q.replace(/[%_\\]/g, '\\$&');
    const pattern = `%${escaped}%`;
    filters.push(or(ilike(products.skuCode, pattern), ilike(products.slug, pattern)));
  }

  const whereClause = filters.length > 0 ? and(...filters) : undefined;

  const [totalRows, rows] = await Promise.all([
    db.select({ total: count() }).from(products).where(whereClause),
    db
      .select({
        id: products.id,
        skuCode: products.skuCode,
        slug: products.slug,
        heroMediaId: products.heroMediaId,
        status: products.status,
        isFeatured: products.isFeatured,
        sortOrder: products.sortOrder,
        updatedAt: products.updatedAt,
        categorySlug: productCategories.slug,
        categoryName: productCategoryTranslations.name,
      })
      .from(products)
      .innerJoin(productCategories, eq(productCategories.id, products.categoryId))
      .leftJoin(
        productCategoryTranslations,
        and(
          eq(productCategoryTranslations.categoryId, productCategories.id),
          eq(productCategoryTranslations.locale, 'en'),
        ),
      )
      .where(whereClause)
      .orderBy(asc(products.sortOrder), desc(products.updatedAt))
      .limit(PRODUCT_PAGE_SIZE)
      .offset((page - 1) * PRODUCT_PAGE_SIZE),
  ]);

  const ids = rows.map((r) => r.id);
  const [translations, specCounts, docCounts, impactMap] =
    ids.length === 0
      ? [[], [], [], new Map<string, ImpactRelation[]>()]
      : await Promise.all([
          db
            .select({
              productId: productTranslations.productId,
              locale: productTranslations.locale,
              name: productTranslations.name,
            })
            .from(productTranslations)
            .where(inArray(productTranslations.productId, ids)),
          db
            .select({ productId: productSpecifications.productId, total: count() })
            .from(productSpecifications)
            .where(inArray(productSpecifications.productId, ids))
            .groupBy(productSpecifications.productId),
          db
            .select({ productId: productDocuments.productId, total: count() })
            .from(productDocuments)
            .where(inArray(productDocuments.productId, ids))
            .groupBy(productDocuments.productId),
          getProductImpacts(db, ids),
        ]);

  const transMap = new Map<string, { en?: string; id?: string }>();
  for (const tr of translations) {
    const entry = transMap.get(tr.productId) ?? {};
    entry[tr.locale] = tr.name;
    transMap.set(tr.productId, entry);
  }
  const specMap = new Map<string, number>(specCounts.map((s) => [s.productId, s.total]));
  const docMap = new Map<string, number>();
  for (const d of docCounts) {
    if (d.productId) docMap.set(d.productId, d.total);
  }

  return {
    total: totalRows[0]?.total ?? 0,
    page,
    items: rows.map((row) => ({
      id: row.id,
      skuCode: row.skuCode,
      slug: row.slug,
      nameEn: transMap.get(row.id)?.en ?? row.skuCode,
      hasIdTranslation: Boolean(transMap.get(row.id)?.id),
      categoryName: row.categoryName ?? row.categorySlug,
      categorySlug: row.categorySlug,
      heroMediaId: row.heroMediaId,
      status: row.status,
      isFeatured: row.isFeatured,
      sortOrder: row.sortOrder,
      specCount: specMap.get(row.id) ?? 0,
      docCount: docMap.get(row.id) ?? 0,
      updatedAt: row.updatedAt,
      impacts: impactMap.get(row.id) ?? [],
    })),
  };
}

export async function getProductDetail(db: AppDatabase, id: string): Promise<ProductDetail | null> {
  const [prod] = await db.select().from(products).where(eq(products.id, id)).limit(1);
  if (!prod) return null;

  const [translations, specRows, galleryRows, documents, impactMap] = await Promise.all([
    db.select().from(productTranslations).where(eq(productTranslations.productId, id)),
    db
      .select()
      .from(productSpecifications)
      .where(eq(productSpecifications.productId, id))
      .orderBy(asc(productSpecifications.sortOrder), asc(productSpecifications.specKey)),
    db
      .select()
      .from(productMedia)
      .where(eq(productMedia.productId, id))
      .orderBy(asc(productMedia.sortOrder)),
    listAssignableDocuments(db, id),
    getProductImpacts(db, [id]),
  ]);

  const specIds = specRows.map((s) => s.id);
  const specTransRows =
    specIds.length === 0
      ? []
      : await db
          .select()
          .from(productSpecTranslations)
          .where(inArray(productSpecTranslations.specificationId, specIds));

  const specTransMap = new Map<string, { en?: typeof specTransRows[number]; id?: typeof specTransRows[number] }>();
  for (const tr of specTransRows) {
    const entry = specTransMap.get(tr.specificationId) ?? {};
    entry[tr.locale] = tr;
    specTransMap.set(tr.specificationId, entry);
  }

  const toFields = (row?: typeof translations[number]): ProductTranslationFields =>
    row
      ? {
          name: row.name,
          shortTagline: row.shortTagline ?? '',
          summary: row.summary ?? '',
          descriptionMarkdown: row.descriptionMarkdown ?? '',
          keyFeatures: Array.isArray(row.keyFeaturesJson) ? row.keyFeaturesJson : [],
          seoTitle: row.seoTitle ?? '',
          seoDescription: row.seoDescription ?? '',
        }
      : emptyProductTranslation();

  return {
    id: prod.id,
    skuCode: prod.skuCode,
    slug: prod.slug,
    categoryId: prod.categoryId,
    heroMediaId: prod.heroMediaId,
    applicationTags: prod.applicationTags,
    status: prod.status,
    isFeatured: prod.isFeatured,
    sortOrder: prod.sortOrder,
    publishedAt: prod.publishedAt,
    en: toFields(translations.find((t) => t.locale === 'en')),
    id_: toFields(translations.find((t) => t.locale === 'id')),
    specs: specRows.map((s) => {
      const tr = specTransMap.get(s.id);
      return {
        specGroupId: s.specGroupId,
        specKey: s.specKey,
        unit: s.unit ?? '',
        isHighlight: s.isHighlight,
        showInMatrix: s.showInMatrix,
        labelEn: tr?.en?.label ?? s.specKey,
        valueEn: tr?.en?.value ?? '',
        labelId: tr?.id?.label ?? '',
        valueId: tr?.id?.value ?? '',
      };
    }),
    gallery: galleryRows.map((g) => ({ mediaId: g.mediaId, role: g.mediaRole })),
    documents,
    impacts: impactMap.get(id) ?? [],
  };
}

export async function upsertProduct(
  db: AppDatabase,
  input: ProductFormInput,
  actor: ProductActor,
): Promise<{ readonly id: string; readonly slug: string; readonly redirectsRecorded: number }> {
  // Pre-validate foreign-key references outside/before writes for crisp field-level messages.
  const [targetCategory] = await db
    .select({ id: productCategories.id, slug: productCategories.slug })
    .from(productCategories)
    .where(eq(productCategories.id, input.categoryId))
    .limit(1);
  if (!targetCategory) {
    throw new CatalogError('INVALID_REFERENCE', 'Selected category does not exist.', {
      categoryId: 'Category not found.',
    });
  }

  const referencedMediaIds = [
    ...(input.heroMediaId ? [input.heroMediaId] : []),
    ...input.gallery.map((g) => g.mediaId),
  ];
  if (referencedMediaIds.length > 0) {
    const uniqueMedia = [...new Set(referencedMediaIds)];
    const foundMedia = await db
      .select({ id: mediaAssets.id })
      .from(mediaAssets)
      .where(inArray(mediaAssets.id, uniqueMedia));
    if (foundMedia.length !== uniqueMedia.length) {
      throw new CatalogError('INVALID_REFERENCE', 'One or more selected media assets no longer exist.', {
        heroMediaId: 'Check hero and gallery media selections.',
      });
    }
  }

  if (input.specs.length > 0) {
    const uniqueGroupIds = [...new Set(input.specs.map((s) => s.specGroupId))];
    const foundGroups = await db
      .select({ id: specGroups.id })
      .from(specGroups)
      .where(inArray(specGroups.id, uniqueGroupIds));
    if (foundGroups.length !== uniqueGroupIds.length) {
      throw new CatalogError('INVALID_REFERENCE', 'One or more selected specification groups do not exist.', {
        specs: 'Refresh the page and verify specification groups.',
      });
    }
  }

  try {
    return await db.transaction(async (tx) => {
      const txDb = tx as unknown as AppDatabase;
      let existing: typeof products.$inferSelect | undefined;
      let previousCategorySlug: string | null = null;

      if (input.id) {
        const [found] = await tx
          .select()
          .from(products)
          .where(eq(products.id, input.id))
          .limit(1);
        if (!found) {
          throw new CatalogError('NOT_FOUND', 'Product not found.');
        }
        existing = found;
        const [prevCat] = await tx
          .select({ slug: productCategories.slug })
          .from(productCategories)
          .where(eq(productCategories.id, found.categoryId))
          .limit(1);
        previousCategorySlug = prevCat?.slug ?? null;
      }

      const [dupSku, dupSlug] = await Promise.all([
        tx.select({ id: products.id }).from(products).where(eq(products.skuCode, input.skuCode)).limit(2),
        tx.select({ id: products.id }).from(products).where(eq(products.slug, input.slug)).limit(2),
      ]);
      const fieldErrors: Record<string, string> = {};
      if (dupSku.some((r) => r.id !== input.id)) fieldErrors.skuCode = 'SKU code is already in use.';
      if (dupSlug.some((r) => r.id !== input.id)) fieldErrors.slug = 'Slug is already in use.';
      if (Object.keys(fieldErrors).length > 0) {
        throw new CatalogError('DUPLICATE', 'A product with this SKU or slug already exists.', fieldErrors);
      }

      const now = new Date();
      const publishedAt =
        input.status === 'published'
          ? (existing?.publishedAt ?? now)
          : (existing?.publishedAt ?? null);

      let productId: string;
      let redirectsRecorded = 0;

      if (existing) {
        await tx
          .update(products)
          .set({
            categoryId: input.categoryId,
            skuCode: input.skuCode,
            slug: input.slug,
            heroMediaId: input.heroMediaId,
            applicationTags: input.applicationTags,
            status: input.status,
            isFeatured: input.isFeatured,
            sortOrder: input.sortOrder,
            publishedAt,
            updatedAt: now,
          })
          .where(eq(products.id, existing.id));
        productId = existing.id;

        const wasPublic = existing.status === 'published' || existing.publishedAt !== null;
        if (wasPublic && previousCategorySlug) {
          const oldPath = productPath(previousCategorySlug, existing.slug);
          const newPath = productPath(targetCategory.slug, input.slug);
          if (oldPath !== newPath) {
            redirectsRecorded = await recordPathChanges(txDb, [
              { entityType: 'product', oldPath, newPath },
            ]);
          }
        }
      } else {
        const [inserted] = await tx
          .insert(products)
          .values({
            categoryId: input.categoryId,
            skuCode: input.skuCode,
            slug: input.slug,
            heroMediaId: input.heroMediaId,
            applicationTags: input.applicationTags,
            status: input.status,
            isFeatured: input.isFeatured,
            sortOrder: input.sortOrder,
            publishedAt,
            createdAt: now,
            updatedAt: now,
          })
          .returning({ id: products.id });
        productId = inserted!.id;
      }

      // Translations (EN required; ID optional — empty ID removes row so fallback uses EN)
      const enValues = {
        name: input.en.name,
        shortTagline: input.en.shortTagline || null,
        summary: input.en.summary || null,
        descriptionMarkdown: input.en.descriptionMarkdown || null,
        keyFeaturesJson: [...input.en.keyFeatures],
        seoTitle: input.en.seoTitle || null,
        seoDescription: input.en.seoDescription || null,
      };
      await tx
        .insert(productTranslations)
        .values({ productId, locale: 'en', ...enValues })
        .onConflictDoUpdate({
          target: [productTranslations.productId, productTranslations.locale],
          set: enValues,
        });

      const hasId = Object.entries(input.id_).some(([, v]) => (Array.isArray(v) ? v.length > 0 : v !== ''));
      if (hasId && input.id_.name) {
        const idValues = {
          name: input.id_.name,
          shortTagline: input.id_.shortTagline || null,
          summary: input.id_.summary || null,
          descriptionMarkdown: input.id_.descriptionMarkdown || null,
          keyFeaturesJson: [...input.id_.keyFeatures],
          seoTitle: input.id_.seoTitle || null,
          seoDescription: input.id_.seoDescription || null,
        };
        await tx
          .insert(productTranslations)
          .values({ productId, locale: 'id', ...idValues })
          .onConflictDoUpdate({
            target: [productTranslations.productId, productTranslations.locale],
            set: idValues,
          });
      } else {
        await tx
          .delete(productTranslations)
          .where(and(eq(productTranslations.productId, productId), eq(productTranslations.locale, 'id')));
      }

      // Gallery (replace atomically in submitted order)
      await tx.delete(productMedia).where(eq(productMedia.productId, productId));
      if (input.gallery.length > 0) {
        await tx.insert(productMedia).values(
          input.gallery.map((row, idx) => ({
            productId,
            mediaId: row.mediaId,
            mediaRole: row.role,
            sortOrder: idx,
          })),
        );
      }

      // Specifications (replace atomically preserving Dynamic Spec Builder row order)
      await tx.delete(productSpecifications).where(eq(productSpecifications.productId, productId));
      if (input.specs.length > 0) {
        for (let idx = 0; idx < input.specs.length; idx += 1) {
          const row = input.specs[idx]!;
          const [insertedSpec] = await tx
            .insert(productSpecifications)
            .values({
              productId,
              specGroupId: row.specGroupId,
              specKey: row.specKey,
              unit: row.unit || null,
              isHighlight: row.isHighlight,
              showInMatrix: row.showInMatrix,
              sortOrder: idx,
            })
            .returning({ id: productSpecifications.id });

          const specId = insertedSpec!.id;
          await tx.insert(productSpecTranslations).values([
            {
              specificationId: specId,
              locale: 'en',
              label: row.labelEn,
              value: row.valueEn,
            },
            ...(row.labelId && row.valueId
              ? [
                  {
                    specificationId: specId,
                    locale: 'id' as const,
                    label: row.labelId,
                    value: row.valueId,
                  },
                ]
              : []),
          ]);
        }
      }

      // Attach / detach documents without stealing docs owned by another product
      if (input.detachDocIds.length > 0) {
        await tx
          .update(productDocuments)
          .set({ productId: null, updatedAt: now })
          .where(
            and(
              eq(productDocuments.productId, productId),
              inArray(productDocuments.id, input.detachDocIds),
            ),
          );
      }
      if (input.attachDocIds.length > 0) {
        const detachSet = new Set(input.detachDocIds);
        const toAttach = input.attachDocIds.filter((docId) => !detachSet.has(docId));
        if (toAttach.length > 0) {
          await tx
            .update(productDocuments)
            .set({ productId, updatedAt: now })
            .where(
              and(
                inArray(productDocuments.id, toAttach),
                or(isNull(productDocuments.productId), eq(productDocuments.productId, productId)),
              ),
            );
        }
      }

      await recordAuditLog(txDb, {
        actorUserId: actor.userId,
        action: existing ? 'product.update' : 'product.create',
        entityType: 'product',
        entityId: productId,
        metadata: {
          skuCode: input.skuCode,
          slug: input.slug,
          status: input.status,
          previousStatus: existing?.status,
          specCount: input.specs.length,
          galleryCount: input.gallery.length,
          redirectsRecorded,
        },
        ipAddress: actor.ipAddress ?? null,
      });

      return { id: productId, slug: input.slug, redirectsRecorded };
    });
  } catch (err) {
    if (err instanceof CatalogError) throw err;
    if (extractPgErrorCode(err) === '23505') {
      throw new CatalogError('DUPLICATE', 'A product with this SKU or slug already exists.');
    }
    throw err;
  }
}

export async function deleteProduct(
  db: AppDatabase,
  input: { readonly id: string; readonly actorUserId: string; readonly ipAddress?: string | null },
): Promise<{ readonly impacts: readonly ImpactRelation[] }> {
  const [existing] = await db
    .select({ id: products.id, skuCode: products.skuCode, slug: products.slug })
    .from(products)
    .where(eq(products.id, input.id))
    .limit(1);
  if (!existing) {
    throw new CatalogError('NOT_FOUND', 'Product not found.');
  }

  const impacts = (await getProductImpacts(db, [input.id])).get(input.id) ?? [];

  await db.transaction(async (tx) => {
    await tx.delete(products).where(eq(products.id, input.id));
    await recordAuditLog(tx as unknown as AppDatabase, {
      actorUserId: input.actorUserId,
      action: 'product.delete',
      entityType: 'product',
      entityId: input.id,
      metadata: {
        skuCode: existing.skuCode,
        slug: existing.slug,
        impacts: impacts.map((i) => ({ relation: i.relation, count: i.count })),
      },
      ipAddress: input.ipAddress ?? null,
    });
  });

  return { impacts };
}
