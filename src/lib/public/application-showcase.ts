import type { SupportedLocale } from '../../i18n/config.ts';

export type ApplicationSlug = 'residential-audio' | 'commercial-audio' | 'live-performance';

/**
 * Canonical display order matching pascal-audio.com "By Application":
 * Residential -> Commercial -> Live Performance (Pro Audio).
 */
export const APPLICATION_ORDER: readonly ApplicationSlug[] = [
  'residential-audio',
  'commercial-audio',
  'live-performance',
];

export function sortApplicationsByOrder<T extends { readonly slug: string }>(
  items: readonly T[],
): T[] {
  return [...items].sort((a, b) => {
    const ai = APPLICATION_ORDER.indexOf(a.slug.trim().toLowerCase() as ApplicationSlug);
    const bi = APPLICATION_ORDER.indexOf(b.slug.trim().toLowerCase() as ApplicationSlug);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });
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

export interface ApplicationHeroHighlight {
  readonly badge: string;
  readonly sku: string;
  readonly title: string;
  readonly description: string;
  readonly image: string;
  readonly imageAlt: string;
  readonly href: string;
}

export interface ApplicationSpaceItem {
  readonly icon: ApplicationSpaceIcon;
  readonly title: string;
  readonly description: string;
}

export interface ApplicationHighlightedProduct {
  readonly slug: string;
  readonly skuCode: string;
  readonly name: string;
  readonly specLine: string;
  readonly image: string;
  readonly imageAlt: string;
  readonly href: string;
}

export interface ApplicationShowcaseConfig {
  readonly slug: ApplicationSlug;
  readonly catalogAppTag: 'residential' | 'commercial' | 'live';
  readonly heroTitle: string;
  readonly highlight: ApplicationHeroHighlight;
  readonly introHeading: string;
  readonly introLead: string;
  readonly spacesHeading: string;
  readonly spaces: readonly ApplicationSpaceItem[];
  readonly productsHeading: string;
  readonly viewAllLabel: string;
  readonly highlightedProducts: readonly ApplicationHighlightedProduct[];
}

export interface ApplicationFallbackMetadata {
  readonly slug: ApplicationSlug;
  readonly title: string;
  readonly subtitle: string;
  readonly challengeMarkdown: string;
  readonly approachMarkdown: string;
  readonly highlights: readonly string[];
  readonly seoTitle: string;
  readonly seoDescription: string;
}

const APPLICATION_SHOWCASES: Readonly<
  Record<ApplicationSlug, Readonly<Record<SupportedLocale, ApplicationShowcaseConfig>>>
> = {
  'residential-audio': {
    en: {
      slug: 'residential-audio',
      catalogAppTag: 'residential',
      heroTitle: 'Residential Audio',
      highlight: {
        badge: 'Highlight',
        sku: 'DMO-M800-SUB',
        title: 'Meet the DMO-M800-SUB',
        description: 'Silent fanless power built for sealed subwoofers and active home speakers.',
        image: '/images/about-engineering.webp',
        imageAlt: 'DMOS Engineering DMO-M800-SUB fanless Class-D amplifier module',
        href: '/products/m-compact-series/dmo-m800-sub',
      },
      introHeading: 'Audio Designed for Your Everyday',
      introLead:
        'Great sound transforms everyday living—seamless in every room, clear in the garden, and powerful in your home cinema, all powered by quiet, optimised amplifier solutions.',
      spacesHeading: 'Designed for Every Space',
      spaces: [
        {
          icon: 'home',
          title: 'Everyday Living',
          description:
            'Great sound elevates everyday life. When music flows seamlessly through your home, unseen yet present, routine moments become exceptional.',
        },
        {
          icon: 'cinema',
          title: 'Home Cinema',
          description:
            'Films are about emotion—experience every scene at its fullest. High dynamic headroom brings true cinema impact straight into your home.',
        },
        {
          icon: 'outdoor',
          title: 'Outdoor Living',
          description:
            'Whether relaxing in the garden or dining outdoors, great sound should follow effortlessly—with flexible Hi-Z power outdoors and Lo-Z indoors.',
        },
        {
          icon: 'speaker',
          title: 'Active Speakers',
          description:
            'Passionate about high-end listening? Compact fanless DMOS OEM modules unlock the full acoustic performance of active loudspeakers.',
        },
      ],
      productsHeading: 'Highlighted Products',
      viewAllLabel: 'View All',
      highlightedProducts: [
        {
          slug: 'dmo-m800-sub',
          skuCode: 'DMO-M800-SUB',
          name: 'DMO-M800-SUB',
          specLine: '1 ch. • 800W @ 4Ω • Fanless passive • < 0.5W standby',
          image: '/images/about-engineering.webp',
          imageAlt: 'DMO-M800-SUB fanless OEM subwoofer module',
          href: '/products/m-compact-series/dmo-m800-sub',
        },
        {
          slug: 'dmo-r4800-dante',
          skuCode: 'DMO-R4800-DANTE',
          name: 'DMO-R4800-DANTE',
          specLine: '4 ch. • Lo-Z & 70V/100V • 1U Rack • Dual Dante',
          image: '/images/hero-r4800-dark.webp',
          imageAlt: 'DMO-R4800-DANTE 1U multi-zone networked amplifier',
          href: '/products/rack-amplifiers/dmo-r4800-dante',
        },
        {
          slug: 'dmo-c88-dsp',
          skuCode: 'DMO-C88-DSP',
          name: 'DMO-C88-DSP',
          specLine: '8 × 8 Matrix • Up to 8 zones volume & source control',
          image: '/images/hero-controllers.webp',
          imageAlt: 'DMO-C88-DSP multi-zone matrix controller',
          href: '/products/controllers/dmo-c88-dsp',
        },
        {
          slug: 'zonecore-webui',
          skuCode: 'ZONECORE',
          name: 'ZoneCore WebUI',
          specLine: 'Browser setup • Room EQ & residential speaker presets',
          image: '/images/hero-software.webp',
          imageAlt: 'DMOS ZoneCore WebUI browser control software',
          href: '/products/software',
        },
      ],
    },
    id: {
      slug: 'residential-audio',
      catalogAppTag: 'residential',
      heroTitle: 'Audio Residensial',
      highlight: {
        badge: 'Sorotan',
        sku: 'DMO-M800-SUB',
        title: 'Kenali DMO-M800-SUB',
        description: 'Modul daya senyap tanpa kipas untuk subwoofer tertutup dan speaker aktif rumah.',
        image: '/images/about-engineering.webp',
        imageAlt: 'Modul amplifier Kelas-D tanpa kipas DMOS Engineering DMO-M800-SUB',
        href: '/products/m-compact-series/dmo-m800-sub',
      },
      introHeading: 'Audio Dirancang untuk Kenyamanan Setiap Ruang',
      introLead:
        'Suara yang jernih mengubah keseharian di rumah—mengalir mulus di setiap ruangan, hangat di area taman, dan bertenaga di ruang home cinema lewat solusi amplifikasi yang senyap.',
      spacesHeading: 'Dirancang untuk Setiap Ruang',
      spaces: [
        {
          icon: 'home',
          title: 'Hunian Sehari-Hari',
          description:
            'Suara berkualitas memperkaya keseharian. Saat musik mengalir mulus di seluruh rumah—tak terlihat namun selalu hadir—momen rutin terasa istimewa.',
        },
        {
          icon: 'cinema',
          title: 'Home Cinema',
          description:
            'Kekuatan film terletak pada emosi—rasakan setiap adegan secara utuh. Dinamika daya yang lebar menghadirkan sensasi bioskop langsung ke rumah Anda.',
        },
        {
          icon: 'outdoor',
          title: 'Ruang Luar & Taman',
          description:
            'Baik saat bersantai di taman maupun makan malam di teras, musik tetap mengalir hangat—dengan dukungan daya Hi-Z di luar dan Lo-Z di dalam ruang.',
        },
        {
          icon: 'speaker',
          title: 'Speaker Aktif Hi-End',
          description:
            'Mengutamakan detail audio kelas atas? Modul OEM DMOS yang ringkas dan tanpa kipas membuka performa terbaik pada speaker aktif.',
        },
      ],
      productsHeading: 'Produk Unggulan',
      viewAllLabel: 'Lihat Semua',
      highlightedProducts: [
        {
          slug: 'dmo-m800-sub',
          skuCode: 'DMO-M800-SUB',
          name: 'DMO-M800-SUB',
          specLine: '1 kanal • 800W @ 4Ω • Tanpa kipas • Siaga < 0,5W',
          image: '/images/about-engineering.webp',
          imageAlt: 'Modul OEM subwoofer tanpa kipas DMO-M800-SUB',
          href: '/products/m-compact-series/dmo-m800-sub',
        },
        {
          slug: 'dmo-r4800-dante',
          skuCode: 'DMO-R4800-DANTE',
          name: 'DMO-R4800-DANTE',
          specLine: '4 kanal • Lo-Z & 70V/100V • Rak 1U • Dante Ganda',
          image: '/images/hero-r4800-dark.webp',
          imageAlt: 'Amplifier rak jaringan multi-zona 1U DMO-R4800-DANTE',
          href: '/products/rack-amplifiers/dmo-r4800-dante',
        },
        {
          slug: 'dmo-c88-dsp',
          skuCode: 'DMO-C88-DSP',
          name: 'DMO-C88-DSP',
          specLine: 'Matriks 8 × 8 • Kontrol volume & sumber hingga 8 zona',
          image: '/images/hero-controllers.webp',
          imageAlt: 'Kontroler matriks multi-zona DMO-C88-DSP',
          href: '/products/controllers/dmo-c88-dsp',
        },
        {
          slug: 'zonecore-webui',
          skuCode: 'ZONECORE',
          name: 'ZoneCore WebUI',
          specLine: 'Pengaturan via browser • EQ ruang & preset speaker',
          image: '/images/hero-software.webp',
          imageAlt: 'Perangkat lunak kontrol browser DMOS ZoneCore WebUI',
          href: '/products/software',
        },
      ],
    },
  },

  'commercial-audio': {
    en: {
      slug: 'commercial-audio',
      catalogAppTag: 'commercial',
      heroTitle: 'Commercial Audio',
      highlight: {
        badge: 'Highlight',
        sku: 'DMO-R4800-DANTE',
        title: 'Introducing DMO-R4800-DANTE',
        description: 'Trusted by audio integrators for multi-zone reliability and versatility.',
        image: '/images/hero-r4800-dark.webp',
        imageAlt: 'DMOS Engineering DMO-R4800-DANTE 1U networked rack amplifier',
        href: '/products/rack-amplifiers/dmo-r4800-dante',
      },
      introHeading: 'Audio Built for Business',
      introLead:
        'We deliver amplification systems that drive productivity through clear communication, and boost profitability by enhancing the atmosphere of commercial spaces.',
      spacesHeading: 'Designed for Every Space',
      spaces: [
        {
          icon: 'hospitality',
          title: 'Hospitality',
          description:
            'Guests come to bars, cafés, hotels, and restaurants for a great time—and audio sets the mood. The right sound elevates the entire experience.',
        },
        {
          icon: 'leisure',
          title: 'Leisure & Wellness',
          description:
            'Sound shapes the experience. It drives motivation in fitness studios and fosters calm in wellness spaces, making every visit memorable.',
        },
        {
          icon: 'corporate',
          title: 'Corporate Spaces',
          description:
            'Clear audio drives productivity. From meetings to presentations and hybrid training, vocal clarity keeps teams aligned and collaboration effective.',
        },
        {
          icon: 'retail',
          title: 'Retail & Public Venues',
          description:
            'Sound shapes how visitors feel and browse. Balanced, dependable audio creates welcoming environments that keep shoppers engaged longer.',
        },
      ],
      productsHeading: 'Highlighted Products',
      viewAllLabel: 'View All',
      highlightedProducts: [
        {
          slug: 'dmo-r4800-dante',
          skuCode: 'DMO-R4800-DANTE',
          name: 'DMO-R4800-DANTE',
          specLine: '4 ch. • up to 1200W / ch • 70V/100V & Lo-Z • Dante',
          image: '/images/hero-r4800-dark.webp',
          imageAlt: 'DMO-R4800-DANTE 1U commercial Dante rack amplifier',
          href: '/products/rack-amplifiers/dmo-r4800-dante',
        },
        {
          slug: 'dmo-c88-dsp',
          skuCode: 'DMO-C88-DSP',
          name: 'DMO-C88-DSP',
          specLine: '8 × 8 Matrix • Up to 8 zones paging, ducking & wall control',
          image: '/images/hero-controllers.webp',
          imageAlt: 'DMO-C88-DSP commercial matrix DSP controller',
          href: '/products/controllers/dmo-c88-dsp',
        },
        {
          slug: 'dmo-x1200-pfc',
          skuCode: 'DMO-X1200-PFC',
          name: 'DMO-X1200-PFC',
          specLine: '2 ch. • 600W + 600W • Embedded DSP • Active PFC',
          image: '/images/hero-x2500-dark.webp',
          imageAlt: 'DMO-X1200-PFC compact commercial OEM amplifier module',
          href: '/products/x-pro-series/dmo-x1200-pfc',
        },
        {
          slug: 'zonecore-desktop',
          skuCode: 'ZONECORE',
          name: 'ZoneCore Desktop & API',
          specLine: 'Multi-rack commissioning • Scheduled presets & open API',
          image: '/images/hero-software.webp',
          imageAlt: 'DMOS ZoneCore Desktop commercial control software',
          href: '/products/software',
        },
      ],
    },
    id: {
      slug: 'commercial-audio',
      catalogAppTag: 'commercial',
      heroTitle: 'Audio Komersial',
      highlight: {
        badge: 'Sorotan',
        sku: 'DMO-R4800-DANTE',
        title: 'Kenali DMO-R4800-DANTE',
        description: 'Diandalkan integrator audio untuk keandalan dan fleksibilitas gedung multi-zona.',
        image: '/images/hero-r4800-dark.webp',
        imageAlt: 'Amplifier rak jaringan 1U DMOS Engineering DMO-R4800-DANTE',
        href: '/products/rack-amplifiers/dmo-r4800-dante',
      },
      introHeading: 'Audio Andal untuk Operasional Bisnis',
      introLead:
        'Kami menghadirkan sistem amplifikasi yang mendorong produktivitas lewat komunikasi jernih sekaligus memperkuat atmosfer di berbagai ruang komersial.',
      spacesHeading: 'Dirancang untuk Setiap Ruang',
      spaces: [
        {
          icon: 'hospitality',
          title: 'Perhotelan & F&B',
          description:
            'Tamu berkunjung ke bar, kafe, hotel, dan restoran untuk menikmati suasana—dan tata suara yang tepat mengangkat keseluruhan pengalaman mereka.',
        },
        {
          icon: 'leisure',
          title: 'Kebugaran & Wellness',
          description:
            'Suara membentuk pengalaman setiap kunjungan. Memacu motivasi di pusat kebugaran sekaligus menjaga ketenangan di ruang spa dan relaksasi.',
        },
        {
          icon: 'corporate',
          title: 'Ruang Korporat',
          description:
            'Audio yang jernih mendorong produktivitas. Dari ruang rapat hingga presentasi dan pelatihan hibrida, kejernihan vokal menjaga tim tetap selaras.',
        },
        {
          icon: 'retail',
          title: 'Ritel & Ruang Publik',
          description:
            'Suara memengaruhi kenyamanan pengunjung. Audio yang seimbang dan andal menciptakan suasana berkesan yang membuat pelanggan betah lebih lama.',
        },
      ],
      productsHeading: 'Produk Unggulan',
      viewAllLabel: 'Lihat Semua',
      highlightedProducts: [
        {
          slug: 'dmo-r4800-dante',
          skuCode: 'DMO-R4800-DANTE',
          name: 'DMO-R4800-DANTE',
          specLine: '4 kanal • hingga 1200W / kanal • 70V/100V & Lo-Z • Dante',
          image: '/images/hero-r4800-dark.webp',
          imageAlt: 'Amplifier rak Dante komersial 1U DMO-R4800-DANTE',
          href: '/products/rack-amplifiers/dmo-r4800-dante',
        },
        {
          slug: 'dmo-c88-dsp',
          skuCode: 'DMO-C88-DSP',
          name: 'DMO-C88-DSP',
          specLine: 'Matriks 8 × 8 • Paging, ducking & kontrol panel 8 zona',
          image: '/images/hero-controllers.webp',
          imageAlt: 'Kontroler matriks DSP komersial DMO-C88-DSP',
          href: '/products/controllers/dmo-c88-dsp',
        },
        {
          slug: 'dmo-x1200-pfc',
          skuCode: 'DMO-X1200-PFC',
          name: 'DMO-X1200-PFC',
          specLine: '2 kanal • 600W + 600W • DSP Internal • Active PFC',
          image: '/images/hero-x2500-dark.webp',
          imageAlt: 'Modul amplifier OEM komersial ringkas DMO-X1200-PFC',
          href: '/products/x-pro-series/dmo-x1200-pfc',
        },
        {
          slug: 'zonecore-desktop',
          skuCode: 'ZONECORE',
          name: 'ZoneCore Desktop & API',
          specLine: 'Manajemen multi-rak • Preset terjadwal & API terbuka',
          image: '/images/hero-software.webp',
          imageAlt: 'Perangkat lunak kontrol komersial DMOS ZoneCore Desktop',
          href: '/products/software',
        },
      ],
    },
  },

  'live-performance': {
    en: {
      slug: 'live-performance',
      catalogAppTag: 'live',
      heroTitle: 'Live Performance',
      highlight: {
        badge: 'Highlight',
        sku: 'DMO-X2500-DSP',
        title: 'Meet the DMO-X2500-DSP',
        description: 'The flagship amp module for pro audio speakers. Ultra reliable, ultra dynamic.',
        image: '/images/hero-x2500-color.webp',
        imageAlt: 'DMOS Engineering DMO-X2500-DSP dual-channel pro audio amplifier module',
        href: '/products/x-pro-series/dmo-x2500-dsp',
      },
      introHeading: 'Powering Unforgettable Experiences',
      introLead:
        'From arena concerts and intimate theatres to critical studios and portable gigs—ultra-reliable, high-dynamic amplification built for every performance.',
      spacesHeading: 'Designed for Every Space',
      spaces: [
        {
          icon: 'stage',
          title: 'Live Events',
          description:
            'Remember that concert where your favourite band played the song you love—the crowd captivated, emotions running high? That is the experience we power.',
        },
        {
          icon: 'venue',
          title: 'Venues',
          description:
            'Think of the moment when the stage lights dim, the first note rings out, and the entire theatre falls silent in anticipation.',
        },
        {
          icon: 'studio',
          title: 'Studios',
          description:
            'In the studio, you spend hours fine-tuning every detail to perfection. For that, you need an active speaker that tells the truth.',
        },
        {
          icon: 'portable',
          title: 'Portable PA',
          description:
            'Stepping onstage for a gig is about performing for an audience—not wrestling equipment. Compact, dependable power keeps the focus on the music.',
        },
      ],
      productsHeading: 'Highlighted Products',
      viewAllLabel: 'View All',
      highlightedProducts: [
        {
          slug: 'dmo-x2500-dsp',
          skuCode: 'DMO-X2500-DSP',
          name: 'DMO-X2500-DSP',
          specLine: '2 ch. • 1250W + 1250W • 2500W BTL • 96 kHz FIR DSP',
          image: '/images/hero-x2500-color.webp',
          imageAlt: 'DMO-X2500-DSP dual-channel OEM pro audio module',
          href: '/products/x-pro-series/dmo-x2500-dsp',
        },
        {
          slug: 'dmo-x1200-pfc',
          skuCode: 'DMO-X1200-PFC',
          name: 'DMO-X1200-PFC',
          specLine: '2 ch. • 600W + 600W • Active PFC • Compact OEM',
          image: '/images/hero-x2500-dark.webp',
          imageAlt: 'DMO-X1200-PFC compact two-way OEM amplifier module',
          href: '/products/x-pro-series/dmo-x1200-pfc',
        },
        {
          slug: 'dmo-r4800-dante',
          skuCode: 'DMO-R4800-DANTE',
          name: 'DMO-R4800-DANTE',
          specLine: '4 ch. • up to 1200W / ch • Embedded DSP • Dual Dante',
          image: '/images/hero-r4800-dark.webp',
          imageAlt: 'DMO-R4800-DANTE 1U networked touring and venue rack amplifier',
          href: '/products/rack-amplifiers/dmo-r4800-dante',
        },
        {
          slug: 'arraylink-suite',
          skuCode: 'ARRAYLINK',
          name: 'ArrayLink Suite',
          specLine: 'Live rig discovery • 96 kHz FIR voicing • White-label',
          image: '/images/hero-software.webp',
          imageAlt: 'DMOS ArrayLink live system control software',
          href: '/products/software',
        },
      ],
    },
    id: {
      slug: 'live-performance',
      catalogAppTag: 'live',
      heroTitle: 'Pertunjukan Langsung',
      highlight: {
        badge: 'Sorotan',
        sku: 'DMO-X2500-DSP',
        title: 'Kenali DMO-X2500-DSP',
        description: 'Modul amplifier andalan untuk speaker pro audio. Sangat tangguh, sangat dinamis.',
        image: '/images/hero-x2500-color.webp',
        imageAlt: 'Modul amplifier pro audio 2-kanal DMOS Engineering DMO-X2500-DSP',
        href: '/products/x-pro-series/dmo-x2500-dsp',
      },
      introHeading: 'Menghidupkan Setiap Panggung & Pertunjukan',
      introLead:
        'Mulai dari panggung konser dan gedung teater hingga ruang studio serta PA portabel—amplifikasi ultra-andal dan dinamis untuk setiap pertunjukan.',
      spacesHeading: 'Dirancang untuk Setiap Ruang',
      spaces: [
        {
          icon: 'stage',
          title: 'Konser & Tur Langsung',
          description:
            'Ingat momen konser ketika band favorit memainkan lagu yang Anda cintai—penonton terpukau dan suasana begitu hidup? Pengalaman itulah yang kami tenagai.',
        },
        {
          icon: 'venue',
          title: 'Teater & Gedung Pertunjukan',
          description:
            'Bayangkan detik ketika lampu panggung meredup, nada pertama mengalun jernih, dan seluruh auditorium hening menyimak penuh antisipasi.',
        },
        {
          icon: 'studio',
          title: 'Studio & Monitor Referensi',
          description:
            'Di ruang studio, Anda menghabiskan waktu berjam-jam menyempurnakan setiap detail. Untuk itu, dibutuhkan speaker aktif yang jujur apa adanya.',
        },
        {
          icon: 'portable',
          title: 'Sistem PA Portabel',
          description:
            'Tampil di atas panggung adalah tentang menyatu dengan penonton—bukan direpotkan peralatan. Daya yang ringkas dan andal menjaga fokus pada musik.',
        },
      ],
      productsHeading: 'Produk Unggulan',
      viewAllLabel: 'Lihat Semua',
      highlightedProducts: [
        {
          slug: 'dmo-x2500-dsp',
          skuCode: 'DMO-X2500-DSP',
          name: 'DMO-X2500-DSP',
          specLine: '2 kanal • 1250W + 1250W • 2500W BTL • DSP FIR 96 kHz',
          image: '/images/hero-x2500-color.webp',
          imageAlt: 'Modul pro audio OEM 2-kanal DMO-X2500-DSP',
          href: '/products/x-pro-series/dmo-x2500-dsp',
        },
        {
          slug: 'dmo-x1200-pfc',
          skuCode: 'DMO-X1200-PFC',
          name: 'DMO-X1200-PFC',
          specLine: '2 kanal • 600W + 600W • Active PFC • OEM Ringkas',
          image: '/images/hero-x2500-dark.webp',
          imageAlt: 'Modul amplifier OEM dua-arah ringkas DMO-X1200-PFC',
          href: '/products/x-pro-series/dmo-x1200-pfc',
        },
        {
          slug: 'dmo-r4800-dante',
          skuCode: 'DMO-R4800-DANTE',
          name: 'DMO-R4800-DANTE',
          specLine: '4 kanal • hingga 1200W / kanal • DSP Internal • Dante Ganda',
          image: '/images/hero-r4800-dark.webp',
          imageAlt: 'Amplifier rak jaringan 1U untuk tur dan gedung DMO-R4800-DANTE',
          href: '/products/rack-amplifiers/dmo-r4800-dante',
        },
        {
          slug: 'arraylink-suite',
          skuCode: 'ARRAYLINK',
          name: 'ArrayLink Suite',
          specLine: 'Kontrol sistem live • Voicing FIR 96 kHz • White-label',
          image: '/images/hero-software.webp',
          imageAlt: 'Perangkat lunak kontrol sistem panggung DMOS ArrayLink',
          href: '/products/software',
        },
      ],
    },
  },
};

const APPLICATION_FALLBACK_METADATA: Readonly<
  Record<ApplicationSlug, Readonly<Record<SupportedLocale, ApplicationFallbackMetadata>>>
> = {
  'residential-audio': {
    en: {
      slug: 'residential-audio',
      title: 'Residential Audio',
      subtitle:
        'Great sound transforms everyday living—seamless in every room, clear in the garden, and powerful in your home cinema.',
      challengeMarkdown:
        'Architectural subwoofers, active loudspeakers, and dedicated home theaters require zero mechanical fan noise inside tight wall cavities.',
      approachMarkdown:
        'High-efficiency passive-convection topologies and hybrid Hi-Z/Lo-Z platforms deliver clean sound and effortless zoning.',
      highlights: [
        'Fanless silent cooling (0 dBA mechanical noise)',
        '> 119 dBA dynamic range for cinema & hi-fi',
        'Indoor Lo-Z & outdoor 70V/100V multi-zone flexibility',
      ],
      seoTitle: 'Residential Audio | DMOS Engineering',
      seoDescription:
        'Audio designed for your everyday—quiet fanless OEM amplifier modules, multi-zone racks, and intuitive room control.',
    },
    id: {
      slug: 'residential-audio',
      title: 'Audio Residensial',
      subtitle:
        'Suara jernih mengubah keseharian di rumah—mengalir mulus di setiap ruang, hangat di taman, dan bertenaga di ruang home cinema.',
      challengeMarkdown:
        'Subwoofer arsitektural, speaker aktif, dan ruang home cinema mensyaratkan nol kebisingan kipas di dalam rongga dinding sempit.',
      approachMarkdown:
        'Topologi konveksi pasif efisiensi tinggi dan platform hibrida Hi-Z/Lo-Z menghadirkan kontrol suara bersih serta pengaturan zona mulus.',
      highlights: [
        'Pendinginan pasif tanpa kipas (0 dBA derau mekanis)',
        'Rentang dinamis > 119 dBA untuk home cinema & hi-fi',
        'Fleksibilitas multi-zona indoor Lo-Z & taman 70V/100V',
      ],
      seoTitle: 'Audio Residensial | DMOS Engineering',
      seoDescription:
        'Audio dirancang untuk kenyamanan setiap ruang—modul amplifier OEM tanpa kipas, rak multi-zona, dan kontrol ruangan intuitif.',
    },
  },
  'commercial-audio': {
    en: {
      slug: 'commercial-audio',
      title: 'Commercial Audio',
      subtitle:
        'Amplification systems that drive productivity through clear communication and enhance the atmosphere of commercial installations.',
      challengeMarkdown:
        'Commercial venues demand continuous thermal reliability, flexible Hi-Z/Lo-Z zoning, and remote supervision.',
      approachMarkdown:
        'Networked 1U rack platforms, active PFC modules, and DSP matrices deliver 24/7 uptime across hospitality, leisure, corporate, and retail.',
      highlights: [
        '70V/100V direct drive & Lo-Z mixed operation',
        'Dual redundant Dante/AES67 audio networking',
        'Asymmetric power sharing & scheduled energy standby',
      ],
      seoTitle: 'Commercial Audio | DMOS Engineering',
      seoDescription:
        'Audio built for business—networked 1U rack amplifiers, multi-zone DSP controllers, and commercial OEM power modules.',
    },
    id: {
      slug: 'commercial-audio',
      title: 'Audio Komersial',
      subtitle:
        'Sistem amplifikasi yang mendorong produktivitas lewat komunikasi jernih dan memperkuat atmosfer di setiap ruang bisnis.',
      challengeMarkdown:
        'Gedung komersial menuntut ketahanan termal kontinu, fleksibilitas zona Hi-Z/Lo-Z, serta pemantauan jarak jauh.',
      approachMarkdown:
        'Platform rak 1U berjaringan, modul PFC aktif, dan matriks DSP menjaga operasi 24/7 untuk perhotelan, wellness, korporat, dan ritel.',
      highlights: [
        'Penggerak langsung 70V/100V & operasi campuran Lo-Z',
        'Jaringan audio Dante/AES67 redundan ganda',
        'Pembagian daya asimetris & jadwal siaga hemat energi',
      ],
      seoTitle: 'Audio Komersial | DMOS Engineering',
      seoDescription:
        'Audio andal untuk bisnis—amplifier rak jaringan 1U, kontroler DSP multi-zona, dan modul OEM komersial.',
    },
  },
  'live-performance': {
    en: {
      slug: 'live-performance',
      title: 'Live Performance',
      subtitle:
        'Powering unforgettable experiences across concerts, theatres, studios, and portable PA with ultra-reliable, high-headroom amplification.',
      challengeMarkdown:
        'Live stages and venues demand unwavering dynamic headroom, generator-resilient mains, and sonic transparency.',
      approachMarkdown:
        'Universal active PFC, 96 kHz FIR DSP, and networked 1U platforms power touring rigs, theatres, studios, and portable PA.',
      highlights: [
        '85–265 VAC universal active PFC mains',
        '96 kHz / 32-bit FIR & IIR DSP protection',
        'Concert-grade voltage swing & unified OEM cutout',
      ],
      seoTitle: 'Live Performance & Pro Audio | DMOS Engineering',
      seoDescription:
        'Powering unforgettable experiences—pro audio OEM amplifier modules, 1U networked racks, and live system control software.',
    },
    id: {
      slug: 'live-performance',
      title: 'Pertunjukan Langsung',
      subtitle:
        'Menghidupkan pengalaman tak terlupakan di panggung konser, teater, studio, dan PA portabel dengan amplifikasi tangguh berdinamika tinggi.',
      challengeMarkdown:
        'Panggung pertunjukan menuntut headroom dinamis penuh, ketahanan tegangan lapangan, dan kejujuran transien.',
      approachMarkdown:
        'Active PFC universal, DSP FIR 96 kHz, dan rak 1U berjaringan menenagai sistem tur, teater, studio, dan PA portabel.',
      highlights: [
        'Catu daya jala universal 85–265 VAC active PFC',
        'Proteksi DSP FIR & IIR 96 kHz / 32-bit',
        'Headroom panggung penuh & ukuran dudukan OEM seragam',
      ],
      seoTitle: 'Pertunjukan Langsung & Pro Audio | DMOS Engineering',
      seoDescription:
        'Menghidupkan setiap panggung—modul amplifier OEM pro audio, rak jaringan 1U, dan perangkat lunak kontrol sistem live.',
    },
  },
};

export function getApplicationShowcase(
  slug: string,
  locale: SupportedLocale,
): ApplicationShowcaseConfig | null {
  const key = slug.trim().toLowerCase() as ApplicationSlug;
  const entry = APPLICATION_SHOWCASES[key];
  if (!entry) return null;
  return entry[locale];
}

export function getApplicationFallbackMetadata(
  slug: string,
  locale: SupportedLocale,
): ApplicationFallbackMetadata | null {
  const key = slug.trim().toLowerCase() as ApplicationSlug;
  const entry = APPLICATION_FALLBACK_METADATA[key];
  if (!entry) return null;
  return entry[locale];
}
