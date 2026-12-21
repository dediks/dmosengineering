export interface StoredObject {
  readonly body: ReadableStream<Uint8Array>;
  readonly contentLength: number | null;
}

/**
 * Storage abstraction (BFF): R2 credentials and filesystem paths never leave the server.
 * Keys are validated (`media/<uuid>.webp` | `documents/<uuid>.<pdf|zip>`) by every implementation.
 */
export interface StorageProvider {
  readonly driver: 'local' | 'r2';
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<StoredObject | null>;
  delete(key: string): Promise<void>;
  /** Direct CDN URL for public media keys, or `null` when objects must be proxied. */
  publicUrl(key: string): string | null;
}
