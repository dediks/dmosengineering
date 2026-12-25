import { relations } from 'drizzle-orm';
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
import { inquiries, notificationRecipients, notifications } from './operations.ts';

export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  auditLogs: many(auditLogs),
  articles: many(articles),
  assignedInquiries: many(inquiries),
  triggeredNotifications: many(notifications),
  notificationDeliveries: many(notificationRecipients),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, {
    fields: [sessions.userId],
    references: [users.id],
  }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  actor: one(users, {
    fields: [auditLogs.actorUserId],
    references: [users.id],
  }),
}));

export const mediaAssetsRelations = relations(mediaAssets, ({ many }) => ({
  categoryCovers: many(productCategories),
  productHeroes: many(products),
  productMediaLinks: many(productMedia),
  solutionHeroes: many(solutions),
  articleCovers: many(articles),
}));

export const productCategoriesRelations = relations(productCategories, ({ one, many }) => ({
  parent: one(productCategories, {
    fields: [productCategories.parentId],
    references: [productCategories.id],
    relationName: 'category_hierarchy',
  }),
  children: many(productCategories, {
    relationName: 'category_hierarchy',
  }),
  coverMedia: one(mediaAssets, {
    fields: [productCategories.coverMediaId],
    references: [mediaAssets.id],
  }),
  translations: many(productCategoryTranslations),
  products: many(products),
}));

export const productCategoryTranslationsRelations = relations(
  productCategoryTranslations,
  ({ one }) => ({
    category: one(productCategories, {
      fields: [productCategoryTranslations.categoryId],
      references: [productCategories.id],
    }),
  }),
);

export const productsRelations = relations(products, ({ one, many }) => ({
  category: one(productCategories, {
    fields: [products.categoryId],
    references: [productCategories.id],
  }),
  heroMedia: one(mediaAssets, {
    fields: [products.heroMediaId],
    references: [mediaAssets.id],
  }),
  translations: many(productTranslations),
  mediaLinks: many(productMedia),
  specifications: many(productSpecifications),
  documents: many(productDocuments),
  solutionLinks: many(solutionProducts),
  inquiries: many(inquiries),
}));

export const productTranslationsRelations = relations(productTranslations, ({ one }) => ({
  product: one(products, {
    fields: [productTranslations.productId],
    references: [products.id],
  }),
}));

export const productMediaRelations = relations(productMedia, ({ one }) => ({
  product: one(products, {
    fields: [productMedia.productId],
    references: [products.id],
  }),
  media: one(mediaAssets, {
    fields: [productMedia.mediaId],
    references: [mediaAssets.id],
  }),
}));

export const specGroupsRelations = relations(specGroups, ({ many }) => ({
  translations: many(specGroupTranslations),
  specifications: many(productSpecifications),
}));

export const specGroupTranslationsRelations = relations(specGroupTranslations, ({ one }) => ({
  specGroup: one(specGroups, {
    fields: [specGroupTranslations.specGroupId],
    references: [specGroups.id],
  }),
}));

export const productSpecificationsRelations = relations(
  productSpecifications,
  ({ one, many }) => ({
    product: one(products, {
      fields: [productSpecifications.productId],
      references: [products.id],
    }),
    specGroup: one(specGroups, {
      fields: [productSpecifications.specGroupId],
      references: [specGroups.id],
    }),
    translations: many(productSpecTranslations),
  }),
);

export const productSpecTranslationsRelations = relations(
  productSpecTranslations,
  ({ one }) => ({
    specification: one(productSpecifications, {
      fields: [productSpecTranslations.specificationId],
      references: [productSpecifications.id],
    }),
  }),
);

export const productDocumentsRelations = relations(productDocuments, ({ one, many }) => ({
  product: one(products, {
    fields: [productDocuments.productId],
    references: [products.id],
  }),
  translations: many(productDocumentTranslations),
}));

export const productDocumentTranslationsRelations = relations(
  productDocumentTranslations,
  ({ one }) => ({
    document: one(productDocuments, {
      fields: [productDocumentTranslations.documentId],
      references: [productDocuments.id],
    }),
  }),
);

export const solutionsRelations = relations(solutions, ({ one, many }) => ({
  heroMedia: one(mediaAssets, {
    fields: [solutions.heroMediaId],
    references: [mediaAssets.id],
  }),
  translations: many(solutionTranslations),
  productLinks: many(solutionProducts),
  inquiries: many(inquiries),
}));

export const solutionTranslationsRelations = relations(solutionTranslations, ({ one }) => ({
  solution: one(solutions, {
    fields: [solutionTranslations.solutionId],
    references: [solutions.id],
  }),
}));

export const solutionProductsRelations = relations(solutionProducts, ({ one }) => ({
  solution: one(solutions, {
    fields: [solutionProducts.solutionId],
    references: [solutions.id],
  }),
  product: one(products, {
    fields: [solutionProducts.productId],
    references: [products.id],
  }),
}));

export const articlesRelations = relations(articles, ({ one, many }) => ({
  coverMedia: one(mediaAssets, {
    fields: [articles.coverMediaId],
    references: [mediaAssets.id],
  }),
  author: one(users, {
    fields: [articles.authorId],
    references: [users.id],
  }),
  translations: many(articleTranslations),
}));

export const articleTranslationsRelations = relations(articleTranslations, ({ one }) => ({
  article: one(articles, {
    fields: [articleTranslations.articleId],
    references: [articles.id],
  }),
}));

export const contentPagesRelations = relations(contentPages, ({ many }) => ({
  translations: many(contentPageTranslations),
}));

export const contentPageTranslationsRelations = relations(
  contentPageTranslations,
  ({ one }) => ({
    page: one(contentPages, {
      fields: [contentPageTranslations.pageId],
      references: [contentPages.id],
    }),
  }),
);

export const inquiriesRelations = relations(inquiries, ({ one }) => ({
  product: one(products, {
    fields: [inquiries.productId],
    references: [products.id],
  }),
  solution: one(solutions, {
    fields: [inquiries.solutionId],
    references: [solutions.id],
  }),
  assignee: one(users, {
    fields: [inquiries.assignedTo],
    references: [users.id],
  }),
}));

export const notificationsRelations = relations(notifications, ({ one, many }) => ({
  actor: one(users, {
    fields: [notifications.actorUserId],
    references: [users.id],
  }),
  recipients: many(notificationRecipients),
}));

export const notificationRecipientsRelations = relations(notificationRecipients, ({ one }) => ({
  notification: one(notifications, {
    fields: [notificationRecipients.notificationId],
    references: [notifications.id],
  }),
  user: one(users, {
    fields: [notificationRecipients.userId],
    references: [users.id],
  }),
}));
