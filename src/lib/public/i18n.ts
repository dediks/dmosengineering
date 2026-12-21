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
  };
}

export const PUBLIC_COPY: Readonly<Record<SupportedLocale, PublicUiStrings>> = {
  en: {
    nav: {
      partnering: 'Partnering',
      products: 'Products',
      insights: 'Knowledge & Insights',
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
    },
  },
  id: {
    nav: {
      partnering: 'Kemitraan',
      products: 'Produk',
      insights: 'Pengetahuan & Riset',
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
    },
  },
};
