import { UploadError } from './errors.ts';

export type DetectedFileType = 'pdf' | 'png' | 'jpeg' | 'webp' | 'zip';

export const FILE_TYPE_INFO: Readonly<
  Record<DetectedFileType, { readonly mime: string; readonly extensions: readonly string[] }>
> = {
  pdf: { mime: 'application/pdf', extensions: ['pdf'] },
  png: { mime: 'image/png', extensions: ['png'] },
  jpeg: { mime: 'image/jpeg', extensions: ['jpg', 'jpeg'] },
  webp: { mime: 'image/webp', extensions: ['webp'] },
  zip: { mime: 'application/zip', extensions: ['zip'] },
};

/** Extensions rejected anywhere in a filename (also catches `shell.php.pdf`). */
export const BLOCKED_EXTENSIONS: ReadonlySet<string> = new Set([
  'svg', 'svgz', 'html', 'htm', 'xhtml', 'shtml', 'xml', 'xsl',
  'exe', 'dll', 'bat', 'cmd', 'com', 'msi', 'scr', 'lnk', 'hta', 'jar', 'war',
  'sh', 'bash', 'zsh', 'ps1', 'vbs', 'vbe', 'wsf',
  'php', 'phtml', 'phar', 'php3', 'php4', 'php5', 'php7',
  'js', 'mjs', 'cjs', 'jsp', 'asp', 'aspx', 'cgi', 'py', 'rb', 'pl',
]);

/** Detects the real file type from leading magic bytes (never trusts client MIME or extension). */
export function detectFileType(bytes: Uint8Array): DetectedFileType | null {
  const b = bytes;
  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) {
    return 'pdf'; // %PDF-
  }
  if (
    b.length >= 8 &&
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
    b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a
  ) {
    return 'png';
  }
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    return 'jpeg';
  }
  if (
    b.length >= 12 &&
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && // RIFF
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 // WEBP
  ) {
    return 'webp';
  }
  if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) {
    return 'zip'; // local file header of a non-empty archive
  }
  return null;
}

/** All dot-separated extension segments, lower-cased (`a.PHP.pdf` -> `['php','pdf']`). */
export function extractExtensions(filename: string): string[] {
  const base = filename.split(/[\\/]/).pop() ?? '';
  return base
    .toLowerCase()
    .split('.')
    .slice(1)
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);
}

/**
 * Ensures the declared filename is consistent with the detected binary type and free of blocked
 * extensions in any segment.
 */
export function assertFilenameMatchesType(filename: string, detected: DetectedFileType): void {
  const extensions = extractExtensions(filename);
  if (extensions.some((ext) => BLOCKED_EXTENSIONS.has(ext))) {
    throw new UploadError('UNSUPPORTED_TYPE', 'This file type is not allowed.');
  }
  const last = extensions[extensions.length - 1];
  if (!last || !FILE_TYPE_INFO[detected].extensions.includes(last)) {
    throw new UploadError('CONTENT_MISMATCH', 'File extension does not match the file content.');
  }
}
