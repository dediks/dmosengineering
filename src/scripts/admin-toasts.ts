/**
 * Floating UI Toast Manager for DMOS Admin Console.
 *
 * UX & Security Invariants:
 * - Zero `innerHTML`, `outerHTML`, `insertAdjacentHTML`, or `document.write`.
 * - Zero `alert()`, `confirm()`, or `prompt()`.
 * - Strict relative-URL allow-list (`isSafeInternalHref`) on action links.
 * - Max 3 visible toasts; auto-dismisses `success`/`info` in 4.5s (pauses on hover/focus);
 *   `error`/`warning` stay open until dismissed unless explicitly overridden.
 */

export type AdminToastTone = 'success' | 'info' | 'warning' | 'error';

export interface AdminToastOptions {
  readonly tone: AdminToastTone;
  readonly title?: string;
  readonly message: string;
  readonly href?: string | null;
  readonly actionLabel?: string;
  readonly sticky?: boolean;
  readonly durationMs?: number;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const MAX_VISIBLE_TOASTS = 3;
const DEFAULT_DURATION_MS = 4500;
const TRANSIENT_REDIRECT_PARAMS = ['status', 'deleted'] as const;

export function isSafeInternalHref(href: string | null | undefined): href is string {
  if (!href || typeof href !== 'string') return false;
  const trimmed = href.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return false;
  if (/[\x00-\x1f\x7f\\]/.test(trimmed)) return false;
  return true;
}

function createToneIcon(tone: AdminToastTone): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.9');
  svg.setAttribute('class', 'mt-0.5 h-4 w-4 shrink-0');

  if (tone === 'success') {
    const circle = document.createElementNS(SVG_NS, 'circle');
    circle.setAttribute('cx', '10');
    circle.setAttribute('cy', '10');
    circle.setAttribute('r', '8');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', 'm6.75 10.25 2.25 2.25 4.5-4.75');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.append(circle, path);
  } else if (tone === 'error' || tone === 'warning') {
    const tri = document.createElementNS(SVG_NS, 'path');
    tri.setAttribute('d', 'M10 3.25 17.5 16.5H2.5L10 3.25Z');
    tri.setAttribute('stroke-linejoin', 'round');
    const excl = document.createElementNS(SVG_NS, 'path');
    excl.setAttribute('d', 'M10 8v3.75M10 14.25h.01');
    excl.setAttribute('stroke-linecap', 'round');
    svg.append(tri, excl);
  } else {
    const circle = document.createElementNS(SVG_NS, 'circle');
    circle.setAttribute('cx', '10');
    circle.setAttribute('cy', '10');
    circle.setAttribute('r', '8');
    const info = document.createElementNS(SVG_NS, 'path');
    info.setAttribute('d', 'M10 9v4.5M10 6.5h.01');
    info.setAttribute('stroke-linecap', 'round');
    svg.append(circle, info);
  }

  return svg;
}

function createCloseIcon(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('class', 'h-3.5 w-3.5');

  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M4 4l8 8M12 4l-8 8');
  path.setAttribute('stroke-linecap', 'round');
  svg.appendChild(path);
  return svg;
}

function toneIconClass(tone: AdminToastTone): string {
  switch (tone) {
    case 'success':
      return 'text-[var(--status-success-fg)]';
    case 'warning':
      return 'text-[var(--status-warning-fg)]';
    case 'error':
      return 'text-[var(--destructive)]';
    default:
      return 'text-[var(--brand-accent-text)]';
  }
}

function toneBorderClass(tone: AdminToastTone): string {
  switch (tone) {
    case 'success':
      return 'border-[var(--status-success-border)]';
    case 'warning':
      return 'border-[var(--status-warning-border)]';
    case 'error':
      return 'border-[var(--destructive-border)]';
    default:
      return 'border-[var(--border)]';
  }
}

export function pushAdminToast(options: AdminToastOptions): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const host = document.querySelector<HTMLElement>('[data-admin-toast-host="true"]');
  if (!host) return null;

  // Enforce max 3 visible toasts by evicting the oldest item cleanly.
  while (host.children.length >= MAX_VISIBLE_TOASTS) {
    const oldest = host.firstElementChild;
    if (oldest) oldest.remove();
    else break;
  }

  const sticky = options.sticky ?? (options.tone === 'error' || options.tone === 'warning');
  const durationMs = Math.max(1500, options.durationMs ?? DEFAULT_DURATION_MS);

  const card = document.createElement('div');
  card.setAttribute('role', options.tone === 'error' || options.tone === 'warning' ? 'alert' : 'status');
  card.dataset.adminToast = 'true';
  card.dataset.toastTone = options.tone;
  card.className = [
    'dmo-toast pointer-events-auto flex w-full max-w-[380px] items-start gap-3 rounded-xl border bg-[var(--card)] px-3.5 py-3 text-sm text-[var(--foreground)] shadow-[var(--shadow-panel)]',
    toneBorderClass(options.tone),
  ].join(' ');

  const iconWrap = document.createElement('span');
  iconWrap.className = `shrink-0 ${toneIconClass(options.tone)}`;
  iconWrap.appendChild(createToneIcon(options.tone));

  const body = document.createElement('div');
  body.className = 'min-w-0 flex-1 space-y-0.5';

  if (options.title) {
    const titleEl = document.createElement('p');
    titleEl.className = 'text-[13px] font-semibold leading-snug text-[var(--foreground)]';
    titleEl.textContent = options.title;
    body.appendChild(titleEl);
  }

  const msgEl = document.createElement('p');
  msgEl.className = options.title
    ? 'text-xs leading-relaxed text-[var(--foreground-muted)]'
    : 'text-[13px] font-medium leading-snug text-[var(--foreground)]';
  msgEl.textContent = options.message;
  body.appendChild(msgEl);

  if (isSafeInternalHref(options.href)) {
    const actionLink = document.createElement('a');
    actionLink.href = options.href;
    actionLink.className =
      'mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand-accent-text)] transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-accent)]';
    actionLink.textContent = options.actionLabel ?? 'View';
    body.appendChild(actionLink);
  }

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Dismiss notification');
  closeBtn.dataset.toastClose = 'true';
  closeBtn.className =
    'inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--foreground-muted)] transition-colors hover:bg-[var(--brand-paper)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-accent)]';
  closeBtn.appendChild(createCloseIcon());

  card.append(iconWrap, body, closeBtn);
  host.appendChild(card);

  let timerId: number | null = null;
  let remainingMs = durationMs;
  let startedAt = 0;

  const dismiss = (): void => {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
    card.remove();
  };

  const startTimer = (): void => {
    if (sticky || remainingMs <= 0) return;
    startedAt = Date.now();
    timerId = window.setTimeout(dismiss, remainingMs);
  };

  const pauseTimer = (): void => {
    if (timerId === null) return;
    window.clearTimeout(timerId);
    timerId = null;
    remainingMs = Math.max(400, remainingMs - (Date.now() - startedAt));
  };

  closeBtn.addEventListener('click', dismiss);

  if (!sticky) {
    card.addEventListener('mouseenter', pauseTimer);
    card.addEventListener('mouseleave', startTimer);
    card.addEventListener('focusin', pauseTimer);
    card.addEventListener('focusout', startTimer);
    startTimer();
  }

  return card;
}

function cleanTransientRedirectParams(): void {
  if (typeof window === 'undefined' || !window.history?.replaceState) return;
  const url = new URL(window.location.href);
  let changed = false;
  for (const param of TRANSIENT_REDIRECT_PARAMS) {
    if (url.searchParams.has(param)) {
      url.searchParams.delete(param);
      changed = true;
    }
  }
  if (!changed) return;
  const nextQuery = url.searchParams.toString();
  const nextUrl = nextQuery ? `${url.pathname}?${nextQuery}${url.hash}` : `${url.pathname}${url.hash}`;
  window.history.replaceState(null, '', nextUrl);
}

/**
 * Progressively promotes transient dismissible `FlashBanner` messages (without field-error lists)
 * into floating toasts while keeping validation error lists and persistent warnings inline.
 */
export function initFlashToasts(): void {
  if (typeof document === 'undefined') return;
  const host = document.querySelector<HTMLElement>('[data-admin-toast-host="true"]');
  if (!host) return;

  const promotable = document.querySelectorAll<HTMLElement>(
    '[data-flash-banner="true"][data-promote-toast="true"]',
  );
  if (promotable.length === 0) return;

  promotable.forEach((banner) => {
    if (banner.dataset.toastPromoted === 'true') return;
    banner.dataset.toastPromoted = 'true';

    const rawTone = banner.dataset.flashTone;
    const tone: AdminToastTone =
      rawTone === 'success' || rawTone === 'error' || rawTone === 'warning' || rawTone === 'info'
        ? rawTone
        : 'info';
    const message = (banner.dataset.flashMessage ?? banner.textContent ?? '').trim();
    if (!message) return;

    pushAdminToast({
      tone,
      message,
      sticky: tone === 'error' || tone === 'warning',
    });
    banner.hidden = true;
  });

  cleanTransientRedirectParams();
}
