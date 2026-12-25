import { boolean, index, jsonb, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './auth.ts';
import { products } from './catalog.ts';
import { solutions } from './content.ts';
import {
  inquiryStatusEnum,
  inquiryTypeEnum,
  localeEnum,
  notificationCategoryEnum,
  notificationSeverityEnum,
  redirectEntityTypeEnum,
} from './enums.ts';

/**
 * Table 23: `inquiries` — Qualified B2B Request-a-Quote & OEM Co-Development leads.
 */
export const inquiries = pgTable(
  'inquiries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    referenceNo: varchar('reference_no', { length: 40 }).notNull().unique(),
    inquiryType: inquiryTypeEnum('inquiry_type').notNull(),
    productId: uuid('product_id').references(() => products.id, { onDelete: 'set null' }),
    solutionId: uuid('solution_id').references(() => solutions.id, { onDelete: 'set null' }),
    fullName: varchar('full_name', { length: 180 }).notNull(),
    companyName: varchar('company_name', { length: 200 }).notNull(),
    workEmail: varchar('work_email', { length: 255 }).notNull(),
    phone: varchar('phone', { length: 64 }),
    country: varchar('country', { length: 100 }).notNull(),
    estimatedQty: varchar('estimated_qty', { length: 100 }),
    message: text('message').notNull(),
    sourceLocale: localeEnum('source_locale').notNull().default('en'),
    status: inquiryStatusEnum('status').notNull().default('new'),
    assignedTo: uuid('assigned_to').references(() => users.id, { onDelete: 'set null' }),
    internalNotes: text('internal_notes'),
    emailNotifiedAt: timestamp('email_notified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('inquiries_status_idx').on(table.status),
    index('inquiries_created_at_idx').on(table.createdAt),
  ],
);

/**
 * Table 24: `site_settings` — Global key-value JSONB site contact, routing, and SEO settings.
 */
export const siteSettings = pgTable('site_settings', {
  key: varchar('key', { length: 120 }).primaryKey(),
  valueJson: jsonb('value_json').$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Table 25: `slug_redirects` — Automatic 301 SEO redirects when published entity slugs change (`FR-01`).
 */
export const slugRedirects = pgTable(
  'slug_redirects',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    entityType: redirectEntityTypeEnum('entity_type').notNull(),
    oldPath: varchar('old_path', { length: 255 }).notNull().unique(),
    newPath: varchar('new_path', { length: 255 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('slug_redirects_old_path_idx').on(table.oldPath)],
);

/**
 * Table 26: `notifications` — Internal Admin Console notification events (PII-safe metadata).
 */
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    eventKey: varchar('event_key', { length: 64 }).notNull(),
    category: notificationCategoryEnum('category').notNull(),
    severity: notificationSeverityEnum('severity').notNull().default('info'),
    isHighPriority: boolean('is_high_priority').notNull().default(false),
    title: varchar('title', { length: 180 }).notNull(),
    body: varchar('body', { length: 500 }).notNull(),
    entityType: varchar('entity_type', { length: 64 }),
    entityId: uuid('entity_id'),
    dedupeKey: varchar('dedupe_key', { length: 160 }),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('notifications_created_at_idx').on(table.createdAt),
    index('notifications_dedupe_idx').on(table.dedupeKey, table.createdAt),
  ],
);

/**
 * Table 27: `notification_recipients` — Per-user notification inbox deliveries & read state.
 */
export const notificationRecipients = pgTable(
  'notification_recipients',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    notificationId: uuid('notification_id')
      .notNull()
      .references(() => notifications.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('notification_recipients_unique_idx').on(table.notificationId, table.userId),
    index('notification_recipients_user_feed_idx').on(table.userId, table.readAt, table.createdAt),
  ],
);
