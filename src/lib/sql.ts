/**
 * Escapes SQL `LIKE` / `ILIKE` wildcard characters (`%`, `_`) and the escape character (`\`)
 * so user input is always matched literally. Always combine with parameterized Drizzle operators.
 */
export function escapeLike(raw: string): string {
  return raw.replace(/[%_\\]/g, '\\$&');
}

/** Builds a safe `%…%` contains-pattern for parameterized `ilike()` conditions. */
export function likeContains(raw: string): string {
  return `%${escapeLike(raw)}%`;
}
