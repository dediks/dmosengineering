# Project Execution Backlog — DMO Engineering (`TASKS.md`)

Pekerjaan dipecah menjadi **Vertical Slices** kecil agar setiap tahap dapat dijalankan, diverifikasi otomatis (`astro check` + `Vitest` + *Security Scan*), di-*review* lewat `git diff`, dan di-*commit* secara bersih.

---

## Milestone 0 — AI Workflow & Repository Foundation
- [x] **M0.1:** Finalisasi spesifikasi produk, palet warna (`pascal-audio` + Soft Green `#A3D9B1`), skema 24 tabel PostgreSQL, arsitektur Cloudflare R2 + VPS Nginx, serta pengaman kompresi gambar `sharp` di `docs/PRD.md` (v1.4).
- [x] **M0.2:** Buat kontrak memori proyek `AGENTS.md` dan peta kerja bertahap `docs/TASKS.md`.
- [x] **M0.3:** Siapkan `.gitignore`, inisialisasi repositori Git (`main`), dan simpan *initial commit* fondasi dokumentasi.

---

## Milestone 1 — Project Scaffold, Design System, Security Core & Database
- [x] **M1.1 — Astro SSR + Tailwind CSS + Design System & Living UI Kit:**
  - Inisialisasi Astro (`@astrojs/node` standalone, `host: '127.0.0.1'`) + Tailwind CSS + `Vitest`.
  - Terapkan token tema `pascal-audio` + Soft Green (`#A3D9B1`), font *self-hosted* `Manrope` + Monospace, *Light/Dark Mode* tanpa *flash*, komponen UI dasar (Button Primary/Jade, Table, Deterministic `%` Progress Bar, Linear Activity Bar, Custom Impact Modal), dan halaman pratinjau komponen UI.
- [x] **M1.2 — Security Middleware & Core Utilities:**
  - Bangun `src/middleware.ts` (HTTP method allow-list, Nonce CSP, `X-Frame-Options: DENY`, `nosniff`, `Permissions-Policy`, `no-store` di `/admin`, serta *301 Slug Redirect* handler).
  - Bangun modul CSRF token, *in-memory/sliding-window rate limiter*, PII masker (`d***@company.com`), dan *unit tests* `Vitest`.
- [x] **M1.3 — Drizzle ORM PostgreSQL Schema (24 Tabel) & Seeder (`EN` + `ID`):**
  - Definisikan seluruh 24 tabel & relasi Drizzle ORM sesuai Bab 9 `docs/PRD.md`, konfigurasi migrasi `drizzle-kit`, template `.env.example`, dan *seeder* data awal realistis (kategori modul amplifier, rack, controller, software, grup spesifikasi, solusi OEM/Custom, kebijakan garansi/RMA, artikel, & akun admin awal).

---

## Milestone 2 — Authentication, RBAC, Storage Pipeline & Core Catalog CMS
- [x] **M2.1 — Admin Auth (Argon2id + Hardened Session Cookie) & RBAC + Audit Logs:**
  - Implementasi halaman `/admin/login`, hashing Argon2id, manajemen sesi PostgreSQL (`__Host-session` / localhost dev fallback, idle & absolute timeout, full logout invalidation), guard RBAC (`super_admin`, `editor`, `sales`), pencatatan `audit_logs`, dan Dashboard ringkasan `/admin`.
- [x] **M2.2 — Secure Upload Pipeline (`sharp` -> WebP + Magic-Bytes + Cloudflare R2 / Local Adapter):**
  - Bangun adapter `StorageProvider` (`r2` & `local`), validasi *magic bytes* (`PDF`, `PNG`, `JPEG`, `WebP`, `ZIP` anti *Zip-Slip*), kompresi `sharp` ramah VPS (`concurrency(1)`, `cache(false)`, `limitInputPixels`), endpoint `/api/admin/upload` (mendukung progres `%` XHR), `/api/media/[id]`, dan `/api/downloads/[id]` (`attachment` + `nosniff` + `download_count`).
  - Bangun modul Pustaka Media (`/admin/media`) & Manajemen Dokumen Teknis (`/admin/documents`) dengan *deterministic `%` progress bar* dan *Impact Confirmation Modal*.
- [x] **M2.3 — CMS Kategori Bertingkat, Master Grup Spesifikasi & Produk (`Dynamic Spec Builder`):**
  - CRUD `/admin/categories` (*parent-child* + tab `EN`/`ID` + *auto slug redirect*).
  - CRUD `/admin/spec-groups` & `/admin/products` lengkap dengan *Dynamic Spec Builder* (`spec_key`, `unit`, `is_highlight`, `show_in_matrix`), pengelola galeri produk, dan lampiran dokumen PDF *datasheet*.

---

## Milestone 3 — Extended CMS Modules & B2B Inquiry Engine
- [x] **M3.1 — CMS Solutions, Knowledge & Insights (Markdown + DOMPurify) & Policy Pages:**
  - CRUD `/admin/solutions` (beserta pemilih produk rekomendasi `solution_products`).
  - CRUD `/admin/insights` dan `/admin/pages` (*About, Warranty, RMA, ISO, Privacy*) menggunakan editor Markdown + sanitasi server-side `DOMPurify`.
- [x] **M3.2 — B2B Inquiry Backend, SMTP Mailer, Inbox Sales & System Settings:**
  - Astro Action `submitInquiry` (validasi Zod, nomor referensi `DMO-YYYYMM-XXXX`, penyimpanan DB tahan gangguan SMTP, & notifikasi email).
  - Modul `/admin/inquiries` (daftar *masked PII*, halaman detail untuk `sales`/`super_admin`, update status & *internal notes*), `/admin/users`, `/admin/settings`, dan `/admin/audit-logs`.

---

## Milestone 4 — Public B2B Showcase Frontend (`EN` Default & `ID`)
- [x] **M4.1 — Global Public Layout, Mega-Menu Header, Global Search & Enterprise Footer:**
  - Implementasi Mega-Menu 3 pilar bergaya `pascal-audio.com`, modal *Global Search* (`/api/search`), *Language Switcher* (`EN`/`ID` + `hreflang`), *Theme Toggle*, dan *Footer* B2B lengkap.
- [x] **M4.2 — Homepage & Solutions / OEM Partnership Pages:**
  - Bangun Homepage 7 seksi sesuai blueprint `pascal-audio.com`, halaman ikhtisar & detail `/solutions/[slug]` (*Residential, Commercial, Live, Custom Solutions, OEM, How We Partner*), `/about`, dan `/policies/[slug]`.
- [x] **M4.3 — Product Catalog, Series Comparison Matrix, Product Detail & Technical Resource Center:**
  - Bangun `/products` (filter kategori/aplikasi/kata kunci), `/products/[categorySlug]` lengkap dengan **Side-by-Side Series Comparison Matrix**, `/products/[categorySlug]/[productSlug]` (galeri, *Grouped Technical Specifications*, unduhan *Datasheet*, CTA kontekstual), dan `/downloads`.
- [x] **M4.4 — Knowledge & Insights Frontend + B2B Contact / Request a Quote Page:**
  - Bangun `/insights`, `/insights/[slug]` (dengan *table of contents* otomatis & produk terkait), serta `/contact` (mendukung *prefill* produk/solusi yang dipilih pengunjung).

---

## Milestone 5 — SEO, Deployment Configs (VPS Nginx + R2) & Final Security Audit
- [x] **M5.1 — Technical SEO & Production Deployment Package:**
  - Endpoint `/sitemap.xml` multi-bahasa, `/robots.txt`, JSON-LD Schema.org (`Organization`, `Product`, `TechArticle`, `BreadcrumbList`), dan halaman error kustom (`404`, `403`, `429`, `500`).
  - Siapkan paket `deploy/nginx/dmoengineering.conf`, `deploy/systemd/dmoengineering.service`, dan `deploy/scripts/backup-db-to-r2.sh` beserta panduan deploy langkah demi langkah.
- [x] **M5.2 — End-to-End QA, Automated Security Scan & Audit Report:**
  - Jalankan seluruh suite `astro check` + `Vitest`, pindai seluruh file kode dengan *Security Scanner*, selesaikan semua temuan, dan hasilkan laporan akhir *Security Audit*.

---

## Milestone 6 — Public Homepage Premium UI/UX Polish
> **Keputusan produk:** Nama brand resmi **DMOS Engineering**. **Dark Mode** untuk public view sementara dinonaktifkan. Konten testimoni mitra belum tersedia.

- [x] **M6.1 (Slice A) — Fluid Typography Scale & Unified Palette Tokens:**
  - Tambah token `--surface-charcoal`, `--surface-charcoal-deep`, `--on-dark`, `--on-dark-muted` serta utility `@utility dmo-display-1`, `dmo-display-2`, `dmo-lead`, dan `dmo-eyebrow` di `src/styles/global.css`.
  - Satukan varian tombol `sage` / `mist` ke `--brand-accent` (`#A3D9B1` + `#332F29`), `charcoal` ke `--surface-charcoal`, naikkan floor ukuran teks mikro `10.5px/11px` -> `12px` (`text-xs`), dan rapikan spacing section homepage (`py-20 lg:py-28`).
- [x] **M6.2 (Slice B) — Hero Carousel Accessibility, Scrim & Motion Sync:**
  - Scrim vertikal (`0deg`) pada mobile/tablet & horizontal (`90deg`) pada desktop (`>=1024px`) dengan copy diposisikan bawah di mobile.
  - Perbaiki document outline (hanya slide 1 memakai `<h1>`, slide 2–4 memakai `<p>`), pasangkan `role="tablist"`/`aria-controls`/`role="tabpanel"`, tampilkan label tab di desktop, tambahkan tombol jeda/putar, dan sinkronkan auto-advance ke event `animationend` CSS + `IntersectionObserver`.
- [x] **M6.3 (Slice C) — Empty-State & Placeholder Cleanup:**
  - Ganti grid wireframe `.dmo-media-placeholder` dengan gradien mineral-sage + ikon garis SVG di `SolutionCard`, `ProductCard`, `ArticleCard`, dan kartu kategori; hapus `DMOS // HARDWARE`, `DMOS // APP`, `DMOS // OEM`, `TECH NOTE`, serta badge `APP`/`OEM` redundan; naikkan meta `ArticleCard` ke `text-xs`; dan ganti kotak `emptyCatalogNote` dengan showcase statis 3 platform andalan berbasis aset lokal + tombol `Button`.
- [x] **M6.4 (Slice D) — Section Visual Rhythm & Layout Variety:**
  - Tambah strip kredibilitas 4 metrik teknis (`92%+`, `85–265 VAC`, `96 kHz`, `CE · FCC · UL`) tepat di bawah hero, arahkan tautan sekunder intro ke `/downloads`, ubah Solutions menjadi kartu potret full-bleed `aspect-[4/5]`, ubah kategori produk menjadi bento asimetris 12-kolom (`7/5` + `5/7` split horizontal), ubah Partnership menjadi stepper horizontal progresif `OEM` → `ODM+` → `JDM`, serta ubah Insights menjadi layout editorial asimetris (`7/5`) yang seimbang untuk 2 maupun 3+ artikel.
- [x] **M6.5 (Slice E) — Trust Proof & Closing Stack Polish:**
  - Ganti blok testimoni anonim (karena konten mitra belum tersedia) dengan seksi protokol **Quality & Validation** gelap bernuansa charcoal-sage, ubah CTA penutup ke varian `paper` terang dengan tombol `primary` + `outline`, standarisasi tombol `Explore Our Products` ke `variant="primary"`, serta tambahkan prop `footerTopSpacing` (default `true`) di `PublicLayout.astro` agar footer flush tanpa `mt-16` khusus homepage.
- [x] **M6.6 (Slice F) — Color Depth, De-wireframing, Typography Weight & Rhythm Polish:**
  - Perdalam `--surface-charcoal` (`#383E3C` -> `#1B1E1C`) & `.dmo-page-hero` tanpa grid `40×40px`, selaraskan gradien header/mega-menu/hero ke temperatur hangat, tambah token `--surface-stone` (`#F5F3EE`), `--surface-stone-deep`, `--surface-hairline`, dan shadow kartu lembut di `src/styles/global.css`.
  - Perkuat kontras tebal-tipis tipografi (`dmo-display-1` & `dmo-display-2` `font-weight: 700`, `dmo-eyebrow` `font-weight: 500`, angka metrik `font-bold`, label `font-normal`) dan perbaikan proximity `SectionHeader.astro` (`mt-2.5` + aksen `#4A6353`).
  - Hilangkan border wireframe berlebihan pada kartu kategori, produk, solusi, kemitraan, wawasan, dan CTA (ganti dengan elevasi permukaan + shadow lembut & tombol panah stone borderless); selaraskan ritme vertikal (`Intro` `py-16 lg:py-24`, `Solutions`/`Quality` `py-24 lg:py-32`, rapatkan jarak `Insights` -> `CtaBand`); dan naikkan judul kolom footer `PublicLayout.astro` ke `text-xs`.
- [x] **M6.7 (Slice G) — About Section Editorial Refinement:**
  - Ganti `public/images/about-engineering.webp` dengan foto produk studio minimalis industrial `4:3` baru (`1152×864`, WebP `q=82` tanpa EXIF via `sharp` ramah VPS): modul Class-D OEM ramping hitam anodized + koil toroid tembaga + PCB hijau arang di atas basalt gelap tanpa properti ramai/teks, pindahkan ke kolom **kanan** (urutan DOM natural tanpa `order-*`) dengan `bg-[#1E211F]`.
  - Ringkas dua paragraf copy About (`EN`/`ID`), ubah tombol utama ke varian `charcoal` (`#1B1E1C`), dan ganti strip `01–04` yang duplikatif dengan 4 kartu kapabilitas berbasis ikon garis di atas permukaan `surface-stone` (*Modular Platform Core*, *CAD & Mechanical Packs*, *Unified I/O & Control*, *Direct Engineering Desk*).
- [x] **M6.8 (Slice H) — First-Time Visitor Clarity, Hardware-First Hero & IA Reorder:**
  - Jadikan foto hardware modul Class-D (`hero-x2500-dark.webp`) sebagai **Slide 1 Hero** dengan eyebrow B2B eksplisit, headline menyebut *Power Amplifiers & DSP*, tombol primer `Explore Products` -> `/products`, dan sekunder `Custom OEM Solutions` (peta global dipindah ke Slide 4).
  - Ubah strip kredibilitas tepat di bawah hero menjadi sinyal B2B + bukti teknis bahasa awam (`B2B & OEM`, `92%+`, `96 kHz DSP`, `CE · FCC · UL`).
  - Tata ulang urutan seksi homepage agar **Products muncul langsung setelah Hero & Strip** (`Hero -> B2B Strip -> Products -> Solutions -> About -> How We Partner -> Quality -> Insights -> CTA`) dengan pergantian latar warna bersih; ganti subjudul *catalog taxonomy* ke bahasa manfaat pembeli dan perjelas framing *Solutions* sebagai lokasi penerapan perangkat DMOS.
  - Perbaiki judul kartu ke-3 *How We Partner* agar tidak duplikat *"How We Partner"* (`Joint Co-Development (JDM)` / `Pengembangan Bersama (JDM)`), tambahkan label langkah bahasa awam + baris *"Best for / Cocok untuk"*, pindahkan `Products` ke posisi pertama di navigasi desktop `PublicLayout.astro`, dan lokalisasi badge tipe artikel (`formatArticleType`) di `HomeView`, `ArticleCard`, serta `search.ts`.
- [x] **M6.9 (Slice I) — Cross-Site Public Page Unification & Reusable Component System:**
  - Tambah sistem komponen publik reusable (`PageSection`, `PublicStateCard`, `FilterChipRail`, `SearchToolbar`, `TechnicalDocumentsTable`, `PartnershipStepper`, `ClosingCtaSection`, `CardArrowBadge`), utility permukaan CSS terpusat (`.dmo-panel`, `.dmo-card-interactive`, `.dmo-editorial-tile`, `@utility dmo-page-title`), serta helper lokalisasi `formatDocCategory`, `formatApplicationTag`, dan `formatSolutionKind` di `src/lib/public/i18n.ts`.
  - Seragamkan `PageHero` (`eyebrow`, `dmo-page-title`, strip breadcrumb `--surface-stone`), `Breadcrumb`, `FilterChip`, `Table`, `SelectField`, `SolutionCard` (varian `card` + `editorial`), `ArticleCard` (varian `card` + `featured` + `compact`), `ProductCard`, `GlobalSearchModal`, `PublicLayout`, dan `public-nav.ts` (pindahkan logika drawer filter toolbar secara terpusat).
  - Refactor seluruh halaman publik (`/`, `/products`, `/products/[categorySlug]`, `/products/[categorySlug]/[productSlug]`, `/solutions`, `/solutions/[slug]`, `/downloads`, `/insights`, `/insights/[slug]`, `/about`, `/contact`, `/policies/[slug]`, dan error `403/404/429/500`) agar memakai sistem komponen yang sama, pergantian permukaan putih/warm-stone konsisten, CTA penutup flush di atas footer obsidian, 0 warna/varian lama (`#3A403E`, `sage`/`mist`), dan floor tipografi ketat `>= 12px`.
  - Perbaiki status HTTP `404` asli (*zero soft-404*) pada seluruh rute dinamis publik (`products`, `solutions`, `insights`, `policies`, `about`) dengan menetapkan `Astro.response.status` di wrapper halaman sebelum streaming sekaligus meneruskan data hasil query agar tidak terjadi query ganda.
- [x] **M6.10 (Slice J) — Public Brand Palette Rebrand ke Soft Warm Copper / Amber (Public-Scoped):**
  - Terapkan tema publik terisolasi `html[data-public-theme="copper"]` di `PublicLayout.astro` dan `src/styles/global.css`: **Soft Warm Copper** (`#E5B97C` + `#332F29`, kontras `7.32:1` WCAG AAA), hover `#D8A462`, tint `#F8EFE2`, **Deep Copper** (`#984B1D`, `6.25:1` di atas putih) untuk eyebrow/link, **Warm Sand** (`#C7BDB0`), **Smoked Bronze** (`#7A6F64`), dan **Warm Obsidian** (`#1C1917` / `#141210`).
  - Hapus seluruh undertone hijau dari gradien publik (`.dmo-page-hero`, `.dmo-site-header`, `.dmo-mega-surface`, `.dmo-mobile-drawer`, `.dmo-solutions-band`, `.dmo-media-placeholder`, `.dmo-editorial-fallback`, `.dmo-card-interactive:hover`, `.dmo-glass-light`), sambil mempertahankan `:root` Soft Green khusus untuk Admin CMS dan membiarkan file logo `dmo-logo.webp` & `favicon-96x96.png` tetap asli.
  - Sesuaikan warna peta `public/images/hero-global-reach.webp` dari mint-green ke Warm Obsidian + Warm Sand + titik/garis Copper bercahaya menggunakan `sharp` dengan safeguard VPS (`concurrency(1)`, `cache(false)`, `limitInputPixels: 64_000_000`, tanpa EXIF).
- [x] **M6.11 (Slice K) — Kalibrasi Skala Tipografi Laptop (`1280px–1440px`) & Continuous Loop Hero Carousel:**
  - Kalibrasi ulang skala `clamp()` di `src/styles/global.css` agar tidak terlalu besar di layar laptop (`1280px–1440px`) namun tetap proporsional di mobile hingga desktop besar: `dmo-display-1` (`50–53px`, maks `58px`), `dmo-page-title` (`36–38px`, maks `40px`), `dmo-display-2` (`30–32px`, maks `34px`), `dmo-lead` (`16px`, maks `17px`), serta `.dmo-prose` (`15px`, H2 `21.6px`, H3 `18px`) dengan tetap menjaga floor aksesibilitas `>= 12px` (`dmo-eyebrow` & `text-xs`).
  - Selaraskan skala heading kartu, metrik hero (`25–26px`), navigasi desktop (`14px`), tombol hero (`size="cta"`), tinggi & ruang napas hero (`lg:min-h-[max(44rem,94svh)] lg:max-h-[54rem]` + `lg:pb-36`), serta padding vertikal `PageHero`, `PageSection`, `SectionHeader`, dan `CtaBand` di seluruh halaman publik.
  - Perbaiki `initHeroCarousel()` di `src/scripts/public-nav.ts` agar hero carousel terus melakukan loop (`01 → 02 → 03 → 04 → 01`) tanpa berhenti saat kursor di-hover atau tab slide diklik, dan hanya berhenti ketika tombol jeda/stop ditekan secara eksplisit (atau saat di luar viewport).
- [x] **M6.12 (Slice L) — Solid Button Design System (`obsidian`, `surface`, `outline-accent`) & Penghapusan Override Ad-Hoc:**
  - Promosikan variant resmi `obsidian` (Warm Obsidian `#1C1917` dengan bayangan halus, border hover tembaga, dan default `arrowTone="accent"`), `surface` (pill outline di atas kartu/warm-stone), dan `outline-accent` ke `src/components/ui/Button.astro` serta seragamkan ukuran `compact` ke `13px`.
  - Hapus seluruh kelas *override* border/shadow/hover yang berulang di 9 komponen publik (`HomeView`, `SolutionsIndexView`, `ProductDetailView`, `SolutionDetailView`, `ArticleDetailView`, `InsightsIndexView`, `PublicStateCard`, `ClosingCtaSection`, `TechnicalDocumentsTable`), sehingga 100% tombol publik memakai variant sistem desain tanpa sisa nama warna lama (`outline-sage`).
  - Perbarui Living UI Kit `/admin/ui-kit` dan tambah uji unit `Button` (`obsidian`, `surface`, `outline-accent`) di `tests/m1-1-design-system.test.ts` serta penjagaan regresi di `tests/m4-public-showcase.test.ts`.
- [x] **M6.13 (Slice M) — Hero-Ready Studio Imagery, Precision Industrial Radius (`4px–8px`), Hero Nameplate & Sub-Page Title Cleanup:**
  - Regenerasi 3 aset foto hero (`hero-x2500-dark.webp`, `hero-r4800-dark.webp`, `hero-lab-dark.webp`, `1920×1080` WebP `q=82` tanpa EXIF via `sharp` ramah VPS) dengan sudut studio tiga-perempat rendah (*hero-ready angle*), ruang negatif obsidian kiri untuk tipografi, dan pencahayaan *Warm Obsidian + Burnished Copper* tanpa sisa hijau.
  - Terapkan sistem sudut *Precision Industrial* (`rounded-lg` 8px kartu/panel/foto, `rounded-md` 6px tombol/nav/chip/tabel/input, `rounded-sm` 4px badge, `rounded-xs` progress track) di seluruh tampilan publik + UI Kit + penjagaan regresi di `tests/m4-public-showcase.test.ts`.
  - Hapus teks *eyebrow* di atas judul sub-halaman (`PageHero.astro` & seluruh view sub-halaman, termasuk `ProductDetailView.astro` yang menempatkan SKU di bawah judul), ubah *eyebrow* hero homepage menjadi strip *Machined Nameplate* (`.dmo-hero-nameplate` tanpa nomor), serta jadikan kredit footer `Designed by kodingus` tautan aman ke `https://www.kodingus.com`.
- [x] **M6.14 (Slice N) — Clean Carbon + Engineering Blue Color System, Left-Sidebar Products Catalog & DMOS Brand Logo Suite:**
  - Migrasi tema publik ke sistem warna **60–30–10 Clean Carbon + Engineering Blue** (`data-public-theme="carbon-blue"` di `src/styles/global.css` & `PublicLayout.astro`): kanvas netral `#FFFFFF`/`#F4F6F9`, struktur Clean Carbon `#111315`/`#0A0C0E`, dan aksen Engineering Blue `#1D4ED8` (`--primary-foreground: #FFFFFF`, `--brand-accent-on-dark: #60A5FA` WCAG AAA) di seluruh komponen publik & UI Kit tanpa mengubah tema Soft Green (`:root`) Admin CMS.
  - Rancang ulang halaman daftar produk (`CatalogView.astro`, `ProductCard.astro`, `queries.ts`, `runtime.ts`, `public-nav.ts`, `Table.astro`): pindahkan seluruh filter ke sidebar kiri sticky dengan penghitung facet real-time (kategori, sub-seri, aplikasi), tambah penyortiran (`default`/`name`/`sku`) dengan auto-submit aman CSP, toggle tampilan `Grid / Specs`, pil filter aktif yang dapat dihapus, indikator PDF datasheet, dan matriks perbandingan bernuansa Clean Carbon.
  - Konversi logo skematik resmi DMOS Engineering (`screenshots/logo dmos engineering.jpeg`) menjadi paket aset produksi bebas watermark & bebas halo (`dmo-logo.webp`, `dmo-logo-light.webp`, `dmo-logo-hd.webp`, `dmo-logo-hd-light.webp`, `dmo-logo-full.webp`, `dmo-logo-full-light.webp`, `favicon.svg`, `favicon-96x96.png`, `apple-touch-icon.png`), lalu integrasikan ke `PublicLayout`, `AdminLayout`, `admin/login`, serta pengecualian aset statis di `middleware.ts` & `redirects.ts`.
- [x] **M6.15 (Slice O) — Architectural Monochrome + Apple Action Blue Public Theme:**
  - Terapkan sistem **Architectural Monochrome + Apple Soft Action Blue** (`data-public-theme="monochrome-blue"` di `src/styles/global.css` & `PublicLayout.astro`) dengan skala radius besar bergaya Apple (`6px` / `12px` / `16px` / `28px` + tombol publik *full-pill* `9999px` via `.dmo-btn`) di seluruh UI publik: 95% permukaan murni monokrom (`#FFFFFF`, `#F5F5F7`, `#E8E8ED`, `#1D1D1F`, `#121213` — nol gradien/glow biru di hero, band, kartu, maupun eyebrow), sementara Admin CMS tetap pada Soft Green (`:root`).
  - Terapkan aksen **Apple Soft Blue** secara eksklusif untuk tombol aksi utama (`#0071E3` teks putih `4.70:1` AA, hover & tautan terang `#0066CC` `5.56:1` AA+), aksen/tautan permukaan gelap (`#2997FF` `6.22:1` AA+), serta indikator kontrol aktif presisi (garis 2px kategori aktif, checkbox aplikasi, titik `PDF`, dan fokus keyboard).
  - Selaraskan seluruh komponen publik (`HomeView`, `CatalogView`, `ProductCard`, `ProductDetailView`, `SolutionsIndexView`, `SolutionDetailView`, `PartnershipStepper`, `ArticleCard`, `SolutionCard`, `TechnicalDocumentsTable`, `ContactView`, `CardArrowBadge`, `Button`, UI Kit `/admin/ui-kit`), tambah set ikon semantik CTA (`ButtonIconSvg.astro` — `catalog`, `cpu`, `download`, `mail`, `message`, `quote`, `send`, `shield`, `layers`, `building`, `sliders`, `book`, `search`) menggantikan panah generik pada seluruh tombol CTA publik, *self-host* font **Michroma** (`public/fonts/michroma-latin-400-normal.woff2`, `--font-brand`) untuk wordmark `DMOS ENGINEERING` di navbar & footer, regenerasi hero Slide 1 cerah & *colorful* (`public/images/hero-x2500-color.webp`, `1920×1080` WebP `q=82`, `data-scrim-tone="vivid"`) serta hero Slide 3 bernuansa laboratorium siang hari Swiss/Skandinavia (`public/images/hero-lab-daylight.webp`, `1920×1080` WebP `q=82`, `data-scrim-tone="daylight"`), serta uji kontras WCAG & regresi di `tests/m4-public-showcase.test.ts` & `tests/m1-1-design-system.test.ts`.
  - **Homepage 6-Section Parity (`pascal-audio.com`) + Interactive 3D Hardware Showcase & Mobile UX:** Selaraskan struktur & urutan section `HomeView.astro` 1:1 dengan `pascal-audio.com` (1. Full-Bleed 4-Slide Hero dengan indikator *soft pastel dot* `.dmo-hero-dot` → 2. Text+Media Brand Intro *The Power Behind Great Sound* di White dengan komponen **3D Interaktif Three.js/WebGL** `AmpModule3D.astro` + `src/scripts/amp-3d-viewer.ts` — *lazy-loaded* via `IntersectionObserver`, *OrbitControls* 360°, *RoomEnvironment* PBR, *Exploded View* 3 lapis + garis panduan CAD, auto-pause *offscreen*, serta poster fallback fotorealistis baru `public/images/about-engineering.webp` → 3. *Amplifier Solutions for Every Space and Purpose* 3 kartu editorial `4:5` di Dark dengan urutan *Residential → Commercial → Live*, full-card stretched link hingga pill *Explore* di `SolutionCard.astro`, serta *horizontal swipe snap carousel* di mobile dengan intipan kartu kedua ~30% → 4. Positioning Perusahaan + 4 kartu foto navigasi cepat [*About Us, How We Partner, Custom Solutions, Contact Us*] dalam Grid 2×2 mobile / 4 kolom desktop di Dark → 5. *Explore Our Products* 4 kartu putih seragam Grid 2×2 mobile / 4 kolom desktop di `#F5F5F7` tanpa scrim gelap → 6. Bukti Keandalan & Model Kemitraan OEM Text+Media di Dark menyatu mulus ke Footer dengan CTA full-width & rasio lab ringkas di mobile).
- [x] **M6.16 (Slice P) — Per-Category & Per-Application Visual Heroes, Dedicated Software Showcase & By-Application Use-Case Pages:**
  - Upgrade `PageHero.astro` + `src/styles/global.css` untuk mendukung `backgroundImage` (divalidasi allow-list ketat via `resolveSafeMediaPath`), directional monochrome scrim `.dmo-page-hero-scrim` ramah kontras WCAG AAA, dan prop `density` (`compact` untuk katalog *By Type*, `cinematic` untuk halaman *By Application* & *Software*).
  - Buat resolver media & konten `src/lib/public/page-heroes.ts` + aset WebP optimal (`sharp` `1920×1080`, `q=82`, tanpa EXIF): `hero-all-products.webp`, `hero-controllers.webp`, `hero-software.webp`, serta pemetaan hero unik per kategori (`amplifier-modules`, `x-pro-series`, `m-compact-series`, `rack-amplifiers`, `controllers`, `software`) dan per solusi (`residential-audio`, `commercial-audio`, `live-performance`, `custom-solutions`, `standard-oem`, `how-we-partner`) yang otomatis menghormati gambar kustom CMS bila admin mengunggah aset baru.
  - Bangun halaman *editorial showcase* khusus `SoftwareShowcaseView.astro` untuk `/products/software` & `/id/products/software` (hero sinematik, *Why It Matters*, *What You Get*, *Software by Application* [ZoneCore WebUI, ZoneCore Desktop & API, ArrayLink Control Suite], unduhan software terpublikasi, serta jembatan perangkat keras) menggantikan grid katalog kosong.
  - Tambah filter teknis dinamis **Output Channels (`ch`)** berbasis `product_specifications` di `queries.ts` & `CatalogView.astro`, teruskan `coverMediaId` pada `activeCategory` agar pindah kategori live-swap otomatis mengganti hero visualnya, dan perluas `SolutionDetailView.astro` (*By Application*) dengan seksi visual 4 sub-skenario **"Designed for Every Space"** + kurasi *Highlighted Products* + filter hardware aplikasi.

---

## Milestone 7 — Admin Panel Routing & Grouped App-Shell Sidebar Polish
- [x] **M7.1 — Domain-Grouped Admin Routing, 6-Group App-Shell Sidebar & Dynamic Breadcrumbs:**
  - Bangun registry rute & navigasi terpusat `src/lib/admin/navigation.ts` (`ADMIN_ROUTES`, `ADMIN_NAV_GROUPS` 6 grup fungsional: *Overview, Catalog, Assets, Content, Sales, System*, `getAdminNavGroupsForRole`, `buildAdminBreadcrumbs`, `resolveAdminAliasRedirect`) dan turunkan aturan RBAC `src/lib/auth/rbac.ts` langsung darinya (*single source of truth*, tetap *deny-by-default*).
  - Kelompokkan seluruh 19 halaman modul admin ke folder domain (`src/pages/admin/catalog/`, `assets/`, `content/`, `sales/`, `system/`), perbarui seluruh tautan internal/form/redirect/pagination, tambah halaman khusus Admin `403` (`forbidden.astro`) & `404` (`[...slug].astro`), buat `GET /admin/logout` aman tanpa memutus sesi, dan pasang redirect kanonik `302` (hanya `GET`/`HEAD` setelah autentikasi + RBAC lulus) untuk URL datar lama & indeks grup di `src/middleware.ts`.
  - Rancang ulang `AdminLayout.astro` menjadi **Full-Height App-Shell** (sidebar kiri tetap 256px dengan 6 grup fungsional + ikon SVG `AdminNavIcon.astro` + footer profil/sign-out, slide-over drawer responsif mobile di `ui-controls.ts`, topbar sticky dengan breadcrumb dinamis, serta lencana angka live *new inquiries* terlingkup RBAC via `getSidebarBadges`), sekaligus jadikan kartu metrik Dashboard (`src/pages/admin/index.astro`) dapat diklik langsung ke modul kanoniknya.
