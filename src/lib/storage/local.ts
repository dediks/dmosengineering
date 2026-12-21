import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { assertValidObjectKey } from './keys.ts';
import type { StorageProvider, StoredObject } from './types.ts';

/**
 * Offline development driver (`STORAGE_DRIVER=local`). Objects live under a private root
 * OUTSIDE `public/`; every resolved path must stay inside that root.
 */
export class LocalStorageProvider implements StorageProvider {
  readonly driver = 'local' as const;
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
    const publicDir = path.resolve('public');
    if (this.rootDir === publicDir || this.rootDir.startsWith(publicDir + path.sep)) {
      throw new Error('[storage] Local storage root must be outside public/.');
    }
  }

  private resolveKey(key: string): string {
    assertValidObjectKey(key);
    const resolved = path.resolve(this.rootDir, key);
    if (!resolved.startsWith(this.rootDir + path.sep)) {
      throw new Error('[storage] Resolved path escapes the storage root.');
    }
    return resolved;
  }

  async put(key: string, body: Buffer, _contentType: string): Promise<void> {
    const target = this.resolveKey(key);
    await fs.mkdir(path.dirname(target), { recursive: true });
    // `wx`: never overwrite an existing object (UUID collision or replay).
    await fs.writeFile(target, body, { flag: 'wx', mode: 0o640 });
  }

  async get(key: string): Promise<StoredObject | null> {
    const target = this.resolveKey(key);
    let size: number;
    try {
      const stat = await fs.stat(target);
      if (!stat.isFile()) return null;
      size = stat.size;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
    const body = Readable.toWeb(createReadStream(target)) as unknown as ReadableStream<Uint8Array>;
    return { body, contentLength: size };
  }

  async delete(key: string): Promise<void> {
    const target = this.resolveKey(key);
    await fs.rm(target, { force: true });
  }

  publicUrl(_key: string): string | null {
    return null;
  }
}
