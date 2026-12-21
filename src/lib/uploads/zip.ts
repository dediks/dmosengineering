import { UploadError } from './errors.ts';

export const ZIP_MAX_ENTRIES = 5_000;
export const ZIP_MAX_UNCOMPRESSED_BYTES = 512 * 1024 * 1024;
export const ZIP_MAX_COMPRESSION_RATIO = 200;
const MAX_ENTRY_NAME_BYTES = 512;

const SIG_EOCD = 0x06054b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;

export interface ZipInspection {
  readonly entryCount: number;
  readonly totalUncompressedBytes: number;
}

function invalid(): never {
  throw new UploadError('INVALID_ARCHIVE', 'The ZIP archive is invalid or unsafe.');
}

/** `true` when an entry name could escape the extraction directory (Zip-Slip) or is ambiguous. */
export function isUnsafeZipEntryName(name: string): boolean {
  if (name.length === 0 || name.includes('\0')) return true;
  if (name.startsWith('/') || name.startsWith('\\')) return true;
  if (name.includes('\\')) return true; // backslash separators are ambiguous across platforms
  if (/^[a-zA-Z]:/.test(name)) return true; // drive letters
  return name.split('/').some((segment) => segment === '..');
}

/**
 * Structural validation of a ZIP archive WITHOUT extracting it: parses the central directory and
 * rejects Zip-Slip names, symlinks, encrypted entries, ZIP64, bombs, and inconsistent offsets.
 *
 * TODO(security): add antivirus / content-disarm-and-reconstruction scanning of archive contents.
 */
export function inspectZipArchive(buf: Buffer): ZipInspection {
  if (buf.length < 22) invalid();

  // Locate the End Of Central Directory record (search backwards over the max comment length).
  const searchStart = Math.max(0, buf.length - 22 - 0xffff);
  let eocd = -1;
  for (let i = buf.length - 22; i >= searchStart; i -= 1) {
    if (buf.readUInt32LE(i) === SIG_EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) invalid();

  const diskNumber = buf.readUInt16LE(eocd + 4);
  const cdDisk = buf.readUInt16LE(eocd + 6);
  const entriesOnDisk = buf.readUInt16LE(eocd + 8);
  const totalEntries = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);

  if (diskNumber !== 0 || cdDisk !== 0 || entriesOnDisk !== totalEntries) invalid();
  // ZIP64 markers: unsupported -> fail closed.
  if (totalEntries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) invalid();
  if (totalEntries === 0 || totalEntries > ZIP_MAX_ENTRIES) invalid();
  if (cdOffset + cdSize > eocd) invalid();

  let cursor = cdOffset;
  let totalUncompressed = 0;

  for (let entry = 0; entry < totalEntries; entry += 1) {
    if (cursor + 46 > cdOffset + cdSize || buf.readUInt32LE(cursor) !== SIG_CENTRAL) invalid();

    const versionMadeBy = buf.readUInt16LE(cursor + 4);
    const flags = buf.readUInt16LE(cursor + 8);
    const uncompressedSize = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const externalAttrs = buf.readUInt32LE(cursor + 38);
    const localOffset = buf.readUInt32LE(cursor + 42);

    if (nameLen === 0 || nameLen > MAX_ENTRY_NAME_BYTES) invalid();
    const nameEnd = cursor + 46 + nameLen;
    if (nameEnd + extraLen + commentLen > cdOffset + cdSize) invalid();

    if ((flags & 0x1) !== 0) invalid(); // encrypted entries cannot be inspected
    if (uncompressedSize === 0xffffffff || localOffset === 0xffffffff) invalid(); // ZIP64 entry

    const hostOs = versionMadeBy >> 8;
    const unixMode = (externalAttrs >>> 16) & 0xf000;
    if (hostOs === 3 && unixMode === 0xa000) invalid(); // symlink

    const name = buf.toString('utf8', cursor + 46, nameEnd);
    if (isUnsafeZipEntryName(name)) invalid();

    if (localOffset + 30 > cdOffset || buf.readUInt32LE(localOffset) !== SIG_LOCAL) invalid();

    totalUncompressed += uncompressedSize;
    if (totalUncompressed > ZIP_MAX_UNCOMPRESSED_BYTES) invalid();

    cursor = nameEnd + extraLen + commentLen;
  }

  if (totalUncompressed / Math.max(buf.length, 1) > ZIP_MAX_COMPRESSION_RATIO) invalid();

  return { entryCount: totalEntries, totalUncompressedBytes: totalUncompressed };
}
