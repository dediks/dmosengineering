import type { SupportedLocale } from '../../i18n/config.ts';

/**
 * Strict allow-list for hero/card image paths rendered into `<img src>`.
 * Permits only first-party static assets (`/images/*.webp|png|jpg`) or validated
 * UUID v4 media endpoints (`/api/media/<uuid>`). Rejects external origins,
 * schemes (`javascript:`, `data:`), and traversal sequences.
 */
const SAFE_MEDIA_PATH_RE =
  /^\/(images\/[a-zA-Z0-9._-]+\.(?:webp|png|jpe?g)|api\/media\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Legacy seed media IDs reused across multiple unrelated categories/solutions in early
 * seed runs. Any newly uploaded/assigned admin media UUID takes immediate precedence.
 */
const LEGACY_SHARED_SEED_MEDIA_IDS = new Set([
  '20000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000002',
  '20000000-0000-4000-8000-000000000003',
  '20000000-0000-4000-8000-000000000004',
  '20000000-0000-4000-8000-000000000005',
]);

export const CATEGORY_HERO_FALLBACKS: Readonly<Record<string, string>> = {
  'amplifier-modules': '/images/hero-x2500-color.webp',
  'x-pro-series': '/images/hero-x2500-dark.webp',
  'm-compact-series': '/images/about-engineering.webp',
  'rack-amplifiers': '/images/hero-r4800-dark.webp',
  controllers: '/images/hero-controllers.webp',
  software: '/images/hero-software.webp',
};

export const DEFAULT_CATALOG_HERO = '/images/hero-all-products.webp';

export const SOLUTION_HERO_FALLBACKS: Readonly<Record<string, string>> = {
  'residential-audio': '/images/solution-residential-audio.webp',
  'commercial-audio': '/images/solution-commercial-audio.webp',
  'live-performance': '/images/solution-live-performance.webp',
  'custom-solutions': '/images/hero-lab-dark.webp',
  'standard-oem': '/images/hero-all-products.webp',
  'how-we-partner': '/images/hero-global-reach.webp',
  pricing: '/images/hero-lab-daylight.webp',
};

export function resolveSafeMediaPath(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('..') || !SAFE_MEDIA_PATH_RE.test(trimmed)) {
    return null;
  }
  return trimmed;
}

/**
 * Resolves the distinct hero or card visual for a product category (`By Type`).
 * Custom admin-uploaded media assets override the curated studio visual automatically.
 */
export function resolveCategoryHeroImage(
  categorySlug: string | null | undefined,
  coverMediaId: string | null | undefined,
): string {
  const slug = (categorySlug ?? '').trim().toLowerCase();
  const id = (coverMediaId ?? '').trim().toLowerCase();
  const hasValidMediaId = Boolean(id && UUID_V4_RE.test(id));
  const curated = slug ? CATEGORY_HERO_FALLBACKS[slug] : undefined;

  if (hasValidMediaId && (!curated || !LEGACY_SHARED_SEED_MEDIA_IDS.has(id))) {
    return `/api/media/${id}`;
  }
  if (curated) return curated;
  if (hasValidMediaId) return `/api/media/${id}`;
  return DEFAULT_CATALOG_HERO;
}

/**
 * Resolves the distinct hero or editorial card visual for an application or partnership page.
 * Custom admin-uploaded media assets override the curated photography automatically.
 */
export function resolveSolutionHeroImage(
  slug: string | null | undefined,
  heroMediaId: string | null | undefined,
): string | null {
  const normalizedSlug = (slug ?? '').trim().toLowerCase();
  const id = (heroMediaId ?? '').trim().toLowerCase();
  const hasValidMediaId = Boolean(id && UUID_V4_RE.test(id));
  const curated = normalizedSlug ? SOLUTION_HERO_FALLBACKS[normalizedSlug] : undefined;

  if (hasValidMediaId && (!curated || !LEGACY_SHARED_SEED_MEDIA_IDS.has(id))) {
    return `/api/media/${id}`;
  }
  if (curated) return curated;
  if (hasValidMediaId) return `/api/media/${id}`;
  return null;
}

export type ApplicationSpaceIcon =
  | 'home'
  | 'cinema'
  | 'outdoor'
  | 'speaker'
  | 'hospitality'
  | 'leisure'
  | 'corporate'
  | 'retail'
  | 'stage'
  | 'venue'
  | 'studio'
  | 'portable';

export interface ApplicationSpaceItem {
  readonly code: string;
  readonly icon: ApplicationSpaceIcon;
  readonly title: string;
  readonly description: string;
  readonly specBadge: string;
}

export interface ApplicationShowcaseConfig {
  readonly catalogAppTag: 'residential' | 'commercial' | 'live';
  readonly spacesEyebrow: string;
  readonly spacesHeading: string;
  readonly spacesIntro: string;
  readonly spaces: readonly ApplicationSpaceItem[];
}

const APPLICATION_SHOWCASES: Readonly<
  Record<string, Readonly<Record<SupportedLocale, ApplicationShowcaseConfig>>>
> = {
  'residential-audio': {
    en: {
      catalogAppTag: 'residential',
      spacesEyebrow: 'Designed for Every Space',
      spacesHeading: 'Audio engineered for everyday architectural living',
      spacesIntro:
        'Seamless multi-room distribution, effortless home cinema headroom, and silent convection amplification tailored for residential environments.',
      spaces: [
        {
          code: '01',
          icon: 'home',
          title: 'Everyday Living',
          description:
            'Discreet multi-zone amplification delivering warm, balanced sound across living rooms, kitchens, and open-plan interiors.',
          specBadge: 'Multi-Zone · <0.5 W ErP Standby',
        },
        {
          code: '02',
          icon: 'cinema',
          title: 'Home Cinema',
          description:
            'High dynamic headroom and reference >119 dBA noise floor engineered to preserve subtle dialogue and full-impact cinema dynamics.',
          specBadge: '>119 dBA SNR · High Peak Swing',
        },
        {
          code: '03',
          icon: 'outdoor',
          title: 'Outdoor Living',
          description:
            'Mixed-mode output architecture driving 70V/100V landscape zones alongside Lo-Z architectural speakers from one compact rack.',
          specBadge: 'Hi-Z 70/100V & Lo-Z Mixed Drive',
        },
        {
          code: '04',
          icon: 'speaker',
          title: 'Active Speakers',
          description:
            'Fanless Class-D OEM modules built to fit sealed subwoofers and flagship architectural loudspeakers with zero mechanical noise.',
          specBadge: 'Fanless Convection · Compact OEM',
        },
      ],
    },
    id: {
      catalogAppTag: 'residential',
      spacesEyebrow: 'Dirancang untuk Setiap Ruang',
      spacesHeading: 'Audio presisi untuk kenyamanan ruang hunian modern',
      spacesIntro:
        'Distribusi multi-ruang yang mulus, dinamika home cinema bertenaga, dan amplifikasi konveksi senyap khusus untuk lingkungan residensial.',
      spaces: [
        {
          code: '01',
          icon: 'home',
          title: 'Hunian Sehari-Hari',
          description:
            'Amplifikasi multi-zona yang ringkas menghadirkan suara seimbang di ruang keluarga, ruang makan, dan interior berkonsep terbuka.',
          specBadge: 'Multi-Zona · Siaga ErP <0,5 W',
        },
        {
          code: '02',
          icon: 'cinema',
          title: 'Home Cinema',
          description:
            'Headroom dinamis tinggi dan rasio sinyal >119 dBA untuk menjaga kejelasan dialog sekaligus hentakan frekuensi rendah yang presisi.',
          specBadge: 'SNR >119 dBA · Dinamika Tinggi',
        },
        {
          code: '03',
          icon: 'outdoor',
          title: 'Ruang Luar & Taman',
          description:
            'Arsitektur keluaran campuran yang menggerakkan jalur taman 70V/100V sekaligus speaker Lo-Z dalam satu platform ringkas.',
          specBadge: 'Penggerak Campuran Hi-Z & Lo-Z',
        },
        {
          code: '04',
          icon: 'speaker',
          title: 'Speaker Aktif Hi-End',
          description:
            'Modul OEM Kelas-D tanpa kipas yang dirancang untuk subwoofer tertutup dan speaker arsitektural tanpa kebisingan mekanis.',
          specBadge: 'Konveksi Pasif · Modul OEM Ringkas',
        },
      ],
    },
  },
  'commercial-audio': {
    en: {
      catalogAppTag: 'commercial',
      spacesEyebrow: 'Designed for Every Space',
      spacesHeading: 'Audio infrastructure built for commercial uptime',
      spacesIntro:
        'Engineered for installers and integrators who require flexible Hi-Z/Lo-Z zoning, redundant Dante networking, and continuous 24/7 thermal reliability.',
      spaces: [
        {
          code: '01',
          icon: 'hospitality',
          title: 'Hospitality',
          description:
            'Shape welcoming atmospheres across bars, cafés, hotels, and dining halls with consistent coverage and effortless zone level control.',
          specBadge: 'Asymmetric Power Sharing · Multi-Zone',
        },
        {
          code: '02',
          icon: 'leisure',
          title: 'Leisure & Wellness',
          description:
            'Deliver high-energy output for fitness studios alongside calm, finely zoned acoustics for wellness retreats and spas.',
          specBadge: '96 kHz DSP Presets · 24/7 Thermal Margin',
        },
        {
          code: '03',
          icon: 'corporate',
          title: 'Corporate Spaces',
          description:
            'Guarantee intelligible speech across boardrooms, auditoriums, and hybrid training spaces over redundant Dante and AES67 networks.',
          specBadge: 'Dual Dante / AES67 · GPIO Fault Telemetry',
        },
        {
          code: '04',
          icon: 'retail',
          title: 'Retail & Public Venues',
          description:
            'Elevate customer engagement across multi-floor retail and transit spaces with transformerless 70V/100V direct drive and ErP standby.',
          specBadge: 'Direct-Drive 70/100V · 1U Rack Density',
        },
      ],
    },
    id: {
      catalogAppTag: 'commercial',
      spacesEyebrow: 'Dirancang untuk Setiap Ruang',
      spacesHeading: 'Infrastruktur audio andal untuk operasional bisnis 24/7',
      spacesIntro:
        'Dirancang bagi integrator sistem yang membutuhkan fleksibilitas zona Hi-Z/Lo-Z, jaringan Dante redundan, dan kestabilan termal kontinu.',
      spaces: [
        {
          code: '01',
          icon: 'hospitality',
          title: 'Perhotelan & F&B',
          description:
            'Bangun atmosfer hangat di restoran, kafe, lobi hotel, dan lounge dengan cakupan suara merata serta kontrol zona yang intuitif.',
          specBadge: 'Pembagian Daya Asimetris · Multi-Zona',
        },
        {
          code: '02',
          icon: 'leisure',
          title: 'Kebugaran & Wellness',
          description:
            'Menghadirkan keluaran bertenaga di pusat kebugaran sekaligus ketenangan akustik presisi di ruang spa dan relaksasi.',
          specBadge: 'Preset DSP 96 kHz · Stabilitas 24/7',
        },
        {
          code: '03',
          icon: 'corporate',
          title: 'Ruang Korporat',
          description:
            'Memastikan kejernihan vokal pada ruang rapat, auditorium, dan pusat pelatihan hibrida melalui jaringan Dante & AES67 redundan.',
          specBadge: 'Dante / AES67 Ganda · Telemetri GPIO',
        },
        {
          code: '04',
          icon: 'retail',
          title: 'Ritel & Ruang Publik',
          description:
            'Meningkatkan pengalaman pengunjung di area ritel dan gedung publik dengan penggerak langsung 70V/100V tanpa trafo berat.',
          specBadge: 'Jalur Langsung 70/100V · Densitas 1U',
        },
      ],
    },
  },
  'live-performance': {
    en: {
      catalogAppTag: 'live',
      spacesEyebrow: 'Designed for Every Space',
      spacesHeading: 'High-headroom amplification powering live pro audio',
      spacesIntro:
        'Universal active PFC mains regulation, deterministic FIR loudspeaker protection, and ultra-high power density built for global touring and performance venues.',
      spaces: [
        {
          code: '01',
          icon: 'stage',
          title: 'Live Events & Touring',
          description:
            'Sustained peak voltage swing and 85–265 VAC active PFC keep active line arrays consistent even on demanding generator mains.',
          specBadge: '85–265 VAC Active PFC · High Peak SPL',
        },
        {
          code: '02',
          icon: 'venue',
          title: 'Theatres & Fixed Venues',
          description:
            'Phase-linear 96 kHz FIR processing, silent fan curves, and dual-port Dante failover for performing arts halls and arenas.',
          specBadge: '96 kHz FIR DSP · Redundant Network',
        },
        {
          code: '03',
          icon: 'studio',
          title: 'Studios & Mastering',
          description:
            'Ultra-low <0.03% THD+N and transparent transient fidelity powering reference active monitors where every acoustic detail counts.',
          specBadge: '<0.03% THD+N · Reference Linearity',
        },
        {
          code: '04',
          icon: 'portable',
          title: 'Portable PA',
          description:
            'Shared mechanical cutouts and lightweight Class-D thermal stages let OEM brands scale compact point-source and stage monitor lines rapidly.',
          specBadge: 'Unified OEM Footprint · High Efficiency',
        },
      ],
    },
    id: {
      catalogAppTag: 'live',
      spacesEyebrow: 'Dirancang untuk Setiap Ruang',
      spacesHeading: 'Amplifikasi headroom tinggi untuk audio profesional & panggung',
      spacesIntro:
        'Regulasi jala PFC aktif universal, proteksi speaker FIR deterministik, dan densitas daya tinggi untuk tur konser serta gedung pertunjukan.',
      spaces: [
        {
          code: '01',
          icon: 'stage',
          title: 'Konser & Tur Langsung',
          description:
            'Ayunan tegangan puncak tinggi dan PFC aktif 85–265 VAC menjaga performa line-array tetap konsisten di berbagai suplai daya lapangan.',
          specBadge: 'PFC Aktif 85–265 VAC · SPL Maksimal',
        },
        {
          code: '02',
          icon: 'venue',
          title: 'Teater & Gedung Pertunjukan',
          description:
            'Pemrosesan FIR linear-fase 96 kHz, kontrol akustik presisi, dan failover jaringan Dante ganda untuk aula konser dan teater.',
          specBadge: 'DSP FIR 96 kHz · Jaringan Redundan',
        },
        {
          code: '03',
          icon: 'studio',
          title: 'Studio & Monitor Referensi',
          description:
            'Distorsi sangat rendah (<0,03% THD+N) dan respons transien jernih untuk monitor studio aktif yang menuntut akurasi mutlak.',
          specBadge: 'THD+N <0,03% · Linearitas Referensi',
        },
        {
          code: '04',
          icon: 'portable',
          title: 'Sistem PA Portabel',
          description:
            'Pola lubang dudukan seragam dan tahap daya Kelas-D ringan memudahkan pabrikan OEM menskalakan lini speaker portabel & monitor panggung.',
          specBadge: 'Dimensi OEM Terpadu · Efisiensi >92%',
        },
      ],
    },
  },
};

export function getApplicationShowcase(
  slug: string,
  locale: SupportedLocale,
): ApplicationShowcaseConfig | null {
  const entry = APPLICATION_SHOWCASES[slug.trim().toLowerCase()];
  if (!entry) return null;
  return entry[locale];
}

export interface SoftwareBenefitItem {
  readonly code: string;
  readonly title: string;
  readonly description: string;
}

export interface SoftwareSuiteCard {
  readonly badge: string;
  readonly applicationHref: string;
  readonly applicationLabel: string;
  readonly name: string;
  readonly tagline: string;
  readonly description: string;
  readonly capabilities: readonly string[];
  readonly ctaLabel: string;
}

export interface SoftwareShowcaseContent {
  readonly heroFallbackTitle: string;
  readonly heroFallbackSubtitle: string;
  readonly heroPrimaryCta: string;
  readonly heroSecondaryCta: string;
  readonly whyEyebrow: string;
  readonly whyHeading: string;
  readonly whyParagraphs: readonly string[];
  readonly whatEyebrow: string;
  readonly whatHeading: string;
  readonly whatSubtitle: string;
  readonly benefits: readonly SoftwareBenefitItem[];
  readonly suitesEyebrow: string;
  readonly suitesHeading: string;
  readonly suitesSubtitle: string;
  readonly suites: readonly SoftwareSuiteCard[];
  readonly downloadsEyebrow: string;
  readonly downloadsHeading: string;
  readonly downloadsSubtitle: string;
  readonly relatedProductsHeading: string;
}

export function getSoftwareShowcase(locale: SupportedLocale): SoftwareShowcaseContent {
  if (locale === 'id') {
    return {
      heroFallbackTitle: 'Perangkat Lunak Kontrol & Telemetri',
      heroFallbackSubtitle:
        'Suite konfigurasi white-label, penyetelan DSP 96 kHz, dan SDK telemetri yang dirancang bersamaan dengan perangkat keras DMOS untuk mempercepat peluncuran brand audio Anda.',
      heroPrimaryCta: 'Minta Demo & Paket SDK',
      heroSecondaryCta: 'Pusat Unduhan Software',
      whyEyebrow: 'Mengapa Perangkat Lunak Penting',
      whyHeading: 'Bagi integrator dan teknisi sistem, perangkat lunak adalah wajah produk Anda',
      whyParagraphs: [
        'Pelanggan menilai keseluruhan sistem—bukan hanya modul daya di dalam kabinet. Saat integrator melakukan komisioning ruangan atau teknisi panggung menyetel array, pengalaman perangkat lunak menentukan kecepatan instalasi dan persepsi kualitas brand Anda.',
        'Membangun dan memelihara antarmuka kontrol lintas platform membutuhkan tim developer serta riset UX bertahun-tahun. Ekosistem perangkat lunak DMOS menutup celah tersebut: siap pakai sejak hari pertama, selaras dengan DSP perangkat keras kami, dan dapat mengusung penuh identitas brand Anda.',
      ],
      whatEyebrow: 'Yang Anda Dapatkan',
      whatHeading: 'Fondasi perangkat lunak siap pakai untuk mitra OEM & ODM+',
      whatSubtitle:
        'Fokuskan tim rekayasa Anda pada akustik kabinet dan diferensiasi brand—sementara infrastruktur konfigurasi, preset, dan pembaruan firmware kami tangani.',
      benefits: [
        {
          code: '01',
          title: 'Peluncuran Lebih Cepat',
          description:
            'Perangkat lunak komisioning dan utilitas produksi tersedia bersamaan dengan sampel perangkat keras Anda.',
        },
        {
          code: '02',
          title: 'Tanpa Tim Software Tambahan',
          description:
            'Tidak perlu merekrut tim frontend, desktop, dan firmware terpisah di luar kompetensi inti akustik perusahaan Anda.',
        },
        {
          code: '03',
          title: 'Identitas Brand Anda di Layar',
          description:
            'Nama aplikasi, logo, palet warna, hingga perpustakaan preset speaker dikustomisasi penuh untuk brand Anda.',
        },
        {
          code: '04',
          title: 'Dirancang Menyatu dengan Hardware',
          description:
            'Arsitektur kontrol dibangun langsung oleh tim yang sama dengan perancang modul Class-D dan mesin DSP 96 kHz.',
        },
        {
          code: '05',
          title: 'Pembaruan & Pemeliharaan Berkelanjutan',
          description:
            'Pembaruan firmware terintegrasi dan protokol terbuka menjaga sistem tetap kompatibel sepanjang siklus hidup produk.',
        },
      ],
      suitesEyebrow: 'Perangkat Lunak Berdasarkan Aplikasi',
      suitesHeading: 'Ekosistem kontrol terpadu untuk instalasi & audio live',
      suitesSubtitle:
        'Setiap platform perangkat lunak dirancang mengikuti alur kerja nyata integrator residensial, komersial, hingga teknisi sistem tur.',
      suites: [
        {
          badge: 'Instalasi Residensial',
          applicationHref: '/solutions/residential-audio',
          applicationLabel: 'Solusi Residensial',
          name: 'DMOS ZoneCore WebUI',
          tagline: 'Komisioning multi-ruang langsung dari browser tanpa instalasi aplikasi.',
          description:
            'Memudahkan integrator mengonfigurasi zona hunian, preset speaker arsitektural, dan kurva EQ langsung dari tablet atau laptop dengan tampilan white-label brand Anda.',
          capabilities: [
            'Akses browser langsung (tanpa wajib unduh aplikasi)',
            'Wizard pengaturan multi-zona & kontrol sumber',
            'Pustaka preset speaker arsitektural & EQ ruang',
          ],
          ctaLabel: 'Diskusi Integrasi ZoneCore',
        },
        {
          badge: 'Instalasi Komersial',
          applicationHref: '/solutions/commercial-audio',
          applicationLabel: 'Solusi Komersial',
          name: 'DMOS ZoneCore Desktop & API',
          tagline: 'Penemuan perangkat massal, manajemen prioritas, dan telemetri 24/7.',
          description:
            'Mengelola jaringan amplifier rak 1U dan matriks DSP di hotel, korporat, atau area publik dalam satu dasbor dengan pembaruan firmware 1-klik serta API kontrol pihak ketiga.',
          capabilities: [
            'Pencampuran input, prioritas paging & ducking otomatis',
            'Pemantauan status termal, beban & gangguan GPIO real-time',
            'Protokol TCP/TLS terbuka untuk panel kontrol ruangan',
          ],
          ctaLabel: 'Pelajari Arsitektur Komersial',
        },
        {
          badge: 'Pertunjukan Langsung & Tur',
          applicationHref: '/solutions/live-performance',
          applicationLabel: 'Solusi Live & Tur',
          name: 'DMOS ArrayLink Control Suite',
          tagline: 'Kontrol kanvas visual untuk sistem amplifier berjaringan Dante & AES70.',
          description:
            'Menyatukan rak amplifier dan speaker aktif menjadi satu sistem terkoordinasi dengan penemuan perangkat otomatis, pengelompokan kanal, dan pustaka preset terkunci milik brand.',
          capabilities: [
            'Penemuan otomatis berbasis standar terbuka AES70 & Dante',
            'Matriks routing, grup gain, delay, dan filter FIR 96 kHz',
            'Pustaka tuning speaker terkunci untuk melindungi IP akustik Anda',
          ],
          ctaLabel: 'Minta Evaluasi ArrayLink',
        },
      ],
      downloadsEyebrow: 'Paket & Utilitas Tersedia',
      downloadsHeading: 'Unduhan Perangkat Lunak & Firmware',
      downloadsSubtitle:
        'Akses utilitas kontrol terbaru, paket firmware, dan catatan rilis teknis yang terverifikasi integritas SHA-256.',
      relatedProductsHeading: 'Paket Perangkat Lunak Terdaftar',
    };
  }

  return {
    heroFallbackTitle: 'Control & Telemetry Software',
    heroFallbackSubtitle:
      'Turnkey white-label commissioning suites, 96 kHz DSP authoring tools, and telemetry SDKs built alongside DMOS hardware so your audio brand ships a complete system from day one.',
    heroPrimaryCta: 'Request Software Demo & SDK',
    heroSecondaryCta: 'Software Download Center',
    whyEyebrow: 'Why It Matters',
    whyHeading: 'For integrators and system techs, the software is the product experience',
    whyParagraphs: [
      'Your customers judge the whole system—not just the amplifier electronics inside the enclosure. During commissioning, tuning, and daily operation, control software defines installation speed and shapes how professionals perceive your brand.',
      'Building reliable cross-platform control takes dedicated UX specialists, firmware teams, and years of maintenance. DMOS Engineering software closes that gap: production-ready from day one, co-designed alongside our hardware and DSP, and white-labeled around your brand.',
    ],
    whatEyebrow: 'What You Get',
    whatHeading: 'Complete OEM software infrastructure without rebuilding from scratch',
    whatSubtitle:
      'Keep your engineering focus on acoustics, enclosures, and brand differentiation while building on field-proven control and telemetry software.',
    benefits: [
      {
        code: '01',
        title: 'Faster Time to Market',
        description:
          'Commissioning tools, preset loaders, and production-line QC utilities are ready the moment your hardware samples arrive.',
      },
      {
        code: '02',
        title: 'No Software Team Required',
        description:
          'Avoid hiring separate UI, desktop, and network-protocol engineers outside your core acoustic engineering strengths.',
      },
      {
        code: '03',
        title: 'Your Brand on Screen',
        description:
          'Application names, logos, color themes, installers, and loudspeaker preset libraries carry your brand identity end to end.',
      },
      {
        code: '04',
        title: 'Hardware & DSP Built Together',
        description:
          'Control layers are engineered by the exact same team designing our Class-D stages and 96 kHz FIR/IIR DSP architecture.',
      },
      {
        code: '05',
        title: 'Maintained Over Product Lifecycle',
        description:
          'Integrated firmware updates, telemetry diagnostics, and open APIs keep your deployed fleet current long after launch.',
      },
    ],
    suitesEyebrow: 'Software by Application',
    suitesHeading: 'Purpose-built control suites across every installation tier',
    suitesSubtitle:
      'Tailored workflows matching how residential integrators, commercial AV engineers, and live touring technicians configure systems in the field.',
    suites: [
      {
        badge: 'Residential Installation',
        applicationHref: '/solutions/residential-audio',
        applicationLabel: 'Residential Solutions',
        name: 'DMOS ZoneCore WebUI',
        tagline: 'Zero-install browser commissioning for multi-room and architectural systems.',
        description:
          'Configure residential amplifiers directly from any phone, tablet, or laptop browser with guided multi-zone setup, speaker presets, and clean white-label brand styling.',
        capabilities: [
          'Browser-based WebUI with nothing for installers to download',
          'Step-by-step multi-zone wizard and source routing',
          'Tailored architectural speaker presets and room EQ curves',
        ],
        ctaLabel: 'Explore ZoneCore for OEM',
      },
      {
        badge: 'Commercial Installation',
        applicationHref: '/solutions/commercial-audio',
        applicationLabel: 'Commercial Solutions',
        name: 'DMOS ZoneCore Desktop & API',
        tagline: 'Fleet discovery, priority routing, and 24/7 health telemetry for venues.',
        description:
          'Manage large multi-rack installations across hospitality, corporate, and retail spaces from a unified desktop suite with one-click firmware updates and open control APIs.',
        capabilities: [
          'Input mixing, paging priority, ducking & scheduled presets',
          'Real-time thermal, load impedance & GPIO fault telemetry',
          'Open TCP/TLS control API for third-party room panels',
        ],
        ctaLabel: 'Discuss Commercial Integration',
      },
      {
        badge: 'Live Performance & Touring',
        applicationHref: '/solutions/live-performance',
        applicationLabel: 'Live Performance Solutions',
        name: 'DMOS ArrayLink Control Suite',
        tagline: 'Visual canvas system control built on open AES70 & native Dante standards.',
        description:
          'Turn racks of amplifiers and active loudspeakers into one cohesive networked rig with automatic device discovery, array grouping, and locked proprietary voicing libraries.',
        capabilities: [
          'Automatic device discovery over AES70 & redundant Dante',
          'Unified patching matrix, group gain, delay & 96 kHz FIR filters',
          'Encrypted, locked speaker tuning libraries protecting brand IP',
        ],
        ctaLabel: 'Request ArrayLink Evaluation',
      },
    ],
    downloadsEyebrow: 'Published Releases & Utilities',
    downloadsHeading: 'Software & Firmware Downloads',
    downloadsSubtitle:
      'Access verified control suites, firmware images, and integration utilities backed by SHA-256 checksums.',
    relatedProductsHeading: 'Registered Software Packages',
  };
}
