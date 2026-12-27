import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { AppDatabase } from '../../db/index.ts';
import {
  docCategoryEnum,
  mediaAssets,
  productDocumentTranslations,
  productDocuments,
  products,
} from '../../db/schema/index.ts';
import { recordAuditLog } from '../auth/audit.ts';
import { appLogger } from '../logging/index.ts';
import {
  buildStoredName,
  isUuidV4,
  objectKeyFor,
  type StorageProvider,
} from '../storage/index.ts';
import { UploadError } from './errors.ts';
import {
  assertFilenameMatchesType,
  detectFileType,
  FILE_TYPE_INFO,
} from './file-types.ts';
import { toDisplayFilename } from './filename.ts';
import { optimizeImageToWebp } from './image.ts';
import { resolveUploadLimits, type UploadLimits } from './limits.ts';
import { inspectZipArchive } from './zip.ts';

export type DocCategory = (typeof docCategoryEnum.enumValues)[number];

export interface UploadDeps {
  readonly db: AppDatabase;
  readonly storage: StorageProvider;
  readonly limits?: UploadLimits;
}

export interface UploadActor {
  readonly userId: string;
  readonly ipAddress?: string | null;
}

export interface MediaUploadInput {
  readonly filename: string;
  readonly bytes: Buffer;
  readonly altEn?: string;
  readonly altId?: string;
}

export interface UploadedMedia {
  readonly kind: 'media';
  readonly id: string;
  readonly url: string;
  readonly storedUuidName: string;
  readonly mimeType: 'image/webp';
  readonly sizeBytes: number;
  readonly width: number;
  readonly height: number;
}

export interface DocumentUploadInput {
  readonly filename: string;
  readonly bytes: Buffer;
  readonly docCategory: string;
  readonly versionLabel?: string;
  readonly titleEn?: string;
  readonly titleId?: string;
  readonly productId?: string | null;
  readonly isPublished?: boolean;
}

export interface UploadedDocument {
  readonly kind: 'document';
  readonly id: string;
  readonly downloadUrl: string;
  readonly storedUuidName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly sha256: string;
}

const IMAGE_TYPES = new Set(['png', 'jpeg', 'webp']);
const VERSION_LABEL_RE = /^[A-Za-z0-9._-]{1,50}$/;
/** Categories that must be PDFs; CAD / software packages may also be ZIP archives. */
const PDF_ONLY_CATEGORIES: ReadonlySet<string> = new Set(['datasheet', 'user_manual', 'certificate']);

function boundedText(value: string | undefined, max: number, field: string): string {
  const trimmed = (value ?? '').trim();
  if (trimmed.length > max) {
    throw new UploadError('INVALID_FIELD', `${field} is too long.`);
  }
  return trimmed;
}

function assertNonEmpty(bytes: Buffer): void {
  if (bytes.byteLength === 0) {
    throw new UploadError('FILE_REQUIRED', 'A non-empty file is required.');
  }
}

async function removeQuietly(storage: StorageProvider, key: string): Promise<void> {
  try {
    await storage.delete(key);
  } catch (err) {
    appLogger.error('[uploads] Compensating storage delete failed', { storageKey: key }, err);
  }
}

/** Validates, optimizes to WebP, stores under a UUID key and registers a `media_assets` row. */
export async function uploadMediaAsset(
  deps: UploadDeps,
  actor: UploadActor,
  input: MediaUploadInput,
): Promise<UploadedMedia> {
  const limits = deps.limits ?? resolveUploadLimits();
  assertNonEmpty(input.bytes);
  if (input.bytes.byteLength > limits.maxImageBytes) {
    throw new UploadError('FILE_TOO_LARGE', 'The image exceeds the maximum allowed size.');
  }

  const detected = detectFileType(input.bytes);
  if (!detected || !IMAGE_TYPES.has(detected)) {
    throw new UploadError('UNSUPPORTED_TYPE', 'Only PNG, JPEG, or WebP images are accepted.');
  }
  assertFilenameMatchesType(input.filename, detected);

  const altEn = boundedText(input.altEn, 255, 'Alt text (EN)');
  const altId = boundedText(input.altId, 255, 'Alt text (ID)');
  const displayName = toDisplayFilename(input.filename, FILE_TYPE_INFO[detected].extensions[0] ?? 'img');

  const optimized = await optimizeImageToWebp(input.bytes);

  const storedUuidName = buildStoredName('webp');
  const key = objectKeyFor('media', storedUuidName);
  await deps.storage.put(key, optimized.data, 'image/webp');

  try {
    const rows = await deps.db
      .insert(mediaAssets)
      .values({
        storedUuidName,
        originalFilename: displayName,
        mimeType: 'image/webp',
        sizeBytes: optimized.sizeBytes,
        width: optimized.width,
        height: optimized.height,
        altEn,
        altId,
      })
      .returning({ id: mediaAssets.id });

    const id = rows[0]!.id;
    await recordAuditLog(deps.db, {
      actorUserId: actor.userId,
      action: 'media.upload',
      entityType: 'media_asset',
      entityId: id,
      metadata: {
        originalType: detected,
        originalBytes: input.bytes.byteLength,
        storedBytes: optimized.sizeBytes,
        width: optimized.width,
        height: optimized.height,
      },
      ipAddress: actor.ipAddress ?? null,
    });

    return {
      kind: 'media',
      id,
      url: `/api/media/${id}`,
      storedUuidName,
      mimeType: 'image/webp',
      sizeBytes: optimized.sizeBytes,
      width: optimized.width,
      height: optimized.height,
    };
  } catch (err) {
    await removeQuietly(deps.storage, key);
    throw err;
  }
}

/** Validates (magic bytes, category rules, ZIP safety), hashes, stores and registers a document. */
export async function uploadProductDocument(
  deps: UploadDeps,
  actor: UploadActor,
  input: DocumentUploadInput,
): Promise<UploadedDocument> {
  const limits = deps.limits ?? resolveUploadLimits();
  assertNonEmpty(input.bytes);
  if (input.bytes.byteLength > limits.maxDocumentBytes) {
    throw new UploadError('FILE_TOO_LARGE', 'The document exceeds the maximum allowed size.');
  }

  const category = input.docCategory as DocCategory;
  if (!docCategoryEnum.enumValues.includes(category)) {
    throw new UploadError('INVALID_FIELD', 'Unknown document category.');
  }

  const detected = detectFileType(input.bytes);
  if (detected !== 'pdf' && detected !== 'zip') {
    throw new UploadError('UNSUPPORTED_TYPE', 'Only PDF or ZIP documents are accepted.');
  }
  if (detected === 'zip' && PDF_ONLY_CATEGORIES.has(category)) {
    throw new UploadError('UNSUPPORTED_TYPE', 'This document category requires a PDF file.');
  }
  assertFilenameMatchesType(input.filename, detected);
  if (detected === 'zip') {
    inspectZipArchive(input.bytes);
  }

  const versionLabel = (input.versionLabel ?? '1.0').trim() || '1.0';
  if (!VERSION_LABEL_RE.test(versionLabel)) {
    throw new UploadError('INVALID_FIELD', 'Version label contains invalid characters.');
  }

  const info = FILE_TYPE_INFO[detected];
  const displayName = toDisplayFilename(input.filename, info.extensions[0] ?? 'bin');
  const titleFallback = displayName.replace(/\.[^.]+$/, '') || displayName;
  const titleEn = boundedText(input.titleEn, 220, 'Title (EN)') || titleFallback.slice(0, 220);
  const titleId = boundedText(input.titleId, 220, 'Title (ID)');

  let productId: string | null = null;
  if (input.productId) {
    if (!isUuidV4(input.productId)) {
      throw new UploadError('INVALID_FIELD', 'Invalid product reference.');
    }
    const found = await deps.db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.id, input.productId))
      .limit(1);
    if (!found[0]) {
      throw new UploadError('INVALID_FIELD', 'Invalid product reference.');
    }
    productId = found[0].id;
  }

  const sha256 = crypto.createHash('sha256').update(input.bytes).digest('hex');
  const storedUuidName = buildStoredName(detected === 'pdf' ? 'pdf' : 'zip');
  const key = objectKeyFor('documents', storedUuidName);
  await deps.storage.put(key, input.bytes, info.mime);

  try {
    const id = await deps.db.transaction(async (tx) => {
      const rows = await tx
        .insert(productDocuments)
        .values({
          productId,
          docCategory: category,
          versionLabel,
          storedUuidName,
          originalFilename: displayName,
          mimeType: info.mime,
          fileSizeBytes: input.bytes.byteLength,
          sha256Hash: sha256,
          isPublished: input.isPublished ?? true,
        })
        .returning({ id: productDocuments.id });
      const documentId = rows[0]!.id;

      await tx.insert(productDocumentTranslations).values([
        { documentId, locale: 'en', title: titleEn },
        ...(titleId ? [{ documentId, locale: 'id' as const, title: titleId }] : []),
      ]);
      return documentId;
    });

    await recordAuditLog(deps.db, {
      actorUserId: actor.userId,
      action: 'document.upload',
      entityType: 'product_document',
      entityId: id,
      metadata: { category, version: versionLabel, type: detected, bytes: input.bytes.byteLength, sha256 },
      ipAddress: actor.ipAddress ?? null,
    });

    return {
      kind: 'document',
      id,
      downloadUrl: `/api/downloads/${id}`,
      storedUuidName,
      mimeType: info.mime,
      sizeBytes: input.bytes.byteLength,
      sha256,
    };
  } catch (err) {
    await removeQuietly(deps.storage, key);
    throw err;
  }
}
