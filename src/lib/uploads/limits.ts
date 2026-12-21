export interface UploadLimits {
  readonly maxImageBytes: number;
  readonly maxDocumentBytes: number;
}

const MB = 1024 * 1024;

function parseMegabytes(raw: string | undefined, fallbackMb: number): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  const mb = Number.isFinite(parsed) && parsed >= 1 ? Math.min(parsed, 100) : fallbackMb;
  return mb * MB;
}

/** PRD caps: 5 MB images, 25 MB documents (overridable via env, hard-capped at 100 MB). */
export function resolveUploadLimits(
  env: Readonly<Record<string, string | undefined>> = process.env,
): UploadLimits {
  return {
    maxImageBytes: parseMegabytes(env.MAX_IMAGE_UPLOAD_MB, 5),
    maxDocumentBytes: parseMegabytes(env.MAX_DOCUMENT_UPLOAD_MB, 25),
  };
}

/** Extra bytes allowed for multipart framing + text fields on top of the file cap. */
export const MULTIPART_OVERHEAD_BYTES = 256 * 1024;
