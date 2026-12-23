import { getDb } from '../../db/index.ts';
import type { SupportedLocale } from '../../i18n/config.ts';
import {
  fallbackSiteShellData,
  getCatalogProducts,
  getContactPrefillOptions,
  getFeaturedProducts,
  getPublicArticleBySlug,
  getPublicArticlesList,
  getPublicDownloadsCenter,
  getPublicPageBySlug,
  getPublicProductDetail,
  getPublicSolutionBySlug,
  getPublicSolutionsList,
  getSiteShellData,
  getSitemapEntries,
  type CatalogSortOption,
  type SiteShellData,
} from './queries.ts';
import { searchPublicCatalog } from './search.ts';

/**
 * Runtime facade binding public SSR pages & search API to PostgreSQL.
 * Notice `getSiteShell` degrades cleanly if DATABASE_URL is absent (e.g., offline unit renders).
 */
export const publicRuntime = {
  async getSiteShell(locale: SupportedLocale): Promise<SiteShellData> {
    if (!process.env.DATABASE_URL?.trim()) {
      return fallbackSiteShellData();
    }
    try {
      return await getSiteShellData(getDb(), locale);
    } catch {
      return fallbackSiteShellData();
    }
  },
  getFeaturedProducts: (locale: SupportedLocale, limit?: number) =>
    getFeaturedProducts(getDb(), locale, limit),
  getCatalog: (
    locale: SupportedLocale,
    filter?: { categorySlug?: string; app?: string; ch?: string; q?: string; sort?: CatalogSortOption },
  ) => getCatalogProducts(getDb(), locale, filter),
  getProductDetail: (categorySlug: string, productSlug: string, locale: SupportedLocale) =>
    getPublicProductDetail(getDb(), categorySlug, productSlug, locale),
  getSolutions: (locale: SupportedLocale) => getPublicSolutionsList(getDb(), locale),
  getSolution: (slug: string, locale: SupportedLocale) => getPublicSolutionBySlug(getDb(), slug, locale),
  getArticles: (locale: SupportedLocale, filter?: { type?: string; page?: number }) =>
    getPublicArticlesList(getDb(), locale, filter),
  getArticle: (slug: string, locale: SupportedLocale) => getPublicArticleBySlug(getDb(), slug, locale),
  getPage: (slug: string, locale: SupportedLocale) => getPublicPageBySlug(getDb(), slug, locale),
  getDownloads: (locale: SupportedLocale, filter?: { category?: string; q?: string }) =>
    getPublicDownloadsCenter(getDb(), locale, filter),
  getContactOptions: (locale: SupportedLocale) => getContactPrefillOptions(getDb(), locale),
  getSitemapEntries: () => getSitemapEntries(getDb()),
  search: (query: string, locale: SupportedLocale) => searchPublicCatalog(getDb(), query, locale),
};
