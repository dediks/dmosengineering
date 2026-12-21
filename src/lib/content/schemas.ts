import { z } from 'astro/zod';
import { formString, readAll } from '../catalog/schemas.ts';
import { SLUG_RE } from '../catalog/slug.ts';

const checkbox = z.preprocess((v) => v === 'on' || v === 'true' || v === true, z.boolean());
const optionalUuid = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null),
  z.uuid().nullable(),
);
const integer = (min: number, max: number) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() !== '' ? Number(v) : 0),
    z.number().int().min(min).max(max),
  );
const text = (max: number) => z.string().trim().max(max);
const slug = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Required')
  .max(160)
  .regex(SLUG_RE, 'Use lowercase letters, numbers and single hyphens');

const linesToArray = (maxItems: number, maxLen: number) =>
  z.preprocess(
    (v) =>
      typeof v === 'string'
        ? v.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0)
        : [],
    z.array(z.string().max(maxLen)).max(maxItems),
  );

// ---------- Solutions ----------
const solutionTranslation = z.object({
  title: text(220),
  subtitle: text(255),
  challengeMarkdown: text(50_000),
  approachMarkdown: text(50_000),
  highlights: linesToArray(20, 220),
  seoTitle: text(255),
  seoDescription: text(320),
});

export const solutionFormSchema = z
  .object({
    id: optionalUuid,
    solutionKind: z.enum(['application', 'partnership_model']),
    slug,
    heroMediaId: optionalUuid,
    sortOrder: integer(-1000, 100_000),
    isPublished: checkbox,
    productIds: z.array(z.uuid()).max(40),
    en: solutionTranslation,
    id_: solutionTranslation,
  })
  .superRefine((value, ctx) => {
    if (!value.en.title) {
      ctx.addIssue({ code: 'custom', path: ['en', 'title'], message: 'English title is required' });
    }
    const idHasContent = Object.entries(value.id_).some(([, v]) => (Array.isArray(v) ? v.length > 0 : v !== ''));
    if (idHasContent && !value.id_.title) {
      ctx.addIssue({ code: 'custom', path: ['id_', 'title'], message: 'Indonesian title is required when other ID fields are filled' });
    }
  });
export type SolutionFormInput = z.infer<typeof solutionFormSchema>;

export function parseSolutionForm(form: FormData) {
  const t = (locale: 'en' | 'id') => ({
    title: formString(form, `${locale}.title`),
    subtitle: formString(form, `${locale}.subtitle`),
    challengeMarkdown: formString(form, `${locale}.challengeMarkdown`),
    approachMarkdown: formString(form, `${locale}.approachMarkdown`),
    highlights: formString(form, `${locale}.highlights`),
    seoTitle: formString(form, `${locale}.seoTitle`),
    seoDescription: formString(form, `${locale}.seoDescription`),
  });
  return solutionFormSchema.safeParse({
    id: formString(form, 'id'),
    solutionKind: formString(form, 'solutionKind') || 'application',
    slug: formString(form, 'slug'),
    heroMediaId: formString(form, 'heroMediaId'),
    sortOrder: formString(form, 'sortOrder'),
    isPublished: formString(form, 'isPublished'),
    productIds: [...new Set(readAll(form, 'productIds'))],
    en: t('en'),
    id_: t('id'),
  });
}

// ---------- Articles (Knowledge & Insights) ----------
const articleTranslation = z.object({
  title: text(240),
  excerpt: text(1500),
  bodyMarkdown: text(100_000),
  readingMinutes: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() !== '' ? Number(v) : null),
    z.number().int().min(1).max(120).nullable(),
  ),
  seoTitle: text(255),
  seoDescription: text(320),
});

export const articleFormSchema = z
  .object({
    id: optionalUuid,
    articleType: z.enum(['engineering_insight', 'whitepaper', 'company_news']),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .min(1, 'Required')
      .max(180)
      .regex(SLUG_RE, 'Use lowercase letters, numbers and single hyphens'),
    coverMediaId: optionalUuid,
    status: z.enum(['draft', 'published']),
    en: articleTranslation,
    id_: articleTranslation,
  })
  .superRefine((value, ctx) => {
    if (!value.en.title) {
      ctx.addIssue({ code: 'custom', path: ['en', 'title'], message: 'English title is required' });
    }
    if (!value.en.bodyMarkdown) {
      ctx.addIssue({ code: 'custom', path: ['en', 'bodyMarkdown'], message: 'English markdown body is required' });
    }
    const idHasContent = Boolean(
      value.id_.title || value.id_.excerpt || value.id_.bodyMarkdown || value.id_.seoTitle || value.id_.seoDescription,
    );
    if (idHasContent && (!value.id_.title || !value.id_.bodyMarkdown)) {
      ctx.addIssue({
        code: 'custom',
        path: ['id_', 'title'],
        message: 'Provide both Indonesian title and body markdown, or leave all ID fields empty',
      });
    }
  });
export type ArticleFormInput = z.infer<typeof articleFormSchema>;

export function parseArticleForm(form: FormData) {
  const t = (locale: 'en' | 'id') => ({
    title: formString(form, `${locale}.title`),
    excerpt: formString(form, `${locale}.excerpt`),
    bodyMarkdown: formString(form, `${locale}.bodyMarkdown`),
    readingMinutes: formString(form, `${locale}.readingMinutes`),
    seoTitle: formString(form, `${locale}.seoTitle`),
    seoDescription: formString(form, `${locale}.seoDescription`),
  });
  return articleFormSchema.safeParse({
    id: formString(form, 'id'),
    articleType: formString(form, 'articleType') || 'engineering_insight',
    slug: formString(form, 'slug'),
    coverMediaId: formString(form, 'coverMediaId'),
    status: formString(form, 'status') || 'draft',
    en: t('en'),
    id_: t('id'),
  });
}

// ---------- Content Pages (About & Policies) ----------
const pageTranslation = z.object({
  title: text(220),
  subtitle: text(255),
  bodyMarkdown: text(100_000),
  seoTitle: text(255),
  seoDescription: text(320),
});

export const contentPageFormSchema = z
  .object({
    id: optionalUuid,
    pageGroup: z.enum(['company', 'policy', 'esg']),
    slug,
    showInFooter: checkbox,
    sortOrder: integer(-1000, 100_000),
    isPublished: checkbox,
    en: pageTranslation,
    id_: pageTranslation,
  })
  .superRefine((value, ctx) => {
    if (!value.en.title) {
      ctx.addIssue({ code: 'custom', path: ['en', 'title'], message: 'English title is required' });
    }
    if (!value.en.bodyMarkdown) {
      ctx.addIssue({ code: 'custom', path: ['en', 'bodyMarkdown'], message: 'English body markdown is required' });
    }
    const idHasContent = Object.values(value.id_).some((v) => v !== '');
    if (idHasContent && (!value.id_.title || !value.id_.bodyMarkdown)) {
      ctx.addIssue({
        code: 'custom',
        path: ['id_', 'title'],
        message: 'Provide both Indonesian title and body markdown, or leave all ID fields empty',
      });
    }
  });
export type ContentPageFormInput = z.infer<typeof contentPageFormSchema>;

export function parseContentPageForm(form: FormData) {
  const t = (locale: 'en' | 'id') => ({
    title: formString(form, `${locale}.title`),
    subtitle: formString(form, `${locale}.subtitle`),
    bodyMarkdown: formString(form, `${locale}.bodyMarkdown`),
    seoTitle: formString(form, `${locale}.seoTitle`),
    seoDescription: formString(form, `${locale}.seoDescription`),
  });
  return contentPageFormSchema.safeParse({
    id: formString(form, 'id'),
    pageGroup: formString(form, 'pageGroup') || 'policy',
    slug: formString(form, 'slug'),
    showInFooter: formString(form, 'showInFooter'),
    sortOrder: formString(form, 'sortOrder'),
    isPublished: formString(form, 'isPublished'),
    en: t('en'),
    id_: t('id'),
  });
}
