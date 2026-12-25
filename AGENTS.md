# AGENTS.md — AI Engineering Guidelines & Project Memory

This file is the persistent architectural, UX, security, and workflow contract for AI coding agents working on **DMOS Engineering**. Read and follow these rules in every session.

## 1. Source of Truth Documents
- **Product & System Architecture Specification:** `docs/PRD.md` (v1.4)
- **Active Execution Backlog (Vertical Slices):** `docs/TASKS.md`

## 2. Stack & Environment Rules
- **Framework:** Full-Stack Astro (Hybrid SSR via `@astrojs/node` standalone) + Tailwind CSS + TypeScript (`strict`).
- **Database:** PostgreSQL + Drizzle ORM (`src/db/schema/` — 24 tables, 100% parameterized queries).
- **Object Storage:** Cloudflare R2 (`STORAGE_DRIVER=r2` in production) with seamless offline local fallback (`STORAGE_DRIVER=local` outside `public/` in `./storage/`).
- **Local Binding Invariant:** During local development and automated testing, web and database servers **MUST** bind exclusively to `127.0.0.1` (`localhost`), **NEVER** `0.0.0.0`.
- **Localization (`i18n`):** English (`en`) is the default unprefixed locale (`/products/...`); Indonesian (`id`) uses `/id/...`. Every public page must emit `hreflang="en"`, `hreflang="id"`, and `hreflang="x-default"` with graceful fallback to `en` when an `id` translation field is empty.

## 3. Clean Layering Boundaries (BFF Pattern)
- `src/pages/**` & `src/actions/**`: Routing, Astro template rendering, and Zod input validation only. Never place raw database queries, S3/R2 credentials, or complex business rules directly inside `.astro` components.
- `src/lib/**`: Domain services, Argon2id auth & session management, RBAC guards, CSRF & rate-limiting, `sharp` image optimization, R2/local storage adapter, server-side Markdown + `DOMPurify` sanitizer, and SMTP email notifications.
- `src/db/**`: Drizzle table schemas, migrations (`drizzle/`), and seed scripts.

## 4. Brand Themes & Mandatory UX Rules
- **Unified Monochrome + Action Blue Brand Palette:**
  - **Public Showcase (`PublicLayout.astro`, `data-public-theme="monochrome-blue"`):** 95% neutral monochrome surfaces (`#FFFFFF`, `#ECECEF`, `#E0E0E5`, `#1D1D1F`, `#121213`) + 5% surgical Apple Action Blue (`#0071E3` primary, `#0066CC` hover/link, `#2997FF` on dark).
  - **Admin Console (`AdminLayout.astro`, `data-admin-theme="console"`, `:root` / `.dark`):** Aligned Clean Monochrome + Action Blue (`#0071E3` primary / `#FFFFFF` text `4.70:1` WCAG AA, `#0066CC` hover `5.56:1`, `#EEF5FF` / `#13233A` soft active tint, `#F5F5F7` light canvas / `#0B0B0D` dark canvas, `#FFFFFF` / `#141418` cards) paired with semantic Emerald/Amber/Red status indicators, full Light / Dark Mode support, collapsible desktop icon-rail sidebar, and zero theme/layout flash.
- **Public Mobile & Card Design Invariants:**
  - **Prevent mobile scroll fatigue:** For multi-item showcase sections on mobile (`< 640px`), prefer compact horizontal snap-scroll peek rails (`snap-x snap-mandatory`, `auto-cols-[78%–82%]`) over long 1-column stacks of tall cards.
  - **Flat, shadow-free product cards:** Keep public showcase cards flat (`box-shadow: none`) with crisp borders and surface contrast—do not add drop-shadow elevation effects unless explicitly requested.
  - **Unobstructed product photography:** Do not overlay floating index numbers, pill badges, or darkening scrims on top of product card images; keep metadata and actions cleanly in the card body below the image.
  - **Full-bleed mobile hero & scoped typography:** Keep homepage hero photography full-bleed on mobile with a tall bottom gradient scrim, lighter eyebrow typography without decorative mobile dots, and icon-only mobile navbar toggle (no `"Menu"` text label). Scope mobile-only typography/radius tweaks via `@media (max-width: 639px)` (`--radius-lg: 0.875rem` on mobile vs `1.75rem` on desktop) without altering desktop `@utility` rules.
  - **Single clear CTA & Tailwind v4 `Button.astro` rule:** Never render duplicate section CTAs across mobile/desktop. Because `Button.astro` includes `inline-flex` in its base classes (which overrides `hidden` in Tailwind CSS v4), never rely on `class="hidden sm:inline-flex"` directly on `<Button>`—either use one responsive CTA placement or wrap `<Button>` in a visibility container.
  - **Public test invariants (`tests/m4-public-showcase.test.ts`):** Maintain the 12px minimum font floor (never `text-[10px]`/`text-[10.5px]`/`text-[11px]`), never use `rounded-xl`/`rounded-2xl`/`rounded-3xl` or `shape="pill"` in public components, and calibrate focal framing only for curated widescreen assets while keeping custom `/api/media/*` uploads centered.
- **Contextual Loading Indicators (NEVER Combine Spinner + Progress Bar):**
  - Never attach or embed a rotating spinner onto or alongside a progress bar track.
  - Use a **deterministic `%` progress bar** alone when byte/item progress is known (e.g., `/api/admin/upload` XHR uploads).
  - Use a **linear horizontal activity bar/scanner** for indeterminate panel/page operations, or compact numeric/text status in tight buttons.
- **Deliberate User-Controlled Actions:**
  - Never trigger destructive deletes, unpublishing, file uploads, or external emails implicitly from an ambiguous row or navigation click.
  - Always require explicit selection and a custom **Impact Confirmation Modal** showing affected relations before mutating persistent or external state.
  - **NEVER** use browser `alert()`, `confirm()`, or `prompt()`.

## 5. Mandatory Security Rules
- **XSS & Safe DOM:** Rely on Astro auto-escaping and always quote HTML attributes. Sanitize all server-rendered Markdown HTML with `DOMPurify`. Never use `innerHTML`, `outerHTML`, `insertAdjacentHTML`, or `document.write` in client scripts (use `createElement`, `textContent`, `replaceChildren`).
- **Auth, Sessions & RBAC:** Hash passwords with **Argon2id** (8–128 chars, 12+ recommended). Use hardened cookies (`__Host-session` on HTTPS prod, `HttpOnly`, `Secure`, `SameSite=Lax`, idle + absolute expiry, full DB session invalidation on logout/deactivation). Never store tokens in `localStorage` or `sessionStorage`. Enforce RBAC (`super_admin`, `editor`, `sales`) server-side on every `/admin` route and action.
- **CSRF, Headers & Rate Limiting:** Require CSRF token + `Origin` verification on every `POST` request. Restrict HTTP methods to `GET`, `POST`, `HEAD`. Apply strict per-request nonce `Content-Security-Policy` (`object-src 'none'`, `frame-ancestors 'none'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`, and `Cache-Control: no-store` on `/admin/*`. Rate-limit login, inquiry submission, search, and document downloads.
- **Uploads, `sharp` Safeguards & R2 Delivery:**
  - Validate file extension AND binary **magic bytes** against a strict allow-list (`PDF`, `PNG`, `JPEG`, `WebP`, and Zip-Slip-checked `ZIP` for CAD/software). Reject `.svg` and executable/script formats. Enforce size caps (5 MB images, 25 MB documents).
  - Optimize uploaded images via `sharp` -> WebP (`max-width: 1920`, `quality: 82`, strip EXIF, record `width` & `height`) with mandatory VPS safeguards: `sharp.concurrency(1)`, `sharp.cache(false)`, and `limitInputPixels: 64_000_000`.
  - Store all files under random **UUID v4** keys (`media/<uuid>.webp`, `documents/<uuid>.<ext>`). Stream technical document downloads via `/api/downloads/[id]` with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff` while incrementing `download_count`.
- **Secrets & PII:** Never hardcode secrets or static fallback strings in code. Mask PII (email/phone) in `/admin` overview list tables and never log credentials, tokens, or raw PII objects to `console.log`.
- **Dependency Validation:** Validate any newly added npm package for security before importing it.

## 6. Execution Loop (Definition of Done per Slice)
1. Work on **one vertical slice** from `docs/TASKS.md` at a time.
2. Write/update automated tests (`Vitest`) covering core logic and security constraints of that slice.
3. Run `npm run check` (`astro check`) and `npm test` (`vitest run`), plus security scanning on newly created files, fixing all issues before reporting completion.
4. Update checkbox status in `docs/TASKS.md`.
5. When running or proposing any Git operation (`branch`, `add`, `commit`, `merge`, `tag`, `push`), **always explain the step sequence and *why* each Git step is needed**.
