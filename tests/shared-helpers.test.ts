import { describe, expect, it } from 'vitest';
import { pickLocalizedRow } from '../src/i18n/config.ts';
import { adminDateTimeFormatter, publicDateFormatter } from '../src/lib/format.ts';
import {
  LEGACY_SHARED_SEED_MEDIA_IDS,
  resolveCategoryHeroImage,
  resolveCmsMediaPath,
  resolveSafeMediaPath,
  resolveSolutionHeroImage,
} from '../src/lib/public/page-heroes.ts';
import { PUBLIC_COPY, formatApplicationTag } from '../src/lib/public/i18n.ts';
import { escapeLike, likeContains } from '../src/lib/sql.ts';
import { UUID_V4_RE, isUuidV4 } from '../src/lib/uuid.ts';
import { UUID_V4_RE as storageUuidRe, isUuidV4 as storageIsUuidV4 } from '../src/lib/storage/keys.ts';
import { slugify } from '../src/lib/catalog/slug.ts';

describe('Shared helpers (refactor regression)', () => {
  it('escapes SQL LIKE wildcards exactly once in a single shared helper', () => {
    expect(escapeLike('50%_off\\now')).toBe('50\\%\\_off\\\\now');
    expect(likeContains('x_2500')).toBe('%x\\_2500%');
    expect(likeContains('%%')).toBe('%\\%\\%%');
  });

  it('keeps one UUID v4 definition shared by storage keys and media resolvers', () => {
    const ok = '99999999-1111-4222-8333-444444444444';
    expect(isUuidV4(ok)).toBe(true);
    expect(isUuidV4('not-a-uuid')).toBe(false);
    expect(isUuidV4(123)).toBe(false);
    expect(storageUuidRe).toBe(UUID_V4_RE);
    expect(storageIsUuidV4).toBe(isUuidV4);
  });

  it('picks the localized translation row with English fallback', () => {
    const rows = [
      { locale: 'en' as const, name: 'Amp' },
      { locale: 'id' as const, name: 'Penguat' },
    ];
    expect(pickLocalizedRow(rows, 'id')?.name).toBe('Penguat');
    expect(pickLocalizedRow(rows, 'en')?.name).toBe('Amp');
    expect(pickLocalizedRow([rows[0]!], 'id')?.name).toBe('Amp');
    expect(pickLocalizedRow([], 'id')).toBeUndefined();
  });

  it('resolves CMS and curated hero media through one shared decision path', () => {
    const custom = '99999999-1111-4222-8333-444444444444';
    const legacy = [...LEGACY_SHARED_SEED_MEDIA_IDS][0]!;

    expect(resolveCmsMediaPath(custom)).toBe(`/api/media/${custom}`);
    expect(resolveCmsMediaPath(legacy)).toBeNull();
    expect(resolveCmsMediaPath('bad')).toBeNull();
    expect(resolveCmsMediaPath(null)).toBeNull();
    expect(resolveSafeMediaPath(`/api/media/${custom}`)).toBe(`/api/media/${custom}`);
    expect(resolveSafeMediaPath('/api/media/not-a-uuid')).toBeNull();

    // Admin upload beats curated art; legacy shared seed IDs defer to curated art when it exists.
    expect(resolveSolutionHeroImage('residential-audio', custom)).toBe(`/api/media/${custom}`);
    expect(resolveSolutionHeroImage('residential-audio', legacy)).toBe('/images/solution-residential-audio.webp');
    expect(resolveSolutionHeroImage('unknown-slug', legacy)).toBe(`/api/media/${legacy}`);
    expect(resolveSolutionHeroImage('unknown-slug', null)).toBeNull();
    expect(resolveCategoryHeroImage('controllers', legacy)).toBe('/images/hero-controllers.webp');
    expect(resolveCategoryHeroImage('unknown', null)).toBe('/images/hero-all-products.webp');
  });

  it('derives application labels and fallback cards from one source per locale', () => {
    for (const locale of ['en', 'id'] as const) {
      const copy = PUBLIC_COPY[locale];
      expect(copy.common.appLabels.residential).toBe(formatApplicationTag('residential', locale));
      expect(copy.common.appLabels.commercial).toBe(formatApplicationTag('commercial', locale));
      expect(copy.common.appLabels.live).toBe(formatApplicationTag('live', locale));
      expect(copy.fallbackApps.map((a) => a.slug)).toEqual([
        'residential-audio',
        'commercial-audio',
        'live-performance',
      ]);
      expect(copy.fallbackApps.every((a) => a.title.length > 0 && a.subtitle.length > 0)).toBe(true);
    }
  });

  it('formats dates through shared UTC formatters', () => {
    const date = new Date('2026-01-15T10:30:00Z');
    expect(publicDateFormatter('en', 'medium').format(date)).toBe('15 Jan 2026');
    expect(publicDateFormatter('id', 'long').format(date)).toContain('2026');
    expect(adminDateTimeFormatter('short').format(date)).toContain('15 Jan 2026');
  });

  it('exposes one slugify implementation (also used by the admin client script)', () => {
    expect(slugify('  Café X-2500 DSP!  ')).toBe('cafe-x-2500-dsp');
  });
});
