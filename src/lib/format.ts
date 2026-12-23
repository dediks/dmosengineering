import type { SupportedLocale } from '../i18n/config.ts';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Avoids double `vv2.4` prefix when `version_label` already starts with `v`/`V`. */
export function formatVersionLabel(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '—';
  return /^v\d/i.test(trimmed) ? trimmed : `v${trimmed}`;
}

/** Locale-aware UTC date formatter shared by all public pages (EN `en-GB`, ID `id-ID`). */
export function publicDateFormatter(
  locale: SupportedLocale,
  dateStyle: 'medium' | 'long' = 'medium',
): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(locale === 'id' ? 'id-ID' : 'en-GB', { dateStyle, timeZone: 'UTC' });
}

/** Admin console timestamp formatter (always `en-GB`, UTC). */
export function adminDateTimeFormatter(timeStyle: 'short' | 'medium' = 'short'): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle, timeZone: 'UTC' });
}
