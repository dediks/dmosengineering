import crypto from 'node:crypto';

const UUID_V4 = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';

export const UUID_V4_RE = new RegExp(`^${UUID_V4}$`, 'i');

/** Only `media/<uuid>.webp` and `documents/<uuid>.(pdf|zip)` object keys are ever valid. */
const OBJECT_KEY_RE = new RegExp(`^(?:media/${UUID_V4}\\.webp|documents/${UUID_V4}\\.(?:pdf|zip))$`);

export type ObjectKind = 'media' | 'documents';
export type ObjectExtension = 'webp' | 'pdf' | 'zip';

export function isUuidV4(value: unknown): value is string {
  return typeof value === 'string' && UUID_V4_RE.test(value);
}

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
