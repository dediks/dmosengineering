/**
 * Extracts PostgreSQL SQLSTATE code from direct `pg` / `PGlite` errors or wrapped Drizzle causes.
 */
export function extractPgErrorCode(err: unknown): string | null {
  if (!err || typeof err !== 'object') return null;
  const rec = err as { code?: unknown; cause?: unknown };
  if (typeof rec.code === 'string') return rec.code;
  if (rec.cause && typeof rec.cause === 'object') {
    const causeCode = (rec.cause as { code?: unknown }).code;
    if (typeof causeCode === 'string') return causeCode;
  }
  return null;
}
