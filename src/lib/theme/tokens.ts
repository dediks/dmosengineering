export interface ColorTokenSpec {
  readonly cssVar: string;
  readonly swatchBgClass: string;
  readonly name: string;
  readonly lightValue: string;
  readonly darkValue: string;
  readonly sampleTextLight: string;
  readonly sampleTextDark: string;
  readonly usage: string;
}

/**
 * Canonical DMOS Engineering Design Tokens — Unified Clean Monochrome + Action Blue (#0071E3).
 * Shared across the Public Showcase and Admin Console (Light + Dark modes) with crisp
 * semantic status surfaces for published/active, warning/maintenance, and destructive states.
 */
export const MONOCHROME_BLUE_TOKENS: readonly ColorTokenSpec[] = [
  {
    cssVar: '--brand-accent',
    swatchBgClass: 'bg-[var(--brand-accent)]',
    name: 'Action Blue Primary',
    lightValue: '#0071E3',
    darkValue: '#0071E3',
    sampleTextLight: '#FFFFFF',
    sampleTextDark: '#FFFFFF',
    usage: 'Primary CTA (.btn-primary), active controls, and keyboard focus indicators (WCAG AA 4.70:1 with #FFFFFF).',
  },
  {
    cssVar: '--brand-accent-hover',
    swatchBgClass: 'bg-[var(--brand-accent-hover)]',
    name: 'Action Blue Hover',
    lightValue: '#0066CC',
    darkValue: '#005EC4',
    sampleTextLight: '#FFFFFF',
    sampleTextDark: '#FFFFFF',
    usage: 'Hover & active press state for primary Action Blue buttons and links (5.56:1 AA+).',
  },
  {
    cssVar: '--brand-accent-soft',
    swatchBgClass: 'bg-[var(--brand-accent-soft)]',
    name: 'Action Blue Tint',
    lightValue: '#EEF5FF',
    darkValue: '#13233A',
    sampleTextLight: '#0055B3',
    sampleTextDark: '#6CB2FF',
    usage: 'Active sidebar items, selected command rows, soft callouts, and EN+ID badges.',
  },
  {
    cssVar: '--brand-ink',
    swatchBgClass: 'bg-[var(--brand-ink)]',
    name: 'Primary Monochrome Ink',
    lightValue: '#1D1D1F',
    darkValue: '#F5F5F7',
    sampleTextLight: '#FFFFFF',
    sampleTextDark: '#1D1D1F',
    usage: 'Primary headings, body copy, and high-contrast navigation labels (16.5:1 light / 18.1:1 dark).',
  },
  {
    cssVar: '--brand-paper',
    swatchBgClass: 'bg-[var(--brand-paper)]',
    name: 'Neutral Console Canvas',
    lightValue: '#F5F5F7',
    darkValue: '#1C1C22',
    sampleTextLight: '#1D1D1F',
    sampleTextDark: '#F5F5F7',
    usage: 'Workspace canvas, segmented controls, media frames, and subtle table header surfaces.',
  },
  {
    cssVar: '--background',
    swatchBgClass: 'bg-[var(--background)]',
    name: 'Clean Surface',
    lightValue: '#FFFFFF',
    darkValue: '#0B0B0D',
    sampleTextLight: '#1D1D1F',
    sampleTextDark: '#F5F5F7',
    usage: 'Primary page & input surface.',
  },
  {
    cssVar: '--card',
    swatchBgClass: 'bg-[var(--card)]',
    name: 'Elevated Card Surface',
    lightValue: '#FFFFFF',
    darkValue: '#141418',
    sampleTextLight: '#1D1D1F',
    sampleTextDark: '#F5F5F7',
    usage: 'Elevated cards, data tables, command palette, and confirmation modals.',
  },
  {
    cssVar: '--brand-black',
    swatchBgClass: 'bg-[var(--brand-black)]',
    name: 'Deep Spotlight Black',
    lightValue: '#000000',
    darkValue: '#000000',
    sampleTextLight: '#FFFFFF',
    sampleTextDark: '#FFFFFF',
    usage: 'High-contrast public hero blocks and dark hardware showcases.',
  },
  {
    cssVar: '--brand-jade',
    swatchBgClass: 'bg-[var(--brand-jade)]',
    name: 'Neutral Secondary Surface',
    lightValue: '#E8E8ED',
    darkValue: '#23232B',
    sampleTextLight: '#1D1D1F',
    sampleTextDark: '#F5F5F7',
    usage: 'Secondary buttons (.btn-secondary), subtle metadata chips, and keycaps.',
  },
  {
    cssVar: '--status-success-fg',
    swatchBgClass: 'bg-[var(--status-success-fg)]',
    name: 'Semantic Success',
    lightValue: '#166534',
    darkValue: '#6EE7B7',
    sampleTextLight: '#FFFFFF',
    sampleTextDark: '#0F291E',
    usage: 'Published records, active users, live site status, and saved confirmation banners.',
  },
  {
    cssVar: '--status-warning-fg',
    swatchBgClass: 'bg-[var(--status-warning-fg)]',
    name: 'Semantic Warning',
    lightValue: '#92400E',
    darkValue: '#FCD34D',
    sampleTextLight: '#FFFFFF',
    sampleTextDark: '#2A200B',
    usage: 'Maintenance Mode notices, unsaved editor changes, and non-destructive cautions.',
  },
  {
    cssVar: '--destructive',
    swatchBgClass: 'bg-[var(--destructive)]',
    name: 'Controlled Destructive',
    lightValue: '#D92D20',
    darkValue: '#F04438',
    sampleTextLight: '#FFFFFF',
    sampleTextDark: '#FFFFFF',
    usage: 'Validation errors, calm outline-destructive row triggers, and explicit Impact Modal confirmations.',
  },
] as const;

/** @deprecated Alias kept for backward compatibility; use `MONOCHROME_BLUE_TOKENS`. */
export const PASCAL_SOFT_GREEN_TOKENS = MONOCHROME_BLUE_TOKENS;

function parseHexChannel(hexChannel: string): number {
  const srgb = Number.parseInt(hexChannel, 16) / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

export function getRelativeLuminance(hexColor: string): number {
  const normalized = hexColor.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    throw new Error(`Expected 6-digit hex color, received: ${hexColor}`);
  }
  const r = parseHexChannel(normalized.slice(0, 2));
  const g = parseHexChannel(normalized.slice(2, 4));
  const b = parseHexChannel(normalized.slice(4, 6));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function calculateContrastRatio(foregroundHex: string, backgroundHex: string): number {
  const lumA = getRelativeLuminance(foregroundHex);
  const lumB = getRelativeLuminance(backgroundHex);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}
