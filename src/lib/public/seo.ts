import type { SupportedLocale } from '../../i18n/config.ts';
import type { SeoDefaultsSetting } from '../operations/schemas.ts';
import { DEFAULT_SITE_SETTINGS } from '../operations/settings.ts';
import { resolveSafeMediaPath } from './page-heroes.ts';

export const DEFAULT_OG_IMAGE_PATH = '/images/hero-x2500-color.webp';
export const ORGANIZATION_LOGO_PATH = '/images/dmo-logo.webp';

/**
 * Resolves the canonical public origin (`PUBLIC_SITE_URL`) without a trailing slash.
 */
export function resolveSiteOrigin(
  envSource?: Readonly<Record<string, string | undefined>>,
): string {
  const fromArg = envSource?.PUBLIC_SITE_URL?.trim();
  const fromProc = typeof process !== 'undefined' ? process.env.PUBLIC_SITE_URL?.trim() : '';
  const fromMeta =
    typeof import.meta !== 'undefined' &&
    typeof import.meta.env === 'object' &&
    import.meta.env !== null
      ? String((import.meta.env as Record<string, unknown>).PUBLIC_SITE_URL ?? '').trim()
      : '';
  return (fromArg || fromProc || fromMeta || 'http://127.0.0.1:4321').replace(/\/+$/, '');
}

function sanitizeMetaText(raw: string, maxLength: number): string {
  return raw
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/**
 * Formats a page `<title>` using CMS `seo_defaults` templates (`%s | DMOS Engineering`)
 * while preserving full titles that already include the brand name or opt out via `rawTitle`.
 */
export function formatSeoTitle(
  title: string,
  locale: SupportedLocale,
  seoDefaults: SeoDefaultsSetting = DEFAULT_SITE_SETTINGS.seoDefaults,
  brandName: string = DEFAULT_SITE_SETTINGS.companyProfile.brandName,
  rawTitle = false,
): string {
  const cleaned = sanitizeMetaText(title, 160);
  if (!cleaned) {
    return sanitizeMetaText(brandName, 120) || 'DMOS Engineering';
  }
  if (rawTitle) {
    return cleaned;
  }

  const normalizedBrand = sanitizeMetaText(brandName, 120);
  if (normalizedBrand && cleaned.toLowerCase().includes(normalizedBrand.toLowerCase())) {
    return cleaned;
  }

  const template = sanitizeMetaText(
    locale === 'id' ? seoDefaults.titleTemplateId : seoDefaults.titleTemplateEn,
    120,
  );
  if (!template) {
    return normalizedBrand ? `${cleaned} | ${normalizedBrand}` : cleaned;
  }
  if (template.includes('%s')) {
    return sanitizeMetaText(template.replace('%s', cleaned), 160);
  }
  return sanitizeMetaText(`${cleaned} | ${template}`, 160);
}

/**
 * Resolves the page `<meta name="description">`, falling back to localized CMS `seo_defaults`.
 */
export function resolveSeoDescription(
  description: string | null | undefined,
  locale: SupportedLocale,
  seoDefaults: SeoDefaultsSetting = DEFAULT_SITE_SETTINGS.seoDefaults,
): string {
  const explicit = description ? sanitizeMetaText(description, 320) : '';
  if (explicit) return explicit;
  const fallback =
    locale === 'id' ? seoDefaults.defaultDescriptionId : seoDefaults.defaultDescriptionEn;
  const cleanedFallback = sanitizeMetaText(fallback, 320);
  if (cleanedFallback) return cleanedFallback;
  return locale === 'id'
    ? DEFAULT_SITE_SETTINGS.seoDefaults.defaultDescriptionId
    : DEFAULT_SITE_SETTINGS.seoDefaults.defaultDescriptionEn;
}

/**
 * Resolves a strictly allow-listed relative media path (`/images/*` or `/api/media/<uuid>`)
 * into an absolute Open Graph / Twitter Card image URL. Never permits external or script URLs.
 */
export function resolveAbsoluteOgImageUrl(
  siteOrigin: string,
  imagePathOrMediaId: string | null | undefined,
): string {
  const origin = siteOrigin.replace(/\/+$/, '');
  const trimmed = (imagePathOrMediaId ?? '').trim();
  const safePath = resolveSafeMediaPath(trimmed) ?? DEFAULT_OG_IMAGE_PATH;
  return `${origin}${safePath}`;
}
