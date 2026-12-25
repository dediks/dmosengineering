# DMOS Engineering

B2B Engineering Product Catalog, OEM/ODM Partnership Showcase, and Back-Office CMS built with **Full-Stack Astro SSR**, **Tailwind CSS**, **PostgreSQL + Drizzle ORM**, and **Cloudflare R2** (with offline local storage fallback).

## Key Features

- **Bilingual Public Showcase (`EN` default & `ID`):** Unprefixed English routes (`/products`, `/solutions`, `/downloads`, `/insights`) and Indonesian routes (`/id/...`) with `hreflang`, automatic English fallback, multi-language XML sitemap, JSON-LD Schema.org, and automatic `301` slug redirects.
- **Technical Catalog & Comparison Matrix:** Multi-level categories, dynamic output-channel & application facets, Grid/Specs toggle, side-by-side series comparison matrices, grouped technical specifications, interactive 3D hardware viewer (`Three.js`), dedicated software showcase, and direct datasheet/CAD/manual downloads.
- **B2B Inquiry Engine:** Context-aware quote/OEM inquiry submission with unique reference codes (`DMO-YYYYMM-XXXX`), resilient database persistence independent of SMTP availability, and optional transactional email alerts.
- **Grouped Back-Office CMS (`/admin`):** Role-based (`super_admin`, `editor`, `sales`) full-height App-Shell organized into 6 functional domains:
  - **Overview:** `/admin` (KPI dashboard & recent audit activity)
  - **Catalog:** `/admin/catalog/products`, `/categories`, `/spec-groups`
  - **Assets:** `/admin/assets/media`, `/documents`
  - **Content:** `/admin/content/solutions`, `/insights`, `/pages`
  - **Sales:** `/admin/sales/inquiries` (masked PII overview, full detail view, workflow notes)
  - **System:** `/admin/system/users`, `/settings`, `/audit-logs`, `/ui-kit`

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| Framework | Astro 7 (Hybrid SSR via `@astrojs/node` standalone) + TypeScript (`strict`) |
| Styling | Tailwind CSS v4 + self-hosted fonts (`Manrope`, `JetBrains Mono`, `Michroma`) |
| Database | PostgreSQL 16 + Drizzle ORM (24 normalized tables, 100% parameterized queries) |
| Media & Files | Cloudflare R2 (`STORAGE_DRIVER=r2`) or local `./storage` (`STORAGE_DRIVER=local`) + `sharp` WebP pipeline |
| Testing | Vitest + `astro check` + in-memory PostgreSQL (`PGlite`) integration tests |

## Security Highlights

- **Auth & Sessions:** Argon2id password hashing, hardened cookies (`__Host-session` on HTTPS production, `HttpOnly`, `SameSite=Lax`), idle (2h) + absolute (12h) expiry, full DB revocation on logout or account deactivation.
- **Authorization & Middleware:** Deny-by-default RBAC for `/admin/*` and `/api/admin/*`, CSRF token + `Origin` verification on all `POST` requests, HTTP method allow-list (`GET`, `POST`, `HEAD`), per-request Nonce CSP, `X-Frame-Options: DENY`, `nosniff`, `Cache-Control: no-store` on admin surfaces, and sliding-window rate limiting.
- **Safe Content & Uploads:** Server-side Markdown rendered through `DOMPurify`, binary magic-bytes + Zip-Slip upload validation, UUID v4 storage keys outside `public/`, VPS-safe `sharp` limits (`concurrency(1)`, `cache(false)`, `limitInputPixels`), and PII masking in admin tables & audit logs.

## Local Development

### Prerequisites

- **Node.js** 24 LTS or newer (native `crypto.argon2` support)
- **Docker** (for local PostgreSQL via `docker-compose.yml`) or native PostgreSQL 16+ bound to `127.0.0.1:5432`

### Setup

1. Install dependencies:
   ```bash
   npm ci
   ```
2. Create your local environment file from `.env.example` and fill in secrets (`POSTGRES_PASSWORD`, `DATABASE_URL`, `SESSION_SECRET`, `CSRF_PUBLIC_SECRET`, and optional `SEED_*_PASSWORD`):
   ```bash
   cp .env.example .env
   ```
3. Start local PostgreSQL (bound strictly to `127.0.0.1:5432`):
   ```bash
   docker compose up -d
   ```
4. Apply database migrations and seed initial catalog/content/admin data:
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
5. Start the development server (`http://127.0.0.1:4321`):
   ```bash
   npm run dev
   ```

## Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Run Astro SSR dev server on `127.0.0.1:4321` |
| `npm run build` | Build production SSR bundle to `dist/` |
| `npm run start` | Run built Node standalone server on `127.0.0.1:4321` |
| `npm run check` | Run Astro & TypeScript strict diagnostics (`astro check`) |
| `npm test` | Run full Vitest unit, security, and PGlite integration test suite |
| `npm run db:generate` | Generate Drizzle SQL migrations from `src/db/schema/` |
| `npm run db:migrate` | Apply SQL migrations to PostgreSQL |
| `npm run db:seed` | Seed bilingual catalog, content, settings, and initial admin accounts |
| `npm run db:seed:verify` | Verify seeder end-to-end against an isolated in-memory PGlite instance |

## Documentation

- **Product & Architecture Specification:** [docs/PRD.md](docs/PRD.md)
- **Milestone Backlog:** [docs/TASKS.md](docs/TASKS.md)
- **Production Architecture & Deployment Documentation (ID):** [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
- **VPS Deployment Runbook (Nginx + systemd + R2 Backups):** [deploy/README.md](deploy/README.md)
- **Engineering & Security Contract:** [AGENTS.md](AGENTS.md)
