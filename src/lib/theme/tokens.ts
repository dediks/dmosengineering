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

export const PASCAL_SOFT_GREEN_TOKENS: readonly ColorTokenSpec[] = [
  {
    cssVar: '--brand-accent',
    swatchBgClass: 'bg-[var(--brand-accent)]',
    name: 'Soft Green Primary',
    lightValue: '#A3D9B1',
    darkValue: '#A3D9B1',
    sampleTextLight: '#332F29',
    sampleTextDark: '#332F29',
    usage: 'Primary CTA (.btn-primary), active badges, and key metric highlights (WCAG AAA 8.31:1 with #332F29).',
  },
  {
    cssVar: '--brand-accent-hover',
    swatchBgClass: 'bg-[var(--brand-accent-hover)]',
    name: 'Soft Green Hover',
    lightValue: '#8EC99D',
    darkValue: '#B5E3C1',
    sampleTextLight: '#332F29',
    sampleTextDark: '#332F29',
    usage: 'Hover & active state for primary Soft Green CTAs.',
  },
  {
    cssVar: '--brand-accent-soft',
    swatchBgClass: 'bg-[var(--brand-accent-soft)]',
    name: 'Soft Green Tint',
    lightValue: '#EAF5ED',
    darkValue: '#1E2D23',
    sampleTextLight: '#332F29',
    sampleTextDark: '#F4F4F4',
    usage: 'Soft callouts, positive status banners, and selected filter tags.',
  },
  {
    cssVar: '--brand-ink',
    swatchBgClass: 'bg-[var(--brand-ink)]',
    name: 'Warm Ink Foreground',
    lightValue: '#332F29',
    darkValue: '#F4F4F4',
    sampleTextLight: '#FFFFFF',
    sampleTextDark: '#332F29',
    usage: 'Primary warm charcoal typography & foreground text on Soft Green buttons.',
  },
  {
    cssVar: '--brand-paper',
    swatchBgClass: 'bg-[var(--brand-paper)]',
    name: 'Architectural Paper',
    lightValue: '#F4F4F4',
    darkValue: '#171614',
    sampleTextLight: '#332F29',
    sampleTextDark: '#F4F4F4',
    usage: 'Section backgrounds, product cards, form inputs, and soft container panels.',
  },
  {
    cssVar: '--background',
    swatchBgClass: 'bg-[var(--background)]',
    name: 'Clean Surface',
    lightValue: '#FFFFFF',
    darkValue: '#0D0D0C',
    sampleTextLight: '#332F29',
    sampleTextDark: '#F4F4F4',
    usage: 'Primary page canvas background.',
  },
  {
    cssVar: '--card',
    swatchBgClass: 'bg-[var(--card)]',
    name: 'Elevated Card Surface',
    lightValue: '#FFFFFF',
    darkValue: '#141311',
    sampleTextLight: '#332F29',
    sampleTextDark: '#F4F4F4',
    usage: 'Elevated cards, modals, and Mega-Menu panels.',
  },
  {
    cssVar: '--brand-black',
    swatchBgClass: 'bg-[var(--brand-black)]',
    name: 'Deep Spotlight Black',
    lightValue: '#000000',
    darkValue: '#000000',
    sampleTextLight: '#FFFFFF',
    sampleTextDark: '#FFFFFF',
    usage: 'High-contrast Hero blocks, flagship series spotlights, and enterprise footer.',
  },
  {
    cssVar: '--brand-jade',
    swatchBgClass: 'bg-[var(--brand-jade)]',
    name: 'Nordic Jade Secondary',
    lightValue: '#B8C0A9',
    darkValue: '#2A2F28',
    sampleTextLight: '#332F29',
    sampleTextDark: '#E7ECE0',
    usage: 'Secondary buttons (.btn-secondary), active Mega-Menu triggers, and menu footer.',
  },
  {
    cssVar: '--brand-sage',
    swatchBgClass: 'bg-[var(--brand-sage)]',
    name: 'Deep Sage',
    lightValue: '#70796B',
    darkValue: '#70796B',
    sampleTextLight: '#FFFFFF',
    sampleTextDark: '#FFFFFF',
    usage: 'Thematic engineering & OEM partnership surface blocks.',
  },
  {
    cssVar: '--brand-eucalyptus',
    swatchBgClass: 'bg-[var(--brand-eucalyptus)]',
    name: 'Deep Eucalyptus',
    lightValue: '#4A6353',
    darkValue: '#35493C',
    sampleTextLight: '#FFFFFF',
    sampleTextDark: '#F4F4F4',
    usage: 'Secondary thematic surface harmonizing with Soft Green (replaces Pascal ochre).',
  },
  {
    cssVar: '--destructive',
    swatchBgClass: 'bg-[var(--destructive)]',
    name: 'Controlled Destructive',
    lightValue: '#C93B2B',
    darkValue: '#E05243',
    sampleTextLight: '#FFFFFF',
    sampleTextDark: '#0D0D0C',
    usage: 'Validation errors and explicit Impact Confirmation Modal destructive actions.',
  },
] as const;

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
