import { and, desc, eq, ilike, inArray, or } from 'drizzle-orm';
import type { AppDatabase } from '../../db/index.ts';
import {
  articleTranslations,
  articles,
  productCategories,
  productDocumentTranslations,
  productDocuments,
  productTranslations,
  products,
  solutionTranslations,
  solutions,
} from '../../db/schema/index.ts';
import { pickTranslation, type SupportedLocale } from '../../i18n/config.ts';
function pickRow<T extends { readonly locale: SupportedLocale }>(rows: readonly T[], locale: SupportedLocale): T | undefined {
  const { active, fallbackEn } = pickTranslation(rows, locale);
  return active ?? fallbackEn;
}

import { formatArticleType, localePath } from './i18n.ts';

export const SEARCH_MAX_PER_GROUP = 5;

export interface SearchResultItem {
  readonly title: string;
  readonly subtitle: string;
  readonly href: string;
}

export interface GlobalSearchResults {
  readonly query: string;
  readonly locale: SupportedLocale;
  readonly products: readonly SearchResultItem[];
  readonly documents: readonly SearchResultItem[];
  readonly solutions: readonly SearchResultItem[];
  readonly articles: readonly SearchResultItem[];
}

export function sanitizeSearchQuery(raw: string | null | undefined): string {
  return (raw ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80);
}

function escapeLike(raw: string): string {
  return raw.replace(/[%_\\]/g, '\\$&');
}

/**
 * Parameterized global search across published products, technical documents, solutions,
 * and articles (`PRD §10.1`: max 5 items per group, query length 2–80 chars).
 */
export async function searchPublicCatalog(
  db: AppDatabase,
  rawQuery: string,
  locale: SupportedLocale,
): Promise<GlobalSearchResults> {
  const query = sanitizeSearchQuery(rawQuery);
  if (query.length < 2) {
    return { query, locale, products: [], documents: [], solutions: [], articles: [] };
  }

  const pattern = `%${escapeLike(query)}%`;

  // 1. Products (SKU / slug / translated name / tagline)
  const matchedProdIds = await db
    .selectDistinct({ id: products.id })
    .from(products)
    .leftJoin(productTranslations, eq(productTranslations.productId, products.id))
    .where(
      and(
        eq(products.status, 'published'),
        or(
          ilike(products.skuCode, pattern),
          ilike(products.slug, pattern),
          ilike(productTranslations.name, pattern),
          ilike(productTranslations.shortTagline, pattern),
        ),
      ),
    )
    .limit(SEARCH_MAX_PER_GROUP);

  let prodResults: SearchResultItem[] = [];
  if (matchedProdIds.length > 0) {
    const ids = matchedProdIds.map((r) => r.id);
    const [prodRows, trRows] = await Promise.all([
      db
        .select({
          id: products.id,
          skuCode: products.skuCode,
          slug: products.slug,
          categorySlug: productCategories.slug,
        })
        .from(products)
        .innerJoin(productCategories, eq(productCategories.id, products.categoryId))
        .where(inArray(products.id, ids)),
      db.select().from(productTranslations).where(inArray(productTranslations.productId, ids)),
    ]);

    prodResults = prodRows.map((p) => {
      const tr = pickRow(trRows.filter((t) => t.productId === p.id), locale);
      return {
        title: tr?.name ?? p.skuCode,
        subtitle: p.skuCode,
        href: localePath(locale, `/products/${p.categorySlug}/${p.slug}`),
      };
    });
  }

  // 2. Documents (published only)
  const matchedDocIds = await db
    .selectDistinct({ id: productDocuments.id })
    .from(productDocuments)
    .leftJoin(productDocumentTranslations, eq(productDocumentTranslations.documentId, productDocuments.id))
    .where(
      and(
        eq(productDocuments.isPublished, true),
        or(
          ilike(productDocuments.originalFilename, pattern),
          ilike(productDocumentTranslations.title, pattern),
        ),
      ),
    )
    .limit(SEARCH_MAX_PER_GROUP);

  let docResults: SearchResultItem[] = [];
  if (matchedDocIds.length > 0) {
    const ids = matchedDocIds.map((r) => r.id);
    const [docRows, trRows] = await Promise.all([
      db
        .select({
          id: productDocuments.id,
          docCategory: productDocuments.docCategory,
          versionLabel: productDocuments.versionLabel,
          originalFilename: productDocuments.originalFilename,
        })
        .from(productDocuments)
        .where(inArray(productDocuments.id, ids)),
      db.select().from(productDocumentTranslations).where(inArray(productDocumentTranslations.documentId, ids)),
    ]);
    docResults = docRows.map((d) => {
      const tr = pickRow(trRows.filter((t) => t.documentId === d.id), locale);
      return {
        title: tr?.title ?? d.originalFilename,
        subtitle: `${d.docCategory.replaceAll('_', ' ')} · v${d.versionLabel}`,
        href: `/api/downloads/${d.id}`,
      };
    });
  }

  // 3. Solutions
  const matchedSolIds = await db
    .selectDistinct({ id: solutions.id })
    .from(solutions)
    .leftJoin(solutionTranslations, eq(solutionTranslations.solutionId, solutions.id))
    .where(
      and(
        eq(solutions.isPublished, true),
        or(
          ilike(solutions.slug, pattern),
          ilike(solutionTranslations.title, pattern),
          ilike(solutionTranslations.subtitle, pattern),
        ),
      ),
    )
    .limit(SEARCH_MAX_PER_GROUP);

  let solResults: SearchResultItem[] = [];
  if (matchedSolIds.length > 0) {
    const ids = matchedSolIds.map((r) => r.id);
    const [solRows, trRows] = await Promise.all([
      db
        .select({ id: solutions.id, slug: solutions.slug, solutionKind: solutions.solutionKind })
        .from(solutions)
        .where(inArray(solutions.id, ids)),
      db.select().from(solutionTranslations).where(inArray(solutionTranslations.solutionId, ids)),
    ]);
    solResults = solRows.map((s) => {
      const tr = pickRow(trRows.filter((t) => t.solutionId === s.id), locale);
      return {
        title: tr?.title ?? s.slug,
        subtitle: s.solutionKind === 'partnership_model' ? 'Partnership' : 'Application',
        href: localePath(locale, `/solutions/${s.slug}`),
      };
    });
  }

  // 4. Published Articles
  const matchedArtIds = await db
    .selectDistinct({ id: articles.id })
    .from(articles)
    .leftJoin(articleTranslations, eq(articleTranslations.articleId, articles.id))
    .where(
      and(
        eq(articles.status, 'published'),
        or(
          ilike(articles.slug, pattern),
          ilike(articleTranslations.title, pattern),
          ilike(articleTranslations.excerpt, pattern),
        ),
      ),
    )
    .orderBy(desc(articles.id))
    .limit(SEARCH_MAX_PER_GROUP);

  let artResults: SearchResultItem[] = [];
  if (matchedArtIds.length > 0) {
    const ids = matchedArtIds.map((r) => r.id);
    const [artRows, trRows] = await Promise.all([
      db
        .select({ id: articles.id, slug: articles.slug, articleType: articles.articleType })
        .from(articles)
        .where(inArray(articles.id, ids)),
      db.select().from(articleTranslations).where(inArray(articleTranslations.articleId, ids)),
    ]);
    artResults = artRows.map((a) => {
      const tr = pickRow(trRows.filter((t) => t.articleId === a.id), locale);
      return {
        title: tr?.title ?? a.slug,
        subtitle: formatArticleType(a.articleType, locale),
        href: localePath(locale, `/insights/${a.slug}`),
      };
    });
  }

  return {
    query,
    locale,
    products: prodResults,
    documents: docResults,
    solutions: solResults,
    articles: artResults,
  };
}
