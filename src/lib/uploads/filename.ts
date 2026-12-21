const MAX_NAME_LENGTH = 150;

/** Reduces a client-supplied filename to a safe display name (no path, controls, or shell chars). */
export function toDisplayFilename(original: string, fallbackExtension: string): string {
  const base = (original.split(/[\\/]/).pop() ?? '').normalize('NFC');
  let cleaned = base
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/["'`<>:*?|\\/;&$%]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .replace(/\.+$/, '');

  if (cleaned.length > MAX_NAME_LENGTH) {
    const dot = cleaned.lastIndexOf('.');
    const ext = dot > 0 && cleaned.length - dot <= 10 ? cleaned.slice(dot) : '';
    cleaned = `${cleaned.slice(0, MAX_NAME_LENGTH - ext.length)}${ext}`;
  }
  return cleaned.length > 0 ? cleaned : `file.${fallbackExtension}`;
}

function encodeRfc5987(value: string): string {
  return encodeURIComponent(value).replace(
    /['()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/** `Content-Disposition: attachment` with an ASCII fallback and RFC 5987 UTF-8 `filename*`. */
export function buildAttachmentDisposition(filename: string): string {
  const asciiFallback = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeRfc5987(filename)}`;
}
