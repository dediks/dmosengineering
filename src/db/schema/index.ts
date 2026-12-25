export * from './enums.ts';
export * from './auth.ts';
export * from './catalog.ts';
export * from './content.ts';
export * from './operations.ts';
export * from './relations.ts';

import { auditLogs, sessions, users } from './auth.ts';
import {
  mediaAssets,
  productCategories,
  productCategoryTranslations,
  productDocuments,
  productDocumentTranslations,
  productMedia,
  products,
  productSpecifications,
  productSpecTranslations,
  productTranslations,
  specGroups,
  specGroupTranslations,
} from './catalog.ts';
import {
  articles,
  articleTranslations,
  contentPages,
  contentPageTranslations,
  solutionProducts,
  solutions,
  solutionTranslations,
} from './content.ts';
import {
  inquiries,
  notificationRecipients,
  notifications,
  siteSettings,
  slugRedirects,
} from './operations.ts';

/**
 * Canonical registry of all 27 PostgreSQL tables (25 core PRD tables + 2 Admin Notification tables).
 */
export const ALL_SCHEMA_TABLES = {
  users,
  sessions,
  audit_logs: auditLogs,
  media_assets: mediaAssets,
  product_categories: productCategories,
  product_category_translations: productCategoryTranslations,
  products,
  product_translations: productTranslations,
  product_media: productMedia,
  spec_groups: specGroups,
  spec_group_translations: specGroupTranslations,
  product_specifications: productSpecifications,
  product_spec_translations: productSpecTranslations,
  product_documents: productDocuments,
  product_document_translations: productDocumentTranslations,
  solutions,
  solution_translations: solutionTranslations,
  solution_products: solutionProducts,
  articles,
  article_translations: articleTranslations,
  content_pages: contentPages,
  content_page_translations: contentPageTranslations,
  inquiries,
  site_settings: siteSettings,
  slug_redirects: slugRedirects,
  notifications,
  notification_recipients: notificationRecipients,
} as const;

export const SCHEMA_TABLE_NAMES = Object.keys(ALL_SCHEMA_TABLES) as ReadonlyArray<
  keyof typeof ALL_SCHEMA_TABLES
>;
