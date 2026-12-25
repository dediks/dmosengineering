import crypto from 'node:crypto';
import { and, count, desc, eq } from 'drizzle-orm';
import type { AppDatabase } from '../../db/index.ts';
import { inquiries, products, solutionTranslations, solutions, users } from '../../db/schema/index.ts';
import { recordAuditLog } from '../auth/audit.ts';
import { CatalogError } from '../catalog/errors.ts';
import { extractPgErrorCode } from '../catalog/pg-errors.ts';
import { maskEmail, maskPhone } from '../security/pii-masker.ts';
import { sendInquiryNotificationEmail, type InquiryEmailPayload, type MailSendResult } from './mailer.ts';
import {
  notifyInquiryAssigned,
  notifyInquiryCreated,
  notifyInquiryStatusChanged,
  notifySmtpDeliveryFailed,
} from './notifications.ts';
import type { AllSiteSettings, InquirySubmitInput, InquiryUpdateInput } from './schemas.ts';
import { getSiteSettings } from './settings.ts';

/**
 * Resolves the destination inbox based on inquiry type:
 * - `technical_question` -> Technical Support override or `companyProfile.supportEmail` (`support@dmosengineering.com`)
 * - `request_quote` | `oem_custom_project` | `general` -> Sales override or `companyProfile.salesEmail` (`sales@dmosengineering.com`)
 */
export function resolveInquiryRecipient(
  inquiryType: InquirySubmitInput['inquiryType'],
  settings: Pick<AllSiteSettings, 'companyProfile' | 'inquiryRouting'>,
): string | null {
  if (inquiryType === 'technical_question') {
    return (
      settings.inquiryRouting.supportRecipientEmail ||
      settings.companyProfile.supportEmail ||
      settings.inquiryRouting.recipientEmail ||
      settings.companyProfile.salesEmail ||
      null
    );
  }
  return settings.inquiryRouting.recipientEmail || settings.companyProfile.salesEmail || null;
}

export const INQUIRY_PAGE_SIZE = 20;

export interface MaskedInquiryListItem {
  readonly id: string;
  readonly referenceNo: string;
  readonly inquiryType: string;
  readonly fullName: string;
  readonly companyName: string;
  readonly workEmailMasked: string;
  readonly phoneMasked: string;
  readonly country: string;
  readonly status: 'new' | 'in_progress' | 'replied' | 'closed';
  readonly emailNotified: boolean;
  readonly createdAt: Date;
}

export interface InquiryDetail {
  readonly id: string;
  readonly referenceNo: string;
  readonly inquiryType: string;
  readonly productId: string | null;
  readonly productSku: string | null;
  readonly solutionId: string | null;
  readonly solutionTitle: string | null;
  readonly fullName: string;
  readonly companyName: string;
  readonly workEmail: string;
  readonly phone: string | null;
  readonly country: string;
  readonly estimatedQty: string | null;
  readonly message: string;
  readonly sourceLocale: 'en' | 'id';
  readonly status: 'new' | 'in_progress' | 'replied' | 'closed';
  readonly assignedTo: string | null;
  readonly internalNotes: string;
  readonly emailNotifiedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export function generateInquiryReferenceNo(prefix = 'DMO', now = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${prefix}-${year}${month}-${suffix}`;
}

export interface SubmitInquiryOptions {
  readonly ipAddress?: string | null;
  readonly mailer?: (
    payload: InquiryEmailPayload,
    options?: { readonly recipientOverride?: string | null },
  ) => Promise<MailSendResult>;
}

/**
 * Validates references, persists B2B inquiry FIRST (tolerant of SMTP outages),
 * and sends transactional notification if enabled in `site_settings.inquiry_routing`.
 */
export async function submitInquiry(
  db: AppDatabase,
  input: InquirySubmitInput,
  options: SubmitInquiryOptions = {},
): Promise<{ readonly referenceNo: string; readonly emailSent: boolean; readonly spamDropped: boolean }> {
  // Non-intrusive honeypot check: accept silently without storing spam
  if (input.website && input.website.trim().length > 0) {
    return {
      referenceNo: generateInquiryReferenceNo('DMO'),
      emailSent: false,
      spamDropped: true,
    };
  }

  let productSku: string | null = null;
  let validProductId: string | null = null;
  if (input.productId) {
    const [prod] = await db
      .select({ id: products.id, skuCode: products.skuCode })
      .from(products)
      .where(eq(products.id, input.productId))
      .limit(1);
    if (prod) {
      validProductId = prod.id;
      productSku = prod.skuCode;
    }
  }

  let solutionTitle: string | null = null;
  let validSolutionId: string | null = null;
  if (input.solutionId) {
    const [sol] = await db
      .select({ id: solutions.id, title: solutionTranslations.title })
      .from(solutions)
      .leftJoin(
        solutionTranslations,
        and(eq(solutionTranslations.solutionId, solutions.id), eq(solutionTranslations.locale, 'en')),
      )
      .where(eq(solutions.id, input.solutionId))
      .limit(1);
    if (sol) {
      validSolutionId = sol.id;
      solutionTitle = sol.title ?? null;
    }
  }

  const settings = await getSiteSettings(db);
  const prefix = settings.inquiryRouting.referencePrefix || 'DMO';

  let insertedId = '';
  let referenceNo = '';
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = generateInquiryReferenceNo(prefix);
    try {
      const [inserted] = await db
        .insert(inquiries)
        .values({
          referenceNo: candidate,
          inquiryType: input.inquiryType,
          productId: validProductId,
          solutionId: validSolutionId,
          fullName: input.fullName,
          companyName: input.companyName,
          workEmail: input.workEmail,
          phone: input.phone || null,
          country: input.country,
          estimatedQty: input.estimatedQty || null,
          message: input.message,
          sourceLocale: input.sourceLocale,
          status: 'new',
        })
        .returning({ id: inquiries.id });
      insertedId = inserted!.id;
      referenceNo = candidate;
      break;
    } catch (err) {
      if (extractPgErrorCode(err) === '23505' && attempt < 4) continue;
      throw err;
    }
  }

  let emailSent = false;
  let smtpDeliveryFailed = false;
  if (settings.inquiryRouting.notifyOnNewInquiry) {
    const sendFn = options.mailer ?? sendInquiryNotificationEmail;
    const mailResult = await sendFn(
      {
        referenceNo,
        inquiryType: input.inquiryType,
        fullName: input.fullName,
        companyName: input.companyName,
        workEmail: input.workEmail,
        phone: input.phone || null,
        country: input.country,
        estimatedQty: input.estimatedQty || null,
        productSku,
        solutionTitle,
        message: input.message,
        sourceLocale: input.sourceLocale,
      },
      {
        recipientOverride: resolveInquiryRecipient(input.inquiryType, settings),
      },
    );
    if (mailResult.sent) {
      emailSent = true;
      await db
        .update(inquiries)
        .set({ emailNotifiedAt: new Date(), updatedAt: new Date() })
        .where(eq(inquiries.id, insertedId));
    } else if (mailResult.reason === 'send_failed') {
      smtpDeliveryFailed = true;
    }
  }

  await recordAuditLog(db, {
    action: 'inquiry.submitted',
    entityType: 'inquiry',
    entityId: insertedId,
    metadata: {
      referenceNo,
      inquiryType: input.inquiryType,
      locale: input.sourceLocale,
      emailSent,
    },
    ipAddress: options.ipAddress ?? null,
  });

  await notifyInquiryCreated(db, {
    inquiryId: insertedId,
    referenceNo,
    companyName: input.companyName,
    inquiryType: input.inquiryType,
    country: input.country,
  });

  if (smtpDeliveryFailed) {
    await notifySmtpDeliveryFailed(db, {
      inquiryId: insertedId,
      referenceNo,
      companyName: input.companyName,
    });
  }

  return { referenceNo, emailSent, spamDropped: false };
}

/** Lists inquiries with PII strictly MASKED (`PRD §11.4`). */
export async function listInquiries(
  db: AppDatabase,
  options: { readonly page?: number; readonly status?: string; readonly type?: string } = {},
): Promise<{ readonly items: MaskedInquiryListItem[]; readonly total: number; readonly page: number }> {
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const filters = [];
  if (options.status && ['new', 'in_progress', 'replied', 'closed'].includes(options.status)) {
    filters.push(eq(inquiries.status, options.status as 'new' | 'in_progress' | 'replied' | 'closed'));
  }
  if (options.type && ['request_quote', 'oem_custom_project', 'technical_question', 'general'].includes(options.type)) {
    filters.push(eq(inquiries.inquiryType, options.type as 'request_quote' | 'oem_custom_project' | 'technical_question' | 'general'));
  }
  const whereClause = filters.length > 0 ? and(...filters) : undefined;

  const [totalRows, rows] = await Promise.all([
    db.select({ total: count() }).from(inquiries).where(whereClause),
    db
      .select({
        id: inquiries.id,
        referenceNo: inquiries.referenceNo,
        inquiryType: inquiries.inquiryType,
        fullName: inquiries.fullName,
        companyName: inquiries.companyName,
        workEmail: inquiries.workEmail,
        phone: inquiries.phone,
        country: inquiries.country,
        status: inquiries.status,
        emailNotifiedAt: inquiries.emailNotifiedAt,
        createdAt: inquiries.createdAt,
      })
      .from(inquiries)
      .where(whereClause)
      .orderBy(desc(inquiries.createdAt))
      .limit(INQUIRY_PAGE_SIZE)
      .offset((page - 1) * INQUIRY_PAGE_SIZE),
  ]);

  return {
    total: totalRows[0]?.total ?? 0,
    page,
    items: rows.map((row) => ({
      id: row.id,
      referenceNo: row.referenceNo,
      inquiryType: row.inquiryType,
      fullName: row.fullName,
      companyName: row.companyName,
      workEmailMasked: maskEmail(row.workEmail),
      phoneMasked: row.phone ? maskPhone(row.phone) : '—',
      country: row.country,
      status: row.status,
      emailNotified: row.emailNotifiedAt !== null,
      createdAt: row.createdAt,
    })),
  };
}

export async function getInquiryDetail(db: AppDatabase, id: string): Promise<InquiryDetail | null> {
  const [row] = await db
    .select({
      id: inquiries.id,
      referenceNo: inquiries.referenceNo,
      inquiryType: inquiries.inquiryType,
      productId: inquiries.productId,
      productSku: products.skuCode,
      solutionId: inquiries.solutionId,
      solutionTitle: solutionTranslations.title,
      fullName: inquiries.fullName,
      companyName: inquiries.companyName,
      workEmail: inquiries.workEmail,
      phone: inquiries.phone,
      country: inquiries.country,
      estimatedQty: inquiries.estimatedQty,
      message: inquiries.message,
      sourceLocale: inquiries.sourceLocale,
      status: inquiries.status,
      assignedTo: inquiries.assignedTo,
      internalNotes: inquiries.internalNotes,
      emailNotifiedAt: inquiries.emailNotifiedAt,
      createdAt: inquiries.createdAt,
      updatedAt: inquiries.updatedAt,
    })
    .from(inquiries)
    .leftJoin(products, eq(products.id, inquiries.productId))
    .leftJoin(
      solutionTranslations,
      and(eq(solutionTranslations.solutionId, inquiries.solutionId), eq(solutionTranslations.locale, 'en')),
    )
    .where(eq(inquiries.id, id))
    .limit(1);

  if (!row) return null;
  return {
    ...row,
    internalNotes: row.internalNotes ?? '',
  };
}

export async function updateInquiry(
  db: AppDatabase,
  input: InquiryUpdateInput,
  actor: { readonly userId: string; readonly ipAddress?: string | null },
): Promise<void> {
  const [existing] = await db
    .select({
      id: inquiries.id,
      status: inquiries.status,
      referenceNo: inquiries.referenceNo,
      companyName: inquiries.companyName,
      assignedTo: inquiries.assignedTo,
    })
    .from(inquiries)
    .where(eq(inquiries.id, input.id))
    .limit(1);
  if (!existing) throw new CatalogError('NOT_FOUND', 'Inquiry not found.');

  if (input.assignedTo) {
    const [assignee] = await db.select({ id: users.id }).from(users).where(eq(users.id, input.assignedTo)).limit(1);
    if (!assignee) throw new CatalogError('INVALID_REFERENCE', 'Selected assignee does not exist.');
  }

  await db.transaction(async (tx) => {
    await tx
      .update(inquiries)
      .set({
        status: input.status,
        assignedTo: input.assignedTo,
        internalNotes: input.internalNotes || null,
        updatedAt: new Date(),
      })
      .where(eq(inquiries.id, input.id));

    await recordAuditLog(tx as unknown as AppDatabase, {
      actorUserId: actor.userId,
      action: 'inquiry.update',
      entityType: 'inquiry',
      entityId: input.id,
      metadata: {
        referenceNo: existing.referenceNo,
        previousStatus: existing.status,
        nextStatus: input.status,
      },
      ipAddress: actor.ipAddress ?? null,
    });
  });

  if (input.assignedTo && input.assignedTo !== existing.assignedTo) {
    await notifyInquiryAssigned(db, {
      inquiryId: existing.id,
      referenceNo: existing.referenceNo,
      companyName: existing.companyName,
      assigneeUserId: input.assignedTo,
      actorUserId: actor.userId,
    });
  }

  if (input.status !== existing.status) {
    await notifyInquiryStatusChanged(db, {
      inquiryId: existing.id,
      referenceNo: existing.referenceNo,
      companyName: existing.companyName,
      previousStatus: existing.status,
      nextStatus: input.status,
      assignedTo: input.assignedTo,
      actorUserId: actor.userId,
    });
  }
}

export async function deleteInquiry(
  db: AppDatabase,
  input: { readonly id: string; readonly actorUserId: string; readonly ipAddress?: string | null },
): Promise<void> {
  const [existing] = await db
    .select({ id: inquiries.id, referenceNo: inquiries.referenceNo })
    .from(inquiries)
    .where(eq(inquiries.id, input.id))
    .limit(1);
  if (!existing) throw new CatalogError('NOT_FOUND', 'Inquiry not found.');

  await db.transaction(async (tx) => {
    await tx.delete(inquiries).where(eq(inquiries.id, input.id));
    await recordAuditLog(tx as unknown as AppDatabase, {
      actorUserId: input.actorUserId,
      action: 'inquiry.delete',
      entityType: 'inquiry',
      entityId: input.id,
      metadata: { referenceNo: existing.referenceNo },
      ipAddress: input.ipAddress ?? null,
    });
  });
}
