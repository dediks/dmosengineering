/**
 * Admin Notification Center Client Controller.
 *
 * Capabilities:
 * - Topbar bell popover (`Unread` / `All` tabs, `Mark all read`, click-to-mark-read + navigate).
 * - Smart 30-second background polling paused while the tab is hidden (`visibilitychange` catch-up).
 * - Updates bell badge, sidebar `Inquiries` badge, and browser tab title `(N) …` (visual-only, zero sound).
 * - Pops subtle floating toasts with quick links when polling detects newly arrived high-priority alerts.
 *
 * Security Invariants:
 * - Zero `innerHTML`, `outerHTML`, `insertAdjacentHTML`, or `document.write`.
 * - CSRF token travels in `X-CSRF-Token` header; nothing stored in `localStorage`/`sessionStorage`.
 * - Action URLs strictly validated via `isSafeInternalHref`.
 */

import { isSafeInternalHref, pushAdminToast, type AdminToastTone } from './admin-toasts';

interface NotificationItemDto {
  readonly id: string;
  readonly eventKey: string;
  readonly category: 'inquiry' | 'system' | 'security';
  readonly severity: 'info' | 'success' | 'warning' | 'critical';
  readonly isHighPriority: boolean;
  readonly title: string;
  readonly body: string;
  readonly actionUrl: string | null;
  readonly readAt: string | null;
  readonly isRead: boolean;
  readonly createdAt: string;
}

interface NotificationSummaryDto {
  readonly unreadCount: number;
  readonly items: readonly NotificationItemDto[];
  readonly badges: {
    readonly inquiriesNew: number;
    readonly maintenanceEnabled: boolean;
  };
  readonly serverTime: string;
}

const POLL_INTERVAL_MS = 30_000;
const MIN_VISIBILITY_GAP_MS = 10_000;

function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 45) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  try {
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(ts));
  } catch {
    return iso.slice(0, 10);
  }
}

function severityDotClass(severity: NotificationItemDto['severity'], isRead: boolean): string {
  if (isRead) return 'bg-[var(--border)]';
  switch (severity) {
    case 'critical':
      return 'bg-[var(--destructive)]';
    case 'warning':
      return 'bg-[var(--status-warning-dot)]';
    case 'success':
      return 'bg-[var(--status-success-dot)]';
    default:
      return 'bg-[var(--brand-accent)]';
  }
}

function severityToToastTone(severity: NotificationItemDto['severity']): AdminToastTone {
  switch (severity) {
    case 'critical':
      return 'error';
    case 'warning':
      return 'warning';
    case 'success':
      return 'success';
    default:
      return 'info';
  }
}

function updateSidebarInquiryBadge(nextCount: number): void {
  const navLink = document.querySelector<HTMLAnchorElement>('[data-nav-item="inquiries"]');
  if (!navLink) return;

  let badge = navLink.querySelector<HTMLSpanElement>('[data-sidebar-badge="inquiriesNew"]');
  if (nextCount <= 0) {
    badge?.remove();
    return;
  }

  if (!badge) {
    badge = document.createElement('span');
    badge.dataset.sidebarBadge = 'inquiriesNew';
    badge.className =
      'tabular-specs inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[var(--brand-accent)] px-1.5 text-[11px] font-bold text-white';
    navLink.appendChild(badge);
  }

  badge.setAttribute('aria-label', `${nextCount} new inquiries`);
  badge.textContent = nextCount > 99 ? '99+' : String(nextCount);
}

export function initAdminNotifications(): void {
  if (typeof document === 'undefined') return;
  const root = document.querySelector<HTMLElement>('[data-admin-notifications="true"]');
  if (!root || root.dataset.boundNotifications === 'true') return;
  root.dataset.boundNotifications = 'true';

  const trigger = root.querySelector<HTMLButtonElement>('[data-notif-trigger="true"]');
  const badge = root.querySelector<HTMLElement>('[data-notif-badge="true"]');
  const popover = root.querySelector<HTMLElement>('[data-notif-popover="true"]');
  const headerCount = root.querySelector<HTMLElement>('[data-notif-header-count="true"]');
  const markAllBtn = root.querySelector<HTMLButtonElement>('[data-notif-mark-all="true"]');
  const loadingBar = root.querySelector<HTMLElement>('[data-notif-loading="true"]');
  const listEl = root.querySelector<HTMLUListElement>('[data-notif-list="true"]');
  const emptyEl = root.querySelector<HTMLElement>('[data-notif-empty="true"]');
  const errorEl = root.querySelector<HTMLElement>('[data-notif-error="true"]');
  const csrfInput = root.querySelector<HTMLInputElement>('[data-notif-csrf="true"]');
  const tabButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-notif-tab]'));

  if (!trigger || !popover || !listEl) return;

  const summaryEndpoint = root.dataset.summaryEndpoint ?? '/api/admin/notifications/summary';
  const readEndpoint = root.dataset.readEndpoint ?? '/api/admin/notifications/read';
  const baseTitle = document.title.replace(/^\(\d+\+?\)\s+/, '');

  let currentTab: 'unread' | 'all' = 'unread';
  let isOpen = false;
  let pollingStopped = false;
  let lastPollAtMs = Date.now();
  let lastSeenTimeMs = Date.parse(root.dataset.serverTime ?? '') || Date.now();
  const toastedIds = new Set<string>();
  let pollTimerId: number | null = null;

  const getCsrfToken = (): string => csrfInput?.value ?? '';

  const syncUnreadDisplay = (count: number): void => {
    const safe = Math.max(0, Math.floor(count));
    root.dataset.unreadCount = String(safe);
    const shortLabel = safe > 99 ? '99+' : String(safe);

    if (badge) {
      badge.hidden = safe === 0;
      badge.textContent = shortLabel;
    }
    if (headerCount) {
      headerCount.hidden = safe === 0;
      headerCount.textContent = `${safe} unread`;
    }
    if (markAllBtn) {
      markAllBtn.hidden = safe === 0;
    }

    trigger.setAttribute(
      'aria-label',
      safe > 0 ? `Notifications (${safe} unread)` : 'Notifications',
    );
    document.title = safe > 0 ? `(${shortLabel}) ${baseTitle}` : baseTitle;
  };

  // Sync initial SSR unread count into browser tab title on first load.
  syncUnreadDisplay(Number.parseInt(root.dataset.unreadCount ?? '0', 10) || 0);

  const postReadState = async (
    payload: { readonly all: true } | { readonly id: string; readonly read: boolean },
    options?: { readonly keepalive?: boolean },
  ): Promise<{ readonly ok: boolean; readonly unreadCount?: number }> => {
    try {
      const res = await fetch(readEndpoint, {
        method: 'POST',
        credentials: 'same-origin',
        keepalive: Boolean(options?.keepalive),
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-CSRF-Token': getCsrfToken(),
        },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        pollingStopped = true;
        return { ok: false };
      }
      if (!res.ok) return { ok: false };
      const data = (await res.json()) as { ok?: boolean; unreadCount?: number };
      return { ok: Boolean(data.ok), unreadCount: data.unreadCount };
    } catch {
      return { ok: false };
    }
  };

  const renderItems = (items: readonly NotificationItemDto[]): void => {
    if (errorEl) errorEl.hidden = true;

    if (items.length === 0) {
      listEl.replaceChildren();
      if (emptyEl) {
        emptyEl.textContent =
          currentTab === 'unread'
            ? 'You are all caught up — no unread notifications.'
            : 'No notifications yet.';
        emptyEl.hidden = false;
      }
      return;
    }

    if (emptyEl) emptyEl.hidden = true;

    const nodes = items.map((item) => {
      const li = document.createElement('li');
      li.className = [
        'group flex items-start gap-2.5 px-4 py-3 transition-colors',
        item.isRead
          ? 'bg-[var(--card)] hover:bg-[var(--brand-paper)]/60'
          : 'bg-[var(--brand-accent-soft)]/35 hover:bg-[var(--brand-accent-soft)]/55',
      ].join(' ');

      const dot = document.createElement('span');
      dot.setAttribute('aria-hidden', 'true');
      dot.className = `mt-1.5 h-2 w-2 shrink-0 rounded-full ${severityDotClass(item.severity, item.isRead)}`;

      const mainWrap = document.createElement('div');
      mainWrap.className = 'min-w-0 flex-1';

      const safeHref = isSafeInternalHref(item.actionUrl) ? item.actionUrl : null;
      const headlineHost = safeHref ? document.createElement('a') : document.createElement('div');
      if (headlineHost instanceof HTMLAnchorElement && safeHref) {
        headlineHost.href = safeHref;
        headlineHost.className = 'block rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-accent)]';
        headlineHost.addEventListener('click', (event) => {
          if (item.isRead) {
            closePopover(false);
            return;
          }
          // Keep regular Ctrl/Cmd-click tab opening intact while firing read-mark with keepalive.
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
            void postReadState({ id: item.id, read: true }, { keepalive: true });
            return;
          }
          event.preventDefault();
          void postReadState({ id: item.id, read: true }, { keepalive: true }).finally(() => {
            window.location.href = safeHref;
          });
        });
      }

      const titleP = document.createElement('p');
      titleP.className = item.isRead
        ? 'text-[13px] font-medium leading-snug text-[var(--foreground)]/85'
        : 'text-[13px] font-semibold leading-snug text-[var(--foreground)]';
      titleP.textContent = item.title;

      const bodyP = document.createElement('p');
      bodyP.className = 'mt-0.5 line-clamp-2 text-xs leading-relaxed text-[var(--foreground-muted)]';
      bodyP.textContent = item.body;

      const timeP = document.createElement('p');
      timeP.className = 'mt-1 text-[11px] text-[var(--foreground-muted)]/80';
      timeP.textContent = formatRelativeTime(item.createdAt);

      headlineHost.append(titleP, bodyP, timeP);
      mainWrap.appendChild(headlineHost);

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.title = item.isRead ? 'Mark as unread' : 'Mark as read';
      toggleBtn.setAttribute('aria-label', item.isRead ? 'Mark as unread' : 'Mark as read');
      toggleBtn.className =
        'mt-0.5 shrink-0 cursor-pointer rounded-md px-1.5 py-1 text-[11px] font-semibold text-[var(--foreground-muted)] opacity-80 transition-colors hover:bg-[var(--brand-paper)] hover:text-[var(--foreground)] hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-accent)]';
      toggleBtn.textContent = item.isRead ? 'Unread' : 'Read';
      toggleBtn.addEventListener('click', async (event) => {
        event.stopPropagation();
        toggleBtn.disabled = true;
        const result = await postReadState({ id: item.id, read: !item.isRead });
        if (result.ok) {
          if (typeof result.unreadCount === 'number') {
            syncUnreadDisplay(result.unreadCount);
          }
          await fetchAndRenderFeed(false);
        } else {
          toggleBtn.disabled = false;
          pushAdminToast({ tone: 'error', message: 'Could not update notification status.' });
        }
      });

      li.append(dot, mainWrap, toggleBtn);
      return li;
    });

    listEl.replaceChildren(...nodes);
  };

  const fetchSummary = async (unreadOnly: boolean): Promise<NotificationSummaryDto | null> => {
    if (pollingStopped) return null;
    try {
      const url = new URL(summaryEndpoint, window.location.origin);
      url.searchParams.set('limit', '15');
      if (unreadOnly) url.searchParams.set('unreadOnly', '1');
      const res = await fetch(url.pathname + url.search, {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      if (res.status === 401) {
        pollingStopped = true;
        return null;
      }
      if (!res.ok) return null;
      return (await res.json()) as NotificationSummaryDto;
    } catch {
      return null;
    }
  };

  const fetchAndRenderFeed = async (showLoader: boolean): Promise<void> => {
    if (showLoader && loadingBar) loadingBar.hidden = false;
    const summary = await fetchSummary(currentTab === 'unread');
    if (loadingBar) loadingBar.hidden = true;

    if (!summary) {
      if (errorEl) errorEl.hidden = false;
      return;
    }

    syncUnreadDisplay(summary.unreadCount);
    updateSidebarInquiryBadge(summary.badges.inquiriesNew);
    renderItems(summary.items);
  };

  const runBackgroundPoll = async (): Promise<void> => {
    if (pollingStopped || document.hidden) return;
    lastPollAtMs = Date.now();
    const summary = await fetchSummary(isOpen ? currentTab === 'unread' : true);
    if (!summary) return;

    syncUnreadDisplay(summary.unreadCount);
    updateSidebarInquiryBadge(summary.badges.inquiriesNew);

    if (isOpen) {
      renderItems(summary.items);
    }

    // Pop a floating toast ONLY for brand-new high-priority unread notifications arriving after page load.
    for (const item of summary.items) {
      if (item.isRead || !item.isHighPriority) continue;
      if (toastedIds.has(item.id)) continue;
      const itemTs = Date.parse(item.createdAt);
      if (Number.isNaN(itemTs) || itemTs <= lastSeenTimeMs) continue;

      toastedIds.add(item.id);
      pushAdminToast({
        tone: severityToToastTone(item.severity),
        title: item.title,
        message: item.body,
        href: item.actionUrl,
        actionLabel: item.actionUrl ? 'View' : undefined,
        sticky: item.severity === 'critical' || item.severity === 'warning',
      });
    }

    const parsedServerMs = Date.parse(summary.serverTime);
    if (!Number.isNaN(parsedServerMs) && parsedServerMs > lastSeenTimeMs) {
      lastSeenTimeMs = parsedServerMs;
    }
  };

  const openPopover = (): void => {
    isOpen = true;
    popover.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    void fetchAndRenderFeed(true);
  };

  const closePopover = (returnFocus = false): void => {
    if (!isOpen) return;
    isOpen = false;
    popover.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (returnFocus) trigger.focus();
  };

  trigger.addEventListener('click', (event) => {
    event.stopPropagation();
    if (isOpen) closePopover(false);
    else openPopover();
  });

  tabButtons.forEach((tabBtn) => {
    tabBtn.addEventListener('click', () => {
      const next = tabBtn.dataset.notifTab === 'all' ? 'all' : 'unread';
      if (next === currentTab) return;
      currentTab = next;
      tabButtons.forEach((btn) => {
        btn.setAttribute('aria-selected', btn.dataset.notifTab === currentTab ? 'true' : 'false');
      });
      void fetchAndRenderFeed(true);
    });
  });

  markAllBtn?.addEventListener('click', async () => {
    markAllBtn.disabled = true;
    const result = await postReadState({ all: true });
    markAllBtn.disabled = false;
    if (result.ok) {
      syncUnreadDisplay(result.unreadCount ?? 0);
      await fetchAndRenderFeed(false);
      pushAdminToast({ tone: 'success', message: 'All notifications marked as read.' });
    } else {
      pushAdminToast({ tone: 'error', message: 'Unable to mark notifications as read.' });
    }
  });

  document.addEventListener('click', (event) => {
    if (!isOpen) return;
    if (event.target instanceof Node && root.contains(event.target)) return;
    closePopover(false);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      closePopover(true);
    }
  });

  // Enhance `/admin/notifications` history "View" links so clicking an unread item auto-marks it read.
  document.querySelectorAll<HTMLAnchorElement>('[data-notif-open-id]').forEach((link) => {
    if (link.dataset.boundNotifOpen === 'true') return;
    link.dataset.boundNotifOpen = 'true';
    link.addEventListener('click', (event) => {
      if (link.dataset.notifIsRead === 'true') return;
      const id = link.dataset.notifOpenId;
      const href = link.getAttribute('href');
      if (!id || !isSafeInternalHref(href)) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        void postReadState({ id, read: true }, { keepalive: true });
        return;
      }
      event.preventDefault();
      void postReadState({ id, read: true }, { keepalive: true }).finally(() => {
        window.location.href = href;
      });
    });
  });

  // Start smart 30-second background polling (pauses while tab is hidden).
  const schedulePoll = (): void => {
    if (pollTimerId !== null) window.clearInterval(pollTimerId);
    pollTimerId = window.setInterval(() => {
      if (!document.hidden && !pollingStopped) {
        void runBackgroundPoll();
      }
    }, POLL_INTERVAL_MS);
  };

  schedulePoll();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden || pollingStopped) return;
    if (Date.now() - lastPollAtMs >= MIN_VISIBILITY_GAP_MS) {
      void runBackgroundPoll();
    }
  });
}
