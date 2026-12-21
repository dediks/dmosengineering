import {
  boolean,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { users } from './auth.ts';
import { mediaAssets, products } from './catalog.ts';
import {
  articleStatusEnum,
  articleTypeEnum,
  localeEnum,
  pageGroupEnum,
  solutionKindEnum,
} from './enums.ts';

/**
 * Table 16: `solutions` — Industry applications & OEM/Custom partnership model pages.
 */
export const solutions = pgTable('solutions', {
  id: uuid('id').defaultRandom().primaryKey(),
  solutionKind: solutionKindEnum('solution_kind').notNull(),
  slug: varchar('slug', { length: 160 }).notNull().unique(),
  heroMediaId: uuid('hero_media_id').references(() => mediaAssets.id, { onDelete: 'set null' }),
  sortOrder: integer('sort_order').notNull().default(0),
  isPublished: boolean('is_published').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Table 17: `solution_translations` — Localized copy for solution & partnership pages.
 */
export const solutionTranslations = pgTable(
  'solution_translations',
  {
    solutionId: uuid('solution_id')
      .notNull()
      .references(() => solutions.id, { onDelete: 'cascade' }),
    locale: localeEnum('locale').notNull(),
    title: varchar('title', { length: 220 }).notNull(),
    subtitle: varchar('subtitle', { length: 255 }),
    challengeMarkdown: text('challenge_markdown'),
    approachMarkdown: text('approach_markdown'),
    highlightsJson: jsonb('highlights_json').$type<string[]>().notNull().default([]),
    seoTitle: varchar('seo_title', { length: 255 }),
    seoDescription: varchar('seo_description', { length: 320 }),
  },
  (table) => [primaryKey({ columns: [table.solutionId, table.locale] })],
);

/**
 * Table 18: `solution_products` — Recommended product relations per solution page.
 */
export const solutionProducts = pgTable(
  'solution_products',
  {
    solutionId: uuid('solution_id')
      .notNull()
      .references(() => solutions.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.solutionId, table.productId] })],
);

/**
 * Table 19: `articles` — Knowledge & Insights (engineering articles, whitepapers, company news).
 */
export const articles = pgTable('articles', {
  id: uuid('id').defaultRandom().primaryKey(),
  articleType: articleTypeEnum('article_type').notNull(),
  slug: varchar('slug', { length: 180 }).notNull().unique(),
  coverMediaId: uuid('cover_media_id').references(() => mediaAssets.id, { onDelete: 'set null' }),
  authorId: uuid('author_id').references(() => users.id, { onDelete: 'set null' }),
  status: articleStatusEnum('status').notNull().default('draft'),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Table 20: `article_translations` — Localized Markdown articles & SEO tags.
 */
export const articleTranslations = pgTable(
  'article_translations',
  {
    articleId: uuid('article_id')
      .notNull()
      .references(() => articles.id, { onDelete: 'cascade' }),
    locale: localeEnum('locale').notNull(),
    title: varchar('title', { length: 240 }).notNull(),
    excerpt: text('excerpt'),
    bodyMarkdown: text('body_markdown').notNull(),
    readingMinutes: integer('reading_minutes').notNull().default(3),
    seoTitle: varchar('seo_title', { length: 255 }),
    seoDescription: varchar('seo_description', { length: 320 }),
  },
  (table) => [primaryKey({ columns: [table.articleId, table.locale] })],
);

/**
 * Table 21: `content_pages` — About Us, OEM Warranty, RMA Procedure, ISO Quality & Privacy Policy.
 */
export const contentPages = pgTable('content_pages', {
  id: uuid('id').defaultRandom().primaryKey(),
  pageGroup: pageGroupEnum('page_group').notNull(),
  slug: varchar('slug', { length: 160 }).notNull().unique(),
  showInFooter: boolean('show_in_footer').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  isPublished: boolean('is_published').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Table 22: `content_page_translations` — Localized corporate & compliance policy content.
 */
export const contentPageTranslations = pgTable(
  'content_page_translations',
  {
    pageId: uuid('page_id')
      .notNull()
      .references(() => contentPages.id, { onDelete: 'cascade' }),
    locale: localeEnum('locale').notNull(),
    title: varchar('title', { length: 220 }).notNull(),
    subtitle: varchar('subtitle', { length: 255 }),
    bodyMarkdown: text('body_markdown').notNull(),
    seoTitle: varchar('seo_title', { length: 255 }),
    seoDescription: varchar('seo_description', { length: 320 }),
  },
  (table) => [primaryKey({ columns: [table.pageId, table.locale] })],
);
