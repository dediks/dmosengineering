import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  char,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import {
  docCategoryEnum,
  localeEnum,
  productMediaRoleEnum,
  productStatusEnum,
} from './enums.ts';

/**
 * Table 4: `media_assets` — Centralized optimized WebP media library (stored under UUID v4 keys).
 */
export const mediaAssets = pgTable('media_assets', {
  id: uuid('id').defaultRandom().primaryKey(),
  storedUuidName: varchar('stored_uuid_name', { length: 255 }).notNull().unique(),
  originalFilename: varchar('original_filename', { length: 255 }).notNull(),
  mimeType: varchar('mime_type', { length: 120 }).notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  width: integer('width'),
  height: integer('height'),
  altEn: varchar('alt_en', { length: 255 }).notNull().default(''),
  altId: varchar('alt_id', { length: 255 }).notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Table 5: `product_categories` — Hierarchical parent-child engineering catalog categories.
 */
export const productCategories = pgTable(
  'product_categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    parentId: uuid('parent_id'),
    slug: varchar('slug', { length: 160 }).notNull().unique(),
    coverMediaId: uuid('cover_media_id').references(() => mediaAssets.id, { onDelete: 'set null' }),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.parentId],
      foreignColumns: [table.id],
      name: 'product_categories_parent_id_fk',
    }).onDelete('restrict'),
  ],
);

/**
 * Table 6: `product_category_translations` — Localized category copy & SEO metadata (`en` | `id`).
 */
export const productCategoryTranslations = pgTable(
  'product_category_translations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => productCategories.id, { onDelete: 'cascade' }),
    locale: localeEnum('locale').notNull(),
    name: varchar('name', { length: 200 }).notNull(),
    tagline: varchar('tagline', { length: 255 }),
    description: text('description'),
    seoTitle: varchar('seo_title', { length: 255 }),
    seoDescription: varchar('seo_description', { length: 320 }),
  },
  (table) => [
    unique('product_category_translations_category_locale_uq').on(table.categoryId, table.locale),
  ],
);

/**
 * Table 7: `products` — Core B2B engineering products / OEM modules / rack amplifiers / software.
 */
export const products = pgTable(
  'products',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => productCategories.id, { onDelete: 'restrict' }),
    skuCode: varchar('sku_code', { length: 100 }).notNull().unique(),
    slug: varchar('slug', { length: 180 }).notNull().unique(),
    heroMediaId: uuid('hero_media_id').references(() => mediaAssets.id, { onDelete: 'set null' }),
    applicationTags: text('application_tags')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    status: productStatusEnum('status').notNull().default('draft'),
    isFeatured: boolean('is_featured').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('products_category_id_idx').on(table.categoryId),
    index('products_status_idx').on(table.status),
    index('products_slug_idx').on(table.slug),
  ],
);

/**
 * Table 8: `product_translations` — Localized product name, markdown body, features & SEO.
 */
export const productTranslations = pgTable(
  'product_translations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    locale: localeEnum('locale').notNull(),
    name: varchar('name', { length: 220 }).notNull(),
    shortTagline: varchar('short_tagline', { length: 255 }),
    summary: text('summary'),
    descriptionMarkdown: text('description_markdown'),
    keyFeaturesJson: jsonb('key_features_json').$type<string[]>().notNull().default([]),
    seoTitle: varchar('seo_title', { length: 255 }),
    seoDescription: varchar('seo_description', { length: 320 }),
  },
  (table) => [
    unique('product_translations_product_locale_uq').on(table.productId, table.locale),
  ],
);

/**
 * Table 9: `product_media` — Multi-image product gallery, mechanical & block diagrams.
 */
export const productMedia = pgTable(
  'product_media',
  {
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    mediaId: uuid('media_id')
      .notNull()
      .references(() => mediaAssets.id, { onDelete: 'cascade' }),
    mediaRole: productMediaRoleEnum('media_role').notNull().default('gallery'),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.productId, table.mediaId] })],
);

/**
 * Table 10: `spec_groups` — Canonical technical specification groups ("Same facts, same order").
 */
export const specGroups = pgTable('spec_groups', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 100 }).notNull().unique(),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Table 11: `spec_group_translations` — Localized labels for specification groups.
 */
export const specGroupTranslations = pgTable(
  'spec_group_translations',
  {
    specGroupId: uuid('spec_group_id')
      .notNull()
      .references(() => specGroups.id, { onDelete: 'cascade' }),
    locale: localeEnum('locale').notNull(),
    name: varchar('name', { length: 160 }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.specGroupId, table.locale] })],
);

/**
 * Table 12: `product_specifications` — Structured specs aligned by `spec_key` for series matrix.
 */
export const productSpecifications = pgTable(
  'product_specifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    specGroupId: uuid('spec_group_id')
      .notNull()
      .references(() => specGroups.id, { onDelete: 'restrict' }),
    specKey: varchar('spec_key', { length: 120 }).notNull(),
    unit: varchar('unit', { length: 40 }),
    isHighlight: boolean('is_highlight').notNull().default(false),
    showInMatrix: boolean('show_in_matrix').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [
    index('product_specs_product_id_idx').on(table.productId),
    index('product_specs_spec_group_id_idx').on(table.specGroupId),
  ],
);

/**
 * Table 13: `product_spec_translations` — Localized specification labels & formatted values.
 */
export const productSpecTranslations = pgTable(
  'product_spec_translations',
  {
    specificationId: uuid('specification_id')
      .notNull()
      .references(() => productSpecifications.id, { onDelete: 'cascade' }),
    locale: localeEnum('locale').notNull(),
    label: varchar('label', { length: 180 }).notNull(),
    value: varchar('value', { length: 255 }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.specificationId, table.locale] })],
);

/**
 * Table 14: `product_documents` — Versioned datasheets, manuals, CAD drawings, certs & software.
 */
export const productDocuments = pgTable('product_documents', {
  id: uuid('id').defaultRandom().primaryKey(),
  productId: uuid('product_id').references(() => products.id, { onDelete: 'set null' }),
  docCategory: docCategoryEnum('doc_category').notNull(),
  versionLabel: varchar('version_label', { length: 50 }).notNull().default('1.0'),
  storedUuidName: varchar('stored_uuid_name', { length: 255 }).notNull().unique(),
  originalFilename: varchar('original_filename', { length: 255 }).notNull(),
  mimeType: varchar('mime_type', { length: 120 }).notNull(),
  fileSizeBytes: bigint('file_size_bytes', { mode: 'number' }).notNull(),
  sha256Hash: char('sha256_hash', { length: 64 }).notNull(),
  isPublished: boolean('is_published').notNull().default(true),
  downloadCount: integer('download_count').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Table 15: `product_document_translations` — Localized document titles and release notes.
 */
export const productDocumentTranslations = pgTable(
  'product_document_translations',
  {
    documentId: uuid('document_id')
      .notNull()
      .references(() => productDocuments.id, { onDelete: 'cascade' }),
    locale: localeEnum('locale').notNull(),
    title: varchar('title', { length: 220 }).notNull(),
    notes: text('notes'),
  },
  (table) => [primaryKey({ columns: [table.documentId, table.locale] })],
);
