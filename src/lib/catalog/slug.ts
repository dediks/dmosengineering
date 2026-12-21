export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** URL-safe slug: strips diacritics, lower-cases, collapses non-alphanumerics to single hyphens. */
export function slugify(input: string, maxLength = 160): string {
  return input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '');
}

export function isValidSlug(value: string): boolean {
  return value.length > 0 && value.length <= 180 && SLUG_RE.test(value);
}

const LOCALE_PREFIXES = ['', '/id'] as const;

export function categoryPath(categorySlug: string): string {
  return `/products/${categorySlug}`;
}

export function productPath(categorySlug: string, productSlug: string): string {
  return `/products/${categorySlug}/${productSlug}`;
}

/** Public URL variants (`EN` unprefixed, `ID` under `/id`) for one canonical path. */
export function localizedVariants(path: string): string[] {
  return LOCALE_PREFIXES.map((prefix) => `${prefix}${path}`);
}
