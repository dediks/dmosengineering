export const SUPPORTED_LOCALES = ['en', 'id'] as const;
export const DEFAULT_LOCALE = 'en' as const;

export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export function isSupportedLocale(value: string | null | undefined): value is SupportedLocale {
  return value === 'en' || value === 'id';
}

export function normalizeLocale(value: string | null | undefined): SupportedLocale {
  return isSupportedLocale(value) ? value : DEFAULT_LOCALE;
}

/**
 * Selects the requested locale translation row alongside the canonical `'en'` fallback row.
 * Ensures graceful fallback to `'en'` whenever an `'id'` translation row or field is missing/empty (`FR-01`).
 */
export function pickTranslation<T extends { readonly locale: SupportedLocale }>(
  rows: readonly T[],
  locale: SupportedLocale,
): { readonly active: T | undefined; readonly fallbackEn: T | undefined } {
  const fallbackEn = rows.find((row) => row.locale === DEFAULT_LOCALE);
  if (locale === DEFAULT_LOCALE) {
    return { active: fallbackEn ?? rows[0], fallbackEn };
  }
  const requested = rows.find((row) => row.locale === locale);
  return {
    active: requested ?? fallbackEn ?? rows[0],
    fallbackEn,
  };
}

/** Returns the active-locale row, gracefully falling back to the canonical `'en'` row. */
export function pickLocalizedRow<T extends { readonly locale: SupportedLocale }>(
  rows: readonly T[],
  locale: SupportedLocale,
): T | undefined {
  const { active, fallbackEn } = pickTranslation(rows, locale);
  return active ?? fallbackEn;
}

/**
 * Resolves a localized string field with graceful fallback to English (`en`)
 * whenever the localized value is null, undefined, or whitespace-only.
 */
export function resolveLocalizedText(
  requested: string | null | undefined,
  fallbackEn: string | null | undefined,
): string {
  const primary = typeof requested === 'string' ? requested.trim() : '';
  if (primary.length > 0) {
    return primary;
  }
  const fallback = typeof fallbackEn === 'string' ? fallbackEn.trim() : '';
  return fallback;
}
