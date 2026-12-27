import { and, count, desc, eq, sql } from 'drizzle-orm';
import type { AppDatabase } from '../../db/index.ts';
import {
  productDocumentTranslations,
  productDocuments,
  products,
} from '../../db/schema/index.ts';
import { recordAuditLog } from '../auth/audit.ts';
import { appLogger } from '../logging/index.ts';
import { objectKeyFor, type StorageProvider } from '../storage/index.ts';
import { UploadError } from '../uploads/errors.ts';
import type { ImpactRelation } from './media.ts';

export const DOCUMENT_PAGE_SIZE = 25;

export interface DocumentListItem {
  readonly id: string;
  readonly title: string;
  readonly originalFilename: string;
  readonly docCategory: string;
  readonly versionLabel: string;
  readonly mimeType: string;
  readonly fileSizeBytes: number;
  readonly isPublished: boolean;
  readonly downloadCount: number;
  readonly productSku: string | null;
  readonly createdAt: Date;
  readonly impacts: readonly ImpactRelation[];
}

function buildDocumentImpacts(row: {
  downloadCount: number;
  productSku: string | null;
  isPublished: boolean;
}): ImpactRelation[] {
  const impacts: ImpactRelation[] = [
    {
      relation: 'Public download link',
      count: row.isPublished ? 1 : 0,
      detail: row.isPublished
        ? 'Published: the public download URL stops working.'
        : 'Unpublished: not publicly reachable.',
    },
    {
      relation: 'Recorded downloads',
      count: row.downloadCount,
      detail: 'The download counter history is lost.',
    },
  ];
  if (row.productSku) {
    impacts.push({
      relation: 'Linked product',
      count: 1,
      detail: `Removed from ${row.productSku} downloads.`,
    });
  }
  return impacts;
}

export async function listDocuments(
  db: AppDatabase,
  options: { readonly page?: number } = {},
): Promise<{ readonly items: DocumentListItem[]; readonly total: number; readonly page: number }> {
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const totalRows = await db.select({ total: count() }).from(productDocuments);

  const rows = await db
    .select({
      id: productDocuments.id,
      originalFilename: productDocuments.originalFilename,
      docCategory: productDocuments.docCategory,
      versionLabel: productDocuments.versionLabel,
      mimeType: productDocuments.mimeType,
      fileSizeBytes: productDocuments.fileSizeBytes,
      isPublished: productDocuments.isPublished,
      downloadCount: productDocuments.downloadCount,
      createdAt: productDocuments.createdAt,
      productSku: products.skuCode,
      titleEn: productDocumentTranslations.title,
    })
    .from(productDocuments)
    .leftJoin(products, eq(products.id, productDocuments.productId))
    .leftJoin(
      productDocumentTranslations,
      and(
        eq(productDocumentTranslations.documentId, productDocuments.id),
        eq(productDocumentTranslations.locale, 'en'),
      ),
    )
    .orderBy(desc(productDocuments.createdAt))
    .limit(DOCUMENT_PAGE_SIZE)
    .offset((page - 1) * DOCUMENT_PAGE_SIZE);

  return {
    total: totalRows[0]?.total ?? 0,
    page,
    items: rows.map((row) => ({
      id: row.id,
      title: row.titleEn ?? row.originalFilename,
      originalFilename: row.originalFilename,
      docCategory: row.docCategory,
      versionLabel: row.versionLabel,
      mimeType: row.mimeType,
      fileSizeBytes: row.fileSizeBytes,
      isPublished: row.isPublished,
      downloadCount: row.downloadCount,
      productSku: row.productSku,
      createdAt: row.createdAt,
      impacts: buildDocumentImpacts(row),
    })),
  };
}

export async function listProductOptions(
  db: AppDatabase,
): Promise<{ readonly id: string; readonly skuCode: string }[]> {
  return db
    .select({ id: products.id, skuCode: products.skuCode })
    .from(products)
    .orderBy(products.skuCode)
    .limit(300);
}

export async function setDocumentPublished(
  db: AppDatabase,
  input: {
    readonly id: string;
    readonly isPublished: boolean;
    readonly actorUserId: string;
    readonly ipAddress?: string | null;
  },
): Promise<void> {
  const updated = await db
    .update(productDocuments)
    .set({ isPublished: input.isPublished, updatedAt: new Date() })
    .where(eq(productDocuments.id, input.id))
    .returning({ id: productDocuments.id });
  if (updated.length === 0) {
    throw new UploadError('NOT_FOUND', 'Document not found.');
  }
  await recordAuditLog(db, {
    actorUserId: input.actorUserId,
    action: input.isPublished ? 'document.publish' : 'document.unpublish',
    entityType: 'product_document',
    entityId: input.id,
    ipAddress: input.ipAddress ?? null,
  });
}

export async function deleteDocument(
  db: AppDatabase,
  storage: StorageProvider,
  input: { readonly id: string; readonly actorUserId: string; readonly ipAddress?: string | null },
): Promise<void> {
  const found = await db
    .select({
      id: productDocuments.id,
      storedUuidName: productDocuments.storedUuidName,
      downloadCount: productDocuments.downloadCount,
      docCategory: productDocuments.docCategory,
    })
    .from(productDocuments)
    .where(eq(productDocuments.id, input.id))
    .limit(1);
  const doc = found[0];
  if (!doc) {
    throw new UploadError('NOT_FOUND', 'Document not found.');
  }

  await db.delete(productDocuments).where(eq(productDocuments.id, doc.id));
  await recordAuditLog(db, {
    actorUserId: input.actorUserId,
    action: 'document.delete',
    entityType: 'product_document',
    entityId: doc.id,
    metadata: { category: doc.docCategory, downloads: doc.downloadCount },
    ipAddress: input.ipAddress ?? null,
  });

  try {
    await storage.delete(objectKeyFor('documents', doc.storedUuidName));
  } catch (err) {
    appLogger.error(
      '[documents] Stored object could not be removed; row already deleted',
      { documentId: doc.id },
      err,
    );
  }
}

export interface DownloadTarget {
  readonly id: string;
  readonly storedUuidName: string;
  readonly originalFilename: string;
  readonly mimeType: string;
  readonly isPublished: boolean;
}

export async function findDownloadTarget(
  db: AppDatabase,
  id: string,
): Promise<DownloadTarget | null> {
  const rows = await db
    .select({
      id: productDocuments.id,
      storedUuidName: productDocuments.storedUuidName,
      originalFilename: productDocuments.originalFilename,
      mimeType: productDocuments.mimeType,
      isPublished: productDocuments.isPublished,
    })
    .from(productDocuments)
    .where(eq(productDocuments.id, id))
    .limit(1);
  return rows[0] ?? null;
}

/** Atomic `download_count = download_count + 1` (no read-modify-write race). */
export async function incrementDownloadCount(db: AppDatabase, id: string): Promise<void> {
  await db
    .update(productDocuments)
    .set({ downloadCount: sql`${productDocuments.downloadCount} + 1` })
    .where(eq(productDocuments.id, id));
}
