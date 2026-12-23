import type { SupportedLocale } from '../../i18n/config.ts';

export function localePath(locale: SupportedLocale, rawPath: string): string {
  const path = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  if (locale === 'en') return path;
  return path === '/' ? '/id' : `/id${path}`;
}

export function stripLocalePrefix(pathname: string): string {
  if (pathname === '/id' || pathname === '/id/') return '/';
  if (pathname.startsWith('/id/')) return pathname.slice(3);
  return pathname || '/';
}

/** Builds a safe `tel:` URI containing only an optional leading `+` and digits. */
export function formatTelHref(rawPhone: string | null | undefined): string | null {
  if (!rawPhone) return null;
  const trimmed = rawPhone.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D+/g, '');
  if (digits.length < 6 || digits.length > 20) return null;
  return `tel:${hasPlus ? '+' : ''}${digits}`;
}

/** Builds a safe `https://wa.me/<digits>` URI strictly from numeric digits. */
export function formatWhatsAppHref(rawPhone: string | null | undefined): string | null {
  if (!rawPhone) return null;
  const digits = rawPhone.replace(/\D+/g, '');
  if (digits.length < 8 || digits.length > 20) return null;
  return `https://wa.me/${digits}`;
}

const ARTICLE_TYPE_LABELS: Readonly<Record<SupportedLocale, Readonly<Record<string, string>>>> = {
  en: {
    engineering_insight: 'Engineering Insight',
    engineering_note: 'Engineering Note',
    whitepaper: 'Whitepaper',
    company_news: 'Company News',
    case_study: 'Case Study',
    application_note: 'Application Note',
  },
  id: {
    engineering_insight: 'Catatan Rekayasa',
    engineering_note: 'Catatan Teknis',
    whitepaper: 'Whitepaper Teknis',
    company_news: 'Berita Perusahaan',
    case_study: 'Studi Kasus',
    application_note: 'Catatan Aplikasi',
  },
};

export function formatArticleType(articleType: string, locale: SupportedLocale): string {
  const key = articleType.trim().toLowerCase();
  return ARTICLE_TYPE_LABELS[locale][key] ?? key.replaceAll('_', ' ');
}

const DOC_CATEGORY_LABELS: Readonly<Record<SupportedLocale, Readonly<Record<string, string>>>> = {
  en: {
    datasheet: 'Datasheet',
    user_manual: 'User Manual',
    certificate: 'Certificate',
    cad_drawing: 'CAD Drawing',
    software: 'Software',
  },
  id: {
    datasheet: 'Datasheet',
    user_manual: 'Panduan Pengguna',
    certificate: 'Sertifikat',
    cad_drawing: 'Gambar CAD',
    software: 'Perangkat Lunak',
  },
};

export function formatDocCategory(docCategory: string, locale: SupportedLocale): string {
  const key = docCategory.trim().toLowerCase();
  return DOC_CATEGORY_LABELS[locale][key] ?? key.replaceAll('_', ' ');
}

const APP_TAG_LABELS: Readonly<Record<SupportedLocale, Readonly<Record<string, string>>>> = {
  en: {
    residential: 'Residential Audio',
    commercial: 'Commercial Audio',
    live: 'Live Performance',
  },
  id: {
    residential: 'Audio Residensial',
    commercial: 'Audio Komersial',
    live: 'Pertunjukan Langsung',
  },
};

export function formatApplicationTag(tag: string, locale: SupportedLocale): string {
  const key = tag.trim().toLowerCase();
  return APP_TAG_LABELS[locale][key] ?? key.replaceAll('_', ' ');
}

export function formatSolutionKind(kind: 'application' | 'partnership_model', locale: SupportedLocale): string {
  if (kind === 'partnership_model') {
    return locale === 'id' ? 'Model Kemitraan' : 'Partnership Model';
  }
  return locale === 'id' ? 'Aplikasi Industri' : 'Industry Application';
}

export interface PublicUiStrings {
  readonly nav: {
    readonly partnering: string;
    readonly products: string;
    readonly insights: string;
    readonly about: string;
    readonly search: string;
    readonly getInTouch: string;
    readonly waysToWork: string;
    readonly customSolutions: string;
    readonly customSolutionsDesc: string;
    readonly oem: string;
    readonly oemDesc: string;
    readonly howItWorks: string;
    readonly howWePartner: string;
    readonly pricing: string;
    readonly promptText: string;
    readonly byType: string;
    readonly byApplication: string;
    readonly viewAllProducts: string;
    readonly datasheetCallout: string;
    readonly downloadsCenter: string;
    readonly allInsights: string;
    readonly qualityAndTesting: string;
    readonly warrantyAndRma: string;
  };
  readonly search: {
    readonly title: string;
    readonly placeholder: string;
    readonly hint: string;
    readonly loading: string;
    readonly empty: string;
    readonly minChars: string;
    readonly error: string;
    readonly groups: {
      readonly products: string;
      readonly documents: string;
      readonly solutions: string;
      readonly articles: string;
    };
  };
  readonly footer: {
    readonly tagline: string;
    readonly products: string;
    readonly partnering: string;
    readonly policies: string;
    readonly contact: string;
    readonly rights: string;
  };
  readonly common: {
    readonly requestQuote: string;
    readonly viewDetails: string;
    readonly jumpToDownloads: string;
    readonly readMore: string;
    readonly minRead: string;
    readonly fallbackNotice: string;
    readonly comparisonMatrix: string;
    readonly backToCatalog: string;
    readonly backToInsights: string;
    readonly download: string;
    readonly all: string;
    readonly filter: string;
    readonly reset: string;
    readonly noResults: string;
    readonly seriesWord: string;
    readonly categoryWord: string;
    readonly modelsWord: string;
    readonly appLabels: {
      readonly residential: string;
      readonly commercial: string;
      readonly live: string;
    };
  };
  readonly contact: {
    readonly directTitle: string;
    readonly directSubtitle: string;
    readonly hqLabel: string;
    readonly emailLabel: string;
    readonly supportEmailLabel: string;
    readonly responseLabel: string;
    readonly responseValue: string;
    readonly resourcesLabel: string;
  };
  readonly fallbackApps: readonly {
    readonly slug: string;
    readonly kind: 'application';
    readonly title: string;
    readonly subtitle: string;
    readonly heroMediaId: null;
  }[];
  readonly fallbackPolicies: readonly {
    readonly href: string;
    readonly title: string;
  }[];
}

export const PUBLIC_COPY: Readonly<Record<SupportedLocale, PublicUiStrings>> = {
  en: {
    nav: {
      partnering: 'Partnering',
      products: 'Products',
      insights: 'Insights',
      about: 'About',
      search: 'Search',
      getInTouch: 'Get in Touch',
      waysToWork: 'Ways to Work With Us',
      customSolutions: 'Custom Solutions',
      customSolutionsDesc: 'Co-developed amplifier & DSP platforms tailored to your enclosure.',
      oem: 'Standard OEM Modules',
      oemDesc: 'Field-proven Class-D power modules ready for fast integration.',
      howItWorks: 'How It Works',
      howWePartner: 'How We Partner',
      pricing: 'Pricing',
      promptText: 'Not sure which model fits your platform?',
      byType: 'By Product Type',
      byApplication: 'By Application',
      viewAllProducts: 'View All Products',
      datasheetCallout: 'Looking for a datasheet or CAD drawing? Specs live on every product page.',
      downloadsCenter: 'Technical Resource Center',
      allInsights: 'All Insights & News',
      qualityAndTesting: 'Quality & Testing',
      warrantyAndRma: 'OEM Warranty & RMA',
    },
    search: {
      title: 'Global Search',
      placeholder: 'Search SKU, products, datasheets, solutions, articles…',
      hint: 'Type at least 2 characters. Press Escape to close.',
      loading: 'Searching technical catalog',
      empty: 'No matching results found.',
      minChars: 'Enter at least 2 characters to search.',
      error: 'Search is temporarily unavailable.',
      groups: {
        products: 'Products & Modules',
        documents: 'Technical Documents',
        solutions: 'Solutions & Partnership',
        articles: 'Knowledge & Insights',
      },
    },
    footer: {
      tagline: 'Precision Class-D power electronics, DSP control platforms, and OEM engineering partnerships.',
      products: 'Products',
      partnering: 'Partnering',
      policies: 'Policies & Compliance',
      contact: 'Contact',
      rights: 'All rights reserved.',
    },
    common: {
      requestQuote: 'Request a Quote',
      viewDetails: 'View Details',
      jumpToDownloads: 'Jump to Downloads',
      readMore: 'Read article',
      minRead: 'min read',
      fallbackNotice: 'Some content is shown in English.',
      comparisonMatrix: 'Side-by-Side Series Comparison Matrix',
      backToCatalog: 'All Products',
      backToInsights: 'All Insights',
      download: 'Download',
      all: 'All',
      filter: 'Filter',
      reset: 'Reset',
      noResults: 'No items match your selection.',
      seriesWord: 'series',
      categoryWord: 'Category',
      modelsWord: 'models',
      appLabels: {
        residential: 'Residential Audio',
        commercial: 'Commercial Audio',
        live: 'Live Performance',
      },
    },
    contact: {
      directTitle: 'Direct Engineering Desk',
      directSubtitle: 'Talk directly with our application and OEM sales engineers.',
      hqLabel: 'Headquarters',
      emailLabel: 'Sales & OEM Email',
      supportEmailLabel: 'Technical Support Email',
      responseLabel: 'Typical Response',
      responseValue: '1–2 business days',
      resourcesLabel: 'Helpful Resources',
    },
    fallbackApps: [
      {
        slug: 'residential-audio',
        kind: 'application',
        title: 'Residential Audio',
        subtitle: 'Silent fanless OEM modules, indoor/outdoor 1U racks, and multi-zone DSP for modern living.',
        heroMediaId: null,
      },
      {
        slug: 'commercial-audio',
        kind: 'application',
        title: 'Commercial Audio',
        subtitle: '24/7 networked 1U Dante racks, DSP matrices, and Class-D OEM cores for business venues.',
        heroMediaId: null,
      },
      {
        slug: 'live-performance',
        kind: 'application',
        title: 'Live Performance',
        subtitle: 'High-headroom Class-D OEM modules and 1U networked racks for touring, venues, studios, and PA.',
        heroMediaId: null,
      },
    ],
    fallbackPolicies: [
      { href: '/policies/oem-warranty-policy', title: 'OEM Warranty Policy' },
      { href: '/policies/rma-claim-procedure', title: 'RMA Claim Procedure' },
      { href: '/policies/iso-quality-compliance', title: 'ISO Quality Compliance' },
      { href: '/policies/privacy-policy', title: 'Privacy Policy' },
    ],
  },
  id: {
    nav: {
      partnering: 'Kemitraan',
      products: 'Produk',
      insights: 'Riset & Artikel',
      about: 'Tentang Kami',
      search: 'Cari',
      getInTouch: 'Hubungi Kami',
      waysToWork: 'Model Kerja Sama',
      customSolutions: 'Solusi Kustom',
      customSolutionsDesc: 'Platform amplifier & DSP hasil pengembangan bersama sesuai kebutuhan produk Anda.',
      oem: 'Modul OEM Standar',
      oemDesc: 'Modul daya Class-D teruji yang siap diintegrasikan cepat ke lini produksi.',
      howItWorks: 'Alur Kemitraan',
      howWePartner: 'Cara Kami Bermitra',
      pricing: 'Struktur Harga',
      promptText: 'Belum yakin model mana yang paling sesuai?',
      byType: 'Berdasarkan Jenis Produk',
      byApplication: 'Berdasarkan Aplikasi',
      viewAllProducts: 'Lihat Semua Produk',
      datasheetCallout: 'Mencari datasheet atau gambar CAD? Spesifikasi lengkap tersedia di setiap halaman produk.',
      downloadsCenter: 'Pusat Dokumen Teknis',
      allInsights: 'Semua Artikel & Berita',
      qualityAndTesting: 'Kualitas & Pengujian',
      warrantyAndRma: 'Garansi OEM & RMA',
    },
    search: {
      title: 'Pencarian Global',
      placeholder: 'Cari SKU, produk, datasheet, solusi, artikel…',
      hint: 'Ketik minimal 2 karakter. Tekan Escape untuk menutup.',
      loading: 'Mencari katalog teknis',
      empty: 'Tidak ada hasil yang cocok.',
      minChars: 'Masukkan minimal 2 karakter untuk mencari.',
      error: 'Pencarian sementara tidak tersedia.',
      groups: {
        products: 'Produk & Modul',
        documents: 'Dokumen Teknis',
        solutions: 'Solusi & Kemitraan',
        articles: 'Pengetahuan & Riset',
      },
    },
    footer: {
      tagline: 'Elektronika daya Class-D presisi, platform kontrol DSP, dan kemitraan rekayasa OEM.',
      products: 'Produk',
      partnering: 'Kemitraan',
      policies: 'Kebijakan & Kepatuhan',
      contact: 'Kontak',
      rights: 'Hak cipta dilindungi.',
    },
    common: {
      requestQuote: 'Minta Penawaran',
      viewDetails: 'Lihat Detail',
      jumpToDownloads: 'Ke Unduhan',
      readMore: 'Baca artikel',
      minRead: 'mnt baca',
      fallbackNotice: 'Sebagian konten ditampilkan dalam Bahasa Inggris.',
      comparisonMatrix: 'Matriks Perbandingan Seri',
      backToCatalog: 'Semua Produk',
      backToInsights: 'Semua Artikel',
      download: 'Unduh',
      all: 'Semua',
      filter: 'Filter',
      reset: 'Atur Ulang',
      noResults: 'Tidak ada item yang sesuai dengan pilihan Anda.',
      seriesWord: 'seri',
      categoryWord: 'Kategori',
      modelsWord: 'model',
      appLabels: {
        residential: 'Audio Residensial',
        commercial: 'Audio Komersial',
        live: 'Pertunjukan Langsung',
      },
    },
    contact: {
      directTitle: 'Meja Rekayasa Langsung',
      directSubtitle: 'Diskusi langsung bersama tim engineering aplikasi dan penjualan OEM kami.',
      hqLabel: 'Kantor Pusat',
      emailLabel: 'Email Sales & OEM',
      supportEmailLabel: 'Email Dukungan Teknis',
      responseLabel: 'Estimasi Balasan',
      responseValue: '1–2 hari kerja',
      resourcesLabel: 'Dokumen & Referensi',
    },
    fallbackApps: [
      {
        slug: 'residential-audio',
        kind: 'application',
        title: 'Audio Residensial',
        subtitle: 'Modul OEM tanpa kipas, rak 1U indoor/outdoor, dan DSP multi-zona untuk hunian modern.',
        heroMediaId: null,
      },
      {
        slug: 'commercial-audio',
        kind: 'application',
        title: 'Audio Komersial',
        subtitle: 'Rak 1U Dante multi-zona 24/7, matriks DSP, dan modul OEM Kelas-D untuk ruang bisnis.',
        heroMediaId: null,
      },
      {
        slug: 'live-performance',
        kind: 'application',
        title: 'Pertunjukan Langsung',
        subtitle: 'Modul OEM Kelas-D headroom tinggi dan rak jaringan 1U untuk tur, teater, studio, dan PA.',
        heroMediaId: null,
      },
    ],
    fallbackPolicies: [
      { href: '/policies/oem-warranty-policy', title: 'Kebijakan Garansi OEM' },
      { href: '/policies/rma-claim-procedure', title: 'Prosedur Klaim RMA' },
      { href: '/policies/iso-quality-compliance', title: 'Kepatuhan Kualitas ISO' },
      { href: '/policies/privacy-policy', title: 'Kebijakan Privasi' },
    ],
  },
};
