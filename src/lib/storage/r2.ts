import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { assertValidObjectKey } from './keys.ts';
import type { StorageProvider, StoredObject } from './types.ts';

export interface R2Config {
  readonly accountId: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  readonly bucket: string;
  /** CDN origin for public media (e.g. `https://media.dmosengineering.com`). */
  readonly publicMediaUrl?: string;
  /** Injectable client (tests). */
  readonly client?: S3Client;
}

const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';

/** Cloudflare R2 via the S3-compatible API. Credentials stay server-side. */
export class R2StorageProvider implements StorageProvider {
  readonly driver = 'r2' as const;
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly publicBase: string | null;

  constructor(config: R2Config) {
    this.bucket = config.bucket;
    this.publicBase = config.publicMediaUrl ? config.publicMediaUrl.replace(/\/+$/, '') : null;
    this.client =
      config.client ??
      new S3Client({
        region: 'auto',
        endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
        credentials: {
          accessKeyId: config.accessKeyId,
          secretAccessKey: config.secretAccessKey,
        },
      });
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    assertValidObjectKey(key);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentLength: body.byteLength,
        ContentType: contentType,
        CacheControl: key.startsWith('media/') ? IMMUTABLE_CACHE : 'private, no-store',
      }),
    );
  }

  async get(key: string): Promise<StoredObject | null> {
    assertValidObjectKey(key);
    try {
      const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      if (!res.Body) return null;
      return {
        body: res.Body.transformToWebStream() as ReadableStream<Uint8Array>,
        contentLength: typeof res.ContentLength === 'number' ? res.ContentLength : null,
      };
    } catch (err) {
      const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
      if (e.name === 'NoSuchKey' || e.$metadata?.httpStatusCode === 404) return null;
      throw err;
    }
  }

  async delete(key: string): Promise<void> {
    assertValidObjectKey(key);
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  publicUrl(key: string): string | null {
    if (!this.publicBase || !key.startsWith('media/')) return null;
    assertValidObjectKey(key);
    return `${this.publicBase}/${key}`;
  }
}
