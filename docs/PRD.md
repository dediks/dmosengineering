# Product Requirements Document (PRD) & System Architecture Specification
## Website Katalog B2B Engineering & Custom Solutions — DMO Engineering

* **Versi Dokumen:** 1.4 (Complete Product, Architecture & AI Workflow Edition)
* **Tanggal Pembaruan:** 20 Desember 2026
* **Referensi Fungsional & Arsitektur Informasi:** [pascal-audio.com](https://www.pascal-audio.com/) *(Tanpa portal login pelanggan eksternal)*
* **Referensi Identitas Warna:** Palet Resmi `pascal-audio.com` (`pascal-identity.css`) dengan aksen kuning (`#EBF260`) diganti **Soft Green (`#A3D9B1`)**
* **Tech Stack Utama:** Full-Stack Astro (Hybrid SSR, `@astrojs/node`) + Tailwind CSS + Drizzle ORM + PostgreSQL + Cloudflare R2
* **Target Infrastruktur:** VPS Linux + Nginx Reverse Proxy + `systemd`/PM2 + PostgreSQL Native + Cloudflare R2 Object Storage
* **Lokalisasi:** Bahasa Inggris (`en` — Default) & Bahasa Indonesia (`id`)

---

## Daftar Isi
1. [Ringkasan Eksekutif & Tujuan Produk](#1-ringkasan-eksekutif--tujuan-produk)
2. [Target Pengguna & Persona](#2-target-pengguna--persona)
3. [Sistem Desain, Palet Warna (`pascal-audio` + Soft Green) & Standar UX](#3-sistem-desain-palet-warna-pascal-audio--soft-green--standar-ux)
4. [Arsitektur Informasi, Navigasi & Blueprint Halaman (`pascal-audio.com`)](#4-arsitektur-informasi-navigasi--blueprint-halaman-pascal-audiocom)
5. [Daftar Rute Lengkap (Public & Admin Sitemap)](#5-daftar-rute-lengkap-public--admin-sitemap)
6. [Kebutuhan Fungsional & Acceptance Criteria (FR-01 s/d FR-10)](#6-kebutuhan-fungsional--acceptance-criteria-fr-01-sd-fr-10)
7. [Matriks Hak Akses (RBAC) & Audit Trail](#7-matriks-hak-akses-rbac--audit-trail)
8. [Arsitektur Teknis Full-Stack Astro & Struktur Direktori](#8-arsitektur-teknis-full-stack-astro--struktur-direktori)
9. [Skema Database Lengkap (PostgreSQL ERD & 24 Tabel)](#9-skema-database-lengkap-postgresql-erd--24-tabel)
10. [Spesifikasi Endpoint API, Astro Actions & Alur Data](#10-spesifikasi-endpoint-api-astro-actions--alur-data)
11. [Kebutuhan Non-Fungsional & Arsitektur Keamanan (NFR)](#11-kebutuhan-non-fungsional--arsitektur-keamanan-nfr)
12. [Infrastruktur, Variabel Lingkungan, Deployment & Backup](#12-infrastruktur-variabel-lingkungan-deployment--backup)
13. [Batasan Ruang Lingkup (In-Scope vs Out-of-Scope)](#13-batasan-ruang-lingkup-in-scope-vs-out-of-scope)
14. [Tahapan Pengerjaan (Milestones) & Checklist Verifikasi QA](#14-tahapan-pengerjaan-milestones--checklist-verifikasi-qa)

---

## 1. Ringkasan Eksekutif & Tujuan Produk

### 1.1 Latar Belakang
Proyek ini bertujuan membangun platform web korporat dan katalog produk B2B berstandar global untuk memamerkan produk elektronika/audio profesional serta layanan kemitraan **Standard OEM** dan **Custom Solutions (ODM / Co-Development)**.

Platform memadukan dua referensi utama:
1. **Model Bisnis & Struktur Informasi `pascal-audio.com`:** Katalog produk teknis terbuka tanpa hambatan login pelanggan, dilengkapi matriks perbandingan seri, tabel spesifikasi konsisten (*"Same facts, same order, every time"*), unduhan *datasheet* langsung di halaman produk, halaman *Solutions by Application*, *Knowledge & Insights*, halaman kebijakan mutu/garansi/RMA, serta konversi *leads* melalui formulir *B2B Inquiry / Request a Quote*.
2. **Identitas Visual Scandinavian Industrial ala `pascal-audio.com` dengan Aksen Soft Green:** Menggunakan komposisi warna hangat-natural khas Pascal Audio (*Warm Ink `#332F29`*, *Architectural Paper `#F4F4F4`*, *Nordic Jade `#B8C0A9`*, *Deep Sage `#70796B`*, & seksi kontras *Deep Black `#000000`*), dengan mengganti warna aksen kuning asli Pascal (`#EBF260`) menjadi **Soft Green (`#A3D9B1`)** yang tenang, modern, dan memenuhi kontras aksesibilitas WCAG AAA (`8.31:1`).

### 1.2 Sasaran Bisnis & KPI
| Sasaran | Indikator Keberhasilan (Target Teknis & Bisnis) |
| :--- | :--- |
| **Performa & Akses Instan** | Skor Google Lighthouse (Performance, Accessibility, Best Practices, SEO) >= 95; LCP < 1,5 detik; CLS < 0,05. |
| **Kemandirian Pengelolaan Konten** | Tim admin klien mampu menerbitkan produk baru 2 bahasa (`EN`/`ID`) beserta grup spesifikasi dan PDF *datasheet* dalam < 10 menit melalui `/admin`. |
| **Kualifikasi Leads B2B** | 100% halaman produk dan *Solutions* memiliki CTA kontekstual ke form *Request a Quote* yang menangkap produk terkait, perusahaan, negara, dan estimasi kuantitas tahunan. |
| **Visibilitas SEO Global & Lokal** | Seluruh halaman publik terindeks dalam Bahasa Inggris (`en` default) dan Bahasa Indonesia (`id`) lengkap dengan `hreflang`, sitemap XML multi-bahasa, dan JSON-LD Schema.org. |

---

## 2. Target Pengguna & Persona

1. **OEM Product Manager / B2B Decision Maker (Eksternal — Tanpa Login)**
   * Mengevaluasi kapabilitas R&D, kepatuhan mutu (ISO/EMC/QC), studi kasus mitra, serta skema *Custom Co-Development* vs *Standard OEM* sebelum mengirimkan *project inquiry*.
2. **System Integrator / Acoustic & Hardware Engineer (Eksternal — Tanpa Login)**
   * Memeriksa parameter teknis mendalam (daya per kanal @ impedansi, THD+N, DSP, jaringan audio, dimensi mekanis) dan mengunduh *Datasheet PDF*, *User Manual*, *CAD 3D*, sertifikat, atau *control software*.
3. **Content & Product Admin (Internal Klien — Login `/admin`, Role: `editor` / `super_admin`)**
   * Mengelola struktur kategori bertingkat, produk, tabel spesifikasi, dokumen teknis, halaman *Solutions*, artikel *Insights*, dan halaman kebijakan perusahaan dalam 2 bahasa.
4. **B2B Sales Engineer (Internal Klien — Login `/admin`, Role: `sales` / `super_admin`)**
   * Menerima notifikasi email saat *inquiry* baru masuk, meninjau detail *lead* di CMS, memperbarui status penanganan, dan mencatat progres diskusi.

---

## 3. Sistem Desain, Palet Warna (`pascal-audio` + Soft Green) & Standar UX

Berdasarkan ekstraksi langsung dari `pascal-identity.css` milik `pascal-audio.com`, seluruh struktur warna asli Pascal Audio dipertahankan, kecuali aksen kuning (`#EBF260`) dan permukaan *ochre* kekuningan (`#968423`) yang diganti secara harmonis dengan **Soft Green (`#A3D9B1`)** dan **Deep Eucalyptus (`#4A6353`)**.

### 3.1 Token Warna Resmi (`Pascal-Inspired + Soft Green`)
| Token CSS | Nilai Warna (Light / Default) | Nilai Dark Surface / Mode (`.dark`) | Asal / Penyesuaian & Penggunaan |
| :--- | :--- | :--- | :--- |
| `--brand-ink` / `--foreground` | `#332F29` (`rgb(51 47 41)`) | `#F4F4F4` | **Asli Pascal (`--pascal-ink`)** — Teks utama *warm charcoal* & teks di atas tombol *Soft Green*. |
| `--brand-paper` / `--background-muted` | `#F4F4F4` | `#171614` | **Asli Pascal (`--pascal-paper`)** — Latar seksi halaman, kartu produk, input form, & panel lembut. |
| `--background` / `--card` | `#FFFFFF` | `#0D0D0C` / `#141311` | **Asli Pascal** — Latar bersih utama & kontras blok permukaan gelap. |
| `--brand-black` | `#000000` | `#000000` | **Asli Pascal (`group/black`)** — Latar Hero, *spotlight* seri produk, & *footer* kontras tinggi (teks `#FFFFFF`). |
| `--brand-accent` / `--primary` | **`#A3D9B1`** *(Soft Green)* | **`#A3D9B1`** *(teks `#332F29`)* | **Pengganti Kuning `#EBF260`** — Tombol CTA utama (`.btn-primary`), *badge* aktif, & sorotan metrik utama (Kontras `8.31:1` WCAG AAA terhadap `#332F29`). |
| `--brand-accent-hover` | **`#8EC99D`** | **`#B5E3C1`** | Status *hover/active* untuk tombol CTA *Soft Green*. |
| `--brand-accent-soft` | **`#EAF5ED`** | **`#1E2D23`** | Latar lembut *callout*, notifikasi sukses, & *tag* produk terpilih. |
| `--brand-jade` / `--secondary` | `#B8C0A9` (`rgb(184 192 169)`) | `#2A2F28` (teks `#E7ECE0`) | **Asli Pascal (`--pascal-jade`)** — Tombol sekunder (`.btn-secondary`), *trigger* aktif Mega-Menu, tombol ikon header, & *footer* panel menu. |
| `--brand-sage` | `#70796B` | `#70796B` | **Asli Pascal (`group/sage`)** — Permukaan blok tematik *engineering/partnership*. |
| `--brand-eucalyptus` | **`#4A6353`** | **`#35493C`** | **Pengganti Kuning-Ochre `#968423`** — Permukaan blok tematik sekunder yang selaras dengan *Soft Green*. |
| `--border` | `color-mix(in srgb, #332F29 18%, white)` (`#DAD9D7`) | `rgba(244, 244, 244, 0.14)` | **Asli Pascal (`--pm-border`)** — Garis pemisah tabel spesifikasi, *mega-menu*, & kartu (`1px`). |
| `--destructive` | `#C93B2B` | `#E05243` | Pesan validasi error & aksi konfirmasi penghapusan di CMS. |

* **Radius Sudut (`--radius`):** `0.75rem` (`12px` untuk kartu/panel) hingga `1rem–1.5rem` (`rounded-2xl/3xl` untuk modal & blok *hero* ala Pascal Audio), serta *pill/rounded-lg* bersih pada tombol CTA.
* **Bayangan Panel Mega-Menu:** `0 14px 24px rgb(51 47 41 / 6%)` dengan *backdrop* `rgb(51 47 41 / 40%)` (persis spesifikasi `pascal-identity.css`).

### 3.2 Tipografi
* **Heading & Body Utama (`--font-sans`):** **`Lato`** (atau **`Plus Jakarta Sans` / `Montserrat`** *self-hosted* `.woff2`) — mengikuti kontras berat tipografi `pascal-identity.css` (Heading tegas `700/900` dengan sub-baris ringan `300/400` yang sangat bersih untuk industri *hardware engineering*).
* **Angka Spesifikasi & SKU (`--font-mono`):** Font Monospace dengan `font-variant-numeric: tabular-nums` agar nilai watt, impedansi, desibel, dimensi, nomor versi, dan kode SKU sejajar presisi.

### 3.3 Aturan Interaksi & UX Wajib
1. **Indikator Loading Kontekstual (Pantang Menggabungkan Spinner + Progress Bar):**
   * *Upload dokumen/media (ukuran byte terukur):* Menggunakan *deterministic `%` progress bar* murni tanpa spinner berputar.
   * *Pencarian/filter katalog atau navigasi async:* Menggunakan *linear horizontal activity bar* tipis di tepi atas kontainer.
   * *Tombol aksi sempit:* Menggunakan teks status atau penghitung angka ringkas tanpa menempelkan spinner ke *progress track*.
2. **Aksi Terkontrol & Preview Dampak (*Deliberate User-Controlled Actions*):**
   * Aksi hapus, arsip, *unpublish*, atau pemicu email tidak pernah berjalan otomatis dari klik baris tabel yang ambigu.
   * Selalu menyediakan seleksi eksplisit, pemisahan alur *view* vs *mutate*, dan **Modal Konfirmasi Dampak** kustom (misalnya menampilkan berapa produk/halaman *Solutions* yang terpengaruh sebelum menghapus kategori atau dokumen). Dilarang menggunakan `alert()`, `confirm()`, atau `prompt()`.

---

## 4. Arsitektur Informasi, Navigasi & Blueprint Halaman (`pascal-audio.com`)

### 4.1 Mega-Menu Header
1. **Partnering**
   * *Ways to Work With Us:* **Custom Solutions** (*Co-developed platforms*) & **OEM** (*Standard modules supplied as-is*).
   * *How It Works:* **How We Partner** (alur tahapan engineering) & **Pricing / Business Model**.
   * *Prompt Box:* *"Not sure which model fits? Tell us about your project -> Get in touch"*.
2. **Products**
   * *By Type:* Kategori induk & sub-seri dinamis dari database (misal: *Amplifier Modules*, *Rack Amplifiers*, *Controllers*, *Software*).
   * *By Application:* *Residential Audio*, *Commercial Audio*, *Live Performance*.
   * *Datasheet Callout:* *"Looking for a datasheet? Specs live on each product page"* + tautan ke **Technical Resource Center (`/downloads`)** & **View All Products**.
3. **Knowledge & Insights**
   * Tautan ke *Engineering Insights*, *Whitepapers*, *Company News*, serta 2–3 kartu artikel terbaru.
4. **About**
   * *About Us*, *Quality & Testing Facilities*, *Sustainability / Compliance*.
5. **Utility Kanan:**
   * **Global Search Trigger** (`Cmd/Ctrl + K` atau klik ikon kaca pembesar), **Language Switcher (`EN` | `ID`)**, **Theme Toggle (Dark/Light)**, dan tombol CTA **`Get in Touch`**.

### 4.2 Blueprint Halaman Utama
* **Homepage:** (1) *Multi-Spotlight Hero* (Positioning Utama, Custom Solutions, & Seri Produk Unggulan), (2) *Engineering Credibility & Heritage Strip*, (3) *Solutions by Space & Purpose* (3 kartu aplikasi), (4) *Explore Our Products* (grid kategori), (5) *Partner Case Study / Testimonial*, (6) *Latest Knowledge & Insights*, (7) *Enterprise Footer* (Produk, Kemitraan, Kebijakan RMA/Warranty/ISO, Kontak).
* **Category / Series Page:** Header seri produk, filter sub-seri/aplikasi, grid kartu produk (dengan 4 *highlight specs*), dan **Side-by-Side Series Comparison Matrix** (tabel perbandingan cepat seluruh produk dalam kategori tersebut).
* **Product Detail Page:** Breadcrumb, galeri gambar + diagram blok/dimensi, SKU & ringkasan teknis, tombol *"Request Quote for This Model"* + *"Jump to Downloads"*, poin fitur utama, **Grouped Technical Specifications Table**, daftar **Technical Downloads (PDF Datasheet, Manual, CAD, Certificates, Software)**, dan rekomendasi produk/solusi terkait.

---

## 5. Daftar Rute Lengkap (Public & Admin Sitemap)

### 5.1 Rute Publik (`en` Default tanpa prefix, `id` dengan prefix `/id`)
> Catatan: Rute `/en/...` otomatis di-*redirect* `301` ke `/...` (canonical `prefixDefaultLocale: false`) agar URL bahasa default bersih seperti `pascal-audio.com`, sementara Bahasa Indonesia menggunakan `/id/...`.

| Pola URL (`EN` / `ID`) | Nama Halaman | Mode Render |
| :--- | :--- | :--- |
| `/` & `/id` | Homepage | SSR + Short Cache / Edge-friendly |
| `/products` & `/id/products` | All Products & Filter Catalog | SSR (mendukung query filter `?category=&app=&q=`) |
| `/products/[categorySlug]` & `/id/products/[categorySlug]` | Category Landing & Comparison Matrix | SSR + Cache |
| `/products/[categorySlug]/[productSlug]` & `/id/products/...` | Product Detail, Specs & Datasheets | SSR + Cache |
| `/solutions` & `/id/solutions` | Solutions & Applications Overview | SSR + Cache |
| `/solutions/[slug]` & `/id/solutions/[slug]` | Application / Partnership Detail *(Residential, Commercial, Live, Custom Solutions, OEM, How We Partner)* | SSR + Cache |
| `/downloads` & `/id/downloads` | Technical Resource & Datasheet Center | SSR (filter kategori & tipe dokumen) |
| `/insights` & `/id/insights` | Knowledge, Engineering Insights & News | SSR (paginasi & filter topik) |
| `/insights/[slug]` & `/id/insights/[slug]` | Article / Whitepaper Detail | SSR + Cache |
| `/about` & `/id/about` | About Us, R&D & Testing Standards | SSR + Cache |
| `/policies/[slug]` & `/id/policies/[slug]` | Halaman Kebijakan B2B *(Warranty Policy, RMA Claim Procedure, ISO Quality, Privacy Policy)* | SSR + Cache |
| `/contact` & `/id/contact` | Contact & B2B Request a Quote Form | SSR (mendukung prefill `?product=...&type=...`) |
| `/sitemap.xml` & `/robots.txt` | SEO Sitemap Multi-bahasa & Robots | Dynamic XML / Text Endpoint |

### 5.2 Rute Panel Admin CMS (`/admin/*` — Selalu `Cache-Control: no-store`)
| Pola URL | Modul Admin | Role yang Diizinkan |
| :--- | :--- | :--- |
| `/admin/login` | Halaman Login Admin | Publik (redirect ke `/admin` jika sudah login) |
| `/admin` | Dashboard Ringkasan & Statistik Unduhan/Leads | `super_admin`, `editor`, `sales` |
| `/admin/categories` & `/admin/categories/[id]` | CRUD Kategori & Sub-kategori Bertingkat (`EN`/`ID`) | `super_admin`, `editor` |
| `/admin/products` & `/admin/products/[id]` | CRUD Produk, Galeri, & *Dynamic Spec Builder* (`EN`/`ID`) | `super_admin`, `editor` |
| `/admin/spec-groups` | Master Kelompok Spesifikasi Teknis (`EN`/`ID`) | `super_admin`, `editor` |
| `/admin/documents` & `/admin/documents/[id]` | Upload & Manajemen Versi Dokumen Teknis | `super_admin`, `editor` |
| `/admin/media` | Pustaka Gambar Produk & Diagram | `super_admin`, `editor` |
| `/admin/solutions` & `/admin/solutions/[id]` | CRUD Halaman Aplikasi Industri & Model Kemitraan | `super_admin`, `editor` |
| `/admin/insights` & `/admin/insights/[id]` | CRUD Artikel Markdown & Berita (`EN`/`ID`) | `super_admin`, `editor` |
| `/admin/pages` & `/admin/pages/[id]` | Editor Halaman Kebijakan/Statis (*About, Warranty, RMA, Privacy*) | `super_admin`, `editor` |
| `/admin/inquiries` & `/admin/inquiries/[id]` | Inbox B2B Leads, Update Status, & Catatan Sales | `super_admin`, `sales` |
| `/admin/users` | Manajemen Akun & Role Admin | `super_admin` |
| `/admin/settings` | Konfigurasi Kontak Global, Email Notifikasi, & SEO Default | `super_admin` |
| `/admin/audit-logs` | Riwayat Perubahan Konten & Aksi Sensitif | `super_admin` |
| `/admin/ui-kit` | *Living Design System Preview* (Tombol, Tabel, Loading Bar, Modal) | `super_admin`, `editor`, `sales` |

---

## 6. Kebutuhan Fungsional & Acceptance Criteria (FR-01 s/d FR-10)

* **FR-01 (Multi-Bahasa `EN` Default, `ID` & Penyelamat SEO Redirect `301`):** Pengalihan bahasa menjaga konteks rute yang sama; memiliki *fallback* otomatis ke `EN` bila teks `ID` kosong; menyertakan tag `hreflang="en"`, `hreflang="id"`, dan `hreflang="x-default"`. Jika admin mengubah *slug* entitas yang sudah pernah dipublikasikan, sistem otomatis mencatat pemetaan *slug* lama ke *slug* baru di `slug_redirects` dan melayani HTTP `301 Moved Permanently` agar tautan brosur/mesin pencari tidak pernah `404`.
* **FR-02 (Katalog Bertingkat & Matriks Seri):** Mendukung hierarki *parent-child* kategori, penanda aplikasi (*Residential/Commercial/Live*), hingga 4 *highlight specs* di kartu produk, dan matriks perbandingan antar-model pada halaman kategori.
* **FR-03 (Detail Produk & Tabel Spesifikasi Berkelompok):** Menampilkan galeri multi-foto & diagram teknis, deskripsi terstruktur, grup spesifikasi terurut beserta satuan (`unit`), dan CTA kontekstual *Request a Quote*.
* **FR-04 (Pusat Unduhan Dokumen Aman):** Menyajikan PDF *Datasheet*, *Manual*, *Certificate*, *CAD*, dan *Software* lengkap dengan nomor versi, ukuran file, `SHA-256 hash`, dan pencatatan `download_count`.
* **FR-05 (Solutions & Partnership Models):** Mengelola halaman aplikasi industri dan model kemitraan (*Custom Solutions*, *Standard OEM*, *How We Partner*, *Pricing Approach*) beserta relasi produk yang direkomendasikan.
* **FR-06 (Knowledge & Insights):** Publikasi artikel *engineering*, *whitepaper*, dan berita berbasis Markdown dengan sanitasi HTML ketat, estimasi waktu baca, *table of contents* otomatis, dan tautan produk terkait.
* **FR-07 (Halaman Kebijakan & Kepatuhan B2B):** Halaman CMS untuk *OEM Warranty Policy*, *Claim Procedure (RMA)*, *ISO/Quality Compliance*, dan *Privacy Policy* sebagaimana terdapat pada *footer* `pascal-audio.com`.
* **FR-08 (Global Search):** Pencarian cepat lintas Produk (nama & SKU), Dokumen Teknis, Solutions, dan Artikel sesuai bahasa aktif.
* **FR-09 (B2B Inquiry & Notifikasi Email):** Form permintaan penawaran/konsultasi dengan nomor referensi unik (`DMO-YYYYMM-XXXX`), kualifikasi estimasi volume tahunan OEM, penyimpanan ke database, dan pengiriman email otomatis ke tim sales (dengan penanganan *graceful* agar data *lead* tetap tersimpan walau server SMTP sedang gangguan).
* **FR-10 (Custom Admin CMS Lengkap):** Panel pengelolaan mandiri untuk seluruh entitas di atas dengan validasi ketat, pratinjau terjemahan `EN`/`ID`, indikator progres `%` saat upload file, dan modal konfirmasi dampak sebelum aksi destruktif.

---

## 7. Matriks Hak Akses (RBAC) & Audit Trail

| Modul / Aksi | `super_admin` | `editor` | `sales` | Pengunjung Publik |
| :--- | :---: | :---: | :---: | :---: |
| Melihat Katalog, Spesifikasi, & Mengunduh Dokumen Publik | Ya | Ya | Ya | Ya |
| Mengirim Form B2B Inquiry | Ya | Ya | Ya | Ya |
| Kelola Produk, Kategori, Spesifikasi, Media, & Dokumen | Penuh (CRUD) | Penuh (CRUD) | Baca Saja | Tidak |
| Kelola Solutions, Insights, & Halaman Kebijakan | Penuh (CRUD) | Penuh (CRUD) | Baca Saja | Tidak |
| Melihat Daftar & Detail Penuh PII B2B Inquiries + Ubah Status | Penuh | Tidak | Penuh | Tidak |
| Kelola Akun User Admin, Pengaturan SMTP/Situs, & Audit Logs | Penuh | Tidak | Tidak | Tidak |

* **Audit Trail (`audit_logs`):** Setiap aksi login gagal/berhasil, perubahan status publikasi produk, penghapusan dokumen/produk, perubahan status *inquiry*, dan perubahan user admin dicatat di tabel `audit_logs` (tanpa pernah menyimpan password, token, atau kredensial sensitif).

---

## 8. Arsitektur Teknis Full-Stack Astro & Struktur Direktori

### 8.1 Diagram Arsitektur Komponen

```mermaid
flowchart TB
    subgraph Client["Browser Layer"]
        PublicUI["Halaman Publik Astro (Zero-JS HTML + Targeted Islands)"]
        AdminUI["Panel Admin CMS (/admin + Interactive Form Builders)"]
    end

    subgraph VPS["VPS Linux Host"]
        Nginx["Nginx Reverse Proxy (TLS 1.3, Static /_astro/* Cache, Proxy -> 127.0.0.1:4321)"]
        subgraph AstroServer["Astro Node.js Standalone Server (127.0.0.1:4321 - BFF Layer)"]
            MW["Middleware Pipeline: Method Filter -> Security Headers & Nonce CSP -> Rate Limiter -> Session Auth -> RBAC -> CSRF Check"]
            Pages["SSR Pages & SEO Generator (hreflang, JSON-LD, Sitemap)"]
            Actions["Astro Actions & API Endpoints (Zod Input Validation)"]
            Services["Domain Services (Catalog, Docs, Inquiry, Auth, R2 Storage Adapter, Mailer, Sanitizer)"]
            ORM["Drizzle ORM (100% Parameterized Queries)"]
        end
        PG[("PostgreSQL Native (127.0.0.1:5432, Least-Privilege Role)")]
    end

    subgraph ExternalCloud["Managed Cloud Services"]
        R2[("Cloudflare R2 Object Storage (Private Docs Bucket/Prefix + Public Media CDN)")]
        SMTP["Transactional SMTP / Email Relay"]
    end

    PublicUI -->|HTTPS 443| Nginx
    AdminUI -->|HTTPS 443 + __Host-session Cookie| Nginx
    Nginx --> MW
    MW --> Pages
    MW --> Actions
    Pages --> Services
    Actions --> Services
    Services --> ORM
    ORM --> PG
    Services -->|S3 API Server-Side Credentials| R2
    PublicUI -.->|CDN Asset Fetch (CSP Allow-listed)| R2
    Services --> SMTP
```

### 8.2 Struktur Folder Repositori (`/home/dedik/project/dmoengineering`)
```text
dmoengineering/
├── AGENTS.md                       # Memori & aturan arsitektur/UX/keamanan permanen untuk AI Agent
├── docs/
│   ├── PRD.md                      # Dokumen PRD & Spesifikasi Arsitektur ini
│   └── TASKS.md                    # Backlog terukur berbasis Vertical Slices (M0 - M5)
├── public/
│   ├── fonts/                      # Self-hosted Lato & Monospace (.woff2)
│   └── favicon.svg
├── deploy/
│   ├── nginx/
│   │   └── dmoengineering.conf     # Konfigurasi Nginx (TLS, static cache /_astro/*, proxy 127.0.0.1:4321)
│   ├── systemd/
│   │   └── dmoengineering.service  # Unit systemd user non-root (atau ecosystem.config.cjs PM2)
│   └── scripts/
│       └── backup-db-to-r2.sh      # Script cron harian pg_dump terkompresi ke Cloudflare R2
├── storage/                        # Fallback lokal khusus mode development offline (di luar public/)
├── drizzle/                        # File migrasi SQL terversi dari Drizzle Kit
├── src/
│   ├── actions/                    # Astro Actions (inquiry submission, admin CRUD mutations)
│   ├── components/
│   │   ├── public/                 # Header Mega-Menu, Hero, ProductCard, SpecTable, Matrix, Footer
│   │   ├── admin/                  # Sidebar, SpecBuilderIsland, FileUploaderBar, ImpactModal
│   │   └── ui/                     # Button, Badge, Modal, LinearActivityBar, ProgressTrack
│   ├── db/
│   │   ├── index.ts                # Koneksi pool PostgreSQL
│   │   ├── schema/                 # Definisi 24 tabel Drizzle ORM & relasi
│   │   └── seed.ts                 # Seeder data awal realistis (EN & ID)
│   ├── i18n/
│   │   ├── config.ts               # Konfigurasi locale ('en' default, 'id') & helper URL
│   │   ├── en.ts                   # Kamus string UI Bahasa Inggris
│   │   └── id.ts                   # Kamus string UI Bahasa Indonesia
│   ├── layouts/
│   │   ├── PublicLayout.astro      # Layout publik + SEO JSON-LD + hreflang + Theme script ber-nonce
│   │   └── AdminLayout.astro       # Layout back-office /admin (no-store cache)
│   ├── lib/
│   │   ├── auth/                   # Argon2id hashing, manajemen sesi DB, cookie helper, RBAC guard
│   │   ├── security/               # CSRF token, CSP nonce, rate limiter, magic-bytes file validator, PII masker
│   │   ├── storage/                # Storage adapter Cloudflare R2 (S3 API) + local dev fallback
│   │   ├── content/                # Server-side Markdown parser + DOMPurify sanitizer
│   │   └── mail/                   # Pengirim notifikasi email B2B inquiry
│   ├── middleware.ts               # Pipeline keamanan pusat Astro
│   ├── pages/
│   │   ├── api/
│   │   │   ├── downloads/[id].ts   # Streaming dokumen privat (attachment + nosniff + counter)
│   │   │   ├── media/[id].ts       # Penyajian gambar produk tervalidasi dengan header cache aman
│   │   │   ├── search.ts           # Endpoint pencarian global JSON terproteksi rate-limit
│   │   │   └── admin/upload.ts     # Endpoint multipart upload dengan XHR byte progress
│   │   ├── admin/                  # Seluruh halaman SSR Panel Admin CMS
│   │   ├── id/                     # Rute lokalisasi Bahasa Indonesia (/id/...)
│   │   ├── products/               # Rute katalog Bahasa Inggris default (/products/...)
│   │   ├── solutions/              # Rute solutions Bahasa Inggris default
│   │   ├── downloads.astro
│   │   ├── insights/
│   │   ├── policies/[slug].astro
│   │   ├── about.astro
│   │   ├── contact.astro
│   │   ├── sitemap.xml.ts
│   │   └── index.astro             # Homepage Bahasa Inggris default
│   └── styles/
│       └── global.css              # Tailwind CSS + token warna Pascal Audio (Soft Green #A3D9B1)
├── tests/                          # Automated Quality Gates (Vitest unit, security & integration tests)
├── .env.example                    # Template variabel lingkungan (tanpa secret asli)
├── astro.config.mjs                # Konfigurasi Astro SSR (host 127.0.0.1 di dev)
├── drizzle.config.ts
├── package.json
└── tsconfig.json
```

---

## 9. Skema Database Lengkap (PostgreSQL ERD & 24 Tabel)

### 9.1 Diagram Relasi Entitas (ERD)

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : "has"
    USERS ||--o{ AUDIT_LOGS : "triggers"
    USERS ||--o{ ARTICLES : "authors"
    USERS ||--o{ INQUIRIES : "assigned_to"

    PRODUCT_CATEGORIES ||--o{ PRODUCT_CATEGORIES : "parent_of"
    PRODUCT_CATEGORIES ||--|{ PRODUCT_CATEGORY_TRANSLATIONS : "localized"
    PRODUCT_CATEGORIES ||--o{ PRODUCTS : "contains"

    PRODUCTS ||--|{ PRODUCT_TRANSLATIONS : "localized"
    PRODUCTS ||--o{ PRODUCT_SPECIFICATIONS : "has_specs"
    PRODUCTS ||--o{ PRODUCT_DOCUMENTS : "has_files"
    PRODUCTS ||--o{ PRODUCT_MEDIA : "has_gallery"
    PRODUCTS }o--o{ SOLUTIONS : "featured_in (solution_products)"

    SPEC_GROUPS ||--|{ SPEC_GROUP_TRANSLATIONS : "localized"
    SPEC_GROUPS ||--o{ PRODUCT_SPECIFICATIONS : "categorizes"
    PRODUCT_SPECIFICATIONS ||--|{ PRODUCT_SPEC_TRANSLATIONS : "localized"

    PRODUCT_DOCUMENTS ||--|{ PRODUCT_DOCUMENT_TRANSLATIONS : "localized"
    SOLUTIONS ||--|{ SOLUTION_TRANSLATIONS : "localized"
    ARTICLES ||--|{ ARTICLE_TRANSLATIONS : "localized"
    CONTENT_PAGES ||--|{ CONTENT_PAGE_TRANSLATIONS : "localized"

    PRODUCTS ||--o{ INQUIRIES : "inquired_about"
    SOLUTIONS ||--o{ INQUIRIES : "inquired_about"
```

### 9.2 Spesifikasi Tabel PostgreSQL
1. **`users`**: `id` (UUID PK), `email` (VARCHAR UNIQUE NOT NULL), `password_hash` (TEXT NOT NULL), `full_name` (VARCHAR NOT NULL), `role` (`'super_admin' | 'editor' | 'sales'`), `is_active` (BOOLEAN DEFAULT true), `last_login_at` (TIMESTAMPTZ), `created_at`, `updated_at`.
2. **`sessions`**: `id` (CHAR(64) PK — SHA-256 token hash), `user_id` (UUID FK -> `users.id` ON DELETE CASCADE), `csrf_secret` (TEXT NOT NULL), `ip_address` (VARCHAR), `user_agent` (TEXT), `last_activity_at` (TIMESTAMPTZ NOT NULL), `expires_at` (TIMESTAMPTZ NOT NULL), `created_at`. *(Index: `user_id`, `expires_at`)*.
3. **`audit_logs`**: `id` (UUID PK), `actor_user_id` (UUID nullable FK -> `users.id` ON DELETE SET NULL), `action` (VARCHAR — misal `product.delete`, `auth.login_failed`), `entity_type` (VARCHAR), `entity_id` (VARCHAR), `metadata_json` (JSONB — bebas PII sensitif/kredensial), `ip_address` (VARCHAR), `created_at`. *(Index: `created_at DESC`, `entity_type`)*.
4. **`media_assets`**: `id` (UUID PK), `stored_uuid_name` (VARCHAR UNIQUE NOT NULL), `original_filename` (VARCHAR NOT NULL), `mime_type` (VARCHAR NOT NULL), `size_bytes` (INT NOT NULL), `width` (INT), `height` (INT), `alt_en` (VARCHAR DEFAULT ''), `alt_id` (VARCHAR DEFAULT ''), `created_at`.
5. **`product_categories`**: `id` (UUID PK), `parent_id` (UUID nullable FK -> `product_categories.id` ON DELETE RESTRICT), `slug` (VARCHAR UNIQUE NOT NULL), `cover_media_id` (UUID nullable FK -> `media_assets.id`), `sort_order` (INT DEFAULT 0), `is_active` (BOOLEAN DEFAULT true), `created_at`, `updated_at`.
6. **`product_category_translations`**: `id` (UUID PK), `category_id` (UUID FK ON DELETE CASCADE), `locale` (`'en' | 'id'`), `name` (VARCHAR NOT NULL), `tagline` (VARCHAR), `description` (TEXT), `seo_title` (VARCHAR), `seo_description` (VARCHAR). *(`UNIQUE(category_id, locale)`)*.
7. **`products`**: `id` (UUID PK), `category_id` (UUID FK -> `product_categories.id` ON DELETE RESTRICT), `sku_code` (VARCHAR UNIQUE NOT NULL), `slug` (VARCHAR UNIQUE NOT NULL), `hero_media_id` (UUID nullable FK -> `media_assets.id`), `application_tags` (TEXT[] — misal `['residential', 'commercial', 'live']`), `status` (`'draft' | 'published' | 'archived'`), `is_featured` (BOOLEAN DEFAULT false), `sort_order` (INT DEFAULT 0), `published_at` (TIMESTAMPTZ), `created_at`, `updated_at`. *(Index: `category_id`, `status`, `slug`)*.
8. **`product_translations`**: `id` (UUID PK), `product_id` (UUID FK ON DELETE CASCADE), `locale` (`'en' | 'id'`), `name` (VARCHAR NOT NULL), `short_tagline` (VARCHAR), `summary` (TEXT), `description_markdown` (TEXT), `key_features_json` (JSONB DEFAULT '[]'), `seo_title` (VARCHAR), `seo_description` (VARCHAR). *(`UNIQUE(product_id, locale)`)*.
9. **`product_media`**: `product_id` (UUID FK ON DELETE CASCADE), `media_id` (UUID FK ON DELETE CASCADE), `media_role` (`'gallery' | 'dimension_diagram' | 'block_diagram'`), `sort_order` (INT DEFAULT 0). *(`PRIMARY KEY(product_id, media_id)`)*.
10. **`spec_groups`**: `id` (UUID PK), `code` (VARCHAR UNIQUE NOT NULL), `sort_order` (INT DEFAULT 0), `created_at`.
11. **`spec_group_translations`**: `spec_group_id` (UUID FK ON DELETE CASCADE), `locale` (`'en' | 'id'`), `name` (VARCHAR NOT NULL). *(`PRIMARY KEY(spec_group_id, locale)`)*.
12. **`product_specifications`**: `id` (UUID PK), `product_id` (UUID FK ON DELETE CASCADE), `spec_group_id` (UUID FK ON DELETE RESTRICT), `spec_key` (VARCHAR NOT NULL — kunci penyelarasan kolom matriks perbandingan seri, misal `max_output_power`, `channels`), `unit` (VARCHAR), `is_highlight` (BOOLEAN DEFAULT false), `show_in_matrix` (BOOLEAN DEFAULT false), `sort_order` (INT DEFAULT 0). *(Index: `product_id`, `spec_group_id`)*.
13. **`product_spec_translations`**: `specification_id` (UUID FK ON DELETE CASCADE), `locale` (`'en' | 'id'`), `label` (VARCHAR NOT NULL), `value` (VARCHAR NOT NULL). *(`PRIMARY KEY(specification_id, locale)`)*.
14. **`product_documents`**: `id` (UUID PK), `product_id` (UUID nullable FK -> `products.id` ON DELETE SET NULL), `doc_category` (`'datasheet' | 'user_manual' | 'certificate' | 'cad_drawing' | 'software'`), `version_label` (VARCHAR DEFAULT '1.0'), `stored_uuid_name` (VARCHAR UNIQUE NOT NULL), `original_filename` (VARCHAR NOT NULL), `mime_type` (VARCHAR NOT NULL), `file_size_bytes` (BIGINT NOT NULL), `sha256_hash` (CHAR(64) NOT NULL), `is_published` (BOOLEAN DEFAULT true), `download_count` (INT DEFAULT 0), `created_at`, `updated_at`.
15. **`product_document_translations`**: `document_id` (UUID FK ON DELETE CASCADE), `locale` (`'en' | 'id'`), `title` (VARCHAR NOT NULL), `notes` (TEXT). *(`PRIMARY KEY(document_id, locale)`)*.
16. **`solutions`**: `id` (UUID PK), `solution_kind` (`'application' | 'partnership_model'`), `slug` (VARCHAR UNIQUE NOT NULL), `hero_media_id` (UUID nullable FK -> `media_assets.id`), `sort_order` (INT DEFAULT 0), `is_published` (BOOLEAN DEFAULT true), `created_at`, `updated_at`.
17. **`solution_translations`**: `solution_id` (UUID FK ON DELETE CASCADE), `locale` (`'en' | 'id'`), `title` (VARCHAR NOT NULL), `subtitle` (VARCHAR), `challenge_markdown` (TEXT), `approach_markdown` (TEXT), `highlights_json` (JSONB DEFAULT '[]'), `seo_title` (VARCHAR), `seo_description` (VARCHAR). *(`PRIMARY KEY(solution_id, locale)`)*.
18. **`solution_products`**: `solution_id` (UUID FK ON DELETE CASCADE), `product_id` (UUID FK ON DELETE CASCADE), `sort_order` (INT DEFAULT 0). *(`PRIMARY KEY(solution_id, product_id)`)*.
19. **`articles`**: `id` (UUID PK), `article_type` (`'engineering_insight' | 'whitepaper' | 'company_news'`), `slug` (VARCHAR UNIQUE NOT NULL), `cover_media_id` (UUID nullable FK -> `media_assets.id`), `author_id` (UUID nullable FK -> `users.id` ON DELETE SET NULL), `status` (`'draft' | 'published'`), `published_at` (TIMESTAMPTZ), `created_at`, `updated_at`.
20. **`article_translations`**: `article_id` (UUID FK ON DELETE CASCADE), `locale` (`'en' | 'id'`), `title` (VARCHAR NOT NULL), `excerpt` (TEXT), `body_markdown` (TEXT NOT NULL), `reading_minutes` (INT DEFAULT 3), `seo_title` (VARCHAR), `seo_description` (VARCHAR). *(`PRIMARY KEY(article_id, locale)`)*.
21. **`content_pages`** *(Untuk About, OEM Warranty Policy, RMA Claim Procedure, ISO Quality, Privacy Policy)*: `id` (UUID PK), `page_group` (`'company' | 'policy' | 'esg'`), `slug` (VARCHAR UNIQUE NOT NULL), `show_in_footer` (BOOLEAN DEFAULT true), `sort_order` (INT DEFAULT 0), `is_published` (BOOLEAN DEFAULT true), `updated_at`.
22. **`content_page_translations`**: `page_id` (UUID FK ON DELETE CASCADE), `locale` (`'en' | 'id'`), `title` (VARCHAR NOT NULL), `subtitle` (VARCHAR), `body_markdown` (TEXT NOT NULL), `seo_title` (VARCHAR), `seo_description` (VARCHAR). *(`PRIMARY KEY(page_id, locale)`)*.
23. **`inquiries`**, **`site_settings`**, & **`slug_redirects`** *(Tabel ke-23 & ke-24)*:
    * `inquiries`: `id` (UUID PK), `reference_no` (VARCHAR UNIQUE NOT NULL), `inquiry_type` (`'request_quote' | 'oem_custom_project' | 'technical_question' | 'general'`), `product_id` (UUID nullable FK ON DELETE SET NULL), `solution_id` (UUID nullable FK ON DELETE SET NULL), `full_name` (VARCHAR NOT NULL), `company_name` (VARCHAR NOT NULL), `work_email` (VARCHAR NOT NULL), `phone` (VARCHAR), `country` (VARCHAR NOT NULL), `estimated_qty` (VARCHAR), `message` (TEXT NOT NULL), `source_locale` (`'en' | 'id'`), `status` (`'new' | 'in_progress' | 'replied' | 'closed'`), `assigned_to` (UUID nullable FK -> `users.id` ON DELETE SET NULL), `internal_notes` (TEXT), `email_notified_at` (TIMESTAMPTZ), `created_at`, `updated_at`. *(Index: `status`, `created_at DESC`)*.
    * `site_settings`: `key` (VARCHAR PK), `value_json` (JSONB NOT NULL), `updated_at`.
    * `slug_redirects`: `id` (UUID PK), `entity_type` (`'category' | 'product' | 'solution' | 'article' | 'page'`), `old_path` (VARCHAR UNIQUE NOT NULL), `new_path` (VARCHAR NOT NULL), `created_at` (TIMESTAMPTZ). *(Index: `old_path`)*.

---

## 10. Spesifikasi Endpoint API, Astro Actions & Alur Data

### 10.1 Endpoint HTTP Publik & Admin
| Method & Path | Fungsi | Proteksi & Rate Limit | Respons |
| :--- | :--- | :--- | :--- |
| `GET /api/downloads/[id]` | Mengunduh dokumen teknis (`is_published = true` atau admin aktif) dari Cloudflare R2 & increment `download_count`. | Rate limit `30 req / menit / IP`, validasi object key UUID `documents/<uuid>`. | Stream dari R2 melalui server (atau signed download terkontrol) dengan `Content-Disposition: attachment; filename="..."` + `X-Content-Type-Options: nosniff`. |
| `GET /api/media/[id]` | Menyajikan gambar produk (atau redirect/URL langsung ke custom domain CDN Cloudflare R2 `R2_PUBLIC_MEDIA_URL` di produksi). | Validasi UUID + `X-Content-Type-Options: nosniff` + `Cache-Control: public, max-age=31536000, immutable`. | Gambar (`webp`/`png`/`jpeg`) via R2 CDN / local fallback. |
| `GET /api/search?q=...&locale=...` | Pencarian global cepat (Produk, SKU, Dokumen, Artikel). | Rate limit `60 req / menit / IP`, sanitasi panjang `q` (2–80 karakter). | JSON daftar hasil terkelompok (maks. 5 item per grup). |
| `POST /api/admin/upload` | Upload multipart gambar/dokumen dari CMS (mendukung `XMLHttpRequest` upload byte progress `%`). | Wajib sesi `super_admin`/`editor` + CSRF Token + validasi *magic bytes* + batas ukuran. | JSON metadata `media_assets` atau `product_documents` (`201 Created`). |

### 10.2 Astro Actions (`POST /_actions/*`)
1. **`public.submitInquiry`:** Validasi skema Zod (panjang teks, format email kerja, *honeypot* ringan non-intrusif), proteksi CSRF *double-submit cookie* untuk pengunjung publik, rate limit `5 pengajuan / 15 menit / IP`, simpan ke `inquiries`, picu pengiriman email asinkron, kembalikan `reference_no`.
2. **`auth.login` & `auth.logout`:** Rate limit ketat `5 percobaan gagal / 15 menit / IP+email`, verifikasi Argon2id *constant-time*, rotasi Session ID baru saat login berhasil, penghancuran sesi DB penuh saat logout.
3. **`admin.*` Actions (`upsertCategory`, `upsertProduct`, `saveProductSpecs`, `deleteEntityWithImpactCheck`, `upsertSolution`, `upsertArticle`, `upsertPage`, `updateInquiryStatus`, `manageUser`, `updateSiteSettings`):** Semuanya melewati verifikasi sesi aktif, pemeriksaan RBAC role, validasi CSRF token sesi, validasi Zod, transaksi database atomik, dan pencatatan `audit_logs`.
   * Khusus `previewDeleteImpact` & `deleteEntity`: memiliki pemisahan eksplisit antara *query impact preview* (menghitung relasi terdampak untuk ditampilkan di modal konfirmasi) dan eksekusi *delete* aktual setelah dikonfirmasi admin.

---

## 11. Kebutuhan Non-Fungsional & Arsitektur Keamanan (NFR)

1. **Pencegahan XSS & Integritas DOM:**
   * Mengandalkan *auto-escaping* template Astro dan atribut HTML selalu dikutip.
   * Semua field Markdown (`description_markdown`, `challenge_markdown`, `body_markdown`) dirender ke HTML di server lalu disanitasi menggunakan **DOMPurify** (*strict allow-list*, menolak `<script>`, `<iframe>`, `on*` event attributes, dan URL `javascript:`).
   * Script sisi klien dilarang memakai `innerHTML`, `outerHTML`, `insertAdjacentHTML`, atau `document.write` (wajib memakai API DOM aman seperti `createElement`, `textContent`, `replaceChildren`).
2. **Manajemen Sesi, Password & Rahasia Aplikasi:**
   * Hashing password memakai **Argon2id** dengan kebijakan minimal 12 karakter direkomendasikan (batas sistem 8–128 karakter, semua karakter diizinkan).
   * Cookie sesi menggunakan nama `__Host-session` di produksi HTTPS (`__Secure-` / *localhost-only fallback* di `127.0.0.1` saat pengujian lokal), `HttpOnly`, `Secure`, `SameSite=Lax`, tanpa atribut `Domain`, *idle timeout* 2 jam, *absolute expiry* 12 jam, dan invalidasi penuh saat logout atau akun dinonaktifkan. Dilarang menyimpan token sesi di `localStorage`/`sessionStorage`.
   * Seluruh *secret* dibaca dari variabel lingkungan; aplikasi menolak jalan di *production* jika `SESSION_SECRET` atau `DATABASE_URL` kosong (tanpa *hardcoded fallback*).
   * *Item perluasan keamanan korporat yang didokumentasikan sebagai `TODO(security)` pada kode v1.0:* dukungan OAuth/OIDC SSO internal, MFA (TOTP) untuk `super_admin`, integrasi deteksi *leaked password* (HIBP), serta integrasi pemindai antivirus/CDR pada dokumen PDF yang diunggah.
3. **Keamanan File System, Optimasi Gambar (`sharp`) & Upload (Cloudflare R2 + BFF Validation):**
   * Seluruh *upload* dari `/admin` tetap melewati BFF server Astro terlebih dahulu (kredensial R2 **tidak pernah** dikirim ke browser): server memeriksa *magic bytes* biner (`%PDF-` untuk PDF, PNG, JPEG, WebP, dan ZIP tervalidasi bebas *Zip-Slip* untuk CAD/software), menolak `.svg`, `.html`, `.exe`, `.sh`, `.php`, `.js`, dan membatasi ukuran file.
   * **Pipeline Optimasi Gambar Ramah VPS (`sharp` / `libvips`):** Khusus gambar produk yang diunggah di `/admin` (*Write Path*), server mengonversinya menjadi **WebP** (`max-width: 1920px`, `quality: 82`), menghapus metadata EXIF sensitif, serta mengekstrak `width` & `height` untuk mencegah *layout shift* (CLS). Agar VPS kecil (1–2 GB RAM) bebas *memory/CPU spike*, `sharp` dikonfigurasi ketat dengan **`sharp.concurrency(1)`**, **`sharp.cache(false)`**, dan **`limitInputPixels: 64000000`** (`8000x8000 px`). Pada *Read Path* publik, gambar disajikan 100% langsung dari CDN Cloudflare R2 (*0% beban CPU/RAM VPS*).
   * Objek disimpan di **Cloudflare R2** menggunakan key berbasis **UUID v4** (`media/<uuid>.webp` dan `documents/<uuid>.<ext>` — tanpa menggunakan nama file mentah dari input user). Untuk mode *development* lokal tanpa koneksi internet/R2, adapter `STORAGE_DRIVER=local` menyimpan di `./storage/` di luar *web root* dengan verifikasi `resolvedPath.startsWith(storageDir + path.sep)`.
   * Dokumen teknis diunduh melalui `/api/downloads/[id]` sehingga penghitung `download_count` akurat dan header keamanan (`Content-Disposition: attachment` dengan nama file bersih + `X-Content-Type-Options: nosniff`) selalu terjamin. Domain CDN R2 publik (`R2_PUBLIC_MEDIA_URL`) didaftarkan secara eksplisit pada direktif `img-src` di `Content-Security-Policy` (tanpa wildcard bebas).
4. **Keamanan Database, Privasi PII & Header HTTP:**
   * 100% *parameterized queries* via Drizzle ORM; pesan error ke klien bersifat generik tanpa membocorkan struktur SQL/stack trace.
   * Koneksi database memakai user khusus aplikasi berhak minimum (`SELECT, INSERT, UPDATE, DELETE` pada skema aplikasi, bukan `postgres` superuser) dan mendukung TLS di produksi. Saat *development/testing*, server web dan database wajib *listen* hanya pada `127.0.0.1`.
   * *Masking* PII diterapkan pada tabel daftar `/admin/inquiries` dan `/admin/users` (contoh: `a***@client-oem.com`, `+62 ***-****-8910`) dan tidak pernah mencetak objek user/sesi ke `console.log`.
   * Middleware menetapkan: allow-list HTTP Method (`GET`, `POST`, `HEAD`), `Content-Security-Policy` ketat berbasis per-request *nonce* (`default-src 'self'; script-src 'self' 'nonce-...'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, CORS ketat tanpa wildcard `*`, dan `Cache-Control: no-store` pada `/admin/*`.
5. **Aksesibilitas (WCAG 2.1 AA) & Penanganan Error:**
   * Kontras teks utama memenuhi rasio > 15:1 pada Light maupun Dark Mode; seluruh menu *dropdown*, modal pencarian, dan dialog konfirmasi mendukung navigasi keyboard (`Tab`, `Escape`, `aria-expanded`, *focus trap*).
   * Halaman error kustom dua bahasa (`404 Not Found`, `403 Forbidden`, `429 Too Many Requests`, `500 Server Error`) yang tetap rapi sesuai tema brand.

---

## 12. Infrastruktur, Variabel Lingkungan, Deployment (VPS Nginx + Cloudflare R2) & Backup

### 12.1 Variabel Lingkungan Wajib (`.env`)
```ini
NODE_ENV=production
HOST=127.0.0.1
PORT=4321
PUBLIC_SITE_URL=https://dmoengineering.com

# PostgreSQL Native di VPS (Least-privilege app user; di jaringan terpisah wajib sslmode=verify-full)
DATABASE_URL=postgresql://dmo_app:CHANGE_ME@127.0.0.1:5432/dmoengineering

# Security Secrets (Minimal 32 bytes hex/base64 dari CSPRNG; wajib ada di production)
SESSION_SECRET=
CSRF_PUBLIC_SECRET=

# Storage Driver ('r2' di production, 'local' untuk dev offline)
STORAGE_DRIVER=r2
PRIVATE_STORAGE_ROOT=/var/lib/dmoengineering/storage
MAX_IMAGE_UPLOAD_MB=5
MAX_DOCUMENT_UPLOAD_MB=25

# Cloudflare R2 Object Storage (S3-Compatible API — Server-only secrets)
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=dmoengineering-assets
R2_PUBLIC_MEDIA_URL=https://cdn.dmoengineering.com

# SMTP Notification (Untuk notifikasi email B2B Inquiry)
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
SMTP_FROM_ADDRESS=noreply@dmoengineering.com
INQUIRY_DEFAULT_RECIPIENT=sales@dmoengineering.com
```

### 12.2 Topologi Deployment VPS Nginx Biasa + Cloudflare R2
* **Nginx Reverse Proxy (`deploy/nginx/dmoengineering.conf`):**
  * Menangani TLS 1.2/1.3 (Certbot Let's Encrypt), HTTP/2, kompresi Gzip/Brotli, dan batas `client_max_body_size 30M;` untuk *upload* PDF *datasheet*.
  * Menyajikan file build statis Astro (`dist/client/_astro/*`, `fonts/*`) langsung dari Nginx dengan `Cache-Control: public, max-age=31536000, immutable` sehingga beban proses Node.js sangat ringan.
  * Meneruskan rute SSR dan API ke `http://127.0.0.1:4321` dengan header proxy terstandar.
* **Proses Aplikasi (`systemd` / PM2):**
  * Menjalankan `node /var/www/dmoengineering/dist/server/entry.mjs` menggunakan user Linux non-root yang hanya *listen* pada `127.0.0.1:4321` dengan fitur *auto-restart*.
* **Cloudflare R2 & Strategi Backup Ringan:**
  * Seluruh gambar katalog (`media/*`) dan dokumen teknis (`documents/*`) tersimpan langsung di **Cloudflare R2** (durabilitas tinggi, bebas *egress fee*, dan disk VPS tidak pernah penuh oleh file PDF/CAD).
  * Cron job harian (`deploy/scripts/backup-db-to-r2.sh`) menjalankan `pg_dump` terkompresi/terenkripsi lalu mengunggah *snapshot* database ke prefix privat `backups/db/` di Cloudflare R2 dengan aturan *lifecycle retention* 30 hari.

---

## 13. Batasan Ruang Lingkup (In-Scope vs Out-of-Scope)

* **In-Scope (Rilis v1.0):** Seluruh halaman publik multi-bahasa (`EN` default & `ID`), palet warna Scandinavian ala `pascal-audio.com` dengan aksen **Soft Green (`#A3D9B1`)** + dukungan Light/Dark Mode, struktur katalog & kemitraan ala `pascal-audio.com`, matriks seri, tabel spesifikasi berkelompok, pusat unduhan dokumen privat, *Global Search*, halaman kebijakan B2B (Warranty/RMA/ISO/Privacy), form *B2B Inquiry* + email SMTP, serta Custom Admin CMS lengkap dengan RBAC & *Audit Logs*.
* **Out-of-Scope (Rilis v1.0):** Keranjang belanja e-commerce B2C & *payment gateway*, portal login khusus pelanggan/distributor eksternal, *live chat* pihak ketiga, dan sinkronisasi dua arah otomatis ke ERP/CRM eksternal.

---

## 14. Tahapan Pengerjaan (Milestones) & Checklist Verifikasi QA

### 14.1 Milestone Implementasi
1. **M1 — Foundation, Security Core & Database:** Inisialisasi Astro SSR + Tailwind CSS (palet `pascal-audio` + Soft Green `#A3D9B1` & font `Lato`), middleware keamanan (CSP nonce, headers, rate-limit, CSRF), skema 23 tabel Drizzle PostgreSQL, migrasi, & *seeder* data realistis (`EN` & `ID`).
2. **M2 — Auth, RBAC & Core Catalog CMS:** Login/Logout Argon2id + sesi aman, Dashboard `/admin`, CRUD Kategori Bertingkat, CRUD Produk + *Dynamic Spec Builder*, Pustaka Media, & Upload Dokumen PDF privat dengan *progress bar `%`* deterministik + *impact confirmation modal*.
3. **M3 — Extended CMS & B2B Inquiry Engine:** CRUD *Solutions*, *Knowledge & Insights* (Markdown + DOMPurify), Halaman Kebijakan (*Warranty/RMA/Privacy*), *Site Settings*, Manajemen User & *Audit Logs*, serta *Inquiry Inbox* (dengan PII masking) + modul email SMTP.
4. **M4 — Public B2B Showcase Frontend:** Mega-Menu, *Global Search*, *Theme & Language Switcher*, Homepage, Katalog + *Side-by-Side Comparison Matrix*, Halaman Detail Produk + Unduhan Datasheet, Halaman *Solutions/OEM*, *Insights*, *About*, *Policies*, & Form *Request a Quote*.
5. **M5 — QA, Security Scan & Go-Live Readiness:** Pengujian menyeluruh, pemindaian keamanan otomatis, audit keamanan desain, dan dokumentasi operasional.

### 14.2 Checklist Verifikasi Kelulusan (Definition of Done)
* [ ] **Lokalisasi & SEO:** Semua halaman publik berfungsi di `/` (`EN`) dan `/id/...` (`ID`) dengan `hreflang`, sitemap XML, dan Schema.org JSON-LD valid.
* [ ] **UX & Aksesibilitas:** Light/Dark mode berjalan mulus tanpa *flash*, tidak ada kombinasi spinner + progress bar, dan semua aksi hapus/unpublish di CMS menampilkan modal konfirmasi dampak (tanpa `alert`/`confirm`).
* [ ] **Fungsional End-to-End:** Admin dapat membuat produk + spesifikasi + upload PDF datasheet, pengunjung dapat memfilter/membandingkan/mengunduh PDF (`Content-Disposition: attachment`, `nosniff`), dan mengirimkan form *Request a Quote* hingga masuk ke `/admin/inquiries`.
* [ ] **Automated Quality Gates (`astro check` & `Vitest`):** Seluruh *typecheck* TypeScript ketat lulus tanpa error, dan *test suite* otomatis (`Vitest`) memverifikasi hashing/sesi auth, RBAC, CSRF, validasi *magic bytes* + batas `sharp`, PII masking, fallback lokalisasi `EN`/`ID`, serta `slug_redirects`.
* [ ] **Keamanan (Automated Scan & Audit):** Seluruh file lulus pemindaian *Security Scanner* tanpa kerentanan XSS/SQLi/Path Traversal/CSRF, server pengujian hanya *bind* ke `127.0.0.1`, dan laporan *Security Audit* terdokumentasi lengkap.
