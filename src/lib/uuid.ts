/** Single source of truth for UUID v4 matching (storage keys, media endpoints, hero resolvers). */
export const UUID_V4_PATTERN = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';

export const UUID_V4_RE = new RegExp(`^${UUID_V4_PATTERN}$`, 'i');

export function isUuidV4(value: unknown): value is string {
  return typeof value === 'string' && UUID_V4_RE.test(value);
}
