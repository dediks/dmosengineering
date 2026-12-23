import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword, PASSWORD_RECOMMENDED_LENGTH } from '../lib/auth/password.ts';
import { closeDb, getDb, schema, type AppDatabase } from './index.ts';

export interface SeedDatabaseOptions {
  readonly argon2MemoryKiB?: number;
  readonly env?: Readonly<Record<string, string | undefined>>;
}

export interface SeedSummary {
  readonly users: number;
  readonly mediaAssets: number;
  readonly categories: number;
  readonly specGroups: number;
  readonly products: number;
  readonly productSpecifications: number;
  readonly productDocuments: number;
  readonly solutions: number;
  readonly contentPages: number;
  readonly articles: number;
  readonly siteSettings: number;
  readonly slugRedirects: number;
}

/**
 * Deterministic RFC UUIDs ensure `seedDatabase` is 100% idempotent via `.onConflictDoNothing()`.
 */
const SEED_IDS = {
  users: {
    superAdmin: '10000000-0000-4000-8000-000000000001',
    editor: '10000000-0000-4000-8000-000000000002',
    sales: '10000000-0000-4000-8000-000000000003',
  },
  media: {
    ampModulesCover: '20000000-0000-4000-8000-000000000001',
    x2500Hero: '20000000-0000-4000-8000-000000000002',
    x2500Diagram: '20000000-0000-4000-8000-000000000003',
    r4800Hero: '20000000-0000-4000-8000-000000000004',
    customOemHero: '20000000-0000-4000-8000-000000000005',
  },
  categories: {
    amplifierModules: '30000000-0000-4000-8000-000000000001',
    xProSeries: '30000000-0000-4000-8000-000000000002',
    mCompactSeries: '30000000-0000-4000-8000-000000000003',
    rackAmplifiers: '30000000-0000-4000-8000-000000000004',
    controllers: '30000000-0000-4000-8000-000000000005',
    software: '30000000-0000-4000-8000-000000000006',
  },
  specGroups: {
    outputPower: '40000000-0000-4000-8000-000000000001',
    audioPerformance: '40000000-0000-4000-8000-000000000002',
    powerSupply: '40000000-0000-4000-8000-000000000003',
    mechanical: '40000000-0000-4000-8000-000000000004',
  },
  products: {
    x2500Dsp: '50000000-0000-4000-8000-000000000001',
    x1200Pfc: '50000000-0000-4000-8000-000000000002',
    m800Sub: '50000000-0000-4000-8000-000000000003',
    r4800Dante: '50000000-0000-4000-8000-000000000004',
    c88Dsp: '50000000-0000-4000-8000-000000000005',
  },
  documents: {
    x2500Datasheet: '60000000-0000-4000-8000-000000000001',
    x2500Manual: '60000000-0000-4000-8000-000000000002',
    r4800Datasheet: '60000000-0000-4000-8000-000000000003',
  },
  solutions: {
    commercialAudio: '70000000-0000-4000-8000-000000000001',
    livePerformance: '70000000-0000-4000-8000-000000000002',
    residentialAudio: '70000000-0000-4000-8000-000000000003',
    customSolutions: '70000000-0000-4000-8000-000000000004',
    standardOem: '70000000-0000-4000-8000-000000000005',
    howWePartner: '70000000-0000-4000-8000-000000000006',
    pricing: '70000000-0000-4000-8000-000000000007',
  },
  pages: {
    about: '80000000-0000-4000-8000-000000000001',
    warranty: '80000000-0000-4000-8000-000000000002',
    rma: '80000000-0000-4000-8000-000000000003',
    isoQuality: '80000000-0000-4000-8000-000000000004',
    privacy: '80000000-0000-4000-8000-000000000005',
  },
  articles: {
    pfcThermal: '90000000-0000-4000-8000-000000000001',
    danteIntegration: '90000000-0000-4000-8000-000000000002',
  },
  redirects: {
    x2000Legacy: 'a0000000-0000-4000-8000-000000000001',
  },
  audit: {
    initialSeed: 'b0000000-0000-4000-8000-000000000001',
  },
} as const;

function makeSpecId(index: number): string {
  return `55000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

function resolveSeedPassword(
  envKey: 'SEED_ADMIN_PASSWORD' | 'SEED_EDITOR_PASSWORD' | 'SEED_SALES_PASSWORD',
  envSource: Readonly<Record<string, string | undefined>>,
  requiredInProd: boolean,
): string {
  const nodeEnv = envSource.NODE_ENV ?? process.env.NODE_ENV ?? 'development';
  const configured = (envSource[envKey] ?? '').trim();

  if (nodeEnv === 'production') {
    if (requiredInProd && configured.length < PASSWORD_RECOMMENDED_LENGTH) {
      throw new Error(
        `[seed] ${envKey} must be set with at least ${PASSWORD_RECOMMENDED_LENGTH} characters in production.`,
      );
    }
    if (configured.length >= PASSWORD_RECOMMENDED_LENGTH) {
      return configured;
    }
    return crypto.randomBytes(18).toString('base64url');
  }

  if (configured.length >= 8) {
    return configured;
  }

  // Zero hardcoded literal passwords: generate ephemeral CSPRNG credential in local dev/test.
  return crypto.randomBytes(18).toString('base64url');
}

export async function seedDatabase(
  db: AppDatabase,
  options?: SeedDatabaseOptions,
): Promise<SeedSummary> {
  const envSource = options?.env ?? process.env;
  const hashOpts = options?.argon2MemoryKiB ? { memoryKiB: options.argon2MemoryKiB } : undefined;
  const publishedNow = new Date('2026-12-20T09:00:00Z');

  // 1. Admin Accounts (`users`) — Argon2id hashed, zero hardcoded credentials
  const [adminHash, editorHash, salesHash] = await Promise.all([
    hashPassword(resolveSeedPassword('SEED_ADMIN_PASSWORD', envSource, true), hashOpts),
    hashPassword(resolveSeedPassword('SEED_EDITOR_PASSWORD', envSource, false), hashOpts),
    hashPassword(resolveSeedPassword('SEED_SALES_PASSWORD', envSource, false), hashOpts),
  ]);

  const userRows = [
    {
      id: SEED_IDS.users.superAdmin,
      email: (envSource.SEED_ADMIN_EMAIL || 'admin@dmosengineering.com').trim().toLowerCase(),
      passwordHash: adminHash,
      fullName: 'DMO Principal Administrator',
      role: 'super_admin' as const,
      isActive: true,
    },
    {
      id: SEED_IDS.users.editor,
      email: (envSource.SEED_EDITOR_EMAIL || 'editor@dmosengineering.com').trim().toLowerCase(),
      passwordHash: editorHash,
      fullName: 'DMO Technical Content Editor',
      role: 'editor' as const,
      isActive: true,
    },
    {
      id: SEED_IDS.users.sales,
      email: (envSource.SEED_SALES_EMAIL || 'sales@dmosengineering.com').trim().toLowerCase(),
      passwordHash: salesHash,
      fullName: 'DMO OEM Sales Engineer',
      role: 'sales' as const,
      isActive: true,
    },
  ];
  await db.insert(schema.users).values(userRows).onConflictDoNothing();

  // 2. Centralized Media Library (`media_assets`)
  const mediaRows = [
    {
      id: SEED_IDS.media.ampModulesCover,
      storedUuidName: '20000000-0000-4000-8000-000000000001.webp',
      originalFilename: 'dmo-amplifier-modules-family.webp',
      mimeType: 'image/webp',
      sizeBytes: 184_320,
      width: 1600,
      height: 1000,
      altEn: 'DMOS Engineering Class-D OEM Amplifier Module Family',
      altId: 'Jajaran Modul Amplifier OEM Kelas-D DMOS Engineering',
    },
    {
      id: SEED_IDS.media.x2500Hero,
      storedUuidName: '20000000-0000-4000-8000-000000000002.webp',
      originalFilename: 'dmo-x2500-dsp-top-view.webp',
      mimeType: 'image/webp',
      sizeBytes: 212_480,
      width: 1600,
      height: 1000,
      altEn: 'DMO-X2500-DSP 2-Channel High-Density OEM Amplifier Module',
      altId: 'Modul Amplifier OEM Densitas Tinggi 2-Kanal DMO-X2500-DSP',
    },
    {
      id: SEED_IDS.media.x2500Diagram,
      storedUuidName: '20000000-0000-4000-8000-000000000003.webp',
      originalFilename: 'dmo-x2500-dsp-mechanical-dimensions.webp',
      mimeType: 'image/webp',
      sizeBytes: 118_940,
      width: 1600,
      height: 1000,
      altEn: 'DMO-X2500-DSP Mechanical Footprint & Mounting Hole Diagram',
      altId: 'Diagram Dimensi Mekanis dan Titik Pemasangan DMO-X2500-DSP',
    },
    {
      id: SEED_IDS.media.r4800Hero,
      storedUuidName: '20000000-0000-4000-8000-000000000004.webp',
      originalFilename: 'dmo-r4800-dante-1u-front.webp',
      mimeType: 'image/webp',
      sizeBytes: 196_120,
      width: 1600,
      height: 1000,
      altEn: 'DMO-R4800-DANTE 1U Networked Rack Amplifier Front Panel',
      altId: 'Panel Depan Amplifier Rak Jaringan 1U DMO-R4800-DANTE',
    },
    {
      id: SEED_IDS.media.customOemHero,
      storedUuidName: '20000000-0000-4000-8000-000000000005.webp',
      originalFilename: 'dmo-rd-emc-testing-chamber.webp',
      mimeType: 'image/webp',
      sizeBytes: 244_900,
      width: 1600,
      height: 1000,
      altEn: 'DMOS Engineering EMC Pre-Compliance and Thermal Validation Laboratory',
      altId: 'Laboratorium Uji Pra-Kepatuhan EMC dan Validasi Termal DMOS Engineering',
    },
  ];
  await db.insert(schema.mediaAssets).values(mediaRows).onConflictDoNothing();

  // 3. Hierarchical Categories (`product_categories` + `product_category_translations`)
  const rootCategories = [
    {
      id: SEED_IDS.categories.amplifierModules,
      parentId: null,
      slug: 'amplifier-modules',
      coverMediaId: SEED_IDS.media.ampModulesCover,
      sortOrder: 1,
      isActive: true,
    },
    {
      id: SEED_IDS.categories.rackAmplifiers,
      parentId: null,
      slug: 'rack-amplifiers',
      coverMediaId: SEED_IDS.media.r4800Hero,
      sortOrder: 2,
      isActive: true,
    },
    {
      id: SEED_IDS.categories.controllers,
      parentId: null,
      slug: 'controllers',
      coverMediaId: SEED_IDS.media.x2500Diagram,
      sortOrder: 3,
      isActive: true,
    },
    {
      id: SEED_IDS.categories.software,
      parentId: null,
      slug: 'software',
      coverMediaId: SEED_IDS.media.customOemHero,
      sortOrder: 4,
      isActive: true,
    },
  ];
  await db.insert(schema.productCategories).values(rootCategories).onConflictDoNothing();

  const childCategories = [
    {
      id: SEED_IDS.categories.xProSeries,
      parentId: SEED_IDS.categories.amplifierModules,
      slug: 'x-pro-series',
      coverMediaId: SEED_IDS.media.x2500Hero,
      sortOrder: 1,
      isActive: true,
    },
    {
      id: SEED_IDS.categories.mCompactSeries,
      parentId: SEED_IDS.categories.amplifierModules,
      slug: 'm-compact-series',
      coverMediaId: SEED_IDS.media.ampModulesCover,
      sortOrder: 2,
      isActive: true,
    },
  ];
  await db.insert(schema.productCategories).values(childCategories).onConflictDoNothing();

  const categoryTranslations = [
    {
      categoryId: SEED_IDS.categories.amplifierModules,
      locale: 'en' as const,
      name: 'OEM Amplifier Modules',
      tagline: 'Integrated Class-D power & universal PFC modules for active loudspeaker OEMs.',
      description:
        'Engineered for loudspeaker manufacturers requiring compact thermal footprints, universal mains compliance, and predictable acoustic headroom.',
      seoTitle: 'OEM Amplifier Modules | DMOS Engineering',
      seoDescription: 'High-density Class-D OEM amplifier modules with integrated universal PFC.',
    },
    {
      categoryId: SEED_IDS.categories.amplifierModules,
      locale: 'id' as const,
      name: 'Modul Amplifier OEM',
      tagline: 'Modul daya Kelas-D terintegrasi & PFC universal untuk produsen speaker aktif.',
      description:
        'Dirancang bagi pabrikan audio profesional yang membutuhkan dimensi ringkas, manajemen termal presisi, dan keandalan daya kontinu.',
      seoTitle: 'Modul Amplifier OEM | DMOS Engineering',
      seoDescription: 'Modul amplifier OEM Kelas-D berdensitas daya tinggi dengan PFC universal.',
    },
    {
      categoryId: SEED_IDS.categories.xProSeries,
      locale: 'en' as const,
      name: 'X-PRO High-Density Series',
      tagline: 'Touring-grade 1.2 kW – 2.5 kW OEM modules with integrated 96 kHz DSP.',
      description:
        'Built for line-array enclosures and high-SPL active monitors requiring deterministic limiting and remote telemetry.',
      seoTitle: 'X-PRO High-Density OEM Modules | DMOS Engineering',
      seoDescription: 'Compare X-PRO Series high-output OEM amplifier modules.',
    },
    {
      categoryId: SEED_IDS.categories.xProSeries,
      locale: 'id' as const,
      name: 'Seri X-PRO Densitas Tinggi',
      tagline: 'Modul OEM kelas tur 1,2 kW – 2,5 kW dengan DSP 96 kHz terintegrasi.',
      description:
        'Dikembangkan untuk kabinet line-array dan monitor aktif bertekanan suara tinggi dengan telemetri jarak jauh.',
      seoTitle: 'Seri Modul OEM X-PRO | DMOS Engineering',
      seoDescription: 'Bandingkan seri modul amplifier OEM berdaya tinggi X-PRO.',
    },
    {
      categoryId: SEED_IDS.categories.mCompactSeries,
      locale: 'en' as const,
      name: 'M-Compact Integration Series',
      tagline: 'Ultra-compact subwoofer and architectural installation amplifier modules.',
      description:
        'Convection-friendly power stages tailored for architectural subwoofers, studio monitors, and commercial ceiling systems.',
      seoTitle: 'M-Compact OEM Modules | DMOS Engineering',
      seoDescription: 'Compact Class-D OEM modules for residential and commercial loudspeakers.',
    },
    {
      categoryId: SEED_IDS.categories.mCompactSeries,
      locale: 'id' as const,
      name: 'Seri Integrasi M-Compact',
      tagline: 'Modul amplifier ultra-ringkas untuk subwoofer dan instalasi arsitektural.',
      description:
        'Tahap daya efisien berpendingin konveksi untuk subwoofer arsitektural, monitor studio, dan sistem audio komersial.',
      seoTitle: 'Seri Modul OEM M-Compact | DMOS Engineering',
      seoDescription: 'Modul OEM Kelas-D ringkas untuk speaker residensial dan komersial.',
    },
    {
      categoryId: SEED_IDS.categories.rackAmplifiers,
      locale: 'en' as const,
      name: 'Networked Rack Amplifiers',
      tagline: '1U multi-channel Dante / AES67 installation and touring power platforms.',
      description:
        'Turnkey rack-mounted amplification platforms ready for private-label OEM branding and system integration.',
      seoTitle: 'Networked Rack Amplifiers | DMOS Engineering',
      seoDescription: '1U Dante and AES67 networked rack amplifiers for commercial and live audio.',
    },
    {
      categoryId: SEED_IDS.categories.rackAmplifiers,
      locale: 'id' as const,
      name: 'Amplifier Rak Jaringan',
      tagline: 'Platform daya 1U multi-kanal Dante / AES67 untuk instalasi dan tur.',
      description:
        'Amplifier rak siap pakai dengan dukungan OEM private-label dan kontrol jaringan audio terstandar.',
      seoTitle: 'Amplifier Rak Jaringan | DMOS Engineering',
      seoDescription: 'Amplifier rak 1U berjaringan Dante dan AES67 untuk sistem audio komersial.',
    },
    {
      categoryId: SEED_IDS.categories.controllers,
      locale: 'en' as const,
      name: 'DSP & System Controllers',
      tagline: 'Dedicated matrix processors, FIR crossover engines, and hardware control surfaces.',
      description:
        'Low-latency acoustic management processors for complex multi-zone venues and stadium arrays.',
      seoTitle: 'DSP & System Controllers | DMOS Engineering',
      seoDescription: 'Hardware DSP matrices and loudspeaker management controllers.',
    },
    {
      categoryId: SEED_IDS.categories.controllers,
      locale: 'id' as const,
      name: 'Kontroler Sistem & DSP',
      tagline: 'Prosesor matriks khusus, mesin crossover FIR, dan panel kontrol perangkat keras.',
      description:
        'Prosesor manajemen akustik berlatensi rendah untuk gedung multi-zona dan tata suara skala besar.',
      seoTitle: 'Kontroler Sistem & DSP | DMOS Engineering',
      seoDescription: 'Prosesor matriks DSP perangkat keras dan kontroler manajemen tata suara.',
    },
    {
      categoryId: SEED_IDS.categories.software,
      locale: 'en' as const,
      name: 'Control & Telemetry Software',
      tagline: 'Cross-platform firmware suites, preset authoring tools, and monitoring SDKs.',
      description:
        'Streamline production-line QC, acoustic tuning, and live venue diagnostics with verified software utilities.',
      seoTitle: 'Control & Telemetry Software | DMOS Engineering',
      seoDescription: 'Engineering control software and OEM telemetry SDKs.',
    },
    {
      categoryId: SEED_IDS.categories.software,
      locale: 'id' as const,
      name: 'Perangkat Lunak Kontrol & Telemetri',
      tagline: 'Suite firmware lintas platform, perangkat penyetelan preset, dan SDK pemantauan.',
      description:
        'Mempermudah uji mutu lini produksi, penyetelan akustik, dan diagnostik operasional secara real-time.',
      seoTitle: 'Perangkat Lunak Kontrol & Telemetri | DMOS Engineering',
      seoDescription: 'Perangkat lunak kontrol teknis dan SDK telemetri OEM.',
    },
  ];
  await db
    .insert(schema.productCategoryTranslations)
    .values(categoryTranslations)
    .onConflictDoNothing();

  // 4. Master Specification Groups (`spec_groups` + `spec_group_translations`)
  const specGroupRows = [
    { id: SEED_IDS.specGroups.outputPower, code: 'output_power', sortOrder: 1 },
    { id: SEED_IDS.specGroups.audioPerformance, code: 'audio_performance', sortOrder: 2 },
    { id: SEED_IDS.specGroups.powerSupply, code: 'power_supply', sortOrder: 3 },
    { id: SEED_IDS.specGroups.mechanical, code: 'mechanical', sortOrder: 4 },
  ];
  await db.insert(schema.specGroups).values(specGroupRows).onConflictDoNothing();

  await db
    .insert(schema.specGroupTranslations)
    .values([
      { specGroupId: SEED_IDS.specGroups.outputPower, locale: 'en', name: 'Output Power & Load' },
      {
        specGroupId: SEED_IDS.specGroups.outputPower,
        locale: 'id',
        name: 'Daya Keluaran & Beban',
      },
      {
        specGroupId: SEED_IDS.specGroups.audioPerformance,
        locale: 'en',
        name: 'Audio & DSP Performance',
      },
      {
        specGroupId: SEED_IDS.specGroups.audioPerformance,
        locale: 'id',
        name: 'Performa Audio & DSP',
      },
      {
        specGroupId: SEED_IDS.specGroups.powerSupply,
        locale: 'en',
        name: 'Mains & Thermal Management',
      },
      {
        specGroupId: SEED_IDS.specGroups.powerSupply,
        locale: 'id',
        name: 'Catu Daya & Manajemen Termal',
      },
      {
        specGroupId: SEED_IDS.specGroups.mechanical,
        locale: 'en',
        name: 'Mechanical & Dimensions',
      },
      {
        specGroupId: SEED_IDS.specGroups.mechanical,
        locale: 'id',
        name: 'Mekanis & Dimensi',
      },
    ])
    .onConflictDoNothing();

  // 5. Products (`products` + `product_translations` + `product_media`)
  const productRows = [
    {
      id: SEED_IDS.products.x2500Dsp,
      categoryId: SEED_IDS.categories.xProSeries,
      skuCode: 'DMO-X2500-DSP',
      slug: 'dmo-x2500-dsp',
      heroMediaId: SEED_IDS.media.x2500Hero,
      applicationTags: ['live', 'commercial'],
      status: 'published' as const,
      isFeatured: true,
      sortOrder: 1,
      publishedAt: publishedNow,
    },
    {
      id: SEED_IDS.products.x1200Pfc,
      categoryId: SEED_IDS.categories.xProSeries,
      skuCode: 'DMO-X1200-PFC',
      slug: 'dmo-x1200-pfc',
      heroMediaId: SEED_IDS.media.ampModulesCover,
      applicationTags: ['live', 'commercial'],
      status: 'published' as const,
      isFeatured: true,
      sortOrder: 2,
      publishedAt: publishedNow,
    },
    {
      id: SEED_IDS.products.m800Sub,
      categoryId: SEED_IDS.categories.mCompactSeries,
      skuCode: 'DMO-M800-SUB',
      slug: 'dmo-m800-sub',
      heroMediaId: SEED_IDS.media.ampModulesCover,
      applicationTags: ['residential', 'commercial'],
      status: 'published' as const,
      isFeatured: false,
      sortOrder: 1,
      publishedAt: publishedNow,
    },
    {
      id: SEED_IDS.products.r4800Dante,
      categoryId: SEED_IDS.categories.rackAmplifiers,
      skuCode: 'DMO-R4800-DANTE',
      slug: 'dmo-r4800-dante',
      heroMediaId: SEED_IDS.media.r4800Hero,
      applicationTags: ['commercial', 'live', 'residential'],
      status: 'published' as const,
      isFeatured: true,
      sortOrder: 1,
      publishedAt: publishedNow,
    },
    {
      id: SEED_IDS.products.c88Dsp,
      categoryId: SEED_IDS.categories.controllers,
      skuCode: 'DMO-C88-DSP',
      slug: 'dmo-c88-dsp',
      heroMediaId: SEED_IDS.media.x2500Diagram,
      applicationTags: ['commercial', 'residential', 'live'],
      status: 'published' as const,
      isFeatured: false,
      sortOrder: 1,
      publishedAt: publishedNow,
    },
  ];
  await db.insert(schema.products).values(productRows).onConflictDoNothing();

  await db
    .insert(schema.productTranslations)
    .values([
      {
        productId: SEED_IDS.products.x2500Dsp,
        locale: 'en',
        name: 'DMO-X2500-DSP Dual-Channel OEM Amplifier Module',
        shortTagline: '2 x 1250 W @ 4Ω Class-D power stage with universal PFC and 96 kHz FIR DSP.',
        summary:
          'Flagship self-powered loudspeaker module delivering high peak voltage swing, redundant thermal protection, and seamless Dante/AES67 expansion.',
        descriptionMarkdown:
          '## Engineered for Active Line Arrays\n\nThe **DMO-X2500-DSP** integrates a universal 85–265 VAC active PFC power supply with twin ultra-low-distortion Class-D output channels.',
        keyFeaturesJson: [
          '2 x 1250 W continuous burst @ 4Ω (2500 W bridged @ 8Ω)',
          'Universal 85–265 VAC mains with >0.96 active Power Factor Correction',
          '96 kHz / 32-bit floating-point FIR & IIR DSP engine',
          'CE, UL, and FCC Class B pre-compliance verified',
        ],
        seoTitle: 'DMO-X2500-DSP OEM Amplifier Module | DMOS Engineering',
        seoDescription: '2 x 1250 W @ 4Ω Class-D OEM amplifier module with universal PFC and 96 kHz DSP.',
      },
      {
        productId: SEED_IDS.products.x2500Dsp,
        locale: 'id',
        name: 'Modul Amplifier OEM 2-Kanal DMO-X2500-DSP',
        shortTagline: 'Tahap daya Kelas-D 2 x 1250 W @ 4Ω dengan PFC universal dan DSP FIR 96 kHz.',
        summary:
          'Modul speaker aktif unggulan dengan ayunan tegangan puncak tinggi, proteksi termal berlapis, serta ekspansi Dante/AES67.',
        descriptionMarkdown:
          '## Dirancang untuk Line Array Aktif\n\n**DMO-X2500-DSP** memadukan catu daya PFC aktif universal 85–265 VAC dengan dua kanal keluaran Kelas-D berdistorsi sangat rendah.',
        keyFeaturesJson: [
          '2 x 1250 W @ 4Ω (2500 W mode bridge @ 8Ω)',
          'Tegangan jala universal 85–265 VAC dengan PFC aktif >0,96',
          'Prosesor DSP FIR & IIR 96 kHz / 32-bit floating-point',
          'Terverifikasi pra-kepatuhan CE, UL, dan FCC Kelas B',
        ],
        seoTitle: 'Modul Amplifier OEM DMO-X2500-DSP | DMOS Engineering',
        seoDescription: 'Modul amplifier OEM Kelas-D 2 x 1250 W @ 4Ω dengan PFC universal dan DSP 96 kHz.',
      },
      {
        productId: SEED_IDS.products.x1200Pfc,
        locale: 'en',
        name: 'DMO-X1200-PFC Compact Touring Module',
        shortTagline: '2 x 600 W @ 4Ω bi-amp OEM module with regulated SMPS.',
        summary:
          'Lightweight two-way active loudspeaker engine optimized for point-source and stage monitor enclosures.',
        descriptionMarkdown:
          '## Predictable Headroom for Two-Way Enclosures\n\nBuilt on the same mechanical pitch as X2500 for unified cabinet cutouts across product tiers.',
        keyFeaturesJson: [
          '2 x 600 W @ 4Ω asymmetric LF/HF headroom allocation',
          'Shared mounting footprint with DMO-X2500-DSP',
          'Ultra-low standby power consumption (< 0.5 W ErP)',
        ],
        seoTitle: 'DMO-X1200-PFC OEM Amplifier Module | DMOS Engineering',
        seoDescription: '2 x 600 W @ 4Ω compact touring Class-D OEM amplifier module.',
      },
      {
        productId: SEED_IDS.products.x1200Pfc,
        locale: 'id',
        name: 'Modul Tur Ringkas DMO-X1200-PFC',
        shortTagline: 'Modul OEM bi-amp 2 x 600 W @ 4Ω dengan SMPS teregulasi.',
        summary:
          'Mesin speaker aktif dua-arah ringan yang dioptimalkan untuk kabinet point-source dan monitor panggung.',
        descriptionMarkdown:
          '## Headroom Presisi untuk Kabinet Dua-Arah\n\nMenggunakan pola lubang pemasangan yang sama dengan X2500 untuk efisiensi manufaktur kabinet OEM.',
        keyFeaturesJson: [
          '2 x 600 W @ 4Ω dengan alokasi daya LF/HF efisien',
          'Dimensi dudukan identik dengan DMO-X2500-DSP',
          'Konsumsi daya siaga sangat rendah (< 0,5 W ErP)',
        ],
        seoTitle: 'Modul Amplifier OEM DMO-X1200-PFC | DMOS Engineering',
        seoDescription: 'Modul amplifier OEM Kelas-D ringkas 2 x 600 W @ 4Ω.',
      },
      {
        productId: SEED_IDS.products.m800Sub,
        locale: 'en',
        name: 'DMO-M800-SUB Architectural Subwoofer Module',
        shortTagline: '1 x 800 W @ 4Ω sealed-box OEM subwoofer power engine.',
        summary:
          'Silent convection-cooled subwoofer module engineered for residential custom integration and studio subwoofers.',
        descriptionMarkdown:
          '## Zero-Fan Acoustic Silence\n\nHigh-efficiency Class-D topology eliminates fan noise in critical listening environments.',
        keyFeaturesJson: [
          '1 x 800 W @ 4Ω high-damping-factor bass control',
          'Fanless passive convection thermal plate',
          'Auto-sense trigger and 12 V control input',
        ],
        seoTitle: 'DMO-M800-SUB Subwoofer Module | DMOS Engineering',
        seoDescription: 'Fanless 800 W OEM subwoofer amplifier module for residential and studio integration.',
      },
      {
        productId: SEED_IDS.products.m800Sub,
        locale: 'id',
        name: 'Modul Subwoofer Arsitektural DMO-M800-SUB',
        shortTagline: 'Mesin daya subwoofer OEM 1 x 800 W @ 4Ω tanpa kipas.',
        summary:
          'Modul subwoofer senyap berpendingin konveksi pasif untuk integrasi residensial mewah dan monitor studio.',
        descriptionMarkdown:
          '## Operasi Senyap Tanpa Kipas\n\nTopologi Kelas-D efisiensi tinggi menghilangkan kebisingan kipas di ruang dengar kritis.',
        keyFeaturesJson: [
          '1 x 800 W @ 4Ω dengan faktor redaman bas tinggi',
          'Pelat termal konveksi pasif tanpa kipas',
          'Sensor sinyal otomatis dan input pemicu 12 V',
        ],
        seoTitle: 'Modul Subwoofer DMO-M800-SUB | DMOS Engineering',
        seoDescription: 'Modul amplifier subwoofer OEM 800 W tanpa kipas untuk integrasi residensial.',
      },
      {
        productId: SEED_IDS.products.r4800Dante,
        locale: 'en',
        name: 'DMO-R4800-DANTE 4-Channel 1U Rack Amplifier',
        shortTagline: '4 x 1200 W @ 4Ω / 70V-100V direct-drive networked amplifier.',
        summary:
          'High-density 1U installation platform featuring dual redundant Dante/AES67 ports, GPIO fault reporting, and power sharing.',
        descriptionMarkdown:
          '## Commercial & Touring Power Density\n\nDrives mixed low-impedance and 70V/100V distributed lines simultaneously per channel.',
        keyFeaturesJson: [
          '4 x 1200 W @ 4Ω or 100V direct-drive per channel',
          'Dual Gigabit Primary/Secondary Dante & AES67 ports',
          'Asymmetric channel power sharing for mixed zones',
        ],
        seoTitle: 'DMO-R4800-DANTE 1U Rack Amplifier | DMOS Engineering',
        seoDescription: '4-channel 1U Dante/AES67 networked power amplifier.',
      },
      {
        productId: SEED_IDS.products.r4800Dante,
        locale: 'id',
        name: 'Amplifier Rak 1U 4-Kanal DMO-R4800-DANTE',
        shortTagline: 'Amplifier jaringan 4 x 1200 W @ 4Ω / jalur langsung 70V-100V.',
        summary:
          'Platform instalasi 1U berdensitas tinggi dengan port Dante/AES67 redundan, pelaporan gangguan GPIO, dan pembagian daya adaptif.',
        descriptionMarkdown:
          '## Densitas Daya Komersial & Tur\n\nMampu menggerakkan beban impedansi rendah maupun jalur terdistribusi 70V/100V secara simultan per kanal.',
        keyFeaturesJson: [
          '4 x 1200 W @ 4Ω atau penggerak langsung 100V per kanal',
          'Port Gigabit Dante & AES67 Primer/Sekunder redundan',
          'Pembagian daya kanal asimetris untuk zona campuran',
        ],
        seoTitle: 'Amplifier Rak 1U DMO-R4800-DANTE | DMOS Engineering',
        seoDescription: 'Amplifier daya rak 1U 4-kanal dengan Dante/AES67.',
      },
      {
        productId: SEED_IDS.products.c88Dsp,
        locale: 'en',
        name: 'DMO-C88-DSP 8x8 Matrix & FIR System Controller',
        shortTagline: '96 kHz open-architecture acoustic matrix with Dante & analog I/O.',
        summary:
          'Deterministic signal routing, phase-linear FIR filtering, and third-party room control API for integrators.',
        descriptionMarkdown:
          '## Precision Multi-Zone Processing\n\nDelivers sub-millisecond latency with transparent A/D-D/A conversion exceeding 120 dBA dynamic range.',
        keyFeaturesJson: [
          '8 analog + 16x16 Dante/AES67 network channels',
          'Phase-linear FIR filter banks on every output',
          'Open TCP/TLS control protocol for third-party panels',
        ],
        seoTitle: 'DMO-C88-DSP Matrix System Controller | DMOS Engineering',
        seoDescription: '8x8 96 kHz acoustic matrix and FIR loudspeaker system controller.',
      },
      {
        productId: SEED_IDS.products.c88Dsp,
        locale: 'id',
        name: 'Kontroler Sistem Matriks & FIR 8x8 DMO-C88-DSP',
        shortTagline: 'Matriks akustik arsitektur terbuka 96 kHz dengan Dante & I/O analog.',
        summary:
          'Perutean sinyal deterministik, filter FIR linear-fase, serta API kontrol ruangan pihak ketiga untuk integrator sistem.',
        descriptionMarkdown:
          '## Pemrosesan Multi-Zona Presisi\n\nMenghadirkan latensi sub-milidetik dengan konversi A/D-D/A transparan berjangkauan dinamis >120 dBA.',
        keyFeaturesJson: [
          '8 kanal analog + 16x16 kanal jaringan Dante/AES67',
          'Bank filter FIR linear-fase pada setiap keluaran',
          'Protokol kontrol TCP/TLS terbuka untuk panel pihak ketiga',
        ],
        seoTitle: 'Kontroler Matriks DMO-C88-DSP | DMOS Engineering',
        seoDescription: 'Kontroler matriks akustik dan sistem speaker FIR 8x8 96 kHz.',
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(schema.productMedia)
    .values([
      {
        productId: SEED_IDS.products.x2500Dsp,
        mediaId: SEED_IDS.media.x2500Hero,
        mediaRole: 'gallery',
        sortOrder: 1,
      },
      {
        productId: SEED_IDS.products.x2500Dsp,
        mediaId: SEED_IDS.media.x2500Diagram,
        mediaRole: 'dimension_diagram',
        sortOrder: 2,
      },
      {
        productId: SEED_IDS.products.r4800Dante,
        mediaId: SEED_IDS.media.r4800Hero,
        mediaRole: 'gallery',
        sortOrder: 1,
      },
    ])
    .onConflictDoNothing();

  // 6. Aligned Specifications for Side-by-Side Comparison Matrix (`product_specifications` + translations)
  const specEntries: Array<{
    readonly id: string;
    readonly productId: string;
    readonly specGroupId: string;
    readonly specKey: string;
    readonly unit: string | null;
    readonly isHighlight: boolean;
    readonly showInMatrix: boolean;
    readonly sortOrder: number;
    readonly en: { readonly label: string; readonly value: string };
    readonly idLoc: { readonly label: string; readonly value: string };
  }> = [
    // DMO-X2500-DSP
    {
      id: makeSpecId(1),
      productId: SEED_IDS.products.x2500Dsp,
      specGroupId: SEED_IDS.specGroups.outputPower,
      specKey: 'channels',
      unit: 'ch',
      isHighlight: true,
      showInMatrix: true,
      sortOrder: 1,
      en: { label: 'Output Channels', value: '2' },
      idLoc: { label: 'Jumlah Kanal Keluaran', value: '2' },
    },
    {
      id: makeSpecId(2),
      productId: SEED_IDS.products.x2500Dsp,
      specGroupId: SEED_IDS.specGroups.outputPower,
      specKey: 'max_output_power_4ohm',
      unit: 'W',
      isHighlight: true,
      showInMatrix: true,
      sortOrder: 2,
      en: { label: 'Max Output Power @ 4Ω', value: '2 x 1250' },
      idLoc: { label: 'Daya Keluaran Maks @ 4Ω', value: '2 x 1250' },
    },
    {
      id: makeSpecId(3),
      productId: SEED_IDS.products.x2500Dsp,
      specGroupId: SEED_IDS.specGroups.audioPerformance,
      specKey: 'thd_n',
      unit: '%',
      isHighlight: true,
      showInMatrix: true,
      sortOrder: 3,
      en: { label: 'THD+N (20 Hz – 20 kHz)', value: '< 0.03' },
      idLoc: { label: 'THD+N (20 Hz – 20 kHz)', value: '< 0,03' },
    },
    {
      id: makeSpecId(4),
      productId: SEED_IDS.products.x2500Dsp,
      specGroupId: SEED_IDS.specGroups.audioPerformance,
      specKey: 'snr',
      unit: 'dBA',
      isHighlight: false,
      showInMatrix: true,
      sortOrder: 4,
      en: { label: 'Signal-to-Noise Ratio', value: '119.5' },
      idLoc: { label: 'Rasio Sinyal terhadap Derau', value: '119,5' },
    },
    {
      id: makeSpecId(5),
      productId: SEED_IDS.products.x2500Dsp,
      specGroupId: SEED_IDS.specGroups.mechanical,
      specKey: 'dimensions_mm',
      unit: 'mm',
      isHighlight: true,
      showInMatrix: true,
      sortOrder: 5,
      en: { label: 'Dimensions (L x W x H)', value: '220 x 136 x 46' },
      idLoc: { label: 'Dimensi (P x L x T)', value: '220 x 136 x 46' },
    },
    // DMO-X1200-PFC (same spec_keys for X-PRO Series comparison matrix!)
    {
      id: makeSpecId(6),
      productId: SEED_IDS.products.x1200Pfc,
      specGroupId: SEED_IDS.specGroups.outputPower,
      specKey: 'channels',
      unit: 'ch',
      isHighlight: true,
      showInMatrix: true,
      sortOrder: 1,
      en: { label: 'Output Channels', value: '2' },
      idLoc: { label: 'Jumlah Kanal Keluaran', value: '2' },
    },
    {
      id: makeSpecId(7),
      productId: SEED_IDS.products.x1200Pfc,
      specGroupId: SEED_IDS.specGroups.outputPower,
      specKey: 'max_output_power_4ohm',
      unit: 'W',
      isHighlight: true,
      showInMatrix: true,
      sortOrder: 2,
      en: { label: 'Max Output Power @ 4Ω', value: '2 x 600' },
      idLoc: { label: 'Daya Keluaran Maks @ 4Ω', value: '2 x 600' },
    },
    {
      id: makeSpecId(8),
      productId: SEED_IDS.products.x1200Pfc,
      specGroupId: SEED_IDS.specGroups.audioPerformance,
      specKey: 'thd_n',
      unit: '%',
      isHighlight: true,
      showInMatrix: true,
      sortOrder: 3,
      en: { label: 'THD+N (20 Hz – 20 kHz)', value: '< 0.03' },
      idLoc: { label: 'THD+N (20 Hz – 20 kHz)', value: '< 0,03' },
    },
    {
      id: makeSpecId(9),
      productId: SEED_IDS.products.x1200Pfc,
      specGroupId: SEED_IDS.specGroups.mechanical,
      specKey: 'dimensions_mm',
      unit: 'mm',
      isHighlight: true,
      showInMatrix: true,
      sortOrder: 4,
      en: { label: 'Dimensions (L x W x H)', value: '220 x 136 x 42' },
      idLoc: { label: 'Dimensi (P x L x T)', value: '220 x 136 x 42' },
    },
    // DMO-R4800-DANTE
    {
      id: makeSpecId(10),
      productId: SEED_IDS.products.r4800Dante,
      specGroupId: SEED_IDS.specGroups.outputPower,
      specKey: 'channels',
      unit: 'ch',
      isHighlight: true,
      showInMatrix: true,
      sortOrder: 1,
      en: { label: 'Output Channels', value: '4' },
      idLoc: { label: 'Jumlah Kanal Keluaran', value: '4' },
    },
    {
      id: makeSpecId(11),
      productId: SEED_IDS.products.r4800Dante,
      specGroupId: SEED_IDS.specGroups.outputPower,
      specKey: 'max_output_power_4ohm',
      unit: 'W',
      isHighlight: true,
      showInMatrix: true,
      sortOrder: 2,
      en: { label: 'Max Output Power @ 4Ω', value: '4 x 1200' },
      idLoc: { label: 'Daya Keluaran Maks @ 4Ω', value: '4 x 1200' },
    },
    {
      id: makeSpecId(12),
      productId: SEED_IDS.products.r4800Dante,
      specGroupId: SEED_IDS.specGroups.mechanical,
      specKey: 'dimensions_mm',
      unit: 'mm',
      isHighlight: true,
      showInMatrix: true,
      sortOrder: 3,
      en: { label: 'Dimensions (1U Rack)', value: '482 x 360 x 44' },
      idLoc: { label: 'Dimensi (Rak 1U)', value: '482 x 360 x 44' },
    },
    // DMO-M800-SUB
    {
      id: makeSpecId(13),
      productId: SEED_IDS.products.m800Sub,
      specGroupId: SEED_IDS.specGroups.outputPower,
      specKey: 'channels',
      unit: 'ch',
      isHighlight: true,
      showInMatrix: true,
      sortOrder: 1,
      en: { label: 'Output Channels', value: '1' },
      idLoc: { label: 'Jumlah Kanal Keluaran', value: '1' },
    },
    {
      id: makeSpecId(14),
      productId: SEED_IDS.products.m800Sub,
      specGroupId: SEED_IDS.specGroups.outputPower,
      specKey: 'max_output_power_4ohm',
      unit: 'W',
      isHighlight: true,
      showInMatrix: true,
      sortOrder: 2,
      en: { label: 'Max Output Power @ 4Ω', value: '1 x 800' },
      idLoc: { label: 'Daya Keluaran Maks @ 4Ω', value: '1 x 800' },
    },
    // DMO-C88-DSP
    {
      id: makeSpecId(15),
      productId: SEED_IDS.products.c88Dsp,
      specGroupId: SEED_IDS.specGroups.outputPower,
      specKey: 'channels',
      unit: 'ch',
      isHighlight: true,
      showInMatrix: true,
      sortOrder: 1,
      en: { label: 'Matrix I/O Channels', value: '8' },
      idLoc: { label: 'Kanal I/O Matriks', value: '8' },
    },
  ];

  await db
    .insert(schema.productSpecifications)
    .values(
      specEntries.map((spec) => ({
        id: spec.id,
        productId: spec.productId,
        specGroupId: spec.specGroupId,
        specKey: spec.specKey,
        unit: spec.unit,
        isHighlight: spec.isHighlight,
        showInMatrix: spec.showInMatrix,
        sortOrder: spec.sortOrder,
      })),
    )
    .onConflictDoNothing();

  await db
    .insert(schema.productSpecTranslations)
    .values(
      specEntries.flatMap((spec) => [
        {
          specificationId: spec.id,
          locale: 'en' as const,
          label: spec.en.label,
          value: spec.en.value,
        },
        {
          specificationId: spec.id,
          locale: 'id' as const,
          label: spec.idLoc.label,
          value: spec.idLoc.value,
        },
      ]),
    )
    .onConflictDoNothing();

  // 7. Technical Documents (`product_documents` + `product_document_translations`)
  const docRows = [
    {
      id: SEED_IDS.documents.x2500Datasheet,
      productId: SEED_IDS.products.x2500Dsp,
      docCategory: 'datasheet' as const,
      versionLabel: 'v2.4',
      storedUuidName: '60000000-0000-4000-8000-000000000001.pdf',
      originalFilename: 'DMO-X2500-DSP_Datasheet_v2.4.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 2_458_624,
      sha256Hash: crypto.createHash('sha256').update('seed:DMO-X2500-DSP_Datasheet_v2.4').digest('hex'),
      isPublished: true,
      downloadCount: 0,
    },
    {
      id: SEED_IDS.documents.x2500Manual,
      productId: SEED_IDS.products.x2500Dsp,
      docCategory: 'user_manual' as const,
      versionLabel: 'v1.8',
      storedUuidName: '60000000-0000-4000-8000-000000000002.pdf',
      originalFilename: 'DMO-X2500-DSP_OEM_Integration_Guide_v1.8.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 4_812_900,
      sha256Hash: crypto.createHash('sha256').update('seed:DMO-X2500-DSP_Manual_v1.8').digest('hex'),
      isPublished: true,
      downloadCount: 0,
    },
    {
      id: SEED_IDS.documents.r4800Datasheet,
      productId: SEED_IDS.products.r4800Dante,
      docCategory: 'datasheet' as const,
      versionLabel: 'v1.2',
      storedUuidName: '60000000-0000-4000-8000-000000000003.pdf',
      originalFilename: 'DMO-R4800-DANTE_Datasheet_v1.2.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 1_942_100,
      sha256Hash: crypto.createHash('sha256').update('seed:DMO-R4800-DANTE_Datasheet_v1.2').digest('hex'),
      isPublished: true,
      downloadCount: 0,
    },
  ];
  await db.insert(schema.productDocuments).values(docRows).onConflictDoNothing();

  await db
    .insert(schema.productDocumentTranslations)
    .values([
      {
        documentId: SEED_IDS.documents.x2500Datasheet,
        locale: 'en',
        title: 'DMO-X2500-DSP Technical Datasheet',
        notes: 'Complete electrical, acoustic, thermal derating, and mechanical cutout specifications.',
      },
      {
        documentId: SEED_IDS.documents.x2500Datasheet,
        locale: 'id',
        title: 'Datasheet Teknis DMO-X2500-DSP',
        notes: 'Spesifikasi lengkap kelistrikan, akustik, kurva derating termal, dan ukuran bukaan kabinet.',
      },
      {
        documentId: SEED_IDS.documents.x2500Manual,
        locale: 'en',
        title: 'DMO-X2500-DSP OEM Integration & Wiring Guide',
        notes: 'Pinout diagrams, EMC grounding recommendations, and thermal airflow targets.',
      },
      {
        documentId: SEED_IDS.documents.x2500Manual,
        locale: 'id',
        title: 'Panduan Integrasi & Pengkabelan OEM DMO-X2500-DSP',
        notes: 'Diagram pinout, rekomendasi pentanahan EMC, serta target aliran udara pendinginan.',
      },
      {
        documentId: SEED_IDS.documents.r4800Datasheet,
        locale: 'en',
        title: 'DMO-R4800-DANTE Architectural Datasheet',
        notes: '4-channel power sharing chart and 70V/100V load specifications.',
      },
      {
        documentId: SEED_IDS.documents.r4800Datasheet,
        locale: 'id',
        title: 'Datasheet Arsitektural DMO-R4800-DANTE',
        notes: 'Grafik pembagian daya 4-kanal dan spesifikasi beban 70V/100V.',
      },
    ])
    .onConflictDoNothing();

  // 8. Solutions & Partnership Models (`solutions` + `solution_translations` + `solution_products`)
  const solutionRows = [
    {
      id: SEED_IDS.solutions.residentialAudio,
      solutionKind: 'application' as const,
      slug: 'residential-audio',
      heroMediaId: SEED_IDS.media.ampModulesCover,
      sortOrder: 1,
      isPublished: true,
    },
    {
      id: SEED_IDS.solutions.commercialAudio,
      solutionKind: 'application' as const,
      slug: 'commercial-audio',
      heroMediaId: SEED_IDS.media.r4800Hero,
      sortOrder: 2,
      isPublished: true,
    },
    {
      id: SEED_IDS.solutions.livePerformance,
      solutionKind: 'application' as const,
      slug: 'live-performance',
      heroMediaId: SEED_IDS.media.x2500Hero,
      sortOrder: 3,
      isPublished: true,
    },
    {
      id: SEED_IDS.solutions.customSolutions,
      solutionKind: 'partnership_model' as const,
      slug: 'custom-solutions',
      heroMediaId: SEED_IDS.media.customOemHero,
      sortOrder: 1,
      isPublished: true,
    },
    {
      id: SEED_IDS.solutions.standardOem,
      solutionKind: 'partnership_model' as const,
      slug: 'standard-oem',
      heroMediaId: SEED_IDS.media.ampModulesCover,
      sortOrder: 2,
      isPublished: true,
    },
    {
      id: SEED_IDS.solutions.howWePartner,
      solutionKind: 'partnership_model' as const,
      slug: 'how-we-partner',
      heroMediaId: SEED_IDS.media.customOemHero,
      sortOrder: 3,
      isPublished: true,
    },
    {
      id: SEED_IDS.solutions.pricing,
      solutionKind: 'partnership_model' as const,
      slug: 'pricing',
      heroMediaId: SEED_IDS.media.customOemHero,
      sortOrder: 4,
      isPublished: true,
    },
  ];
  await db.insert(schema.solutions).values(solutionRows).onConflictDoNothing();

  await db
    .insert(schema.solutionTranslations)
    .values([
      {
        solutionId: SEED_IDS.solutions.commercialAudio,
        locale: 'en',
        title: 'Commercial Audio',
        subtitle:
          '24/7 networked 1U Dante racks, open-API DSP matrices, and high-efficiency Class-D OEM cores for hospitality, wellness, corporate, and retail.',
        challengeMarkdown:
          'Commercial venues demand continuous thermal reliability, 70V/100V flexibility, and remote fault monitoring.',
        approachMarkdown:
          'Our networked rack platforms and PFC modules eliminate transformer bulk while meeting strict energy standby regulations.',
        highlightsJson: ['70V/100V direct drive', 'Dual redundant Dante/AES67', 'ErP standby compliance'],
        seoTitle: 'Commercial Audio Solutions | DMOS Engineering',
        seoDescription:
          'Networked 1U rack amplifiers, DSP matrices, and Class-D OEM platforms built for hospitality, leisure, corporate, and retail venues.',
      },
      {
        solutionId: SEED_IDS.solutions.commercialAudio,
        locale: 'id',
        title: 'Audio Komersial',
        subtitle:
          'Rak 1U Dante multi-zona 24/7, matriks DSP ber-API terbuka, dan inti daya OEM Kelas-D untuk perhotelan, wellness, korporat, dan ritel.',
        challengeMarkdown:
          'Gedung komersial menuntut ketahanan termal kontinu, fleksibilitas jalur 70V/100V, serta pemantauan gangguan jarak jauh.',
        approachMarkdown:
          'Platform rak berjaringan dan modul PFC kami menghilangkan trafo berat sekaligus memenuhi regulasi efisiensi daya siaga.',
        highlightsJson: ['Penggerak langsung 70V/100V', 'Dante/AES67 redundan ganda', 'Kepatuhan siaga ErP'],
        seoTitle: 'Solusi Audio Komersial | DMOS Engineering',
        seoDescription:
          'Amplifier rak jaringan 1U, matriks DSP, dan modul OEM Kelas-D untuk perhotelan, kebugaran, perkantoran, dan ritel.',
      },
      {
        solutionId: SEED_IDS.solutions.livePerformance,
        locale: 'en',
        title: 'Live Performance',
        subtitle:
          'High-headroom Class-D OEM modules, 96 kHz FIR protection DSP, and redundant 1U networked racks for touring, theatres, studios, and portable PA.',
        challengeMarkdown:
          'Touring systems face unstable generator mains, high ambient heat, and demanding crest factors.',
        approachMarkdown:
          'Universal active PFC and precision thermal limiting keep line arrays consistent from 85 VAC to 265 VAC.',
        highlightsJson: ['85–265 VAC universal mains', '96 kHz FIR DSP protection', 'High peak voltage swing'],
        seoTitle: 'Live Performance & Pro Audio Solutions | DMOS Engineering',
        seoDescription:
          'High-density Class-D OEM amplifier modules, 1U networked venue racks, and ArrayLink live control software for touring, theatres, studios, and portable PA.',
      },
      {
        solutionId: SEED_IDS.solutions.livePerformance,
        locale: 'id',
        title: 'Pertunjukan Langsung',
        subtitle:
          'Modul OEM Kelas-D ber-headroom tinggi, DSP proteksi FIR 96 kHz, dan rak jaringan 1U redundan untuk konser tur, teater, studio, dan PA portabel.',
        challengeMarkdown:
          'Sistem tur menghadapi tegangan generator tidak stabil, suhu lingkungan tinggi, dan beban dinamis ekstrem.',
        approachMarkdown:
          'PFC aktif universal serta pembatas termal presisi menjaga konsistensi line-array dari 85 VAC hingga 265 VAC.',
        highlightsJson: ['Jala universal 85–265 VAC', 'Proteksi DSP FIR 96 kHz', 'Ayunan tegangan puncak tinggi'],
        seoTitle: 'Solusi Pertunjukan Langsung & Pro Audio | DMOS Engineering',
        seoDescription:
          'Modul amplifier OEM Kelas-D berdensitas tinggi, rak jaringan 1U, dan perangkat lunak ArrayLink untuk konser tur, teater, studio, dan PA portabel.',
      },
      {
        solutionId: SEED_IDS.solutions.residentialAudio,
        locale: 'en',
        title: 'Residential Audio',
        subtitle:
          'Silent fanless OEM modules, hybrid indoor/outdoor 1U racks, and browser-based multi-zone DSP for modern living and private cinema.',
        challengeMarkdown:
          'Architectural subwoofers and home theaters require zero mechanical fan noise inside tight wall cavities.',
        approachMarkdown:
          'High-efficiency passive-convection topologies deliver clean low-frequency control without audible artifacts.',
        highlightsJson: ['Fanless silent cooling', '> 119 dBA dynamic range', 'Compact sealed enclosure fit'],
        seoTitle: 'Residential Audio Solutions | DMOS Engineering',
        seoDescription:
          'Fanless Class-D OEM amplifier modules, hybrid 1U multi-zone racks, and ZoneCore WebUI for residential audio and home cinema.',
      },
      {
        solutionId: SEED_IDS.solutions.residentialAudio,
        locale: 'id',
        title: 'Audio Residensial',
        subtitle:
          'Modul OEM senyap tanpa kipas, rak 1U hibrida indoor/outdoor, dan kontrol DSP multi-zona berbasis browser untuk hunian modern dan home cinema.',
        challengeMarkdown:
          'Subwoofer arsitektural dan ruang teater rumah mensyaratkan nol kebisingan kipas di dalam rongga dinding sempit.',
        approachMarkdown:
          'Topologi konveksi pasif efisiensi tinggi menghadirkan kontrol bas bersih tanpa gangguan akustik.',
        highlightsJson: ['Pendinginan pasif tanpa kipas', 'Jangkauan dinamis > 119 dBA', 'Ringkas untuk kabinet tertutup'],
        seoTitle: 'Solusi Audio Residensial | DMOS Engineering',
        seoDescription:
          'Modul amplifier OEM Kelas-D tanpa kipas, rak 1U multi-zona, dan ZoneCore WebUI untuk audio residensial dan home cinema.',
      },
      {
        solutionId: SEED_IDS.solutions.customSolutions,
        locale: 'en',
        title: 'Custom Solutions (ODM / Co-Development)',
        subtitle: 'Bespoke electronic platforms co-engineered around your mechanical & acoustic IP.',
        challengeMarkdown:
          'Differentiated loudspeaker brands often outgrow off-the-shelf module footprints and generic control interfaces.',
        approachMarkdown:
          'Our hardware, firmware, and EMC engineers co-develop proprietary boards from schematic capture through global safety certification.',
        highlightsJson: ['Dedicated hardware & firmware R&D', 'EMC/UL/CE compliance ownership', 'Long-term lifecycle supply'],
        seoTitle: 'Custom OEM/ODM Co-Development | DMOS Engineering',
        seoDescription: 'Co-develop custom power electronics and DSP platforms with DMOS Engineering.',
      },
      {
        solutionId: SEED_IDS.solutions.customSolutions,
        locale: 'id',
        title: 'Solusi Kustom (ODM / Co-Development)',
        subtitle: 'Platform elektronika khusus yang dirancang bersama mengikuti spesifikasi mekanis & akustik Anda.',
        challengeMarkdown:
          'Merek audio unggulan sering membutuhkan dimensi PCB, antarmuka kontrol, dan karakter daya di luar modul standar.',
        approachMarkdown:
          'Tim R&D perangkat keras, firmware, dan EMC kami bermitra mulai dari desain skematik hingga sertifikasi keselamatan global.',
        highlightsJson: ['R&D perangkat keras & firmware khusus', 'Pendampingan uji EMC/UL/CE', 'Jaminan pasokan jangka panjang'],
        seoTitle: 'Solusi Kustom OEM/ODM | DMOS Engineering',
        seoDescription: 'Pengembangan bersama platform elektronika daya dan DSP kustom.',
      },
      {
        solutionId: SEED_IDS.solutions.standardOem,
        locale: 'en',
        title: 'Standard OEM Modules',
        subtitle: 'Pre-certified off-the-shelf amplification modules to accelerate time-to-market.',
        challengeMarkdown:
          'Developing safety-certified power stages from scratch can add 12–18 months to a loudspeaker launch cycle.',
        approachMarkdown:
          'Select proven DMO standard modules with complete CAD packages, datasheets, and pre-compliance test reports ready for immediate integration.',
        highlightsJson: ['Immediate engineering samples', 'Complete 3D STEP CAD & datasheets', 'Predictable volume pricing'],
        seoTitle: 'Standard OEM Partnership | DMOS Engineering',
        seoDescription: 'Pre-certified standard OEM amplifier modules for fast product launches.',
      },
      {
        solutionId: SEED_IDS.solutions.standardOem,
        locale: 'id',
        title: 'Modul OEM Standar',
        subtitle: 'Modul amplifikasi siap pakai dan pra-tersertifikasi untuk mempercepat peluncuran produk.',
        challengeMarkdown:
          'Membangun tahap daya tersertifikasi keselamatan dari nol dapat memperpanjang jadwal rilis produk hingga 12–18 bulan.',
        approachMarkdown:
          'Pilih modul standar DMO yang terbukti andal lengkap dengan file CAD 3D, datasheet, dan laporan uji kepatuhan siap integrasi.',
        highlightsJson: ['Sampel engineering siap kirim', 'Paket lengkap CAD 3D & datasheet', 'Struktur harga volume transparan'],
        seoTitle: 'Kemitraan Modul OEM Standar | DMOS Engineering',
        seoDescription: 'Modul amplifier OEM standar pra-tersertifikasi untuk peluncuran produk lebih cepat.',
      },
      {
        solutionId: SEED_IDS.solutions.howWePartner,
        locale: 'en',
        title: 'How We Partner',
        subtitle: 'Transparent 4-stage engineering engagement from feasibility to mass production.',
        challengeMarkdown:
          'OEM hardware partnerships require clear milestones, DFM discipline, and aligned quality metrics.',
        approachMarkdown:
          'Every project follows four audited gates: Architecture Feasibility -> EVT/DVT Validation -> Pre-Compliance & Pilot Run -> ISO Mass Production.',
        highlightsJson: ['Stage-gate engineering reviews', '100% automated end-of-line testing', 'Dedicated OEM account engineers'],
        seoTitle: 'How We Partner | DMOS Engineering',
        seoDescription: 'Explore DMOS Engineering 4-stage OEM & Custom Co-Development workflow.',
      },
      {
        solutionId: SEED_IDS.solutions.howWePartner,
        locale: 'id',
        title: 'Cara Kami Bermitra',
        subtitle: 'Alur kerja engineering 4 tahap yang transparan dari studi kelayakan hingga produksi massal.',
        challengeMarkdown:
          'Kemitraan perangkat keras OEM membutuhkan tahapan terukur, disiplin DFM, serta standar mutu yang selaras.',
        approachMarkdown:
          'Setiap proyek melewati empat gerbang verifikasi: Studi Arsitektur -> Validasi EVT/DVT -> Uji Pra-Kepatuhan & Pilot -> Produksi Massal ISO.',
        highlightsJson: ['Review engineering bertahap', '100% pengujian otomatis akhir lini', 'Engineer akun OEM khusus'],
        seoTitle: 'Cara Kami Bermitra | DMOS Engineering',
        seoDescription: 'Pelajari alur kerja 4 tahap kemitraan OEM & Co-Development DMOS Engineering.',
      },
      {
        solutionId: SEED_IDS.solutions.pricing,
        locale: 'en',
        title: 'Pricing & Commercial Approach',
        subtitle:
          'Transparent B2B quoting anchored to your power specifications, target cost, engineering scope, and multi-year volume.',
        challengeMarkdown:
          'Fixed e-commerce price sheets rarely reflect real cabinet thermal limits, certification scope, or multi-year OEM volume commitments.',
        approachMarkdown:
          'Bring your target cost and application brief early — we validate technical feasibility transparently and map volume tiers with zero hidden assumptions.',
        highlightsJson: [
          'Target cost feasibility review up front',
          'Scope-driven NRE (OEM vs ODM+ vs JDM)',
          'Transparent multi-year volume pricing tiers',
        ],
        seoTitle: 'OEM & Custom Solutions Pricing | DMOS Engineering',
        seoDescription:
          'Learn how DMOS Engineering structures transparent B2B pricing for OEM modules and custom audio platforms.',
      },
      {
        solutionId: SEED_IDS.solutions.pricing,
        locale: 'id',
        title: 'Struktur Harga & Pendekatan Komersial',
        subtitle:
          'Penawaran B2B transparan berbasis spesifikasi daya, target biaya, ruang lingkup rekayasa, dan volume multi-tahun.',
        challengeMarkdown:
          'Daftar harga e-commerce statis tidak mencerminkan batasan termal kabinet, cakupan sertifikasi, maupun komitmen volume OEM multi-tahun.',
        approachMarkdown:
          'Bawa target biaya dan spesifikasi aplikasi Anda sejak awal — kami memvalidasi kelayakan teknis secara terbuka dan memetakan tier volume tanpa asumsi tersembunyi.',
        highlightsJson: [
          'Uji kelayakan target biaya sejak awal',
          'NRE terukur sesuai ruang lingkup (OEM / ODM+ / JDM)',
          'Tingkatan harga volume multi-tahun transparan',
        ],
        seoTitle: 'Struktur Harga OEM & Solusi Kustom | DMOS Engineering',
        seoDescription:
          'Pelajari cara DMOS Engineering menyusun struktur harga B2B yang transparan untuk modul OEM dan platform audio kustom.',
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(schema.solutionProducts)
    .values([
      { solutionId: SEED_IDS.solutions.livePerformance, productId: SEED_IDS.products.x2500Dsp, sortOrder: 1 },
      { solutionId: SEED_IDS.solutions.livePerformance, productId: SEED_IDS.products.x1200Pfc, sortOrder: 2 },
      { solutionId: SEED_IDS.solutions.livePerformance, productId: SEED_IDS.products.r4800Dante, sortOrder: 3 },
      { solutionId: SEED_IDS.solutions.commercialAudio, productId: SEED_IDS.products.r4800Dante, sortOrder: 1 },
      { solutionId: SEED_IDS.solutions.commercialAudio, productId: SEED_IDS.products.c88Dsp, sortOrder: 2 },
      { solutionId: SEED_IDS.solutions.commercialAudio, productId: SEED_IDS.products.x1200Pfc, sortOrder: 3 },
      { solutionId: SEED_IDS.solutions.residentialAudio, productId: SEED_IDS.products.m800Sub, sortOrder: 1 },
      { solutionId: SEED_IDS.solutions.residentialAudio, productId: SEED_IDS.products.c88Dsp, sortOrder: 2 },
      { solutionId: SEED_IDS.solutions.residentialAudio, productId: SEED_IDS.products.r4800Dante, sortOrder: 3 },
      { solutionId: SEED_IDS.solutions.standardOem, productId: SEED_IDS.products.x2500Dsp, sortOrder: 1 },
      { solutionId: SEED_IDS.solutions.standardOem, productId: SEED_IDS.products.x1200Pfc, sortOrder: 2 },
      { solutionId: SEED_IDS.solutions.standardOem, productId: SEED_IDS.products.m800Sub, sortOrder: 3 },
      { solutionId: SEED_IDS.solutions.customSolutions, productId: SEED_IDS.products.x2500Dsp, sortOrder: 1 },
      { solutionId: SEED_IDS.solutions.customSolutions, productId: SEED_IDS.products.r4800Dante, sortOrder: 2 },
      { solutionId: SEED_IDS.solutions.customSolutions, productId: SEED_IDS.products.c88Dsp, sortOrder: 3 },
    ])
    .onConflictDoNothing();

  // 9. Policy & Company Pages (`content_pages` + `content_page_translations`)
  const pageRows = [
    { id: SEED_IDS.pages.about, pageGroup: 'company' as const, slug: 'about', showInFooter: true, sortOrder: 1, isPublished: true },
    { id: SEED_IDS.pages.warranty, pageGroup: 'policy' as const, slug: 'oem-warranty-policy', showInFooter: true, sortOrder: 2, isPublished: true },
    { id: SEED_IDS.pages.rma, pageGroup: 'policy' as const, slug: 'rma-claim-procedure', showInFooter: true, sortOrder: 3, isPublished: true },
    { id: SEED_IDS.pages.isoQuality, pageGroup: 'policy' as const, slug: 'iso-quality-compliance', showInFooter: true, sortOrder: 4, isPublished: true },
    { id: SEED_IDS.pages.privacy, pageGroup: 'policy' as const, slug: 'privacy-policy', showInFooter: true, sortOrder: 5, isPublished: true },
  ];
  await db.insert(schema.contentPages).values(pageRows).onConflictDoNothing();

  await db
    .insert(schema.contentPageTranslations)
    .values([
      {
        pageId: SEED_IDS.pages.about,
        locale: 'en',
        title: 'About DMOS Engineering',
        subtitle: 'Precision power electronics, acoustic DSP, and disciplined OEM manufacturing.',
        bodyMarkdown:
          '## Engineering Built for Long-Term Partners\n\nDMOS Engineering designs and supplies Class-D amplification modules, networked rack platforms, and co-developed electronics for global professional audio brands.',
        seoTitle: 'About Us | DMOS Engineering',
        seoDescription: 'Learn about DMOS Engineering R&D, testing facilities, and OEM manufacturing heritage.',
      },
      {
        pageId: SEED_IDS.pages.about,
        locale: 'id',
        title: 'Tentang DMOS Engineering',
        subtitle: 'Elektronika daya presisi, DSP akustik, dan disiplin manufaktur OEM.',
        bodyMarkdown:
          '## Rekayasa untuk Kemitraan Jangka Panjang\n\nDMOS Engineering merancang dan memasok modul amplifikasi Kelas-D, platform rak berjaringan, serta elektronika co-development bagi merek audio profesional.',
        seoTitle: 'Tentang Kami | DMOS Engineering',
        seoDescription: 'Kenali fasilitas R&D, pengujian mutu, dan manufaktur OEM DMOS Engineering.',
      },
      {
        pageId: SEED_IDS.pages.warranty,
        locale: 'en',
        title: 'OEM Warranty Policy',
        subtitle: 'Clear hardware warranty coverage terms for authorized OEM partners.',
        bodyMarkdown:
          '## Standard 36-Month OEM Coverage\n\nAll standard DMOS Engineering amplifier modules and rack platforms carry a 36-month factory defect warranty from manufacturing date code.',
        seoTitle: 'OEM Warranty Policy | DMOS Engineering',
        seoDescription: 'Standard OEM hardware warranty policy and coverage terms.',
      },
      {
        pageId: SEED_IDS.pages.warranty,
        locale: 'id',
        title: 'Kebijakan Garansi OEM',
        subtitle: 'Ketentuan cakupan garansi perangkat keras yang transparan bagi mitra OEM resmi.',
        bodyMarkdown:
          '## Cakupan Garansi Standar OEM 36 Bulan\n\nSeluruh modul amplifier standar dan platform rak DMOS Engineering dilengkapi garansi cacat produksi selama 36 bulan sejak kode tanggal manufaktur.',
        seoTitle: 'Kebijakan Garansi OEM | DMOS Engineering',
        seoDescription: 'Ketentuan resmi garansi perangkat keras OEM DMOS Engineering.',
      },
      {
        pageId: SEED_IDS.pages.rma,
        locale: 'en',
        title: 'RMA Claim Procedure',
        subtitle: 'Structured Return Merchandise Authorization workflow for rapid turnaround.',
        bodyMarkdown:
          '## Submitting an RMA Request\n\nInclude the serial barcode, failure symptoms, and operating mains voltage when initiating an RMA ticket through our engineering support desk.',
        seoTitle: 'RMA Claim Procedure | DMOS Engineering',
        seoDescription: 'Step-by-step OEM Return Merchandise Authorization (RMA) procedure.',
      },
      {
        pageId: SEED_IDS.pages.rma,
        locale: 'id',
        title: 'Prosedur Klaim RMA',
        subtitle: 'Alur terstruktur Return Merchandise Authorization untuk penanganan cepat.',
        bodyMarkdown:
          '## Pengajuan Klaim RMA\n\nSertakan nomor seri unit, gejala kerusakan, serta tegangan kerja saat mengajukan tiket RMA ke tim dukungan teknis kami.',
        seoTitle: 'Prosedur Klaim RMA | DMOS Engineering',
        seoDescription: 'Panduan langkah demi langkah pengajuan klaim RMA OEM.',
      },
      {
        pageId: SEED_IDS.pages.isoQuality,
        locale: 'en',
        title: 'ISO Quality & Regulatory Compliance',
        subtitle: 'Traceable serial testing, RoHS/REACH compliance, and EMC verification.',
        bodyMarkdown:
          '## Zero-Defect Quality Gate\n\nEvery production module undergoes automated audio analyzer verification, high-pot safety testing, and thermal burn-in with serial-level test logs.',
        seoTitle: 'ISO Quality & Compliance | DMOS Engineering',
        seoDescription: 'Quality management standards, RoHS/REACH, and automated testing protocols.',
      },
      {
        pageId: SEED_IDS.pages.isoQuality,
        locale: 'id',
        title: 'Mutu ISO & Kepatuhan Regulasi',
        subtitle: 'Pengujian tertelusur per nomor seri, kepatuhan RoHS/REACH, serta verifikasi EMC.',
        bodyMarkdown:
          '## Gerbang Mutu Tanpa Kompromi\n\nSetiap modul produksi melewati uji analyzer audio otomatis, uji isolasi keselamatan high-pot, dan burn-in termal dengan catatan per nomor seri.',
        seoTitle: 'Mutu ISO & Kepatuhan | DMOS Engineering',
        seoDescription: 'Standar manajemen mutu ISO, kepatuhan RoHS/REACH, dan protokol pengujian.',
      },
      {
        pageId: SEED_IDS.pages.privacy,
        locale: 'en',
        title: 'Privacy Policy',
        subtitle: 'How DMOS Engineering handles B2B inquiry records and technical contact data.',
        bodyMarkdown:
          '## Data Minimization & B2B Confidentiality\n\nContact details submitted via Request-a-Quote forms are strictly used to respond to your engineering or procurement inquiry and are never sold to third parties.',
        seoTitle: 'Privacy Policy | DMOS Engineering',
        seoDescription: 'Privacy policy governing B2B inquiry and technical contact data handling.',
      },
      {
        pageId: SEED_IDS.pages.privacy,
        locale: 'id',
        title: 'Kebijakan Privasi',
        subtitle: 'Cara DMOS Engineering melindungi data kontak teknis dan permintaan penawaran B2B.',
        bodyMarkdown:
          '## Minimasi Data & Kerahasiaan B2B\n\nData kontak yang dikirimkan melalui formulir permintaan penawaran hanya digunakan untuk menindaklanjuti konsultasi teknis atau pengadaan Anda.',
        seoTitle: 'Kebijakan Privasi | DMOS Engineering',
        seoDescription: 'Kebijakan privasi pengelolaan data permintaan penawaran B2B.',
      },
    ])
    .onConflictDoNothing();

  // 10. Knowledge & Insights Articles (`articles` + `article_translations`)
  const articleRows = [
    {
      id: SEED_IDS.articles.pfcThermal,
      articleType: 'engineering_insight' as const,
      slug: 'pfc-thermal-design-class-d',
      coverMediaId: SEED_IDS.media.customOemHero,
      authorId: SEED_IDS.users.editor,
      status: 'published' as const,
      publishedAt: publishedNow,
    },
    {
      id: SEED_IDS.articles.danteIntegration,
      articleType: 'whitepaper' as const,
      slug: 'dante-aes67-oem-integration',
      coverMediaId: SEED_IDS.media.r4800Hero,
      authorId: SEED_IDS.users.editor,
      status: 'published' as const,
      publishedAt: publishedNow,
    },
  ];
  await db.insert(schema.articles).values(articleRows).onConflictDoNothing();

  await db
    .insert(schema.articleTranslations)
    .values([
      {
        articleId: SEED_IDS.articles.pfcThermal,
        locale: 'en',
        title: 'Thermal Headroom & Universal Active PFC in High-Density Class-D OEM Modules',
        excerpt:
          'How active power-factor correction stabilizes mains draw and lowers heatsink mass inside compact line-array enclosures.',
        bodyMarkdown:
          '## Why Active PFC Matters on Global Tours\n\nWhen active loudspeakers operate across 100V, 120V, and 230V mains, active PFC regulates internal bus voltage consistently while reducing RMS input current peaks.',
        readingMinutes: 5,
        seoTitle: 'Thermal & Active PFC Design in Class-D OEM Modules | DMOS Engineering',
        seoDescription: 'Engineering guide on active PFC and thermal derating in Class-D amplifier modules.',
      },
      {
        articleId: SEED_IDS.articles.pfcThermal,
        locale: 'id',
        title: 'Desain Termal & PFC Aktif Universal pada Modul OEM Kelas-D Densitas Tinggi',
        excerpt:
          'Bagaimana koreksi faktor daya aktif menstabilkan suplai jala dan menekan bobot pendingin di kabinet line-array ringkas.',
        bodyMarkdown:
          '## Pentingnya PFC Aktif pada Tur Global\n\nSaat speaker aktif beroperasi di tegangan 100V, 120V, maupun 230V, PFC aktif menjaga tegangan bus internal tetap stabil dan meredam lonjakan arus puncak.',
        readingMinutes: 5,
        seoTitle: 'Desain Termal & PFC Aktif Modul OEM Kelas-D | DMOS Engineering',
        seoDescription: 'Panduan engineering mengenai PFC aktif dan manajemen termal modul amplifier Kelas-D.',
      },
      {
        articleId: SEED_IDS.articles.danteIntegration,
        locale: 'en',
        title: 'Architecting Redundant Dante & AES67 Audio Networks for Commercial Installations',
        excerpt:
          'Best practices for PTPv2 clock synchronization, VLAN separation, and dual-port failover in 1U rack amplifiers.',
        bodyMarkdown:
          '## Designing Resilient Multi-Zone Audio Networks\n\nSeparating primary and secondary Ethernet switches prevents single-point cable faults from interrupting critical public-address announcements.',
        readingMinutes: 6,
        seoTitle: 'Redundant Dante & AES67 Network Whitepaper | DMOS Engineering',
        seoDescription: 'Technical whitepaper on redundant Dante and AES67 installation architectures.',
      },
      {
        articleId: SEED_IDS.articles.danteIntegration,
        locale: 'id',
        title: 'Merancang Jaringan Audio Dante & AES67 Redundan untuk Instalasi Komersial',
        excerpt:
          'Praktik terbaik sinkronisasi clock PTPv2, segmentasi VLAN, dan failover port ganda pada amplifier rak 1U.',
        bodyMarkdown:
          '## Membangun Jaringan Audio Multi-Zona yang Tangguh\n\nPemisahan switch Ethernet primer dan sekunder mencegah gangguan kabel tunggal memutus sistem tata suara gedung.',
        readingMinutes: 6,
        seoTitle: 'Whitepaper Jaringan Dante & AES67 Redundan | DMOS Engineering',
        seoDescription: 'Whitepaper teknis perancangan jaringan audio komersial Dante dan AES67 redundan.',
      },
    ])
    .onConflictDoNothing();

  // 11. Site Settings (`site_settings`)
  const settingRows = [
    {
      key: 'company_profile',
      valueJson: {
        brandName: 'DMOS Engineering',
        legalName: 'PT DMOS Engineering Indonesia',
        headquarters: 'Surabaya & Jakarta, Indonesia',
        supportEmail: 'support@dmosengineering.com',
        salesEmail: 'sales@dmosengineering.com',
        salesContactName: 'Ulung',
        salesPhone: '+62 857-0200-2636',
        supportContactName: 'Didiek',
        supportPhone: '+62 812-2967-2600',
        phone: '+62 857-0200-2636',
      },
    },
    {
      key: 'seo_defaults',
      valueJson: {
        defaultLocale: 'en',
        titleTemplateEn: '%s | DMOS Engineering',
        titleTemplateId: '%s | DMOS Engineering Indonesia',
      },
    },
    {
      key: 'inquiry_routing',
      valueJson: {
        referencePrefix: 'DMO',
        notifyOnNewInquiry: true,
        autoAcknowledgeSender: false,
      },
    },
  ];
  await db.insert(schema.siteSettings).values(settingRows).onConflictDoNothing();

  // 12. Sample Historical Slug Redirect (`slug_redirects`)
  const redirectRows = [
    {
      id: SEED_IDS.redirects.x2000Legacy,
      entityType: 'product' as const,
      oldPath: '/products/x2000-legacy',
      newPath: '/products/x-pro-series/dmo-x2500-dsp',
    },
  ];
  await db.insert(schema.slugRedirects).values(redirectRows).onConflictDoNothing();

  // 13. Initial Non-PII Audit Log Entry (`audit_logs`)
  const summary: SeedSummary = {
    users: userRows.length,
    mediaAssets: mediaRows.length,
    categories: rootCategories.length + childCategories.length,
    specGroups: specGroupRows.length,
    products: productRows.length,
    productSpecifications: specEntries.length,
    productDocuments: docRows.length,
    solutions: solutionRows.length,
    contentPages: pageRows.length,
    articles: articleRows.length,
    siteSettings: settingRows.length,
    slugRedirects: redirectRows.length,
  };

  await db
    .insert(schema.auditLogs)
    .values({
      id: SEED_IDS.audit.initialSeed,
      actorUserId: SEED_IDS.users.superAdmin,
      action: 'system.seed_completed',
      entityType: 'system',
      entityId: 'm1-3-seed',
      metadataJson: { summary },
      ipAddress: '127.0.0.1',
    })
    .onConflictDoNothing();

  return summary;
}

async function runCli(): Promise<void> {
  const verifyPglite = process.argv.includes('--verify-pglite');

  if (verifyPglite) {
    const [{ PGlite }, { drizzle: drizzlePglite }, { migrate: migratePglite }] = await Promise.all([
      import('@electric-sql/pglite'),
      import('drizzle-orm/pglite'),
      import('drizzle-orm/pglite/migrator'),
    ]);

    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const migrationsFolder = path.resolve(currentDir, '../../drizzle');
    const client = new PGlite();

    try {
      const db = drizzlePglite(client, { schema });
      await migratePglite(db, { migrationsFolder });
      const summary = await seedDatabase(db, { argon2MemoryKiB: 16_384 });
      console.info('[seed:verify-pglite] Bilingual seed verified cleanly:', JSON.stringify(summary));
    } finally {
      await client.close();
    }
    return;
  }

  const db = getDb();
  try {
    const summary = await seedDatabase(db);
    console.info('[seed] Bilingual database seed completed:', JSON.stringify(summary));
  } finally {
    await closeDb();
  }
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  runCli().catch((err: unknown) => {
    const errName = err instanceof Error ? err.name : 'SeedError';
    console.error(`[seed] Seeding failed (${errName}).`);
    process.exitCode = 1;
  });
}
