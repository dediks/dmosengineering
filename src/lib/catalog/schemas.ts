import { z } from 'astro/zod';
import { SLUG_RE } from './slug.ts';

/** Collapses a Zod error into `{ 'en.name': 'message' }` (first message per path). */
export function flattenZodErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || 'form';
    out[key] ??= issue.message;
  }
  return out;
}

export function formString(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}

/**
 * Reads repeated indexed form rows (`spec.3.key`, `spec.7.key`) in DOM order, so client-side
 * reordering of rows is reflected without renumbering inputs.
 */
export function readIndexedRows(
  form: FormData,
  prefix: string,
  fields: readonly string[],
): Record<string, string>[] {
  const order: string[] = [];
  const rows = new Map<string, Record<string, string>>();
  const known = new Set(fields);

  for (const [name, value] of form.entries()) {
    if (typeof value !== 'string' || !name.startsWith(`${prefix}.`)) continue;
    const [, index, field] = name.split('.');
    if (!index || !field || !known.has(field) || !/^\d{1,4}$/.test(index)) continue;
    let row = rows.get(index);
    if (!row) {
      row = {};
      rows.set(index, row);
      order.push(index);
    }
    row[field] = value;
  }
  return order.map((index) => rows.get(index)!);
}

export function readAll(form: FormData, name: string): string[] {
  return form
    .getAll(name)
    .filter((value): value is string => typeof value === 'string' && value.length > 0);
}

const checkbox = z.preprocess((v) => v === 'on' || v === 'true' || v === true, z.boolean());
const optionalUuid = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null),
  z.uuid().nullable(),
);
const requiredUuid = z.preprocess((v) => (typeof v === 'string' ? v.trim() : v), z.uuid());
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

const translationBase = {
  seoTitle: text(255),
  seoDescription: text(320),
};

// ---------- categories ----------
const categoryTranslation = z.object({
  name: text(200),
  tagline: text(255),
  description: text(5000),
  ...translationBase,
});

export const categoryFormSchema = z
  .object({
    id: optionalUuid,
    slug,
    parentId: optionalUuid,
    coverMediaId: optionalUuid,
    sortOrder: integer(-1000, 100_000),
    isActive: checkbox,
    en: categoryTranslation,
    id_: categoryTranslation,
  })
  .superRefine((value, ctx) => {
    if (!value.en.name) {
      ctx.addIssue({ code: 'custom', path: ['en', 'name'], message: 'English name is required' });
    }
    const idHasContent = Object.values(value.id_).some((v) => v !== '');
    if (idHasContent && !value.id_.name) {
      ctx.addIssue({ code: 'custom', path: ['id_', 'name'], message: 'Indonesian name is required when other ID fields are filled' });
    }
  });
export type CategoryFormInput = z.infer<typeof categoryFormSchema>;

export function parseCategoryForm(form: FormData) {
  const t = (locale: 'en' | 'id') => ({
    name: formString(form, `${locale}.name`),
    tagline: formString(form, `${locale}.tagline`),
    description: formString(form, `${locale}.description`),
    seoTitle: formString(form, `${locale}.seoTitle`),
    seoDescription: formString(form, `${locale}.seoDescription`),
  });
  return categoryFormSchema.safeParse({
    id: formString(form, 'id'),
    slug: formString(form, 'slug'),
    parentId: formString(form, 'parentId'),
    coverMediaId: formString(form, 'coverMediaId'),
    sortOrder: formString(form, 'sortOrder'),
    isActive: formString(form, 'isActive'),
    en: t('en'),
    id_: t('id'),
  });
}

// ---------- spec groups ----------
export const specGroupFormSchema = z
  .object({
    id: optionalUuid,
    code: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9_]{1,100}$/, 'Use lowercase letters, numbers and underscores (max 100)'),
    sortOrder: integer(-1000, 100_000),
    nameEn: text(160),
    nameId: text(160),
  })
  .superRefine((value, ctx) => {
    if (!value.nameEn) {
      ctx.addIssue({ code: 'custom', path: ['nameEn'], message: 'English name is required' });
    }
  });
export type SpecGroupFormInput = z.infer<typeof specGroupFormSchema>;

export function parseSpecGroupForm(form: FormData) {
  return specGroupFormSchema.safeParse({
    id: formString(form, 'id'),
    code: formString(form, 'code'),
    sortOrder: formString(form, 'sortOrder'),
    nameEn: formString(form, 'nameEn'),
    nameId: formString(form, 'nameId'),
  });
}

// ---------- products ----------
const productTranslation = z.object({
  name: text(220),
  shortTagline: text(255),
  summary: text(5000),
  descriptionMarkdown: text(50_000),
  keyFeatures: z.preprocess(
    (v) =>
      typeof v === 'string'
        ? v.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0)
        : [],
    z.array(z.string().max(200, 'Each feature must be at most 200 characters')).max(20, 'At most 20 features'),
  ),
  ...translationBase,
});

const specRow = z.object({
  specGroupId: requiredUuid,
  specKey: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{1,120}$/, 'Use lowercase letters, numbers and underscores'),
  unit: text(40),
  isHighlight: checkbox,
  showInMatrix: checkbox,
  labelEn: text(180).min(1, 'Required'),
  valueEn: text(255).min(1, 'Required'),
  labelId: text(180),
  valueId: text(255),
});

const galleryRow = z.object({
  mediaId: requiredUuid,
  role: z.enum(['gallery', 'dimension_diagram', 'block_diagram']),
});

export const productFormSchema = z
  .object({
    id: optionalUuid,
    skuCode: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/, 'Letters, numbers, dot, dash, underscore (max 100)'),
    slug,
    categoryId: requiredUuid,
    heroMediaId: optionalUuid,
    applicationTags: z.preprocess(
      (v) =>
        typeof v === 'string'
          ? [...new Set(v.split(',').map((tag) => tag.trim().toLowerCase()).filter((tag) => tag.length > 0))]
          : [],
      z.array(z.string().regex(/^[a-z0-9-]{1,40}$/, 'Tags: lowercase letters, numbers, hyphens')).max(12),
    ),
    status: z.enum(['draft', 'published', 'archived']),
    isFeatured: checkbox,
    sortOrder: integer(-1000, 100_000),
    en: productTranslation,
    id_: productTranslation,
    specs: z.array(specRow).max(80, 'At most 80 specifications'),
    gallery: z.array(galleryRow).max(40, 'At most 40 gallery items'),
    attachDocIds: z.array(z.uuid()).max(50),
    detachDocIds: z.array(z.uuid()).max(50),
  })
  .superRefine((value, ctx) => {
    if (!value.en.name) {
      ctx.addIssue({ code: 'custom', path: ['en', 'name'], message: 'English name is required' });
    }
    const idHasContent = Object.entries(value.id_).some(([, v]) => (Array.isArray(v) ? v.length > 0 : v !== ''));
    if (idHasContent && !value.id_.name) {
      ctx.addIssue({ code: 'custom', path: ['id_', 'name'], message: 'Indonesian name is required when other ID fields are filled' });
    }
    const seen = new Set<string>();
    value.specs.forEach((row, index) => {
      if (seen.has(row.specKey)) {
        ctx.addIssue({ code: 'custom', path: ['specs', index, 'specKey'], message: 'Duplicate spec key' });
      }
      seen.add(row.specKey);
      if ((row.labelId === '') !== (row.valueId === '')) {
        ctx.addIssue({ code: 'custom', path: ['specs', index, 'valueId'], message: 'Provide both ID label and ID value, or neither' });
      }
    });
    const seenMedia = new Set<string>();
    value.gallery.forEach((row, index) => {
      if (seenMedia.has(row.mediaId)) {
        ctx.addIssue({ code: 'custom', path: ['gallery', index, 'mediaId'], message: 'Media asset is already in the gallery' });
      }
      seenMedia.add(row.mediaId);
    });
  });
export type ProductFormInput = z.infer<typeof productFormSchema>;

export function parseProductForm(form: FormData) {
  const t = (locale: 'en' | 'id') => ({
    name: formString(form, `${locale}.name`),
    shortTagline: formString(form, `${locale}.shortTagline`),
    summary: formString(form, `${locale}.summary`),
    descriptionMarkdown: formString(form, `${locale}.descriptionMarkdown`),
    keyFeatures: formString(form, `${locale}.keyFeatures`),
    seoTitle: formString(form, `${locale}.seoTitle`),
    seoDescription: formString(form, `${locale}.seoDescription`),
  });
  const specs = readIndexedRows(form, 'spec', [
    'specGroupId', 'specKey', 'unit', 'isHighlight', 'showInMatrix', 'labelEn', 'valueEn', 'labelId', 'valueId',
  ]).map((row) => ({ unit: '', isHighlight: '', showInMatrix: '', labelId: '', valueId: '', ...row }));
  const gallery = readIndexedRows(form, 'gallery', ['mediaId', 'role']).filter((row) => row.mediaId);

  return productFormSchema.safeParse({
    id: formString(form, 'id'),
    skuCode: formString(form, 'skuCode'),
    slug: formString(form, 'slug'),
    categoryId: formString(form, 'categoryId'),
    heroMediaId: formString(form, 'heroMediaId'),
    applicationTags: formString(form, 'applicationTags'),
    status: formString(form, 'status') || 'draft',
    isFeatured: formString(form, 'isFeatured'),
    sortOrder: formString(form, 'sortOrder'),
    en: t('en'),
    id_: t('id'),
    specs,
    gallery,
    attachDocIds: readAll(form, 'attachDocIds'),
    detachDocIds: readAll(form, 'detachDocIds'),
  });
}
