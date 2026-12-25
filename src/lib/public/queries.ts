import { and, asc, desc, eq, inArray, ne, or, ilike } from 'drizzle-orm';
import type { AppDatabase } from '../../db/index.ts';
import {
  articleTranslations,
  articles,
  contentPageTranslations,
  contentPages,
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
  solutionTranslations,
  solutions,
  specGroupTranslations,
  specGroups,
} from '../../db/schema/index.ts';
import { pickLocalizedRow, type SupportedLocale } from '../../i18n/config.ts';

import { likeContains } from '../sql.ts';
import { DEFAULT_SITE_SETTINGS, getSiteSettings } from '../operations/settings.ts';
import type { CompanyProfileSetting, SeoDefaultsSetting } from '../operations/schemas.ts';

export interface NavCategoryItem {
  readonly slug: string;
  readonly name: string;
  readonly tagline: string;
  readonly coverMediaId: string | null;
  readonly children: readonly { readonly slug: string; readonly name: string }[];
}

export interface NavSolutionItem {
  readonly slug: string;
  readonly kind: 'application' | 'partnership_model';
  readonly title: string;
  readonly subtitle: string;
  readonly heroMediaId: string | null;
}

export interface NavArticleItem {
  readonly slug: string;
  readonly articleType: string;
  readonly title: string;
  readonly excerpt: string;
  readonly readingMinutes: number;
  readonly coverMediaId: string | null;
  readonly publishedAt: Date | null;
}

export interface FooterPolicyItem {
  readonly slug: string;
  readonly pageGroup: string;
  readonly title: string;
  readonly href: string;
}

export interface SiteShellData {
  readonly categories: readonly NavCategoryItem[];
  readonly applications: readonly NavSolutionItem[];
  readonly partnerships: readonly NavSolutionItem[];
  readonly latestArticles: readonly NavArticleItem[];
  readonly footerPolicies: readonly FooterPolicyItem[];
  readonly company: CompanyProfileSetting;
  readonly seo: SeoDefaultsSetting;
}

export function fallbackSiteShellData(): SiteShellData {
  return {
    categories: [],
    applications: [],
    partnerships: [],
    latestArticles: [],
    footerPolicies: [],
    company: DEFAULT_SITE_SETTINGS.companyProfile,
    seo: DEFAULT_SITE_SETTINGS.seoDefaults,
  };
}

export async function getSiteShellData(db: AppDatabase, locale: SupportedLocale): Promise<SiteShellData> {
  const [cats, catTr, sols, solTr, arts, artTr, pgs, pgTr, settings] = await Promise.all([
    db.select().from(productCategories).where(eq(productCategories.isActive, true)).orderBy(asc(productCategories.sortOrder)),
    db.select().from(productCategoryTranslations),
    db.select().from(solutions).where(eq(solutions.isPublished, true)).orderBy(asc(solutions.sortOrder)),
    db.select().from(solutionTranslations),
    db.select().from(articles).where(eq(articles.status, 'published')).orderBy(desc(articles.publishedAt), desc(articles.updatedAt)).limit(3),
    db.select().from(articleTranslations),
    db.select().from(contentPages).where(and(eq(contentPages.isPublished, true), eq(contentPages.showInFooter, true))).orderBy(asc(contentPages.sortOrder)),
    db.select().from(contentPageTranslations),
    getSiteSettings(db),
  ]);

  const catName = (id: string) => pickLocalizedRow(catTr.filter((t) => t.categoryId === id), locale);
  const topCats = cats.filter((c) => !c.parentId);
  const categories: NavCategoryItem[] = topCats.map((c) => {
    const tr = catName(c.id);
    const children = cats
      .filter((ch) => ch.parentId === c.id)
      .map((ch) => ({ slug: ch.slug, name: catName(ch.id)?.name ?? ch.slug }));
    return {
      slug: c.slug,
      name: tr?.name ?? c.slug,
      tagline: tr?.tagline ?? '',
      coverMediaId: c.coverMediaId,
      children,
    };
  });

  const mappedSolutions: NavSolutionItem[] = sols.map((s) => {
    const tr = pickLocalizedRow(solTr.filter((t) => t.solutionId === s.id), locale);
    return {
      slug: s.slug,
      kind: s.solutionKind,
      title: tr?.title ?? s.slug,
      subtitle: tr?.subtitle ?? '',
      heroMediaId: s.heroMediaId,
    };
  });

  const latestArticles: NavArticleItem[] = arts.map((a) => {
    const tr = pickLocalizedRow(artTr.filter((t) => t.articleId === a.id), locale);
    return {
      slug: a.slug,
      articleType: a.articleType,
      title: tr?.title ?? a.slug,
      excerpt: tr?.excerpt ?? '',
      readingMinutes: tr?.readingMinutes ?? 3,
      coverMediaId: a.coverMediaId,
      publishedAt: a.publishedAt,
    };
  });

  const footerPolicies: FooterPolicyItem[] = pgs.map((p) => {
    const tr = pickLocalizedRow(pgTr.filter((t) => t.pageId === p.id), locale);
    return {
      slug: p.slug,
      pageGroup: p.pageGroup,
      title: tr?.title ?? p.slug,
      href: p.slug === 'about' ? '/about' : `/policies/${p.slug}`,
    };
  });

  return {
    categories,
    applications: mappedSolutions.filter((s) => s.kind === 'application'),
    partnerships: mappedSolutions.filter((s) => s.kind === 'partnership_model'),
    latestArticles,
    footerPolicies,
    company: settings.companyProfile,
    seo: settings.seoDefaults,
  };
}

// ---------- Public Catalog Queries ----------
export interface PublicProductCard {
  readonly id: string;
  readonly skuCode: string;
  readonly slug: string;
  readonly categorySlug: string;
  readonly categoryName: string;
  readonly name: string;
  readonly shortTagline: string;
  readonly heroMediaId: string | null;
  readonly heroWidth: number | null;
  readonly heroHeight: number | null;
  readonly applicationTags: readonly string[];
  readonly isFeatured: boolean;
  readonly datasheetId: string | null;
  readonly documentCount: number;
  readonly highlights: readonly { readonly key: string; readonly label: string; readonly value: string; readonly unit: string }[];
  readonly matrixSpecs: readonly { readonly key: string; readonly label: string; readonly value: string; readonly unit: string }[];
}

export type CatalogSortOption = 'default' | 'name' | 'sku';

async function hydrateProductCards(
  db: AppDatabase,
  prodIds: readonly string[],
  locale: SupportedLocale,
): Promise<PublicProductCard[]> {
  if (prodIds.length === 0) return [];
  const ids = [...prodIds];

  const [rows, trRows, specRows, catTrRows, docRows] = await Promise.all([
    db
      .select({
        id: products.id,
        skuCode: products.skuCode,
        slug: products.slug,
        categoryId: products.categoryId,
        categorySlug: productCategories.slug,
        heroMediaId: products.heroMediaId,
        heroWidth: mediaAssets.width,
        heroHeight: mediaAssets.height,
        applicationTags: products.applicationTags,
        isFeatured: products.isFeatured,
        sortOrder: products.sortOrder,
      })
      .from(products)
      .innerJoin(productCategories, eq(productCategories.id, products.categoryId))
      .leftJoin(mediaAssets, eq(mediaAssets.id, products.heroMediaId))
      .where(inArray(products.id, ids))
      .orderBy(asc(products.sortOrder), asc(products.skuCode)),
    db.select().from(productTranslations).where(inArray(productTranslations.productId, ids)),
    db
      .select()
      .from(productSpecifications)
      .where(
        and(
          inArray(productSpecifications.productId, ids),
          or(eq(productSpecifications.isHighlight, true), eq(productSpecifications.showInMatrix, true)),
        ),
      )
      .orderBy(asc(productSpecifications.sortOrder)),
    db.select().from(productCategoryTranslations),
    db
      .select({
        id: productDocuments.id,
        productId: productDocuments.productId,
        docCategory: productDocuments.docCategory,
      })
      .from(productDocuments)
      .where(and(inArray(productDocuments.productId, ids), eq(productDocuments.isPublished, true)))
      .orderBy(desc(productDocuments.updatedAt)),
  ]);

  const specIds = specRows.map((s) => s.id);
  const specTrRows =
    specIds.length === 0
      ? []
      : await db.select().from(productSpecTranslations).where(inArray(productSpecTranslations.specificationId, specIds));

  const docStatsByProduct = new Map<string, { count: number; datasheetId: string | null }>();
  for (const doc of docRows) {
    if (!doc.productId) continue;
    const prev = docStatsByProduct.get(doc.productId) ?? { count: 0, datasheetId: null };
    prev.count += 1;
    if (!prev.datasheetId && doc.docCategory === 'datasheet') {
      prev.datasheetId = doc.id;
    }
    docStatsByProduct.set(doc.productId, prev);
  }

  return rows.map((p) => {
    const tr = pickLocalizedRow(trRows.filter((t) => t.productId === p.id), locale);
    const cTr = pickLocalizedRow(catTrRows.filter((t) => t.categoryId === p.categoryId), locale);
    const pSpecs = specRows.filter((s) => s.productId === p.id);
    const docStats = docStatsByProduct.get(p.id);
    const toSpec = (s: typeof pSpecs[number]) => {
      const sTr = pickLocalizedRow(specTrRows.filter((t) => t.specificationId === s.id), locale);
      return {
        key: s.specKey,
        label: sTr?.label ?? s.specKey,
        value: sTr?.value ?? '',
        unit: s.unit ?? '',
      };
    };

    return {
      id: p.id,
      skuCode: p.skuCode,
      slug: p.slug,
      categorySlug: p.categorySlug,
      categoryName: cTr?.name ?? p.categorySlug,
      name: tr?.name ?? p.skuCode,
      shortTagline: tr?.shortTagline ?? '',
      heroMediaId: p.heroMediaId,
      heroWidth: p.heroWidth,
      heroHeight: p.heroHeight,
      applicationTags: p.applicationTags,
      isFeatured: p.isFeatured,
      datasheetId: docStats?.datasheetId ?? null,
      documentCount: docStats?.count ?? 0,
      highlights: pSpecs.filter((s) => s.isHighlight).slice(0, 4).map(toSpec),
      matrixSpecs: pSpecs.filter((s) => s.showInMatrix).map(toSpec),
    };
  });
}

export async function getFeaturedProducts(db: AppDatabase, locale: SupportedLocale, limit = 4): Promise<PublicProductCard[]> {
  const rows = await db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.status, 'published'), eq(products.isFeatured, true)))
    .orderBy(asc(products.sortOrder))
    .limit(limit);
  return hydrateProductCards(db, rows.map((r) => r.id), locale);
}

export async function getCatalogProducts(
  db: AppDatabase,
  locale: SupportedLocale,
  filter: {
    readonly categorySlug?: string;
    readonly app?: string;
    readonly ch?: string;
    readonly q?: string;
    readonly sort?: CatalogSortOption;
  } = {},
): Promise<{
  readonly products: readonly PublicProductCard[];
  readonly categories: readonly {
    readonly slug: string;
    readonly name: string;
    readonly parentSlug: string | null;
    readonly productCount: number;
  }[];
  readonly totalMatchingAllCategories: number;
  readonly applicationCounts: {
    readonly all: number;
    readonly residential: number;
    readonly commercial: number;
    readonly live: number;
  };
  readonly channelCounts: readonly {
    readonly value: string;
    readonly count: number;
  }[];
  readonly activeCategory: {
    readonly id: string;
    readonly slug: string;
    readonly parentSlug: string | null;
    readonly coverMediaId: string | null;
    readonly name: string;
    readonly tagline: string;
    readonly description: string;
    readonly seoTitle: string;
    readonly seoDescription: string;
  } | null;
  readonly matrixColumns: readonly { readonly key: string; readonly label: string; readonly unit: string }[];
}> {
  const [allCats, catTr, allPublished, channelSpecRows] = await Promise.all([
    db.select().from(productCategories).where(eq(productCategories.isActive, true)).orderBy(asc(productCategories.sortOrder)),
    db.select().from(productCategoryTranslations),
    db
      .select({
        id: products.id,
        categoryId: products.categoryId,
        applicationTags: products.applicationTags,
      })
      .from(products)
      .where(eq(products.status, 'published')),
    db
      .select({
        productId: productSpecifications.productId,
        value: productSpecTranslations.value,
        locale: productSpecTranslations.locale,
      })
      .from(productSpecifications)
      .innerJoin(
        productSpecTranslations,
        eq(productSpecTranslations.specificationId, productSpecifications.id),
      )
      .where(eq(productSpecifications.specKey, 'channels')),
  ]);
  const catById = new Map(allCats.map((c) => [c.id, c]));

  // Map each product to its normalized numeric channel count (e.g., "1", "2", "4", "8")
  const channelsByProduct = new Map<string, string>();
  for (const row of channelSpecRows) {
    if (channelsByProduct.has(row.productId) && row.locale !== 'en') continue;
    const match = row.value.trim().match(/^(\d{1,2})\b/);
    if (match?.[1]) {
      channelsByProduct.set(row.productId, match[1]);
    }
  }

  const rawCh = (filter.ch ?? '').trim();
  const chFilter = /^\d{1,2}$/.test(rawCh) ? rawCh : '';

  let activeCategory: {
    id: string;
    slug: string;
    parentSlug: string | null;
    coverMediaId: string | null;
    name: string;
    tagline: string;
    description: string;
    seoTitle: string;
    seoDescription: string;
  } | null = null;
  let targetCatIds: Set<string> | null = null;

  if (filter.categorySlug) {
    const matched = allCats.find((c) => c.slug === filter.categorySlug);
    if (matched) {
      const tr = pickLocalizedRow(catTr.filter((t) => t.categoryId === matched.id), locale);
      activeCategory = {
        id: matched.id,
        slug: matched.slug,
        parentSlug: matched.parentId ? (catById.get(matched.parentId)?.slug ?? null) : null,
        coverMediaId: matched.coverMediaId,
        name: tr?.name ?? matched.slug,
        tagline: tr?.tagline ?? '',
        description: tr?.description ?? '',
        seoTitle: tr?.seoTitle ?? '',
        seoDescription: tr?.seoDescription ?? '',
      };
      // Include direct children when browsing a parent category
      targetCatIds = new Set([matched.id, ...allCats.filter((c) => c.parentId === matched.id).map((c) => c.id)]);
    } else {
      targetCatIds = new Set();
    }
  }

  // Optional text filter across SKU, product name, and tagline (parameterized ILIKE)
  const q = (filter.q ?? '').trim();
  let textMatchedIds: Set<string> | null = null;
  if (q) {
    const pattern = likeContains(q);
    const matchedByText = await db
      .selectDistinct({ id: products.id })
      .from(products)
      .leftJoin(productTranslations, eq(productTranslations.productId, products.id))
      .where(
        and(
          eq(products.status, 'published'),
          or(ilike(products.skuCode, pattern), ilike(productTranslations.name, pattern), ilike(productTranslations.shortTagline, pattern)),
        ),
      );
    textMatchedIds = new Set(matchedByText.map((r) => r.id));
  }

  const baseAfterText = textMatchedIds
    ? allPublished.filter((p) => textMatchedIds.has(p.id))
    : allPublished;

  // Cross-faceted counts:
  // 1) Category counts reflect active `app` + `ch` + `q` so engineers see live availability per category.
  const rowsForCategoryCounts = baseAfterText.filter((p) => {
    if (filter.app && !p.applicationTags.includes(filter.app)) return false;
    if (chFilter && channelsByProduct.get(p.id) !== chFilter) return false;
    return true;
  });

  const directCountByCatId = new Map<string, number>();
  for (const row of rowsForCategoryCounts) {
    directCountByCatId.set(row.categoryId, (directCountByCatId.get(row.categoryId) ?? 0) + 1);
  }

  const categoryCountFor = (catId: string): number => {
    const own = directCountByCatId.get(catId) ?? 0;
    const childSum = allCats
      .filter((c) => c.parentId === catId)
      .reduce((sum, child) => sum + (directCountByCatId.get(child.id) ?? 0), 0);
    return own + childSum;
  };

  const rowsInCategory =
    targetCatIds === null
      ? baseAfterText
      : baseAfterText.filter((p) => targetCatIds.has(p.categoryId));

  // 2) Application counts reflect active `category` + `ch` + `q`.
  const rowsForAppCounts = chFilter
    ? rowsInCategory.filter((p) => channelsByProduct.get(p.id) === chFilter)
    : rowsInCategory;

  const applicationCounts = {
    all: rowsForAppCounts.length,
    residential: rowsForAppCounts.filter((p) => p.applicationTags.includes('residential')).length,
    commercial: rowsForAppCounts.filter((p) => p.applicationTags.includes('commercial')).length,
    live: rowsForAppCounts.filter((p) => p.applicationTags.includes('live')).length,
  };

  // 3) Channel counts reflect active `category` + `app` + `q`.
  const rowsForChannelCounts = filter.app
    ? rowsInCategory.filter((p) => p.applicationTags.includes(filter.app!))
    : rowsInCategory;

  const chCountMap = new Map<string, number>();
  for (const row of rowsForChannelCounts) {
    const chVal = channelsByProduct.get(row.id);
    if (chVal) {
      chCountMap.set(chVal, (chCountMap.get(chVal) ?? 0) + 1);
    }
  }
  const channelCounts = [...chCountMap.entries()]
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([value, count]) => ({ value, count }));

  const candidateIds = (
    chFilter
      ? rowsForChannelCounts.filter((p) => channelsByProduct.get(p.id) === chFilter)
      : rowsForChannelCounts
  ).map((p) => p.id);

  const hydrated = await hydrateProductCards(db, candidateIds, locale);
  const sortMode: CatalogSortOption = filter.sort ?? 'default';
  if (sortMode === 'name') {
    hydrated.sort((a, b) => a.name.localeCompare(b.name, locale, { sensitivity: 'base' }));
  } else if (sortMode === 'sku') {
    hydrated.sort((a, b) => a.skuCode.localeCompare(b.skuCode, 'en', { numeric: true, sensitivity: 'base' }));
  }

  // Build ordered unique columns for the Side-by-Side Series Comparison Matrix
  const colMap = new Map<string, { key: string; label: string; unit: string }>();
  for (const prod of hydrated) {
    for (const sp of prod.matrixSpecs) {
      if (!colMap.has(sp.key)) {
        colMap.set(sp.key, { key: sp.key, label: sp.label, unit: sp.unit });
      }
    }
  }

  return {
    products: hydrated,
    categories: allCats.map((c) => {
      const tr = pickLocalizedRow(catTr.filter((t) => t.categoryId === c.id), locale);
      return {
        slug: c.slug,
        name: tr?.name ?? c.slug,
        parentSlug: c.parentId ? (catById.get(c.parentId)?.slug ?? null) : null,
        productCount: categoryCountFor(c.id),
      };
    }),
    totalMatchingAllCategories: rowsForCategoryCounts.length,
    applicationCounts,
    channelCounts,
    activeCategory,
    matrixColumns: [...colMap.values()],
  };
}

export interface PublicProductDetail {
  readonly id: string;
  readonly skuCode: string;
  readonly slug: string;
  readonly categorySlug: string;
  readonly categoryName: string;
  readonly name: string;
  readonly shortTagline: string;
  readonly summary: string;
  readonly descriptionMarkdown: string;
  readonly keyFeatures: readonly string[];
  readonly seoTitle: string;
  readonly seoDescription: string;
  readonly applicationTags: readonly string[];
  readonly heroMediaId: string | null;
  readonly heroWidth: number | null;
  readonly heroHeight: number | null;
  readonly gallery: readonly { readonly mediaId: string; readonly role: string; readonly alt: string; readonly width: number | null; readonly height: number | null }[];
  readonly specGroups: readonly {
    readonly code: string;
    readonly name: string;
    readonly specs: readonly { readonly key: string; readonly label: string; readonly value: string; readonly unit: string; readonly isHighlight: boolean }[];
  }[];
  readonly documents: readonly {
    readonly id: string;
    readonly title: string;
    readonly docCategory: string;
    readonly versionLabel: string;
    readonly originalFilename: string;
    readonly fileSizeBytes: number;
    readonly sha256Hash: string;
    readonly downloadCount: number;
  }[];
  readonly relatedSolutions: readonly {
    readonly slug: string;
    readonly kind: 'application' | 'partnership_model';
    readonly title: string;
    readonly subtitle: string;
  }[];
  readonly relatedProducts: readonly PublicProductCard[];
  readonly isFallbackUsed: boolean;
}

export async function getPublicProductDetail(
  db: AppDatabase,
  categorySlug: string,
  productSlug: string,
  locale: SupportedLocale,
): Promise<PublicProductDetail | null> {
  const [prod] = await db
    .select({
      id: products.id,
      skuCode: products.skuCode,
      slug: products.slug,
      categoryId: products.categoryId,
      categoryParentId: productCategories.parentId,
      categorySlug: productCategories.slug,
      heroMediaId: products.heroMediaId,
      heroWidth: mediaAssets.width,
      heroHeight: mediaAssets.height,
      applicationTags: products.applicationTags,
    })
    .from(products)
    .innerJoin(productCategories, eq(productCategories.id, products.categoryId))
    .leftJoin(mediaAssets, eq(mediaAssets.id, products.heroMediaId))
    .where(and(eq(products.slug, productSlug), eq(productCategories.slug, categorySlug), eq(products.status, 'published')))
    .limit(1);
  if (!prod) return null;

  const [trRows, catTrRows, galRows, specRows, groupRows, groupTrRows, docRows, solLinks, activeCats, candidateSiblings] =
    await Promise.all([
      db.select().from(productTranslations).where(eq(productTranslations.productId, prod.id)),
      db.select().from(productCategoryTranslations).where(eq(productCategoryTranslations.categoryId, prod.categoryId)),
      db
        .select({
          mediaId: productMedia.mediaId,
          role: productMedia.mediaRole,
          altEn: mediaAssets.altEn,
          altId: mediaAssets.altId,
          width: mediaAssets.width,
          height: mediaAssets.height,
        })
        .from(productMedia)
        .innerJoin(mediaAssets, eq(mediaAssets.id, productMedia.mediaId))
        .where(eq(productMedia.productId, prod.id))
        .orderBy(asc(productMedia.sortOrder)),
      db
        .select()
        .from(productSpecifications)
        .where(eq(productSpecifications.productId, prod.id))
        .orderBy(asc(productSpecifications.sortOrder)),
      db.select().from(specGroups).orderBy(asc(specGroups.sortOrder)),
      db.select().from(specGroupTranslations),
      db
        .select()
        .from(productDocuments)
        .where(and(eq(productDocuments.productId, prod.id), eq(productDocuments.isPublished, true)))
        .orderBy(asc(productDocuments.docCategory), asc(productDocuments.originalFilename)),
      db
        .select({
          solutionId: solutionProducts.solutionId,
          slug: solutions.slug,
          kind: solutions.solutionKind,
        })
        .from(solutionProducts)
        .innerJoin(solutions, eq(solutions.id, solutionProducts.solutionId))
        .where(and(eq(solutionProducts.productId, prod.id), eq(solutions.isPublished, true)))
        .orderBy(asc(solutions.sortOrder)),
      db
        .select({ id: productCategories.id, parentId: productCategories.parentId })
        .from(productCategories)
        .where(eq(productCategories.isActive, true)),
      db
        .select({
          id: products.id,
          categoryId: products.categoryId,
          applicationTags: products.applicationTags,
          isFeatured: products.isFeatured,
          sortOrder: products.sortOrder,
          skuCode: products.skuCode,
        })
        .from(products)
        .where(and(eq(products.status, 'published'), ne(products.id, prod.id)))
        .orderBy(asc(products.sortOrder), asc(products.skuCode)),
    ]);

  // Rank sibling/related hardware models: 1) same series/category, 2) same parent family, 3) shared application tags.
  const familyCategoryIds = new Set<string>([prod.categoryId]);
  if (prod.categoryParentId) {
    familyCategoryIds.add(prod.categoryParentId);
    for (const c of activeCats) {
      if (c.parentId === prod.categoryParentId) familyCategoryIds.add(c.id);
    }
  } else {
    for (const c of activeCats) {
      if (c.parentId === prod.categoryId) familyCategoryIds.add(c.id);
    }
  }
  const prodTagSet = new Set(prod.applicationTags);

  const rankedRelatedIds = candidateSiblings
    .map((cand) => {
      const sharedTags = cand.applicationTags.filter((tag) => prodTagSet.has(tag)).length;
      const tier =
        cand.categoryId === prod.categoryId
          ? 0
          : familyCategoryIds.has(cand.categoryId)
            ? 1
            : sharedTags > 0
              ? 2
              : 3;
      return { id: cand.id, tier, sharedTags, isFeatured: cand.isFeatured, sortOrder: cand.sortOrder, skuCode: cand.skuCode };
    })
    .filter((item) => item.tier <= 2)
    .sort((a, b) => {
      if (a.tier !== b.tier) return a.tier - b.tier;
      if (b.sharedTags !== a.sharedTags) return b.sharedTags - a.sharedTags;
      if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      return a.skuCode.localeCompare(b.skuCode, 'en', { numeric: true, sensitivity: 'base' });
    })
    .slice(0, 3)
    .map((item) => item.id);

  const specIds = specRows.map((s) => s.id);
  const docIds = docRows.map((d) => d.id);
  const solIds = solLinks.map((s) => s.solutionId);

  const [specTrRows, docTrRows, solTrRows, hydratedRelated] = await Promise.all([
    specIds.length === 0 ? [] : db.select().from(productSpecTranslations).where(inArray(productSpecTranslations.specificationId, specIds)),
    docIds.length === 0 ? [] : db.select().from(productDocumentTranslations).where(inArray(productDocumentTranslations.documentId, docIds)),
    solIds.length === 0 ? [] : db.select().from(solutionTranslations).where(inArray(solutionTranslations.solutionId, solIds)),
    hydrateProductCards(db, rankedRelatedIds, locale),
  ]);

  const relatedRank = new Map(rankedRelatedIds.map((id, idx) => [id, idx]));
  const relatedProducts = [...hydratedRelated].sort(
    (a, b) => (relatedRank.get(a.id) ?? 999) - (relatedRank.get(b.id) ?? 999),
  );

  const tr = pickLocalizedRow(trRows, locale);
  const catTr = pickLocalizedRow(catTrRows, locale);
  const isFallbackUsed = locale === 'id' && !trRows.some((t) => t.locale === 'id');

  const grouped = groupRows
    .map((g) => {
      const gSpecs = specRows.filter((s) => s.specGroupId === g.id);
      if (gSpecs.length === 0) return null;
      const gTr = pickLocalizedRow(groupTrRows.filter((t) => t.specGroupId === g.id), locale);
      return {
        code: g.code,
        name: gTr?.name ?? g.code,
        specs: gSpecs.map((s) => {
          const sTr = pickLocalizedRow(specTrRows.filter((t) => t.specificationId === s.id), locale);
          return {
            key: s.specKey,
            label: sTr?.label ?? s.specKey,
            value: sTr?.value ?? '',
            unit: s.unit ?? '',
            isHighlight: s.isHighlight,
          };
        }),
      };
    })
    .filter((g): g is NonNullable<typeof g> => g !== null);

  return {
    id: prod.id,
    skuCode: prod.skuCode,
    slug: prod.slug,
    categorySlug: prod.categorySlug,
    categoryName: catTr?.name ?? prod.categorySlug,
    name: tr?.name ?? prod.skuCode,
    shortTagline: tr?.shortTagline ?? '',
    summary: tr?.summary ?? '',
    descriptionMarkdown: tr?.descriptionMarkdown ?? '',
    keyFeatures: Array.isArray(tr?.keyFeaturesJson) ? tr.keyFeaturesJson : [],
    seoTitle: tr?.seoTitle ?? '',
    seoDescription: tr?.seoDescription ?? '',
    applicationTags: prod.applicationTags,
    heroMediaId: prod.heroMediaId,
    heroWidth: prod.heroWidth,
    heroHeight: prod.heroHeight,
    gallery: galRows.map((g) => ({
      mediaId: g.mediaId,
      role: g.role,
      alt: (locale === 'id' && g.altId ? g.altId : g.altEn) || tr?.name || prod.skuCode,
      width: g.width,
      height: g.height,
    })),
    specGroups: grouped,
    documents: docRows.map((d) => {
      const dTr = pickLocalizedRow(docTrRows.filter((t) => t.documentId === d.id), locale);
      return {
        id: d.id,
        title: dTr?.title ?? d.originalFilename,
        docCategory: d.docCategory,
        versionLabel: d.versionLabel,
        originalFilename: d.originalFilename,
        fileSizeBytes: d.fileSizeBytes,
        sha256Hash: d.sha256Hash,
        downloadCount: d.downloadCount,
      };
    }),
    relatedSolutions: solLinks.map((s) => {
      const sTr = pickLocalizedRow(solTrRows.filter((t) => t.solutionId === s.solutionId), locale);
      return {
        slug: s.slug,
        kind: s.kind,
        title: sTr?.title ?? s.slug,
        subtitle: sTr?.subtitle ?? '',
      };
    }),
    relatedProducts,
    isFallbackUsed,
  };
}

// ---------- Solutions, Articles, Pages, Downloads ----------
export async function getPublicSolutionBySlug(db: AppDatabase, slug: string, locale: SupportedLocale) {
  const [row] = await db.select().from(solutions).where(and(eq(solutions.slug, slug), eq(solutions.isPublished, true))).limit(1);
  if (!row) return null;

  const [trRows, prodLinks] = await Promise.all([
    db.select().from(solutionTranslations).where(eq(solutionTranslations.solutionId, row.id)),
    db.select({ productId: solutionProducts.productId }).from(solutionProducts).where(eq(solutionProducts.solutionId, row.id)).orderBy(asc(solutionProducts.sortOrder)),
  ]);
  const tr = pickLocalizedRow(trRows, locale);
  const orderedIds = prodLinks.map((p) => p.productId);
  const hydrated = await hydrateProductCards(db, orderedIds, locale);
  const rankById = new Map(orderedIds.map((id, index) => [id, index]));
  const recommendedProducts = [...hydrated].sort(
    (a, b) => (rankById.get(a.id) ?? 999) - (rankById.get(b.id) ?? 999),
  );

  return {
    id: row.id,
    slug: row.slug,
    solutionKind: row.solutionKind,
    heroMediaId: row.heroMediaId,
    title: tr?.title ?? row.slug,
    subtitle: tr?.subtitle ?? '',
    challengeMarkdown: tr?.challengeMarkdown ?? '',
    approachMarkdown: tr?.approachMarkdown ?? '',
    highlights: Array.isArray(tr?.highlightsJson) ? tr.highlightsJson : [],
    seoTitle: tr?.seoTitle ?? '',
    seoDescription: tr?.seoDescription ?? '',
    recommendedProducts,
    isFallbackUsed: locale === 'id' && !trRows.some((t) => t.locale === 'id'),
  };
}

export async function getPublicSolutionsList(db: AppDatabase, locale: SupportedLocale) {
  const [rows, trRows] = await Promise.all([
    db.select().from(solutions).where(eq(solutions.isPublished, true)).orderBy(asc(solutions.sortOrder)),
    db.select().from(solutionTranslations),
  ]);
  return rows.map((row) => {
    const tr = pickLocalizedRow(trRows.filter((t) => t.solutionId === row.id), locale);
    return {
      id: row.id,
      slug: row.slug,
      solutionKind: row.solutionKind,
      heroMediaId: row.heroMediaId,
      title: tr?.title ?? row.slug,
      subtitle: tr?.subtitle ?? '',
      highlights: Array.isArray(tr?.highlightsJson) ? tr.highlightsJson.slice(0, 3) : [],
    };
  });
}

export async function getPublicArticlesList(
  db: AppDatabase,
  locale: SupportedLocale,
  filter: { readonly type?: string; readonly page?: number } = {},
) {
  const pageSize = 9;
  const page = Math.max(1, Math.floor(filter.page ?? 1));
  const conds = [eq(articles.status, 'published')];
  if (filter.type && ['engineering_insight', 'whitepaper', 'company_news'].includes(filter.type)) {
    conds.push(eq(articles.articleType, filter.type as 'engineering_insight' | 'whitepaper' | 'company_news'));
  }

  const [rows, trRows] = await Promise.all([
    db.select().from(articles).where(and(...conds)).orderBy(desc(articles.publishedAt), desc(articles.updatedAt)),
    db.select().from(articleTranslations),
  ]);

  const total = rows.length;
  const slice = rows.slice((page - 1) * pageSize, page * pageSize);

  return {
    total,
    page,
    lastPage: Math.max(1, Math.ceil(total / pageSize)),
    items: slice.map((a) => {
      const tr = pickLocalizedRow(trRows.filter((t) => t.articleId === a.id), locale);
      return {
        id: a.id,
        slug: a.slug,
        articleType: a.articleType,
        coverMediaId: a.coverMediaId,
        publishedAt: a.publishedAt,
        title: tr?.title ?? a.slug,
        excerpt: tr?.excerpt ?? '',
        readingMinutes: tr?.readingMinutes ?? 3,
      };
    }),
  };
}

export async function getPublicArticleBySlug(db: AppDatabase, slug: string, locale: SupportedLocale) {
  const [row] = await db.select().from(articles).where(and(eq(articles.slug, slug), eq(articles.status, 'published'))).limit(1);
  if (!row) return null;
  const trRows = await db.select().from(articleTranslations).where(eq(articleTranslations.articleId, row.id));
  const tr = pickLocalizedRow(trRows, locale);
  const featuredProducts = await getFeaturedProducts(db, locale, 3);
  return {
    id: row.id,
    slug: row.slug,
    articleType: row.articleType,
    coverMediaId: row.coverMediaId,
    publishedAt: row.publishedAt,
    updatedAt: row.updatedAt,
    title: tr?.title ?? row.slug,
    excerpt: tr?.excerpt ?? '',
    bodyMarkdown: tr?.bodyMarkdown ?? '',
    readingMinutes: tr?.readingMinutes ?? 3,
    seoTitle: tr?.seoTitle ?? '',
    seoDescription: tr?.seoDescription ?? '',
    isFallbackUsed: locale === 'id' && !trRows.some((t) => t.locale === 'id'),
    relatedProducts: featuredProducts,
  };
}

export async function getPublicPageBySlug(db: AppDatabase, slug: string, locale: SupportedLocale) {
  const [row] = await db.select().from(contentPages).where(and(eq(contentPages.slug, slug), eq(contentPages.isPublished, true))).limit(1);
  if (!row) return null;
  const trRows = await db.select().from(contentPageTranslations).where(eq(contentPageTranslations.pageId, row.id));
  const tr = pickLocalizedRow(trRows, locale);
  return {
    id: row.id,
    slug: row.slug,
    pageGroup: row.pageGroup,
    title: tr?.title ?? row.slug,
    subtitle: tr?.subtitle ?? '',
    bodyMarkdown: tr?.bodyMarkdown ?? '',
    seoTitle: tr?.seoTitle ?? '',
    seoDescription: tr?.seoDescription ?? '',
    updatedAt: row.updatedAt,
    isFallbackUsed: locale === 'id' && !trRows.some((t) => t.locale === 'id'),
  };
}

export async function getPublicDownloadsCenter(
  db: AppDatabase,
  locale: SupportedLocale,
  filter: { readonly category?: string; readonly q?: string } = {},
) {
  const conds = [eq(productDocuments.isPublished, true)];
  if (filter.category && ['datasheet', 'user_manual', 'certificate', 'cad_drawing', 'software'].includes(filter.category)) {
    conds.push(eq(productDocuments.docCategory, filter.category as 'datasheet' | 'user_manual' | 'certificate' | 'cad_drawing' | 'software'));
  }

  const [docs, docTr, prodRows] = await Promise.all([
    db
      .select()
      .from(productDocuments)
      .where(and(...conds))
      .orderBy(asc(productDocuments.docCategory), asc(productDocuments.originalFilename)),
    db.select().from(productDocumentTranslations),
    db
      .select({ id: products.id, skuCode: products.skuCode, slug: products.slug, categorySlug: productCategories.slug })
      .from(products)
      .innerJoin(productCategories, eq(productCategories.id, products.categoryId))
      .where(eq(products.status, 'published')),
  ]);

  const prodMap = new Map(prodRows.map((p) => [p.id, p]));
  const q = (filter.q ?? '').trim().toLowerCase();

  return docs
    .map((d) => {
      const tr = pickLocalizedRow(docTr.filter((t) => t.documentId === d.id), locale);
      const prod = d.productId ? prodMap.get(d.productId) : undefined;
      return {
        id: d.id,
        title: tr?.title ?? d.originalFilename,
        notes: tr?.notes ?? '',
        docCategory: d.docCategory,
        versionLabel: d.versionLabel,
        originalFilename: d.originalFilename,
        fileSizeBytes: d.fileSizeBytes,
        sha256Hash: d.sha256Hash,
        downloadCount: d.downloadCount,
        productSku: prod?.skuCode ?? null,
        productHref: prod ? `/products/${prod.categorySlug}/${prod.slug}` : null,
      };
    })
    .filter((item) => {
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.originalFilename.toLowerCase().includes(q) ||
        (item.productSku ?? '').toLowerCase().includes(q)
      );
    });
}

export async function getContactPrefillOptions(db: AppDatabase, locale: SupportedLocale) {
  const [prods, sols, solTr] = await Promise.all([
    db
      .select({ id: products.id, skuCode: products.skuCode, slug: products.slug })
      .from(products)
      .where(eq(products.status, 'published'))
      .orderBy(asc(products.skuCode)),
    db.select({ id: solutions.id, slug: solutions.slug }).from(solutions).where(eq(solutions.isPublished, true)).orderBy(asc(solutions.sortOrder)),
    db.select().from(solutionTranslations),
  ]);
  return {
    products: prods,
    solutions: sols.map((s) => ({
      id: s.id,
      slug: s.slug,
      title: pickLocalizedRow(solTr.filter((t) => t.solutionId === s.id), locale)?.title ?? s.slug,
    })),
  };
}

export async function getSitemapEntries(db: AppDatabase) {
  const [cats, prods, sols, arts, pgs] = await Promise.all([
    db.select({ slug: productCategories.slug, updatedAt: productCategories.updatedAt }).from(productCategories).where(eq(productCategories.isActive, true)),
    db
      .select({ slug: products.slug, categorySlug: productCategories.slug, updatedAt: products.updatedAt })
      .from(products)
      .innerJoin(productCategories, eq(productCategories.id, products.categoryId))
      .where(eq(products.status, 'published')),
    db.select({ slug: solutions.slug, updatedAt: solutions.updatedAt }).from(solutions).where(eq(solutions.isPublished, true)),
    db.select({ slug: articles.slug, updatedAt: articles.updatedAt }).from(articles).where(eq(articles.status, 'published')),
    db.select({ slug: contentPages.slug, updatedAt: contentPages.updatedAt }).from(contentPages).where(eq(contentPages.isPublished, true)),
  ]);

  const entries: { path: string; lastmod?: string }[] = [
    { path: '/' },
    { path: '/products' },
    { path: '/solutions' },
    { path: '/downloads' },
    { path: '/insights' },
    { path: '/contact' },
  ];

  for (const c of cats) entries.push({ path: `/products/${c.slug}`, lastmod: c.updatedAt.toISOString() });
  for (const p of prods) entries.push({ path: `/products/${p.categorySlug}/${p.slug}`, lastmod: p.updatedAt.toISOString() });
  for (const s of sols) entries.push({ path: `/solutions/${s.slug}`, lastmod: s.updatedAt.toISOString() });
  for (const a of arts) entries.push({ path: `/insights/${a.slug}`, lastmod: a.updatedAt.toISOString() });
  for (const pg of pgs) {
    entries.push({
      path: pg.slug === 'about' ? '/about' : `/policies/${pg.slug}`,
      lastmod: pg.updatedAt.toISOString(),
    });
  }
  return entries;
}
