import { getDb } from '../../db/index.ts';
import { getStorage } from '../storage/index.ts';
import {
  uploadMediaAsset,
  uploadProductDocument,
  type DocumentUploadInput,
  type MediaUploadInput,
  type UploadActor,
} from '../uploads/service.ts';
import {
  deleteDocument,
  findDownloadTarget,
  incrementDownloadCount,
  listDocuments,
  listProductOptions,
  setDocumentPublished,
} from './documents.ts';
import { deleteMediaAsset, findMediaTarget, listMediaAssets } from './media.ts';

/**
 * Runtime facade binding upload / media / document services to the live PostgreSQL pool and the
 * configured storage driver. `.astro` pages and API routes call this; they never touch the DB or R2.
 */
export const adminRuntime = {
  uploadMedia: (actor: UploadActor, input: MediaUploadInput) =>
    uploadMediaAsset({ db: getDb(), storage: getStorage() }, actor, input),
  uploadDocument: (actor: UploadActor, input: DocumentUploadInput) =>
    uploadProductDocument({ db: getDb(), storage: getStorage() }, actor, input),

  listMedia: (page?: number) => listMediaAssets(getDb(), { page }),
  deleteMedia: (input: { id: string; actorUserId: string; ipAddress?: string | null }) =>
    deleteMediaAsset(getDb(), getStorage(), input),
  findMedia: (id: string) => findMediaTarget(getDb(), id),

  listDocuments: (page?: number) => listDocuments(getDb(), { page }),
  listProductOptions: () => listProductOptions(getDb()),
  setDocumentPublished: (input: {
    id: string;
    isPublished: boolean;
    actorUserId: string;
    ipAddress?: string | null;
  }) => setDocumentPublished(getDb(), input),
  deleteDocument: (input: { id: string; actorUserId: string; ipAddress?: string | null }) =>
    deleteDocument(getDb(), getStorage(), input),
  findDownload: (id: string) => findDownloadTarget(getDb(), id),
  countDownload: (id: string) => incrementDownloadCount(getDb(), id),

  storage: () => getStorage(),
};
