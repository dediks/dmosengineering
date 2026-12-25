import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { eq, sql } from 'drizzle-orm';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AppDatabase } from '../src/db/index.ts';
import * as schema from '../src/db/schema/index.ts';
import {
  deleteDocument,
  findDownloadTarget,
  incrementDownloadCount,
  listDocuments,
  setDocumentPublished,
} from '../src/lib/admin/documents.ts';
import { deleteMediaAsset, getMediaImpacts, listMediaAssets } from '../src/lib/admin/media.ts';
import {
  assertFilenameMatchesType,
  detectFileType,
  extractExtensions,
} from '../src/lib/uploads/file-types.ts';
import { buildAttachmentDisposition, toDisplayFilename } from '../src/lib/uploads/filename.ts';
import {
  IMAGE_LIMIT_INPUT_PIXELS,
  IMAGE_MAX_WIDTH,
  IMAGE_WEBP_QUALITY,
  optimizeImageToWebp,
} from '../src/lib/uploads/image.ts';
import { resolveUploadLimits } from '../src/lib/uploads/limits.ts';
import { UploadError } from '../src/lib/uploads/errors.ts';
import { uploadMediaAsset, uploadProductDocument } from '../src/lib/uploads/service.ts';
import { inspectZipArchive, isUnsafeZipEntryName } from '../src/lib/uploads/zip.ts';
import {
  buildStoredName,
  createStorageProvider,
  isUuidV4,
  isValidObjectKey,
  LocalStorageProvider,
  R2StorageProvider,
} from '../src/lib/storage/index.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const UUID_KEY = '0b1f6f0e-8a3c-4f5e-9d3a-1c2b3d4e5f60';

// ---------- fixtures ----------
function pdfBytes(extra = 'body'): Buffer {
  return Buffer.from(`%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n${extra}\n%%EOF\n`);
}

async function jpegBytes(width = 800, height = 600, exif = false): Promise<Buffer> {
  let img = sharp({ create: { width, height, channels: 3, background: '#336699' } }).jpeg();
  if (exif) img = img.withExif({ IFD0: { Copyright: 'Secret Corp GPS' } });
  return img.toBuffer();
}
async function pngBytes(): Promise<Buffer> {
  return sharp({ create: { width: 64, height: 48, channels: 4, background: '#A3D9B1' } }).png().toBuffer();
}

interface ZipEntrySpec {
  name: string;
  data?: Buffer;
  flags?: number;
  versionMadeBy?: number;
  externalAttrs?: number;
  uncompressedSize?: number;
}

function makeZip(entries: ZipEntrySpec[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const data = entry.data ?? Buffer.from('x');
    const crc = crc32Of(data);
    const uncompressed = entry.uncompressedSize ?? data.length;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(entry.flags ?? 0, 6);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(uncompressed, 22);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(entry.versionMadeBy ?? 20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(entry.flags ?? 0, 8);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(uncompressed, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(entry.externalAttrs ?? 0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);

    offset += 30 + name.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

function crc32Of(data: Buffer): number {
  // Bitwise CRC-32 (IEEE) - fixtures only.
  let c: number;
  let crc = 0xffffffff;
  for (const byte of data) {
    c = (crc ^ byte) & 0xff;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function expectUploadError(fn: () => unknown, code: string) {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(UploadError);
    expect((err as UploadError).code).toBe(code);
    return;
  }
  throw new Error(`Expected UploadError ${code}`);
}
async function expectUploadErrorAsync(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ name: 'UploadError', code });
}

// ---------- magic bytes & filenames ----------
describe('M2.2 — Magic-Bytes Detection & Filename Policy', () => {
  it('detects PDF/PNG/JPEG/WebP/ZIP from content and rejects everything else', async () => {
    expect(detectFileType(pdfBytes())).toBe('pdf');
    expect(detectFileType(await pngBytes())).toBe('png');
    expect(detectFileType(await jpegBytes(8, 8))).toBe('jpeg');
    expect(detectFileType(await sharp({ create: { width: 8, height: 8, channels: 3, background: '#fff' } }).webp().toBuffer())).toBe('webp');
    expect(detectFileType(makeZip([{ name: 'a.txt' }]))).toBe('zip');

    expect(detectFileType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(detectFileType(Buffer.from('<html><script>alert(1)</script>'))).toBeNull();
    expect(detectFileType(Buffer.from('MZ\x90\x00\x03'))).toBeNull(); // Windows executable
    expect(detectFileType(Buffer.from(['#!', '/bin/sh\necho fixture'].join('')))).toBeNull();
    expect(detectFileType(Buffer.from(['<?', 'php echo "fixture"; ?>'].join('')))).toBeNull();
    expect(detectFileType(Buffer.from('PK\x05\x06' + '\0'.repeat(18)))).toBeNull(); // empty zip
    expect(detectFileType(Buffer.alloc(0))).toBeNull();
    expect(detectFileType(Buffer.from('RIFF....WAVE'))).toBeNull();
  });

  it('rejects blocked extensions anywhere and extension/content mismatches', () => {
    expect(extractExtensions('a.PHP.pdf')).toEqual(['php', 'pdf']);
    expect(() => assertFilenameMatchesType('datasheet.pdf', 'pdf')).not.toThrow();
    expect(() => assertFilenameMatchesType('photo.JPG', 'jpeg')).not.toThrow();
    expect(() => assertFilenameMatchesType('photo.jpeg', 'jpeg')).not.toThrow();
    for (const name of ['shell.php.pdf', 'logo.svg.png', 'x.html.pdf', 'setup.exe.zip', 'a.sh.pdf', 'evil.js.png']) {
      expectUploadError(() => assertFilenameMatchesType(name, name.endsWith('zip') ? 'zip' : name.endsWith('png') ? 'png' : 'pdf'), 'UNSUPPORTED_TYPE');
    }
    expectUploadError(() => assertFilenameMatchesType('photo.png', 'jpeg'), 'CONTENT_MISMATCH');
    expectUploadError(() => assertFilenameMatchesType('noextension', 'pdf'), 'CONTENT_MISMATCH');
  });

  it('sanitizes display filenames and builds safe Content-Disposition headers', () => {
    expect(toDisplayFilename('../../etc/passwd.pdf', 'pdf')).toBe('passwd.pdf');
    expect(toDisplayFilename('C:\\Users\\x\\My "Spec".pdf', 'pdf')).toBe('My _Spec_.pdf');
    expect(toDisplayFilename('a\r\nSet-Cookie: x=1.pdf', 'pdf')).not.toMatch(/[\r\n]/);
    expect(toDisplayFilename('....', 'pdf')).toBe('file.pdf');
    expect(toDisplayFilename('', 'zip')).toBe('file.zip');
    expect(toDisplayFilename(`${'a'.repeat(400)}.pdf`, 'pdf').length).toBeLessThanOrEqual(150);
    expect(toDisplayFilename(`${'a'.repeat(400)}.pdf`, 'pdf').endsWith('.pdf')).toBe(true);

    const header = buildAttachmentDisposition('Ampli ficación "X".pdf');
    expect(header.startsWith('attachment; filename="')).toBe(true);
    expect(header).toContain("filename*=UTF-8''");
    expect(header).not.toMatch(/[\r\n]/);
    expect(header.split('filename="')[1]!.split('"')[0]).not.toMatch(/["\\]/);
  });

  it('resolves upload caps from env (5 MB images / 25 MB docs by default, hard max 100 MB)', () => {
    expect(resolveUploadLimits({})).toEqual({ maxImageBytes: 5 * 1048576, maxDocumentBytes: 25 * 1048576 });
    expect(resolveUploadLimits({ MAX_IMAGE_UPLOAD_MB: '2', MAX_DOCUMENT_UPLOAD_MB: '500' })).toEqual({
      maxImageBytes: 2 * 1048576,
      maxDocumentBytes: 100 * 1048576,
    });
    expect(resolveUploadLimits({ MAX_IMAGE_UPLOAD_MB: 'abc' }).maxImageBytes).toBe(5 * 1048576);
  });
});

// ---------- ZIP ----------
describe('M2.2 — ZIP Archive Inspection (Zip-Slip, symlinks, bombs)', () => {
  it('accepts a normal CAD archive', () => {
    const zip = makeZip([{ name: 'drawings/part-1.step' }, { name: 'README.txt' }, { name: 'dir/' , data: Buffer.alloc(0) }]);
    expect(inspectZipArchive(zip)).toMatchObject({ entryCount: 3 });
  });

  it('classifies unsafe entry names', () => {
    for (const bad of ['../evil.sh', 'a/../../evil', '/etc/passwd', '\\windows\\x', 'C:\\x.dll', 'a\\b', 'a\0b', '']) {
      expect(isUnsafeZipEntryName(bad)).toBe(true);
    }
    for (const ok of ['a.txt', 'dir/sub/file.step', 'dir/..hidden', 'v1..2/x']) {
      expect(isUnsafeZipEntryName(ok)).toBe(false);
    }
  });

  it.each([
    ['Zip-Slip ../', [{ name: '../../evil.sh' }]],
    ['absolute path', [{ name: '/etc/cron.d/x' }]],
    ['backslash traversal', [{ name: '..\\..\\evil.dll' }]],
    ['encrypted entry', [{ name: 'a.txt', flags: 1 }]],
    ['symlink entry', [{ name: 'link', versionMadeBy: (3 << 8) | 20, externalAttrs: (0xa1ff << 16) >>> 0 }]],
    ['zip64 entry marker', [{ name: 'big.bin', uncompressedSize: 0xffffffff }]],
    ['uncompressed size > 512 MB', [{ name: 'a.bin', uncompressedSize: 600 * 1024 * 1024 }]],
    ['compression bomb ratio', [{ name: 'a.bin', uncompressedSize: 300 * 1024 * 1024 }]],
  ] as const)('rejects %s', (_label, entries) => {
    expectUploadError(() => inspectZipArchive(makeZip([...entries] as ZipEntrySpec[])), 'INVALID_ARCHIVE');
  });

  it('rejects truncated, empty-directory, and oversized-entry-count archives', () => {
    const good = makeZip([{ name: 'a.txt' }]);
    expectUploadError(() => inspectZipArchive(good.subarray(0, good.length - 10)), 'INVALID_ARCHIVE');
    expectUploadError(() => inspectZipArchive(Buffer.from('PK\x03\x04garbage')), 'INVALID_ARCHIVE');
    const many = makeZip(Array.from({ length: 5001 }, (_, i) => ({ name: `f${i}.txt`, data: Buffer.from('z') })));
    expectUploadError(() => inspectZipArchive(many), 'INVALID_ARCHIVE');
  });
});

// ---------- image pipeline ----------
describe('M2.2 — sharp WebP Pipeline (VPS safeguards, EXIF strip)', () => {
  it('converts to WebP, caps width at 1920, strips EXIF and reports final dimensions', async () => {
    const source = await jpegBytes(3000, 2000, true);
    expect((await sharp(source).metadata()).exif).toBeDefined();

    const out = await optimizeImageToWebp(source);
    const meta = await sharp(out.data).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.exif).toBeUndefined();
    expect(meta.width).toBe(IMAGE_MAX_WIDTH);
    expect(out.width).toBe(1920);
    expect(out.height).toBe(1280);
    expect(out.sizeBytes).toBe(out.data.byteLength);
    expect(out.data.includes(Buffer.from('Secret Corp'))).toBe(false);
  });

  it('never upscales small images', async () => {
    const out = await optimizeImageToWebp(await pngBytes());
    expect([out.width, out.height]).toEqual([64, 48]);
  });

  it('rejects corrupted image data with a generic error', async () => {
    const broken = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('not really a jpeg')]);
    await expectUploadErrorAsync(optimizeImageToWebp(broken), 'INVALID_IMAGE');
  });

  it('enforces the mandatory VPS safeguards', async () => {
    expect(IMAGE_LIMIT_INPUT_PIXELS).toBe(64_000_000);
    expect(IMAGE_WEBP_QUALITY).toBe(82);
    expect(sharp.concurrency()).toBe(1);
    expect(sharp.cache().memory.max).toBe(0);
    const source = path.join(ROOT_DIR, 'src/lib/uploads/image.ts');
    {
      const code = await fs.readFile(source, 'utf8');
      expect(code).toContain('sharp.concurrency(1)');
      expect(code).toContain('sharp.cache(false)');
      expect(code).toContain('limitInputPixels');
      expect(code).not.toMatch(/\.(withMetadata|keepExif|keepMetadata)\(/);
    }
  });
});

// ---------- storage ----------
describe('M2.2 — Storage Adapters (UUID keys, path confinement, R2 / local)', () => {
  let tmp: string;
  beforeEach(async () => {
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'dmo-storage-'));
  });
  afterEach(async () => {
    await fs.rm(tmp, { recursive: true, force: true });
  });

  it('only accepts UUID v4 object keys', () => {
    expect(isUuidV4(UUID_KEY)).toBe(true);
    expect(isUuidV4('not-a-uuid')).toBe(false);
    expect(isValidObjectKey(`media/${UUID_KEY}.webp`)).toBe(true);
    expect(isValidObjectKey(`documents/${UUID_KEY}.pdf`)).toBe(true);
    expect(isValidObjectKey(`documents/${UUID_KEY}.zip`)).toBe(true);
    for (const bad of [
      `media/${UUID_KEY}.png`,
      `media/../${UUID_KEY}.webp`,
      `../media/${UUID_KEY}.webp`,
      'media/logo.webp',
      `documents/${UUID_KEY}.exe`,
      `/media/${UUID_KEY}.webp`,
      `media/${UUID_KEY}.webp/../../x`,
      `other/${UUID_KEY}.webp`,
    ]) {
      expect(isValidObjectKey(bad), bad).toBe(false);
    }
    expect(buildStoredName('pdf')).toMatch(/^[0-9a-f-]{36}\.pdf$/);
  });

  it('local driver round-trips, never overwrites, and confines paths', async () => {
    const storage = new LocalStorageProvider(tmp);
    const key = `documents/${UUID_KEY}.pdf`;
    await storage.put(key, pdfBytes(), 'application/pdf');
    expect(await fs.readFile(path.join(tmp, key))).toEqual(pdfBytes());

    const object = await storage.get(key);
    expect(object?.contentLength).toBe(pdfBytes().length);
    expect(Buffer.from(await new Response(object!.body).arrayBuffer())).toEqual(pdfBytes());

    await expect(storage.put(key, Buffer.from('x'), 'application/pdf')).rejects.toThrow();
    await expect(storage.put(`media/../../evil.webp`, Buffer.from('x'), 'image/webp')).rejects.toThrow(/Invalid object key/);
    await expect(storage.get('documents/../../../etc/passwd')).rejects.toThrow();
    expect(await storage.get(`media/${UUID_KEY}.webp`)).toBeNull();

    await storage.delete(key);
    expect(await storage.get(key)).toBeNull();
    expect(storage.publicUrl(`media/${UUID_KEY}.webp`)).toBeNull();
  });

  it('refuses a storage root inside public/', () => {
    expect(() => new LocalStorageProvider('./public/uploads')).toThrow(/outside public/);
    expect(() => new LocalStorageProvider('./public')).toThrow(/outside public/);
  });

  it('driver factory: local by default in dev, r2 required in production, credentials validated', () => {
    expect(createStorageProvider({ NODE_ENV: 'development', PRIVATE_STORAGE_ROOT: tmp }).driver).toBe('local');
    expect(() => createStorageProvider({ NODE_ENV: 'production', STORAGE_DRIVER: 'local' })).toThrow(/not permitted in production/);
    expect(() => createStorageProvider({ NODE_ENV: 'production' })).toThrow(/R2_ACCOUNT_ID/);
    expect(() => createStorageProvider({ STORAGE_DRIVER: 'ftp' })).toThrow(/must be "r2" or "local"/);

    const r2 = createStorageProvider({
      NODE_ENV: 'production',
      STORAGE_DRIVER: 'r2',
      R2_ACCOUNT_ID: 'acct',
      R2_ACCESS_KEY_ID: 'ak',
      R2_SECRET_ACCESS_KEY: 'sk',
      R2_BUCKET_NAME: 'bucket',
      R2_PUBLIC_MEDIA_URL: 'https://cdn.example.com/',
    });
    expect(r2.driver).toBe('r2');
    expect(r2.publicUrl(`media/${UUID_KEY}.webp`)).toBe(`https://cdn.example.com/media/${UUID_KEY}.webp`);
    expect(r2.publicUrl(`documents/${UUID_KEY}.pdf`)).toBeNull(); // documents are never public
  });

  it('R2 driver sends validated keys with content-type/cache headers and maps NoSuchKey to null', async () => {
    const sent: { name: string; input: Record<string, unknown> }[] = [];
    const fakeClient = {
      send: async (command: { constructor: { name: string }; input: Record<string, unknown> }) => {
        sent.push({ name: command.constructor.name, input: command.input });
        if (command.constructor.name === 'GetObjectCommand') {
          const err = new Error('missing') as Error & { name: string };
          err.name = 'NoSuchKey';
          throw err;
        }
        return {};
      },
    };
    const r2 = new R2StorageProvider({
      accountId: 'a', accessKeyId: 'k', secretAccessKey: 's', bucket: 'b',
      client: fakeClient as never,
    });

    await r2.put(`media/${UUID_KEY}.webp`, Buffer.from('img'), 'image/webp');
    await r2.put(`documents/${UUID_KEY}.pdf`, pdfBytes(), 'application/pdf');
    expect(sent[0]!.input).toMatchObject({ Bucket: 'b', Key: `media/${UUID_KEY}.webp`, ContentType: 'image/webp', CacheControl: 'public, max-age=31536000, immutable' });
    expect(sent[1]!.input).toMatchObject({ ContentType: 'application/pdf', CacheControl: 'private, no-store' });

    expect(await r2.get(`media/${UUID_KEY}.webp`)).toBeNull();
    await expect(r2.put('media/evil.webp', Buffer.from('x'), 'image/webp')).rejects.toThrow(/Invalid object key/);
    await r2.delete(`media/${UUID_KEY}.webp`);
    expect(sent.at(-1)!.name).toBe('DeleteObjectCommand');
  });
});

// ---------- services (PGlite + local storage) ----------
describe('M2.2 — Upload & Admin Services (PostgreSQL + local storage)', () => {
  let client: PGlite;
  let db: AppDatabase;
  let tmp: string;
  let storage: LocalStorageProvider;
  const actor = { userId: '10000000-0000-4000-8000-0000000000aa', ipAddress: '10.1.1.1' };
  const limits = { maxImageBytes: 5 * 1048576, maxDocumentBytes: 25 * 1048576 };

  beforeAll(async () => {
    client = new PGlite();
    const pg = drizzlePglite(client, { schema });
    await migratePglite(pg, { migrationsFolder: path.join(ROOT_DIR, 'drizzle') });
    db = pg as unknown as AppDatabase;
  }, 60_000);
  afterAll(async () => {
    await client.close();
  });

  beforeEach(async () => {
    await db.execute(sql`TRUNCATE TABLE audit_logs, product_document_translations, product_documents, product_media, products, product_categories, solutions, articles, media_assets, users CASCADE`);
    await db.insert(schema.users).values({
      id: actor.userId, email: 'editor@dmo.test', fullName: 'Ed', role: 'editor', passwordHash: 'x',
    });
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'dmo-storage-'));
    storage = new LocalStorageProvider(tmp);
  });
  afterEach(async () => {
    await fs.rm(tmp, { recursive: true, force: true });
  });

  const deps = () => ({ db, storage, limits });
  const storedFiles = async (dir: string) => fs.readdir(path.join(tmp, dir)).catch(() => [] as string[]);

  it('media: validates, converts to WebP, stores under a UUID key, sanitizes the name and audits', async () => {
    const result = await uploadMediaAsset(deps(), actor, {
      filename: '../../My Product "Hero".JPG',
      bytes: await jpegBytes(2400, 1200, true),
      altEn: ' Front panel ',
      altId: 'Panel depan',
    });

    expect(result).toMatchObject({ kind: 'media', mimeType: 'image/webp', width: 1920, height: 960 });
    expect(result.storedUuidName).toMatch(/^[0-9a-f-]{36}\.webp$/);
    expect(result.url).toBe(`/api/media/${result.id}`);

    const [row] = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, result.id));
    expect(row).toMatchObject({ originalFilename: 'My Product _Hero_.JPG', mimeType: 'image/webp', altEn: 'Front panel', altId: 'Panel depan' });
    expect(row!.storedUuidName).not.toContain('Hero');

    const files = await storedFiles('media');
    expect(files).toEqual([result.storedUuidName]);
    const stored = await fs.readFile(path.join(tmp, 'media', files[0]!));
    expect(detectFileType(stored)).toBe('webp');
    expect((await sharp(stored).metadata()).exif).toBeUndefined();

    const audit = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.action, 'media.upload'));
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ actorUserId: actor.userId, entityId: result.id });
  });

  it('media: rejects spoofed, oversized, empty and mismatched files without storing anything', async () => {
    const png = await pngBytes();
    await expectUploadErrorAsync(uploadMediaAsset(deps(), actor, { filename: 'x.png', bytes: Buffer.alloc(0) }), 'FILE_REQUIRED');
    await expectUploadErrorAsync(uploadMediaAsset(deps(), actor, { filename: 'logo.png', bytes: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>') }), 'UNSUPPORTED_TYPE');
    await expectUploadErrorAsync(uploadMediaAsset(deps(), actor, { filename: 'run.png', bytes: Buffer.from('MZ\x90\x00') }), 'UNSUPPORTED_TYPE');
    await expectUploadErrorAsync(uploadMediaAsset(deps(), actor, { filename: 'doc.pdf', bytes: pdfBytes() }), 'UNSUPPORTED_TYPE');
    await expectUploadErrorAsync(uploadMediaAsset(deps(), actor, { filename: 'photo.jpg', bytes: png }), 'CONTENT_MISMATCH');
    await expectUploadErrorAsync(uploadMediaAsset(deps(), actor, { filename: 'a.php.png', bytes: png }), 'UNSUPPORTED_TYPE');
    await expectUploadErrorAsync(
      uploadMediaAsset({ ...deps(), limits: { ...limits, maxImageBytes: 100 } }, actor, { filename: 'big.png', bytes: png }),
      'FILE_TOO_LARGE',
    );
    await expectUploadErrorAsync(uploadMediaAsset(deps(), actor, { filename: 'a.png', bytes: png, altEn: 'x'.repeat(256) }), 'INVALID_FIELD');

    expect(await storedFiles('media')).toEqual([]);
    expect(await db.select().from(schema.mediaAssets)).toHaveLength(0);
  });

  it('media: removes the stored object when the database insert fails (compensation)', async () => {
    const failingDb = new Proxy(db, {
      get(target, prop, receiver) {
        if (prop === 'insert') return () => { throw new Error('boom'); };
        return Reflect.get(target, prop, receiver);
      },
    }) as AppDatabase;

    await expect(uploadMediaAsset({ db: failingDb, storage, limits }, actor, { filename: 'a.png', bytes: await pngBytes() })).rejects.toThrow('boom');
    expect(await storedFiles('media')).toEqual([]);
  });

  it('document: stores a PDF datasheet with sha256, EN/ID titles and an audit trail', async () => {
    const bytes = pdfBytes('datasheet-v2');
    const result = await uploadProductDocument(deps(), actor, {
      filename: 'DMO-X2500 Datasheet.pdf',
      bytes,
      docCategory: 'datasheet',
      versionLabel: 'v2.1',
      titleEn: 'X2500 Datasheet',
      titleId: 'Lembar Data X2500',
    });

    expect(result.sha256).toBe(crypto.createHash('sha256').update(bytes).digest('hex'));
    expect(result).toMatchObject({ mimeType: 'application/pdf', sizeBytes: bytes.length, downloadUrl: `/api/downloads/${result.id}` });
    expect(result.storedUuidName).toMatch(/^[0-9a-f-]{36}\.pdf$/);
    expect(await storedFiles('documents')).toEqual([result.storedUuidName]);

    const [row] = await db.select().from(schema.productDocuments).where(eq(schema.productDocuments.id, result.id));
    expect(row).toMatchObject({ docCategory: 'datasheet', versionLabel: 'v2.1', isPublished: true, downloadCount: 0, sha256Hash: result.sha256 });
    const titles = await db.select().from(schema.productDocumentTranslations).where(eq(schema.productDocumentTranslations.documentId, result.id));
    expect(titles.map((t) => [t.locale, t.title]).sort()).toEqual([['en', 'X2500 Datasheet'], ['id', 'Lembar Data X2500']]);
    expect(await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.action, 'document.upload'))).toHaveLength(1);
  });

  it('document: category rules, ZIP safety, fields and product references are enforced', async () => {
    const goodZip = makeZip([{ name: 'cad/part.step' }]);
    const slipZip = makeZip([{ name: '../../evil.sh' }]);

    const cad = await uploadProductDocument(deps(), actor, { filename: 'pack.zip', bytes: goodZip, docCategory: 'cad_drawing' });
    expect(cad.mimeType).toBe('application/zip');
    expect(cad.storedUuidName.endsWith('.zip')).toBe(true);

    await expectUploadErrorAsync(uploadProductDocument(deps(), actor, { filename: 'pack.zip', bytes: goodZip, docCategory: 'datasheet' }), 'UNSUPPORTED_TYPE');
    await expectUploadErrorAsync(uploadProductDocument(deps(), actor, { filename: 'pack.zip', bytes: slipZip, docCategory: 'software' }), 'INVALID_ARCHIVE');
    await expectUploadErrorAsync(uploadProductDocument(deps(), actor, { filename: 'a.pdf', bytes: pdfBytes(), docCategory: 'invoice' }), 'INVALID_FIELD');
    await expectUploadErrorAsync(uploadProductDocument(deps(), actor, { filename: 'a.pdf', bytes: pdfBytes(), docCategory: 'datasheet', versionLabel: '1.0 <script>' }), 'INVALID_FIELD');
    await expectUploadErrorAsync(uploadProductDocument(deps(), actor, { filename: 'a.pdf', bytes: pdfBytes(), docCategory: 'datasheet', productId: 'nope' }), 'INVALID_FIELD');
    await expectUploadErrorAsync(uploadProductDocument(deps(), actor, { filename: 'a.pdf', bytes: pdfBytes(), docCategory: 'datasheet', productId: crypto.randomUUID() }), 'INVALID_FIELD');
    await expectUploadErrorAsync(uploadProductDocument(deps(), actor, { filename: 'a.pdf', bytes: await pngBytes(), docCategory: 'datasheet' }), 'UNSUPPORTED_TYPE');
    await expectUploadErrorAsync(uploadProductDocument(deps(), actor, { filename: 'a.exe', bytes: pdfBytes(), docCategory: 'datasheet' }), 'UNSUPPORTED_TYPE');
    await expectUploadErrorAsync(
      uploadProductDocument({ ...deps(), limits: { ...limits, maxDocumentBytes: 50 } }, actor, { filename: 'a.pdf', bytes: pdfBytes(), docCategory: 'datasheet' }),
      'FILE_TOO_LARGE',
    );

    expect(await storedFiles('documents')).toEqual([cad.storedUuidName]);
    expect(await db.select().from(schema.productDocuments)).toHaveLength(1);

    // Title falls back to the sanitized filename when omitted.
    const fallback = await uploadProductDocument(deps(), actor, { filename: 'Manual X.pdf', bytes: pdfBytes('m'), docCategory: 'user_manual' });
    const [t] = await db.select().from(schema.productDocumentTranslations).where(eq(schema.productDocumentTranslations.documentId, fallback.id));
    expect(t!.title).toBe('Manual X');
  });

  it('media admin: lists impacts, deletes row + object, clears hero references and audits', async () => {
    const up = await uploadMediaAsset(deps(), actor, { filename: 'hero.png', bytes: await pngBytes() });
    const unused = await uploadMediaAsset(deps(), actor, { filename: 'other.png', bytes: await pngBytes() });

    const [category] = await db.insert(schema.productCategories).values({ slug: 'amps', coverMediaId: up.id }).returning({ id: schema.productCategories.id });
    await db.insert(schema.products).values({ categoryId: category!.id, skuCode: 'X1', slug: 'x1', heroMediaId: up.id });

    const impacts = (await getMediaImpacts(db, [up.id, unused.id]));
    expect(impacts.get(up.id)!.map((i) => [i.relation, i.count])).toEqual([['Category covers', 1], ['Product hero images', 1]]);
    expect(impacts.get(unused.id)).toEqual([]);

    const list = await listMediaAssets(db);
    expect(list.total).toBe(2);
    expect(list.items.find((i) => i.id === up.id)!.impacts).toHaveLength(2);

    const result = await deleteMediaAsset(db, storage, { id: up.id, actorUserId: actor.userId });
    expect(result.impacts).toHaveLength(2);
    expect(await storedFiles('media')).toEqual([unused.storedUuidName]);
    const [prod] = await db.select().from(schema.products);
    expect(prod!.heroMediaId).toBeNull();
    const [cat] = await db.select().from(schema.productCategories);
    expect(cat!.coverMediaId).toBeNull();
    expect(await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.action, 'media.delete'))).toHaveLength(1);

    await expectUploadErrorAsync(deleteMediaAsset(db, storage, { id: up.id, actorUserId: actor.userId }), 'NOT_FOUND');
  });

  it('documents admin: list, publish toggle, atomic download counter, delete removes the object', async () => {
    const doc = await uploadProductDocument(deps(), actor, { filename: 'a.pdf', bytes: pdfBytes(), docCategory: 'certificate', titleEn: 'ISO 9001' });

    const target = await findDownloadTarget(db, doc.id);
    expect(target).toMatchObject({ id: doc.id, mimeType: 'application/pdf', isPublished: true });
    expect(await findDownloadTarget(db, crypto.randomUUID())).toBeNull();

    await Promise.all([incrementDownloadCount(db, doc.id), incrementDownloadCount(db, doc.id), incrementDownloadCount(db, doc.id)]);
    let list = await listDocuments(db);
    expect(list.items[0]).toMatchObject({ title: 'ISO 9001', downloadCount: 3, isPublished: true });
    expect(list.items[0]!.impacts.find((i) => i.relation === 'Recorded downloads')!.count).toBe(3);

    await setDocumentPublished(db, { id: doc.id, isPublished: false, actorUserId: actor.userId });
    list = await listDocuments(db);
    expect(list.items[0]!.isPublished).toBe(false);
    expect((await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.action, 'document.unpublish')))).toHaveLength(1);
    await expectUploadErrorAsync(setDocumentPublished(db, { id: crypto.randomUUID(), isPublished: true, actorUserId: actor.userId }), 'NOT_FOUND');

    await deleteDocument(db, storage, { id: doc.id, actorUserId: actor.userId });
    expect(await storedFiles('documents')).toEqual([]);
    expect(await db.select().from(schema.productDocuments)).toHaveLength(0);
    expect(await db.select().from(schema.productDocumentTranslations)).toHaveLength(0);
    await expectUploadErrorAsync(deleteDocument(db, storage, { id: doc.id, actorUserId: actor.userId }), 'NOT_FOUND');
  });
});
