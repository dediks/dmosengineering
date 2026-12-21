import { z } from 'astro/zod';

export const inquirySubmitSchema = z.object({
  inquiryType: z.enum(['request_quote', 'oem_custom_project', 'technical_question', 'general']),
  productId: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null),
    z.uuid().nullable(),
  ),
  solutionId: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null),
    z.uuid().nullable(),
  ),
  fullName: z.string().trim().min(2, 'Full name is required').max(180),
  companyName: z.string().trim().min(2, 'Company name is required').max(200),
  workEmail: z.string().trim().toLowerCase().pipe(z.email('Enter a valid work email').max(255)),
  phone: z.string().trim().max(64).optional().default(''),
  country: z.string().trim().min(2, 'Country is required').max(100),
  estimatedQty: z.string().trim().max(100).optional().default(''),
  message: z.string().trim().min(10, 'Please describe your project (at least 10 characters)').max(5000),
  sourceLocale: z.enum(['en', 'id']).optional().default('en'),
  /** Non-intrusive honeypot field; legitimate users leave it blank. */
  website: z.string().max(255).optional().default(''),
});
export type InquirySubmitInput = z.infer<typeof inquirySubmitSchema>;

export const inquiryUpdateSchema = z.object({
  id: z.uuid(),
  status: z.enum(['new', 'in_progress', 'replied', 'closed']),
  assignedTo: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null),
    z.uuid().nullable(),
  ),
  internalNotes: z.string().trim().max(5000),
});
export type InquiryUpdateInput = z.infer<typeof inquiryUpdateSchema>;

export const createUserSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email').max(255)),
  fullName: z.string().trim().min(2, 'Full name is required').max(255),
  role: z.enum(['super_admin', 'editor', 'sales']),
  password: z.string().min(8, 'Password must be at least 8 characters (12+ recommended)').max(128),
});
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const companyProfileSettingSchema = z.object({
  brandName: z.string().trim().min(1).max(120),
  legalName: z.string().trim().min(1).max(180),
  headquarters: z.string().trim().max(255),
  supportEmail: z.string().trim().toLowerCase().pipe(z.email().max(255)),
  salesEmail: z.string().trim().toLowerCase().pipe(z.email().max(255)),
  phone: z.string().trim().max(64).default(''),
});

export const seoDefaultsSettingSchema = z.object({
  defaultLocale: z.enum(['en', 'id']),
  titleTemplateEn: z.string().trim().min(2).max(120),
  titleTemplateId: z.string().trim().min(2).max(120),
  defaultDescriptionEn: z.string().trim().max(320).default(''),
  defaultDescriptionId: z.string().trim().max(320).default(''),
});

export const inquiryRoutingSettingSchema = z.object({
  referencePrefix: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,8}$/, 'Prefix must be 2–8 uppercase letters/digits'),
  notifyOnNewInquiry: z.preprocess((v) => v === 'on' || v === 'true' || v === true, z.boolean()),
  recipientEmail: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim().toLowerCase() : ''),
    z.union([z.literal(''), z.email().max(255)]),
  ),
  autoAcknowledgeSender: z.preprocess((v) => v === 'on' || v === 'true' || v === true, z.boolean()),
});

export type CompanyProfileSetting = z.infer<typeof companyProfileSettingSchema>;
export type SeoDefaultsSetting = z.infer<typeof seoDefaultsSettingSchema>;
export type InquiryRoutingSetting = z.infer<typeof inquiryRoutingSettingSchema>;

export interface AllSiteSettings {
  readonly companyProfile: CompanyProfileSetting;
  readonly seoDefaults: SeoDefaultsSetting;
  readonly inquiryRouting: InquiryRoutingSetting;
}
