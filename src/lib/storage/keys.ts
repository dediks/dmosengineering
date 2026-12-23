import crypto from 'node:crypto';
import { UUID_V4_PATTERN as UUID_V4, UUID_V4_RE, isUuidV4 } from '../uuid.ts';

export { UUID_V4_RE, isUuidV4 };

/** Only `media/<uuid>.webp` and `documents/<uuid>.(pdf|zip)` object keys are ever valid. */
const OBJECT_KEY_RE = new RegExp(`^(?:media/${UUID_V4}\\.webp|documents/${UUID_V4}\\.(?:pdf|zip))$`);

export type ObjectKind = 'media' | 'documents';
export type ObjectExtension = 'webp' | 'pdf' | 'zip';

/** Builds a random UUID v4 stored name (`<uuid>.<ext>`); user-supplied names never reach storage. */
export function buildStoredName(extension: ObjectExtension): string {
  return `${crypto.randomUUID()}.${extension}`;
}

export function objectKeyFor(kind: ObjectKind, storedName: string): string {
  return `${kind}/${storedName}`;
}

export function isValidObjectKey(key: unknown): key is string {
  return typeof key === 'string' && OBJECT_KEY_RE.test(key);
}

export function assertValidObjectKey(key: string): void {
  if (!isValidObjectKey(key)) {
    throw new Error('[storage] Invalid object key.');
  }
}
