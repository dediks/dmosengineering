import type { SupportedLocale } from '../../i18n/config.ts';

export type PartneringSlug = 'custom-solutions' | 'standard-oem' | 'how-we-partner' | 'pricing';

export interface CustomTierItem {
  readonly code: 'ODM' | 'ODM+' | 'JDM';
  readonly title: string;
  readonly summary: string;
  readonly bestFor: string;
  readonly horizon: string;
  readonly deliverables: readonly string[];
  readonly featured?: boolean;
}

export interface ComparisonRow {
  readonly dimension: string;
  readonly odm: string;
  readonly odmPlus: string;
  readonly jdm: string;
}

export interface PillarCard {
  readonly code: string;
  readonly title: string;
  readonly description: string;
  readonly badge?: string;
}

export interface ModuleFamilyCard {
  readonly series: string;
  readonly powerRange: string;
  readonly fit: string;
  readonly specs: string;
  readonly href: string;
}

export interface CustomSolutionsShowcase {
  readonly kind: 'custom-solutions';
  readonly tiersEyebrow: string;
  readonly tiersHeading: string;
  readonly tiersIntro: string;
  readonly tiers: readonly CustomTierItem[];
  readonly matrixEyebrow: string;
  readonly matrixHeading: string;
  readonly matrixRows: readonly ComparisonRow[];
  readonly standardEyebrow: string;
  readonly standardHeading: string;
  readonly standardQuote: string;
  readonly standardPillars: readonly PillarCard[];
  readonly segmentsHeading: string;
  readonly segments: readonly {
    readonly slug: 'residential-audio' | 'commercial-audio' | 'live-performance';
    readonly title: string;
    readonly summary: string;
  }[];
}

export interface StandardOemShowcase {
  readonly kind: 'standard-oem';
  readonly audienceEyebrow: string;
  readonly audienceHeading: string;
  readonly audienceLead: string;
  readonly brandOwnsTitle: string;
  readonly brandOwns: readonly string[];
  readonly dmosSuppliesTitle: string;
  readonly dmosSupplies: readonly string[];
  readonly coreEyebrow: string;
  readonly coreHeading: string;
  readonly coreIntro: string;
  readonly coreTechs: readonly PillarCard[];
  readonly protectionTitle: string;
  readonly protectionItems: readonly string[];
  readonly telemetryTitle: string;
  readonly telemetryItems: readonly string[];
  readonly familiesEyebrow: string;
  readonly familiesHeading: string;
  readonly familiesIntro: string;
  readonly families: readonly ModuleFamilyCard[];
}

export interface HowWePartnerShowcase {
  readonly kind: 'how-we-partner';
  readonly pressuresEyebrow: string;
  readonly pressuresHeading: string;
  readonly pressuresIntro: string;
  readonly pressures: readonly PillarCard[];
  readonly stagesEyebrow: string;
  readonly stagesHeading: string;
  readonly stagesIntro: string;
  readonly stages: readonly PillarCard[];
  readonly qualityEyebrow: string;
  readonly qualityHeading: string;
  readonly qualityStatement: string;
  readonly qualityMetrics: readonly {
    readonly value: string;
    readonly label: string;
    readonly detail: string;
  }[];
  readonly pricingLinkLabel: string;
  readonly qualityLinkLabel: string;
}

export interface PricingShowcase {
  readonly kind: 'pricing';
  readonly philosophyEyebrow: string;
  readonly philosophyHeading: string;
  readonly philosophyLead: string;
  readonly philosophyBody: string;
  readonly driversEyebrow: string;
  readonly driversHeading: string;
  readonly drivers: readonly PillarCard[];
  readonly quoteEyebrow: string;
  readonly quoteHeading: string;
  readonly quoteIntro: string;
  readonly quoteAssumptions: readonly PillarCard[];
  readonly compareEyebrow: string;
  readonly compareHeading: string;
  readonly compareCards: readonly {
    readonly badge: string;
    readonly title: string;
    readonly description: string;
    readonly href: string;
    readonly linkLabel: string;
  }[];
}

export type PartneringShowcaseConfig =
  | CustomSolutionsShowcase
  | StandardOemShowcase
  | HowWePartnerShowcase
  | PricingShowcase;

export interface PartneringFallbackMetadata {
  readonly slug: PartneringSlug;
  readonly title: string;
  readonly subtitle: string;
  readonly challengeMarkdown: string;
  readonly approachMarkdown: string;
  readonly highlights: readonly string[];
  readonly seoTitle: string;
  readonly seoDescription: string;
}

const PARTNERING_SHOWCASES: Readonly<
  Record<PartneringSlug, Readonly<Record<SupportedLocale, PartneringShowcaseConfig>>>
> = {
  'custom-solutions': {
    en: {
      kind: 'custom-solutions',
      tiersEyebrow: 'Three Engagement Tiers',
      tiersHeading: 'Scalable customization from fast-track ODM to full JDM',
      tiersIntro:
        'Start from field-proven DMOS amplification platforms or co-engineer a bespoke architecture from schematic capture through global compliance.',
      tiers: [
        {
          code: 'ODM',
          title: 'Original Design Manufacturing',
          summary:
            'Proven DMOS amplification and DSP platforms delivered with your brand cosmetics, control firmware branding, and production packaging.',
          bestFor: 'Brands needing a reliable, certified platform with the fastest path to market.',
          horizon: 'Fastest time-to-market',
          deliverables: [
            'Pre-validated power & Class-D core',
            'Branded cosmetics, silkscreen & UI skin',
            'Pre-compliance EMC & safety dossier',
          ],
        },
        {
          code: 'ODM+',
          title: 'Adapted Platform Engineering',
          summary:
            'Tailored hardware and firmware adaptations built on our proven cores — custom I/O plates, power scaling, DSP presets, or mechanical footprints.',
          bestFor: 'Brands wanting a distinctly differentiated product without full blank-sheet NRE.',
          horizon: 'Balanced speed & uniqueness',
          deliverables: [
            'Custom mechanical envelope & connector plate',
            'Tailored power rails, DSP blocks & telemetry',
            'Dedicated EVT/DVT verification & pilot run',
          ],
          featured: true,
        },
        {
          code: 'JDM',
          title: 'Joint Development Manufacturing',
          summary:
            'Ground-up electronic, firmware, and thermal architecture co-engineered to match unique acoustic targets, industrial design, and proprietary UX.',
          bestFor: 'Flagship programs with unique performance specifications and multi-year volume.',
          horizon: 'Full proprietary architecture',
          deliverables: [
            'Bespoke schematic, PCB & thermal layout',
            'Custom control protocol, DSP & network stack',
            'Full UL/CE/FCC compliance & lifecycle ownership',
          ],
        },
      ],
      matrixEyebrow: 'Tier Comparison',
      matrixHeading: 'Choosing the right depth for your roadmap',
      matrixRows: [
        {
          dimension: 'Core Platform',
          odm: 'Proven DMOS platform',
          odmPlus: 'Proven core + tailored modules',
          jdm: 'Custom-engineered from scratch',
        },
        {
          dimension: 'Cosmetics & Mechanics',
          odm: 'Branded front/rear & labeling',
          odmPlus: 'Adapted plate, heatsink & I/O',
          jdm: 'Fully bespoke enclosure & PCB',
        },
        {
          dimension: 'DSP & Control UX',
          odm: 'Standard presets + brand skin',
          odmPlus: 'Custom DSP blocks & control API',
          jdm: 'Proprietary firmware & ecosystem',
        },
        {
          dimension: 'Compliance Ownership',
          odm: 'Existing pre-certified baseline',
          odmPlus: 'Delta EMC & safety verification',
          jdm: 'Full global UL / CE / FCC certification',
        },
        {
          dimension: 'Engineering Investment',
          odm: 'Minimal NRE',
          odmPlus: 'Scoped adaptation NRE',
          jdm: 'Milestone-based joint R&D program',
        },
      ],
      standardEyebrow: 'Consistent Engineering Discipline',
      standardHeading: 'The level of customization changes. The standard behind it does not.',
      standardQuote:
        'Whether you launch on an accelerated ODM platform or co-develop a ground-up JDM flagship, every unit ships under the same thermal margin, automated end-of-line testing, and long-term supply commitment.',
      standardPillars: [
        {
          code: '01',
          title: 'Single Engineering Bar',
          description:
            'Identical derating, acoustic noise floor, and protection verification across ODM, ODM+, and JDM programs.',
          badge: 'Design-In Reliability',
        },
        {
          code: '02',
          title: 'Unified Supply Chain',
          description:
            'Qualified multi-source components, BOM lifecycle tracking, and strict batch serial traceability.',
          badge: 'Supply Continuity',
        },
        {
          code: '03',
          title: 'Focus on Your Brand',
          description:
            'Your team stays focused on transducers, acoustics, industrial design, and market presence while we own power electronics.',
          badge: 'Core Competency',
        },
      ],
      segmentsHeading: 'Custom platforms engineered across three pro-audio segments',
      segments: [
        {
          slug: 'residential-audio',
          title: 'Residential Audio',
          summary: 'Silent fanless cinema, architectural subwoofers, and outdoor multi-zone systems.',
        },
        {
          slug: 'commercial-audio',
          title: 'Commercial Audio',
          summary: '24/7 hospitality, corporate, education, retail, and 70V/100V networked racks.',
        },
        {
          slug: 'live-performance',
          title: 'Live Performance',
          summary: 'High-headroom touring line arrays, stage monitors, and portable PA modules.',
        },
      ],
    },
    id: {
      kind: 'custom-solutions',
      tiersEyebrow: 'Tiga Tingkat Kemitraan',
      tiersHeading: 'Kustomisasi skalabel dari ODM cepat hingga JDM penuh',
      tiersIntro:
        'Mulai dari platform amplifikasi DMOS yang telah teruji di lapangan atau rancang bersama arsitektur khusus mulai dari skematik hingga sertifikasi global.',
      tiers: [
        {
          code: 'ODM',
          title: 'Original Design Manufacturing',
          summary:
            'Platform amplifikasi dan DSP DMOS teruji dengan tampilan kosmetik merek Anda, identitas antarmuka, serta kemasan produksi siap jual.',
          bestFor: 'Merek yang membutuhkan platform andal tersertifikasi dengan peluncuran tercepat.',
          horizon: 'Waktu rilis tercepat',
          deliverables: [
            'Inti daya & Class-D tervalidasi',
            'Kosmetik, sablon panel & skin UI merek Anda',
            'Dokumen pra-kepatuhan EMC & keselamatan',
          ],
        },
        {
          code: 'ODM+',
          title: 'Rekayasa Adaptasi Platform',
          summary:
            'Adaptasi perangkat keras dan firmware di atas inti teruji — panel konektor I/O kustom, penskalaan daya, preset DSP, atau dimensi mekanis khusus.',
          bestFor: 'Merek yang menginginkan produk unik tanpa biaya dan kompleksitas desain 100% dari nol.',
          horizon: 'Seimbang antara kecepatan & diferensiasi',
          deliverables: [
            'Dimensi mekanis & panel I/O disesuaikan',
            'Rel daya, blok DSP & telemetri kustom',
            'Validasi EVT/DVT khusus & uji produksi pilot',
          ],
          featured: true,
        },
        {
          code: 'JDM',
          title: 'Joint Development Manufacturing',
          summary:
            'Arsitektur elektronika, firmware, dan termal yang dirancang dari nol untuk memenuhi target akustik, desain industri, dan UX eksklusif merek Anda.',
          bestFor: 'Program unggulan dengan spesifikasi performa khusus dan komitmen volume multi-tahun.',
          horizon: 'Arsitektur eksklusif penuh',
          deliverables: [
            'Desain skematik, PCB & termal khusus',
            'Protokol kontrol, DSP & jaringan kustom',
            'Sertifikasi global UL/CE/FCC & jaminan siklus hidup',
          ],
        },
      ],
      matrixEyebrow: 'Perbandingan Tier',
      matrixHeading: 'Memilih kedalaman rekayasa sesuai peta jalan produk Anda',
      matrixRows: [
        {
          dimension: 'Basis Platform',
          odm: 'Platform DMOS teruji',
          odmPlus: 'Inti teruji + modul adaptasi',
          jdm: 'Dirancang khusus dari nol',
        },
        {
          dimension: 'Kosmetik & Mekanikal',
          odm: 'Panel & penandaan merek',
          odmPlus: 'Adaptasi pelat, heatsink & I/O',
          jdm: 'Kabinet & PCB sepenuhnya kustom',
        },
        {
          dimension: 'DSP & Pengalaman Kontrol',
          odm: 'Preset standar + skin merek',
          odmPlus: 'Blok DSP & API kontrol kustom',
          jdm: 'Firmware & ekosistem eksklusif',
        },
        {
          dimension: 'Cakupan Sertifikasi',
          odm: 'Basis pra-tersertifikasi',
          odmPlus: 'Verifikasi delta EMC & keselamatan',
          jdm: 'Sertifikasi penuh UL / CE / FCC',
        },
        {
          dimension: 'Investasi Rekayasa',
          odm: 'NRE minimal',
          odmPlus: 'NRE adaptasi terukur',
          jdm: 'Program R&D bersama bertahap',
        },
      ],
      standardEyebrow: 'Disiplin Rekayasa Konsisten',
      standardHeading: 'Tingkat kustomisasi berubah. Standar rekayasa di baliknya tidak.',
      standardQuote:
        'Baik meluncurkan produk lewat jalur ODM cepat maupun pengembangan bersama JDM penuh, setiap unit diproduksi dengan margin termal, pengujian otomatis akhir lini, dan komitmen pasokan jangka panjang yang sama.',
      standardPillars: [
        {
          code: '01',
          title: 'Satu Standar Rekayasa',
          description:
            'Margin derating komponen, tingkat derau akustik, dan verifikasi proteksi yang sama di semua program ODM, ODM+, dan JDM.',
          badge: 'Keandalan Sejak Desain',
        },
        {
          code: '02',
          title: 'Rantai Pasok Terintegrasi',
          description:
            'Komponen multi-sumber terkualifikasi, pemantauan siklus hidup BOM, dan keterlacakan nomor seri per batch.',
          badge: 'Kontinuitas Pasokan',
        },
        {
          code: '03',
          title: 'Fokus pada Kekuatan Merek',
          description:
            'Tim Anda tetap fokus pada transduser, akustik, desain industri, dan pasar sementara kami menangani elektronika daya.',
          badge: 'Kompetensi Inti',
        },
      ],
      segmentsHeading: 'Platform kustom untuk tiga segmen utama audio profesional',
      segments: [
        {
          slug: 'residential-audio',
          title: 'Audio Residensial',
          summary: 'Home cinema senyap tanpa kipas, subwoofer arsitektural, dan audio multi-zona.',
        },
        {
          slug: 'commercial-audio',
          title: 'Audio Komersial',
          summary: 'Perhotelan 24/7, korporasi, pendidikan, ritel, dan rak berjaringan 70V/100V.',
        },
        {
          slug: 'live-performance',
          title: 'Pertunjukan Langsung',
          summary: 'Line array tur ber-headroom tinggi, monitor panggung, dan PA portabel.',
        },
      ],
    },
  },

  'standard-oem': {
    en: {
      kind: 'standard-oem',
      audienceEyebrow: 'Built for Audio Brands with In-House Engineering',
      audienceHeading: 'Pre-certified amplifier modules ready to embed into your cabinets',
      audienceLead:
        'Designed for loudspeaker and pro-audio manufacturers who handle their own acoustics, industrial enclosures, DSP voicing, and final system certification — and want a proven power core without 12–18 months of PSU and Class-D R&D.',
      brandOwnsTitle: 'What Your Engineering Team Owns',
      brandOwns: [
        'Transducer selection, acoustic enclosure & cabinet styling',
        'Custom DSP voicing, front-end control & brand software',
        'Final loudspeaker assembly & product-level compliance',
      ],
      dmosSuppliesTitle: 'What DMOS Engineering Supplies',
      dmosSupplies: [
        'Co-designed Class-D power stage + universal PFC SMPS modules',
        'Complete 3D STEP CAD, thermal guidelines & pre-compliance data',
        'Immediate engineering samples & predictable volume supply',
      ],
      coreEyebrow: 'Co-Designed Core Architecture',
      coreHeading: 'Amplifier stage and power supply engineered together from day one',
      coreIntro:
        'Rather than pairing off-the-shelf power supplies with separate amplifier boards, every DMOS OEM module integrates switching topology, thermal dissipation, and universal mains conditioning on one cohesive architecture.',
      coreTechs: [
        {
          code: 'AMP',
          title: 'High-Density Class-D Amplification Stage',
          description:
            'High-efficiency switching output stage engineered for low distortion, >119 dBA dynamic headroom, and consistent load control into reactive multi-way and bridged loads.',
          badge: '> 90% Efficiency · Ultra-Low THD+N',
        },
        {
          code: 'PSU',
          title: 'Universal Active PFC Power Supply (85–265 VAC)',
          description:
            'Integrated switch-mode power supply with active Power Factor Correction and low-power standby converter — enabling one global hardware SKU across 100V, 120V, and 230V regions.',
          badge: '85–265 VAC · Active PFC · <0.5 W Standby',
        },
      ],
      protectionTitle: 'Built-in Hardware Protection',
      protectionItems: [
        'Output short-circuit & instantaneous over-current protection',
        'DC offset detection & speaker load disconnect safeguard',
        'Mains undervoltage / overvoltage brownout resilience',
        'Progressive thermal foldback & smart overload limiting',
      ],
      telemetryTitle: 'Host Monitoring & Control Signals',
      telemetryItems: [
        'Protect / Disable (mute) logic interface for host MCU/DSP',
        'Analog/digital temperature warning & heatsink telemetry',
        'Per-channel clip & limiter activity indicator outputs',
        'Auxiliary regulated DC supply rails for your DSP front-end',
      ],
      familiesEyebrow: 'Standard OEM Hardware Families',
      familiesHeading: 'Unified architectural discipline across every power tier',
      familiesIntro:
        'Select the output power, channel count, and form factor that match your active speaker or installation product line.',
      families: [
        {
          series: 'M-Compact Series',
          powerRange: '400 W – 800 W',
          fit: 'Compact active monitors, sealed architectural subwoofers, and convection-cooled cabinets.',
          specs: 'Fanless thermal option · Compact sealed-box footprint',
          href: '/products/m-compact-series',
        },
        {
          series: 'X-Pro Series',
          powerRange: '1200 W – 2500 W',
          fit: 'Two-way & three-way active PA loudspeakers, line arrays, and touring stage monitors.',
          specs: '2-Ch bridged / bi-amp · Optional 96 kHz FIR DSP',
          href: '/products/x-pro-series',
        },
        {
          series: 'Rack Platforms',
          powerRange: 'Up to 4 × 1200 W (1U)',
          fit: 'Multi-zone commercial venues, hospitality installations, and touring amplifier racks.',
          specs: 'Lo-Z & 70V/100V direct drive · Dual redundant Dante/AES67',
          href: '/products/rack-amplifiers',
        },
        {
          series: 'System Controllers',
          powerRange: 'Matrix DSP & Telemetry',
          fit: 'Centralized zoning, speaker preset management, and multi-amplifier network supervision.',
          specs: 'WebUI & Desktop control · GPIO / network API',
          href: '/products/controllers',
        },
      ],
    },
    id: {
      kind: 'standard-oem',
      audienceEyebrow: 'Dirancang untuk Merek Audio dengan Tim R&D Internal',
      audienceHeading: 'Modul amplifier pra-tersertifikasi siap ditanam ke kabinet Anda',
      audienceLead:
        'Ditujukan bagi produsen speaker aktif dan audio profesional yang menangani akustik, desain kabinet, voicing DSP, dan sertifikasi produk akhir secara internal — tanpa perlu menghabiskan 12–18 bulan merancang PSU dan tahap daya dari nol.',
      brandOwnsTitle: 'Yang Dipegang Tim Engineering Anda',
      brandOwns: [
        'Pemilihan transduser, akustik & desain kabinet produk',
        'Voicing DSP kustom, kontrol panel & software merek Anda',
        'Perakitan speaker akhir & sertifikasi level produk',
      ],
      dmosSuppliesTitle: 'Yang Dipasok DMOS Engineering',
      dmosSupplies: [
        'Modul tahap daya Class-D + SMPS PFC universal terintegrasi',
        'Paket lengkap CAD 3D STEP, panduan termal & data pra-kepatuhan',
        'Sampel engineering siap kirim & pasokan volume terukur',
      ],
      coreEyebrow: 'Arsitektur Inti Terintegrasi',
      coreHeading: 'Tahap amplifier dan catu daya dirancang menyatu sejak hari pertama',
      coreIntro:
        'Alih-alih mencocokkan catu daya terpisah dengan papan amplifier generik, setiap modul OEM DMOS menyatukan topologi switching, pembuangan termal, dan catu daya jala universal dalam satu arsitektur utuh.',
      coreTechs: [
        {
          code: 'AMP',
          title: 'Tahap Amplifikasi Class-D Berdensitas Tinggi',
          description:
            'Tahap keluaran switching efisiensi tinggi dengan distorsi sangat rendah, rentang dinamis >119 dBA, dan kontrol beban stabil untuk speaker multi-way maupun mode bridge.',
          badge: 'Efisiensi > 90% · THD+N Sangat Rendah',
        },
        {
          code: 'PSU',
          title: 'Catu Daya SMPS Active PFC Universal (85–265 VAC)',
          description:
            'Catu daya switching terintegrasi dengan koreksi faktor daya aktif (PFC) dan konverter siaga daya rendah — memungkinkan satu SKU perangkat keras untuk pasar global 100V–240V.',
          badge: '85–265 VAC · Active PFC · Siaga <0,5 W',
        },
      ],
      protectionTitle: 'Proteksi Perangkat Keras Bawaan',
      protectionItems: [
        'Proteksi hubung singkat keluaran & arus lebih seketika',
        'Deteksi tegangan DC & pemutus pengaman beban speaker',
        'Ketahanan tegangan jala rendah/tinggi (brownout resilience)',
        'Pembatasan termal progresif & proteksi beban lebih cerdas',
      ],
      telemetryTitle: 'Sinyal Monitoring & Kontrol Host',
      telemetryItems: [
        'Antarmuka logika Protect / Disable (mute) untuk MCU/DSP Anda',
        'Sinyal peringatan suhu & telemetri termal heatsink',
        'Indikator clip & aktivitas limiter per kanal',
        'Rel catu daya DC bantu teregulasi untuk papan DSP Anda',
      ],
      familiesEyebrow: 'Keluarga Modul OEM Standar',
      familiesHeading: 'Satu standar arsitektur di seluruh rentang daya',
      familiesIntro:
        'Pilih daya keluaran, jumlah kanal, dan form factor yang sesuai dengan lini speaker aktif atau instalasi Anda.',
      families: [
        {
          series: 'Seri M-Compact',
          powerRange: '400 W – 800 W',
          fit: 'Monitor aktif ringkas, subwoofer arsitektural tertutup, dan kabinet pendinginan pasif.',
          specs: 'Opsi tanpa kipas · Tapak ringkas untuk kabinet tertutup',
          href: '/products/m-compact-series',
        },
        {
          series: 'Seri X-Pro',
          powerRange: '1200 W – 2500 W',
          fit: 'Speaker PA aktif 2-way/3-way, line array, dan monitor panggung tur.',
          specs: '2-Ch bridge / bi-amp · Opsi DSP FIR 96 kHz',
          href: '/products/x-pro-series',
        },
        {
          series: 'Platform Rak 1U',
          powerRange: 'Hingga 4 × 1200 W (1U)',
          fit: 'Instalasi komersial multi-zona, perhotelan, dan rak amplifier tur.',
          specs: 'Penggerak Lo-Z & 70V/100V · Dante/AES67 redundan ganda',
          href: '/products/rack-amplifiers',
        },
        {
          series: 'Kontroler Sistem',
          powerRange: 'Matriks DSP & Telemetri',
          fit: 'Pengaturan zona terpusat, manajemen preset speaker, dan supervisi jaringan amplifier.',
          specs: 'Kontrol WebUI & Desktop · GPIO / API jaringan',
          href: '/products/controllers',
        },
      ],
    },
  },

  'how-we-partner': {
    en: {
      kind: 'how-we-partner',
      pressuresEyebrow: 'Why Audio Brands Partner With DMOS',
      pressuresHeading: 'Relieving the four bottlenecks that slow pro-audio launches',
      pressuresIntro:
        'Building modern Class-D electronics, networked DSP, and compliant global power supplies internally pulls scarce engineering capacity away from acoustics and brand differentiation.',
      pressures: [
        {
          code: '01',
          title: 'Scarce Power & EMC Talent',
          description:
            'Extend your team immediately with senior Class-D, SMPS, firmware, and thermal engineers without multi-year recruitment cycles.',
          badge: 'Dedicated R&D Bench',
        },
        {
          code: '02',
          title: 'Compressed Launch Roadmaps',
          description:
            'Start from pre-validated power architectures and reusable compliance baselines to cut months off EVT and DVT schedules.',
          badge: 'Faster Time-to-Market',
        },
        {
          code: '03',
          title: 'Global Certification Hurdles',
          description:
            'Safety clearance, EMC emissions, active PFC, and ErP standby efficiency are engineered into schematics from the first review.',
          badge: 'CE · UL · FCC · ErP',
        },
        {
          code: '04',
          title: 'Supply Chain Complexity',
          description:
            'Disciplined component qualification, dual-sourced critical semiconductors, and predictable production planning across multi-year programs.',
          badge: 'Lifecycle Assurance',
        },
      ],
      stagesEyebrow: 'Audited Stage-Gate Workflow',
      stagesHeading: 'Four structured milestones from architecture brief to mass production',
      stagesIntro:
        'Every OEM, ODM+, and JDM engagement moves through clear technical gates with shared review documentation.',
      stages: [
        {
          code: '01',
          title: 'Discovery & Feasibility',
          description:
            'Align on acoustic power targets, cabinet thermal envelope, DSP/control scope, target cost, and annual volume assumptions.',
          badge: 'Architecture & Target Cost',
        },
        {
          code: '02',
          title: 'EVT / DVT Engineering Samples',
          description:
            'Deliver working samples, 3D CAD STEP files, and thermal integration guidance so your team validates acoustics early.',
          badge: 'Working Samples',
        },
        {
          code: '03',
          title: 'Pre-Compliance & Pilot Run',
          description:
            'Complete EMC/safety pre-scans, extended thermal soak validation, and a controlled pilot production lot with EOL test fixtures.',
          badge: 'Compliance & Pilot',
        },
        {
          code: '04',
          title: 'ISO Mass Production & Lifecycle',
          description:
            'Scale into serial manufacturing with 100% automated end-of-line acoustic/power verification, traceability, and long-term support.',
          badge: 'Serial Supply',
        },
      ],
      qualityEyebrow: 'Design-In Quality Discipline',
      qualityHeading: 'Reliability engineered at the schematic stage — never inspected in at the end',
      qualityStatement:
        'Quality begins with conservative thermal derating, robust mains protection, and repeatable DFM standards long before a unit reaches the production line.',
      qualityMetrics: [
        {
          value: '100%',
          label: 'Automated End-of-Line Verification',
          detail: 'Every shipped module passes automated power, THD+N, protection, and hi-pot checks.',
        },
        {
          value: 'ISO 9001',
          label: 'Aligned Quality Governance',
          detail: 'Documented revision control, ECO sign-off, and serial-level component traceability.',
        },
        {
          value: '85–265 V',
          label: 'Global Mains Readiness',
          detail: 'Universal active PFC architecture engineered for worldwide deployment from one SKU.',
        },
      ],
      pricingLinkLabel: 'Explore How We Structure Pricing',
      qualityLinkLabel: 'View Quality & ISO Compliance',
    },
    id: {
      kind: 'how-we-partner',
      pressuresEyebrow: 'Mengapa Merek Audio Bermitra dengan DMOS',
      pressuresHeading: 'Mengatasi empat hambatan utama yang memperlambat rilis produk audio',
      pressuresIntro:
        'Membangun elektronika daya Class-D, DSP berjaringan, dan catu daya tersertifikasi global secara mandiri menyedot kapasitas R&D yang seharusnya difokuskan pada akustik dan diferensiasi merek.',
      pressures: [
        {
          code: '01',
          title: 'Kelangkaan Engineer Daya & EMC',
          description:
            'Perkuat tim Anda secara instan dengan engineer Class-D, SMPS, firmware, dan termal berpengalaman tanpa siklus rekrutmen panjang.',
          badge: 'Tim R&D Khusus',
        },
        {
          code: '02',
          title: 'Jadwal Peluncuran yang Ketat',
          description:
            'Mulai dari arsitektur daya tervalidasi dan basis kepatuhan siap pakai untuk memangkas berbulan-bulan fase EVT dan DVT.',
          badge: 'Rilis Lebih Cepat',
        },
        {
          code: '03',
          title: 'Kompleksitas Sertifikasi Global',
          description:
            'Jarak keselamatan, emisi EMC, active PFC, dan efisiensi siaga ErP dirancang langsung sejak review skematik pertama.',
          badge: 'CE · UL · FCC · ErP',
        },
        {
          code: '04',
          title: 'Tantangan Rantai Pasok',
          description:
            'Kualifikasi komponen ketat, semikonduktor kritis multi-sumber, dan perencanaan produksi terukur untuk program multi-tahun.',
          badge: 'Jaminan Siklus Hidup',
        },
      ],
      stagesEyebrow: 'Alur Kerja Stage-Gate Terukur',
      stagesHeading: 'Empat tahapan terstruktur dari spesifikasi awal hingga produksi massal',
      stagesIntro:
        'Setiap proyek OEM, ODM+, maupun JDM melewati gerbang verifikasi teknis yang jelas dengan dokumentasi bersama.',
      stages: [
        {
          code: '01',
          title: 'Discovery & Studi Kelayakan',
          description:
            'Menyelaraskan target daya akustik, ruang termal kabinet, cakupan DSP/kontrol, target biaya, dan asumsi volume tahunan.',
          badge: 'Arsitektur & Target Biaya',
        },
        {
          code: '02',
          title: 'Sampel Engineering EVT / DVT',
          description:
            'Pengiriman sampel kerja, file CAD 3D STEP, dan panduan integrasi termal agar tim Anda dapat memvalidasi akustik lebih awal.',
          badge: 'Sampel Kerja',
        },
        {
          code: '03',
          title: 'Pra-Kepatuhan & Produksi Pilot',
          description:
            'Menyelesaikan pra-uji EMC/keselamatan, uji beban termal panjang, dan batch produksi pilot lengkap dengan jig pengujian akhir lini.',
          badge: 'Kepatuhan & Pilot',
        },
        {
          code: '04',
          title: 'Produksi Massal ISO & Siklus Hidup',
          description:
            'Masuk ke manufaktur serial dengan 100% pengujian otomatis daya/akustik akhir lini, keterlacakan seri, dan dukungan jangka panjang.',
          badge: 'Pasokan Serial',
        },
      ],
      qualityEyebrow: 'Disiplin Mutu Sejak Tahap Desain',
      qualityHeading: 'Keandalan dibangun sejak skematik — bukan sekadar disortir di akhir lini',
      qualityStatement:
        'Mutu dimulai dari margin derating termal yang konservatif, proteksi jala listrik tangguh, dan disiplin DFM jauh sebelum unit masuk jalur produksi.',
      qualityMetrics: [
        {
          value: '100%',
          label: 'Pengujian Otomatis Akhir Lini',
          detail: 'Setiap modul lolos uji otomatis daya, THD+N, proteksi, dan isolasi hi-pot sebelum dikirim.',
        },
        {
          value: 'ISO 9001',
          label: 'Tata Kelola Mutu Terstruktur',
          detail: 'Kontrol revisi terdokumentasi, persetujuan ECO, dan keterlacakan komponen hingga nomor seri.',
        },
        {
          value: '85–265 V',
          label: 'Kesiapan Jala Listrik Global',
          detail: 'Arsitektur active PFC universal dirancang untuk distribusi global dari satu SKU tunggal.',
        },
      ],
      pricingLinkLabel: 'Lihat Cara Kami Menyusun Harga',
      qualityLinkLabel: 'Lihat Kepatuhan Mutu & ISO',
    },
  },

  pricing: {
    en: {
      kind: 'pricing',
      philosophyEyebrow: 'Transparent B2B Pricing',
      philosophyHeading: 'Why we scope around your program instead of publishing static price lists',
      philosophyLead:
        'Amplification pricing in B2B audio depends on real engineering variables: output power, thermal budget, customization depth, compliance scope, and multi-year volume.',
      philosophyBody:
        'We do not guess prices or publish artificial catalog tiers that break down once real cabinet constraints appear. Instead, we give you clear cost drivers and early feasibility feedback before you commit engineering hours.',
      driversEyebrow: 'Four Cost Drivers',
      driversHeading: 'What actually shapes unit price and engineering scope',
      drivers: [
        {
          code: '01',
          title: 'Amplification-First Specifications',
          description:
            'Output power per channel, impedance loads (Lo-Z / 70V / 100V), cabinet thermal headroom, and required DSP or networked audio (Dante/AES67) define the core BOM.',
          badge: 'Power · Thermal · DSP',
        },
        {
          code: '02',
          title: 'Target Cost Collaboration',
          description:
            'Already working backward from retail price, channel margins, and BOM target? Bring your target number early. We evaluate technical feasibility openly — and tell you honestly up front if the target cannot be reached without scope changes.',
          badge: 'Early Feasibility Check',
        },
        {
          code: '03',
          title: 'Scope of Work You Control',
          description:
            'The biggest cost lever is how much engineering you hand over: embedding a Standard OEM module with your own team carries minimal NRE, while ODM+ or full JDM scales cleanly across electronics, firmware, mechanics, and certification.',
          badge: 'OEM · ODM+ · JDM',
        },
        {
          code: '04',
          title: 'Volume & Program Lifetime',
          description:
            'Committed multi-year programs and predictable yearly forecasts unlock stronger component pricing and dedicated line allocation compared to standalone one-off batches.',
          badge: 'MOQ & Multi-Year Scale',
        },
      ],
      quoteEyebrow: 'Zero Hidden Assumptions',
      quoteHeading: 'What is always documented in every formal DMOS quotation',
      quoteIntro:
        'Every commercial proposal spells out its technical and commercial assumptions in plain terms so there are no surprises between prototype approval and serial production.',
      quoteAssumptions: [
        {
          code: '01',
          title: 'Frozen Technical Baseline',
          description:
            'Exact output ratings, connector pinout, thermal boundary, and firmware feature set tied directly to the quoted BOM.',
        },
        {
          code: '02',
          title: 'Explicit Certification Scope',
          description:
            'Clear split of pre-compliance dossiers, formal UL/CE/FCC lab testing, and regional approvals included versus partner-owned.',
        },
        {
          code: '03',
          title: 'Volume Forecast & Variance Mapping',
          description:
            'Transparent unit pricing tiers across annual volume brackets so you know in advance how forecast shifts impact landed unit cost.',
        },
        {
          code: '04',
          title: 'NRE, Tooling & Sample Milestones',
          description:
            'Itemized engineering milestones, sample delivery schedule, and MOQ terms separated cleanly from recurring unit pricing.',
        },
      ],
      compareEyebrow: 'Align Scope Before Quoting',
      compareHeading: 'Choose your partnership starting point',
      compareCards: [
        {
          badge: 'Fastest Start',
          title: 'Standard OEM Modules',
          description: 'Minimal NRE — integrate pre-certified DMOS modules directly with your internal engineering team.',
          href: '/solutions/standard-oem',
          linkLabel: 'Explore Standard OEM',
        },
        {
          badge: 'Tailored Fit',
          title: 'Custom Solutions (ODM / ODM+ / JDM)',
          description: 'Adapt proven cores or co-develop a bespoke platform scaled to your target cost and product roadmap.',
          href: '/solutions/custom-solutions',
          linkLabel: 'Explore Custom Solutions',
        },
        {
          badge: 'Process & Quality',
          title: 'How We Partner',
          description: 'See the 4-stage engineering gates, sample milestones, and ISO production quality behind every quote.',
          href: '/solutions/how-we-partner',
          linkLabel: 'See How We Partner',
        },
      ],
    },
    id: {
      kind: 'pricing',
      philosophyEyebrow: 'Struktur Harga B2B Transparan',
      philosophyHeading: 'Mengapa kami menyusun penawaran berdasarkan program Anda — bukan daftar harga statis',
      philosophyLead:
        'Harga amplifikasi B2B/OEM ditentukan oleh variabel rekayasa nyata: daya keluaran, batas termal kabinet, tingkat kustomisasi, cakupan sertifikasi, dan volume multi-tahun.',
      philosophyBody:
        'Kami tidak memasang harga katalog fiktif yang meleset begitu spesifikasi kabinet masuk ke tahap teknis. Sebaliknya, kami memaparkan penggerak biaya secara terbuka dan menguji kelayakan sejak diskusi awal sebelum Anda mengunci anggaran R&D.',
      driversEyebrow: 'Empat Penggerak Biaya',
      driversHeading: 'Faktor utama yang membentuk harga satuan dan ruang lingkup proyek',
      drivers: [
        {
          code: '01',
          title: 'Spesifikasi Amplifikasi Utama',
          description:
            'Daya keluaran per kanal, beban impedansi (Lo-Z / 70V / 100V), ruang termal kabinet, serta kebutuhan DSP atau audio jaringan (Dante/AES67) menentukan inti BOM.',
          badge: 'Daya · Termal · DSP',
        },
        {
          code: '02',
          title: 'Kolaborasi Target Biaya (Target Cost)',
          description:
            'Sudah punya angka target biaya dari harga ritel dan margin saluran distribusi Anda? Bawa sejak awal. Kami mengevaluasi kelayakan teknis secara jujur — dan memberi tahu sedini mungkin jika target perlu penyesuaian ruang lingkup.',
          badge: 'Uji Kelayakan Awal',
        },
        {
          code: '03',
          title: 'Ruang Lingkup yang Anda Kendalikan',
          description:
            'Faktor biaya terbesar adalah porsi pekerjaan yang Anda serahkan: memakai Modul OEM Standar memiliki NRE minimal, sedangkan ODM+ atau JDM penuh menyesuaikan kebutuhan elektronika, firmware, mekanikal, dan sertifikasi.',
          badge: 'OEM · ODM+ · JDM',
        },
        {
          code: '04',
          title: 'Volume & Masa Program',
          description:
            'Komitmen program multi-tahun dan proyeksi volume tahunan yang terukur membuka efisiensi harga komponen dan alokasi lini produksi dibanding pesanan satu kali.',
          badge: 'MOQ & Skala Multi-Tahun',
        },
      ],
      quoteEyebrow: 'Tanpa Asumsi Tersembunyi',
      quoteHeading: 'Yang selalu tertulis jelas di setiap penawaran formal DMOS',
      quoteIntro:
        'Setiap proposal komersial merinci asumsi teknis dan bisnis secara transparan agar tidak ada biaya kejutan antara tahap sampel hingga produksi serial.',
      quoteAssumptions: [
        {
          code: '01',
          title: 'Spesifikasi Teknis Terkunci',
          description:
            'Rating daya, pinout konektor, batas termal, dan fitur firmware yang terikat langsung pada BOM penawaran.',
        },
        {
          code: '02',
          title: 'Cakupan Sertifikasi Eksplisit',
          description:
            'Pembagian jelas antara dokumen pra-kepatuhan, uji lab formal UL/CE/FCC, dan persetujuan regional yang masuk cakupan.',
        },
        {
          code: '03',
          title: 'Pemetaan Volume & Deviasi',
          description:
            'Tingkatan harga satuan per rentang volume tahunan tertulis jelas sehingga dampak perubahan proyeksi mudah diprediksi.',
        },
        {
          code: '04',
          title: 'Rincian NRE, Tooling & Sampel',
          description:
            'Tahapan biaya rekayasa, jadwal pengiriman sampel, dan ketentuan MOQ dipisahkan bersih dari harga satuan produksi.',
        },
      ],
      compareEyebrow: 'Selaraskan Ruang Lingkup Sebelum Penawaran',
      compareHeading: 'Pilih titik awal kemitraan Anda',
      compareCards: [
        {
          badge: 'Mulai Tercepat',
          title: 'Modul OEM Standar',
          description: 'NRE minimal — integrasikan modul DMOS pra-tersertifikasi langsung dengan tim engineering internal Anda.',
          href: '/solutions/standard-oem',
          linkLabel: 'Lihat Modul OEM Standar',
        },
        {
          badge: 'Sesuai Spesifikasi',
          title: 'Solusi Kustom (ODM / ODM+ / JDM)',
          description: 'Adaptasi inti teruji atau kembangkan platform khusus yang diselaraskan dengan target biaya Anda.',
          href: '/solutions/custom-solutions',
          linkLabel: 'Lihat Solusi Kustom',
        },
        {
          badge: 'Proses & Mutu',
          title: 'Cara Kami Bermitra',
          description: 'Pelajari 4 tahap verifikasi engineering, jadwal sampel, dan standar mutu ISO di balik setiap penawaran.',
          href: '/solutions/how-we-partner',
          linkLabel: 'Lihat Cara Kami Bermitra',
        },
      ],
    },
  },
};

const FALLBACK_METADATA: Readonly<
  Record<PartneringSlug, Readonly<Record<SupportedLocale, PartneringFallbackMetadata>>>
> = {
  'custom-solutions': {
    en: {
      slug: 'custom-solutions',
      title: 'Custom Solutions (ODM / ODM+ / JDM)',
      subtitle: 'Scalable co-developed amplifier and DSP platforms engineered around your product vision.',
      challengeMarkdown:
        'Differentiated audio brands often outgrow off-the-shelf module footprints and generic control interfaces.',
      approachMarkdown:
        'Our hardware, firmware, and compliance engineers partner from ODM adaptation to full JDM development under one reliability standard.',
      highlights: [
        'ODM, ODM+ & JDM engagement tiers',
        'EMC / UL / CE compliance ownership',
        'Multi-year lifecycle supply assurance',
      ],
      seoTitle: 'Custom Solutions (ODM / ODM+ / JDM) | DMOS Engineering',
      seoDescription: 'Scalable ODM, ODM+, and JDM custom amplification & DSP co-development with DMOS Engineering.',
    },
    id: {
      slug: 'custom-solutions',
      title: 'Solusi Kustom (ODM / ODM+ / JDM)',
      subtitle: 'Platform amplifier dan DSP kustom skalabel yang dirancang mengikuti visi produk Anda.',
      challengeMarkdown:
        'Merek audio unggulan sering membutuhkan dimensi PCB, antarmuka kontrol, dan karakter daya di luar modul standar.',
      approachMarkdown:
        'Tim R&D perangkat keras, firmware, dan kepatuhan kami bermitra mulai dari adaptasi ODM hingga pengembangan penuh JDM.',
      highlights: [
        'Tiga tingkat kemitraan ODM, ODM+ & JDM',
        'Pendampingan penuh kepatuhan EMC / UL / CE',
        'Jaminan kontinuitas pasokan jangka panjang',
      ],
      seoTitle: 'Solusi Kustom (ODM / ODM+ / JDM) | DMOS Engineering',
      seoDescription: 'Pengembangan bersama platform amplifikasi & DSP kustom ODM, ODM+, dan JDM bersama DMOS Engineering.',
    },
  },
  'standard-oem': {
    en: {
      slug: 'standard-oem',
      title: 'Standard OEM Modules',
      subtitle: 'Co-designed Class-D amplification and universal PFC power modules ready for fast integration.',
      challengeMarkdown:
        'Developing safety-certified power stages from scratch can add 12–18 months to a loudspeaker launch cycle.',
      approachMarkdown:
        'Embed field-proven DMOS modules complete with 3D STEP CAD, telemetry interfaces, and pre-compliance test reports.',
      highlights: [
        'Co-designed Class-D & 85–265 VAC PFC',
        'Complete 3D STEP CAD & datasheets',
        'Immediate engineering samples & volume supply',
      ],
      seoTitle: 'Standard OEM Amplifier Modules | DMOS Engineering',
      seoDescription: 'Pre-certified standard OEM Class-D amplifier modules for audio brands with in-house engineering.',
    },
    id: {
      slug: 'standard-oem',
      title: 'Modul OEM Standar',
      subtitle: 'Modul amplifikasi Class-D dan catu daya PFC universal terintegrasi siap pakai.',
      challengeMarkdown:
        'Membangun tahap daya tersertifikasi keselamatan dari nol dapat memperpanjang jadwal rilis produk hingga 12–18 bulan.',
      approachMarkdown:
        'Integrasikan modul standar DMOS teruji lengkap dengan CAD 3D STEP, sinyal telemetri, dan laporan pra-kepatuhan.',
      highlights: [
        'Class-D & PFC 85–265 VAC dirancang menyatu',
        'Paket lengkap CAD 3D STEP & datasheet',
        'Sampel engineering siap kirim & pasokan volume',
      ],
      seoTitle: 'Modul Amplifier OEM Standar | DMOS Engineering',
      seoDescription: 'Modul amplifier OEM Class-D pra-tersertifikasi untuk merek audio dengan tim R&D internal.',
    },
  },
  'how-we-partner': {
    en: {
      slug: 'how-we-partner',
      title: 'How We Partner',
      subtitle: 'A scalable OEM & custom development model built to relieve engineering, compliance, and supply bottlenecks.',
      challengeMarkdown:
        'OEM hardware partnerships require clear stage gates, DFM discipline, and aligned long-term reliability standards.',
      approachMarkdown:
        'Every program moves through four audited gates from feasibility and working samples to ISO serial production.',
      highlights: [
        'Audited 4-stage engineering gates',
        '100% automated end-of-line verification',
        'Dedicated OEM account engineers',
      ],
      seoTitle: 'How We Partner | DMOS Engineering',
      seoDescription: 'Discover DMOS Engineering scalable B2B partnership model from OEM modules to custom JDM production.',
    },
    id: {
      slug: 'how-we-partner',
      title: 'Cara Kami Bermitra',
      subtitle: 'Model kemitraan OEM & pengembangan kustom skalabel untuk mengatasi hambatan R&D, sertifikasi, dan pasokan.',
      challengeMarkdown:
        'Kemitraan perangkat keras OEM membutuhkan tahapan terukur, disiplin DFM, serta standar keandalan jangka panjang.',
      approachMarkdown:
        'Setiap proyek melewati empat gerbang verifikasi mulai dari studi kelayakan dan sampel hingga produksi serial ISO.',
      highlights: [
        '4 gerbang verifikasi engineering terukur',
        '100% pengujian otomatis akhir lini',
        'Engineer akun OEM khusus',
      ],
      seoTitle: 'Cara Kami Bermitra | DMOS Engineering',
      seoDescription: 'Pelajari model kemitraan B2B skalabel DMOS Engineering dari modul OEM hingga produksi kustom JDM.',
    },
  },
  pricing: {
    en: {
      slug: 'pricing',
      title: 'Pricing & Commercial Approach',
      subtitle: 'Transparent B2B quoting anchored to your power specifications, target cost, engineering scope, and multi-year volume.',
      challengeMarkdown:
        'Fixed e-commerce price sheets rarely reflect real cabinet thermal limits, certification scope, or multi-year OEM volume commitments.',
      approachMarkdown:
        'Bring your target cost and application brief early — we validate technical feasibility transparently and map volume tiers with zero hidden assumptions.',
      highlights: [
        'Target cost feasibility review up front',
        'Scope-driven NRE (OEM vs ODM+ vs JDM)',
        'Transparent multi-year volume pricing tiers',
      ],
      seoTitle: 'OEM & Custom Solutions Pricing | DMOS Engineering',
      seoDescription: 'Learn how DMOS Engineering structures transparent B2B pricing for OEM modules and custom audio platforms.',
    },
    id: {
      slug: 'pricing',
      title: 'Struktur Harga & Pendekatan Komersial',
      subtitle: 'Penawaran B2B transparan berbasis spesifikasi daya, target biaya, ruang lingkup rekayasa, dan volume multi-tahun.',
      challengeMarkdown:
        'Daftar harga e-commerce statis tidak mencerminkan batasan termal kabinet, cakupan sertifikasi, maupun komitmen volume OEM multi-tahun.',
      approachMarkdown:
        'Bawa target biaya dan spesifikasi aplikasi Anda sejak awal — kami memvalidasi kelayakan teknis secara terbuka dan memetakan tier volume tanpa asumsi tersembunyi.',
      highlights: [
        'Uji kelayakan target biaya sejak awal',
        'NRE terukur sesuai ruang lingkup (OEM / ODM+ / JDM)',
        'Tingkatan harga volume multi-tahun transparan',
      ],
      seoTitle: 'Struktur Harga OEM & Solusi Kustom | DMOS Engineering',
      seoDescription: 'Pelajari cara DMOS Engineering menyusun struktur harga B2B yang transparan untuk modul OEM dan platform audio kustom.',
    },
  },
};

export function isPartneringSlug(slug: string): slug is PartneringSlug {
  return (
    slug === 'custom-solutions' ||
    slug === 'standard-oem' ||
    slug === 'how-we-partner' ||
    slug === 'pricing'
  );
}

export function getPartneringShowcase(
  slug: string,
  locale: SupportedLocale,
): PartneringShowcaseConfig | null {
  const normalized = slug.trim().toLowerCase();
  if (!isPartneringSlug(normalized)) return null;
  return PARTNERING_SHOWCASES[normalized][locale];
}

export function getPartneringFallbackMetadata(
  slug: string,
  locale: SupportedLocale,
): PartneringFallbackMetadata | null {
  const normalized = slug.trim().toLowerCase();
  if (!isPartneringSlug(normalized)) return null;
  return FALLBACK_METADATA[normalized][locale];
}
