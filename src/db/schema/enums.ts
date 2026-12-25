import { pgEnum } from 'drizzle-orm/pg-core';

export const localeEnum = pgEnum('locale', ['en', 'id']);

export const adminRoleEnum = pgEnum('admin_role', ['super_admin', 'editor', 'sales']);

export const productStatusEnum = pgEnum('product_status', ['draft', 'published', 'archived']);

export const productMediaRoleEnum = pgEnum('product_media_role', [
  'gallery',
  'dimension_diagram',
  'block_diagram',
]);

export const docCategoryEnum = pgEnum('doc_category', [
  'datasheet',
  'user_manual',
  'certificate',
  'cad_drawing',
  'software',
]);

export const solutionKindEnum = pgEnum('solution_kind', ['application', 'partnership_model']);

export const articleTypeEnum = pgEnum('article_type', [
  'engineering_insight',
  'whitepaper',
  'company_news',
]);

export const articleStatusEnum = pgEnum('article_status', ['draft', 'published']);

export const pageGroupEnum = pgEnum('page_group', ['company', 'policy', 'esg']);

export const inquiryTypeEnum = pgEnum('inquiry_type', [
  'request_quote',
  'oem_custom_project',
  'technical_question',
  'general',
]);

export const inquiryStatusEnum = pgEnum('inquiry_status', [
  'new',
  'in_progress',
  'replied',
  'closed',
]);

export const redirectEntityTypeEnum = pgEnum('redirect_entity_type', [
  'category',
  'product',
  'solution',
  'article',
  'page',
]);

export const notificationCategoryEnum = pgEnum('notification_category', [
  'inquiry',
  'system',
  'security',
]);

export const notificationSeverityEnum = pgEnum('notification_severity', [
  'info',
  'success',
  'warning',
  'critical',
]);
