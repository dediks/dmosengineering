/**
 * Safe Client UI Controls for DMOS Admin Console:
 * - ThemeToggle (`dmo-theme`)
 * - ImpactModal (`<dialog>`)
 * - Responsive & Collapsible Admin Sidebar (`dmo-admin-sidebar`)
 * - RBAC-Filtered Command Palette (`Ctrl+K` / `⌘K`)
 * - Password Visibility Toggles
 * - Progressive Section Tabs (Settings)
 * - Dismissible Flash Banners & Clipboard Copy Buttons
 *
 * Security Invariants:
 * - Zero `innerHTML`, `outerHTML`, `insertAdjacentHTML`, or `document.write`.
 * - Zero `alert()`, `confirm()`, or `prompt()`.
 * - Only non-sensitive UI preferences (`dmo-theme`, `dmo-admin-sidebar`) are stored in
 *   `localStorage`; never store session IDs, CSRF tokens, or user PII in Web Storage.
 */

import { initAdminNotifications } from './admin-notifications';
import { initFlashToasts, pushAdminToast } from './admin-toasts';

const THEME_STORAGE_KEY = 'dmo-theme';
const SIDEBAR_STORAGE_KEY = 'dmo-admin-sidebar';

function getActiveTheme(): 'light' | 'dark' {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

function syncThemeButtons(theme: 'light' | 'dark'): void {
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle="true"]');
  buttons.forEach((btn) => {
    btn.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
    const label = btn.querySelector<HTMLElement>('[data-theme-toggle-label="true"]');
    if (label) {
      label.textContent = theme === 'dark' ? 'Dark Mode' : 'Light Mode';
    }
  });
}

function setTheme(nextTheme: 'light' | 'dark'): void {
  document.documentElement.classList.toggle('dark', nextTheme === 'dark');
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
  } catch {
    // Ignore storage write restrictions in strict privacy contexts.
  }
  syncThemeButtons(nextTheme);
}

export function initThemeToggles(): void {
  syncThemeButtons(getActiveTheme());

  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle="true"]');
  buttons.forEach((btn) => {
    if (btn.dataset.boundTheme === 'true') return;
    btn.dataset.boundTheme = 'true';
    btn.addEventListener('click', () => {
      const next = getActiveTheme() === 'dark' ? 'light' : 'dark';
      setTheme(next);
    });
  });
}

function setSidebarCollapsed(collapsed: boolean): void {
  if (collapsed) {
    document.documentElement.setAttribute('data-sidebar-collapsed', 'true');
  } else {
    document.documentElement.removeAttribute('data-sidebar-collapsed');
  }
  try {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? 'collapsed' : 'expanded');
  } catch {
    // Ignore storage restrictions.
  }
  const btn = document.querySelector<HTMLButtonElement>('[data-admin-sidebar-collapse="true"]');
  if (btn) {
    btn.setAttribute('aria-pressed', collapsed ? 'true' : 'false');
    btn.title = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
  }
}

export function initSidebarCollapse(): void {
  const btn = document.querySelector<HTMLButtonElement>('[data-admin-sidebar-collapse="true"]');
  if (!btn || btn.dataset.boundCollapse === 'true') return;
  btn.dataset.boundCollapse = 'true';

  const initial = document.documentElement.getAttribute('data-sidebar-collapsed') === 'true';
  btn.setAttribute('aria-pressed', initial ? 'true' : 'false');
  btn.title = initial ? 'Expand sidebar' : 'Collapse sidebar';

  btn.addEventListener('click', () => {
    const currentlyCollapsed =
      document.documentElement.getAttribute('data-sidebar-collapsed') === 'true';
    setSidebarCollapsed(!currentlyCollapsed);
  });
}

export interface DynamicImpactItem {
  readonly relation: string;
  readonly count: number;
  readonly detail?: string;
}

export function updateImpactModalContent(
  modalId: string,
  payload: {
    readonly entityName: string;
    readonly impacts: readonly DynamicImpactItem[];
  },
): void {
  const dialog = document.getElementById(modalId);
  if (!(dialog instanceof HTMLDialogElement)) return;

  const entityNode = dialog.querySelector<HTMLElement>('[data-impact-entity-name="true"]');
  if (entityNode) {
    entityNode.textContent = payload.entityName;
  }

  const totalCount = payload.impacts.reduce((sum, item) => sum + item.count, 0);
  const totalNode = dialog.querySelector<HTMLElement>('[data-impact-total="true"]');
  if (totalNode) {
    totalNode.textContent = `${totalCount} linked records`;
  }

  const listNode = dialog.querySelector<HTMLUListElement>('[data-impact-list="true"]');
  if (listNode) {
    const items = payload.impacts.map((item) => {
      const li = document.createElement('li');
      li.className = 'flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0';

      const textWrap = document.createElement('div');
      const titleSpan = document.createElement('span');
      titleSpan.className = 'font-semibold text-[var(--foreground)]';
      titleSpan.textContent = item.relation;
      textWrap.appendChild(titleSpan);

      if (item.detail) {
        const detailP = document.createElement('p');
        detailP.className = 'text-xs text-[var(--foreground-muted)]';
        detailP.textContent = item.detail;
        textWrap.appendChild(detailP);
      }

      const countBadge = document.createElement('span');
      countBadge.className =
        'tabular-specs rounded-md bg-[var(--brand-paper)] px-2 py-0.5 text-xs font-bold text-[var(--foreground)]';
      countBadge.textContent = String(item.count);

      li.appendChild(textWrap);
      li.appendChild(countBadge);
      return li;
    });

    listNode.replaceChildren(...items);
  }
}

export function initImpactModals(): void {
  const openTriggers = document.querySelectorAll<HTMLElement>('[data-open-impact-modal]');
  openTriggers.forEach((trigger) => {
    if (trigger.dataset.boundModalOpen === 'true') return;
    trigger.dataset.boundModalOpen = 'true';
    trigger.addEventListener('click', () => {
      const modalId = trigger.getAttribute('data-open-impact-modal');
      if (!modalId) return;
      const dialog = document.getElementById(modalId);
      if (dialog instanceof HTMLDialogElement && !dialog.open) {
        dialog.showModal();
      }
    });
  });

  const closeTriggers = document.querySelectorAll<HTMLElement>('[data-close-impact-modal]');
  closeTriggers.forEach((trigger) => {
    if (trigger.dataset.boundModalClose === 'true') return;
    trigger.dataset.boundModalClose = 'true';
    trigger.addEventListener('click', () => {
      const modalId = trigger.getAttribute('data-close-impact-modal');
      if (!modalId) return;
      const dialog = document.getElementById(modalId);
      if (dialog instanceof HTMLDialogElement && dialog.open) {
        dialog.close('cancel');
      }
    });
  });

  const dialogs = document.querySelectorAll<HTMLDialogElement>('dialog[data-impact-modal="true"]');
  dialogs.forEach((dialog) => {
    if (dialog.dataset.boundDialogEvents === 'true') return;
    dialog.dataset.boundDialogEvents = 'true';

    dialog.addEventListener('click', (event) => {
      const panel = dialog.querySelector<HTMLElement>('[data-impact-modal-panel="true"]');
      if (panel && event.target instanceof Node && !panel.contains(event.target)) {
        dialog.close('backdrop');
      }
    });

    const confirmBtn = dialog.querySelector<HTMLButtonElement>(
      `[data-action="confirm-impact:${dialog.id}"]`,
    );
    if (confirmBtn) {
      confirmBtn.addEventListener('click', () => {
        dialog.dispatchEvent(
          new CustomEvent('dmo:impact-confirmed', {
            bubbles: true,
            detail: { modalId: dialog.id },
          }),
        );
        dialog.close('confirmed');
      });
    }
  });
}

export function initAdminSidebar(): void {
  const sidebar = document.querySelector<HTMLElement>('[data-admin-sidebar="true"]');
  const backdrop = document.querySelector<HTMLElement>('[data-admin-sidebar-backdrop="true"]');
  const openBtn = document.querySelector<HTMLButtonElement>('[data-admin-sidebar-open="true"]');
  const closeBtn = document.querySelector<HTMLButtonElement>('[data-admin-sidebar-close="true"]');

  if (!sidebar || !openBtn) return;
  if (sidebar.dataset.boundSidebar === 'true') return;
  sidebar.dataset.boundSidebar = 'true';

  const setOpen = (open: boolean): void => {
    sidebar.classList.toggle('-translate-x-full', !open);
    sidebar.classList.toggle('translate-x-0', open);
    openBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (backdrop) {
      backdrop.classList.toggle('hidden', !open);
    }
    document.body.classList.toggle('overflow-hidden', open);
    if (open && closeBtn) {
      closeBtn.focus();
    } else if (!open && document.activeElement && sidebar.contains(document.activeElement)) {
      openBtn.focus();
    }
  };

  openBtn.addEventListener('click', () => {
    const isExpanded = openBtn.getAttribute('aria-expanded') === 'true';
    setOpen(!isExpanded);
  });

  if (closeBtn) {
    closeBtn.addEventListener('click', () => setOpen(false));
  }

  if (backdrop) {
    backdrop.addEventListener('click', () => setOpen(false));
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && openBtn.getAttribute('aria-expanded') === 'true') {
      setOpen(false);
    }
  });

  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    const desktopMq = window.matchMedia('(min-width: 1024px)');
    const onBreakpointChange = (e: MediaQueryListEvent): void => {
      if (e.matches && openBtn.getAttribute('aria-expanded') === 'true') {
        setOpen(false);
      }
    };
    desktopMq.addEventListener('change', onBreakpointChange);
  }
}

export function initCommandPalette(): void {
  const dialog = document.querySelector<HTMLDialogElement>(
    'dialog[data-admin-command-palette="true"]',
  );
  if (!dialog || dialog.dataset.boundCmd === 'true') return;
  dialog.dataset.boundCmd = 'true';

  const input = dialog.querySelector<HTMLInputElement>('[data-cmd-input="true"]');
  const closeBtn = dialog.querySelector<HTMLButtonElement>('[data-cmd-close="true"]');
  const emptyNote = dialog.querySelector<HTMLElement>('[data-cmd-empty="true"]');
  const sections = Array.from(dialog.querySelectorAll<HTMLElement>('[data-cmd-section]'));
  const items = Array.from(dialog.querySelectorAll<HTMLElement>('[data-cmd-item="true"]'));

  let activeIndex = 0;

  const getVisibleItems = (): HTMLElement[] =>
    items.filter((item) => {
      const li = item.closest('li');
      if (li && (li.hidden || window.getComputedStyle(li).display === 'none')) return false;
      return !item.hidden;
    });

  const setActive = (nextIndex: number): void => {
    const visible = getVisibleItems();
    items.forEach((item) => item.removeAttribute('data-cmd-active'));
    if (visible.length === 0) {
      activeIndex = -1;
      return;
    }
    activeIndex = ((nextIndex % visible.length) + visible.length) % visible.length;
    const current = visible[activeIndex];
    if (current) {
      current.setAttribute('data-cmd-active', 'true');
      current.scrollIntoView({ block: 'nearest' });
    }
  };

  const applyFilter = (raw: string): void => {
    const terms = raw.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let totalVisible = 0;

    sections.forEach((section) => {
      const sectionItems = Array.from(
        section.querySelectorAll<HTMLElement>('[data-cmd-item="true"]'),
      );
      let sectionCount = 0;
      sectionItems.forEach((item) => {
        const haystack = item.dataset.cmdSearch ?? '';
        const matches = terms.every((term) => haystack.includes(term));
        const li = item.closest('li');
        if (li) li.hidden = !matches;
        item.hidden = !matches;
        if (matches) {
          sectionCount += 1;
          totalVisible += 1;
        }
      });
      section.hidden = sectionCount === 0;
    });

    if (emptyNote) emptyNote.hidden = totalVisible > 0;
    setActive(0);
  };

  const runAction = (item: HTMLElement): void => {
    const action = item.dataset.cmdAction;
    if (action === 'toggle-theme') {
      setTheme(getActiveTheme() === 'dark' ? 'light' : 'dark');
      dialog.close('action');
      return;
    }
    if (action === 'toggle-sidebar') {
      const collapsed = document.documentElement.getAttribute('data-sidebar-collapsed') === 'true';
      setSidebarCollapsed(!collapsed);
      dialog.close('action');
      return;
    }
    dialog.close('navigate');
    if (item instanceof HTMLAnchorElement && item.href) {
      if (item.target === '_blank') {
        window.open(item.href, '_blank', 'noopener,noreferrer');
      } else {
        window.location.href = item.href;
      }
    }
  };

  const openPalette = (): void => {
    if (!dialog.open) {
      dialog.showModal();
    }
    if (input) {
      input.value = '';
      applyFilter('');
      input.focus();
    }
  };

  document.querySelectorAll<HTMLElement>('[data-open-command-palette="true"]').forEach((trigger) => {
    trigger.addEventListener('click', openPalette);
  });

  closeBtn?.addEventListener('click', () => dialog.close('cancel'));

  dialog.addEventListener('click', (event) => {
    const panel = dialog.querySelector<HTMLElement>('[data-cmd-panel="true"]');
    if (panel && event.target instanceof Node && !panel.contains(event.target)) {
      dialog.close('backdrop');
    }
  });

  input?.addEventListener('input', () => applyFilter(input.value));

  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive(activeIndex + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive(activeIndex - 1);
    } else if (event.key === 'Enter') {
      const visible = getVisibleItems();
      const chosen = visible[activeIndex];
      if (chosen) {
        event.preventDefault();
        runAction(chosen);
      }
    }
  });

  items.forEach((item) => {
    if (item.dataset.cmdAction) {
      item.addEventListener('click', (event) => {
        event.preventDefault();
        runAction(item);
      });
    } else {
      item.addEventListener('click', () => dialog.close('navigate'));
    }
  });

  document.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (dialog.open) {
        dialog.close('toggle');
      } else {
        openPalette();
      }
    }
  });
}

export function initPasswordToggles(): void {
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-password-toggle]');
  buttons.forEach((btn) => {
    if (btn.dataset.boundPwToggle === 'true') return;
    btn.dataset.boundPwToggle = 'true';

    btn.addEventListener('click', () => {
      const inputId = btn.dataset.passwordToggle;
      if (!inputId) return;
      const input = document.getElementById(inputId);
      if (!(input instanceof HTMLInputElement)) return;
      const revealing = input.type === 'password';
      input.type = revealing ? 'text' : 'password';
      btn.setAttribute('aria-pressed', revealing ? 'true' : 'false');
      btn.setAttribute('aria-label', revealing ? 'Hide password' : 'Show password');
      const showIcon = btn.querySelector<Element>('[data-pw-icon="show"]');
      const hideIcon = btn.querySelector<Element>('[data-pw-icon="hide"]');
      showIcon?.classList.toggle('hidden', revealing);
      hideIcon?.classList.toggle('hidden', !revealing);
    });
  });
}

export function initAdminSectionTabs(): void {
  const containers = document.querySelectorAll<HTMLElement>('[data-admin-tabs="true"]');
  containers.forEach((root) => {
    if (root.dataset.boundAdminTabs === 'true') return;
    root.dataset.boundAdminTabs = 'true';

    const tabs = Array.from(root.querySelectorAll<HTMLButtonElement>('[role="tab"][data-section-tab]'));
    const panels = Array.from(root.querySelectorAll<HTMLElement>('[role="tabpanel"][data-section-panel]'));
    if (tabs.length === 0 || panels.length === 0) return;

    const activate = (key: string, syncUrl = false, focusTab = false): void => {
      const valid = tabs.some((t) => t.dataset.sectionTab === key);
      const target = valid ? key : (tabs[0]?.dataset.sectionTab ?? '');
      if (!target) return;

      tabs.forEach((tab) => {
        const selected = tab.dataset.sectionTab === target;
        tab.setAttribute('aria-selected', selected ? 'true' : 'false');
        tab.tabIndex = selected ? 0 : -1;
        if (selected && focusTab) tab.focus();
      });
      panels.forEach((panel) => {
        panel.hidden = panel.dataset.sectionPanel !== target;
      });

      if (syncUrl && typeof window !== 'undefined' && window.history?.replaceState) {
        const url = new URL(window.location.href);
        url.searchParams.set('tab', target);
        window.history.replaceState(null, '', url.pathname + url.search);
      }
    };

    const sp = new URLSearchParams(window.location.search);
    const initialTab = sp.get('tab') || window.location.hash.replace(/^#/, '') || '';
    if (initialTab) {
      activate(initialTab, false, false);
    }

    tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => {
        if (tab.dataset.sectionTab) activate(tab.dataset.sectionTab, true, false);
      });
      tab.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
        event.preventDefault();
        const delta = event.key === 'ArrowRight' ? 1 : -1;
        const next = tabs[(index + delta + tabs.length) % tabs.length];
        if (next?.dataset.sectionTab) activate(next.dataset.sectionTab, true, true);
      });
    });
  });
}

export function initDismissibleBanners(): void {
  document.querySelectorAll<HTMLButtonElement>('[data-dismiss-banner="true"]').forEach((btn) => {
    if (btn.dataset.boundDismiss === 'true') return;
    btn.dataset.boundDismiss = 'true';
    btn.addEventListener('click', () => {
      const banner = btn.closest<HTMLElement>('[data-flash-banner="true"]');
      if (banner) banner.hidden = true;
    });
  });
}

export function initRowActionMenus(): void {
  const menus = Array.from(document.querySelectorAll<HTMLElement>('[data-row-menu="true"]'));
  if (menus.length === 0) return;

  let activeMenu: { trigger: HTMLButtonElement; panel: HTMLElement } | null = null;

  const closeActive = (returnFocus = false): void => {
    if (!activeMenu) return;
    const { trigger, panel } = activeMenu;
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    activeMenu = null;
    if (returnFocus) trigger.focus();
  };

  const positionPanel = (trigger: HTMLButtonElement, panel: HTMLElement): void => {
    const rect = trigger.getBoundingClientRect();
    panel.hidden = false;
    const panelRect = panel.getBoundingClientRect();
    const gap = 6;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;

    const spaceBelow = viewportH - rect.bottom - gap;
    const openUpward = spaceBelow < panelRect.height + 8 && rect.top > panelRect.height + gap;
    const top = openUpward
      ? Math.max(8, rect.top - panelRect.height - gap)
      : Math.min(viewportH - panelRect.height - 8, rect.bottom + gap);
    const left = Math.max(8, Math.min(rect.right - panelRect.width, viewportW - panelRect.width - 8));

    panel.style.top = `${Math.round(top)}px`;
    panel.style.left = `${Math.round(left)}px`;
  };

  menus.forEach((root) => {
    if (root.dataset.boundRowMenu === 'true') return;
    root.dataset.boundRowMenu = 'true';

    const trigger = root.querySelector<HTMLButtonElement>('[data-row-menu-trigger="true"]');
    const panel = root.querySelector<HTMLElement>('[data-row-menu-panel="true"]');
    if (!trigger || !panel) return;

    trigger.addEventListener('click', (event) => {
      event.stopPropagation();
      const isSame = activeMenu?.panel === panel;
      closeActive(false);
      if (isSame) return;

      positionPanel(trigger, panel);
      trigger.setAttribute('aria-expanded', 'true');
      activeMenu = { trigger, panel };
      const firstItem = panel.querySelector<HTMLElement>('[role="menuitem"]');
      firstItem?.focus();
    });

    panel.addEventListener('keydown', (event) => {
      const items = Array.from(panel.querySelectorAll<HTMLElement>('[role="menuitem"]'));
      if (items.length === 0) return;
      const idx = items.indexOf(document.activeElement as HTMLElement);

      if (event.key === 'Escape') {
        event.preventDefault();
        closeActive(true);
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        items[(idx + 1) % items.length]?.focus();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        items[(idx - 1 + items.length) % items.length]?.focus();
      } else if (event.key === 'Home') {
        event.preventDefault();
        items[0]?.focus();
      } else if (event.key === 'End') {
        event.preventDefault();
        items[items.length - 1]?.focus();
      }
    });

    panel.addEventListener('click', (event) => {
      const target = event.target instanceof Element ? event.target.closest('[role="menuitem"]') : null;
      if (target) {
        closeActive(false);
      }
    });
  });

  if (document.documentElement.dataset.boundRowMenuGlobals !== 'true') {
    document.documentElement.dataset.boundRowMenuGlobals = 'true';
    document.addEventListener('click', (event) => {
      if (!activeMenu) return;
      if (
        event.target instanceof Node &&
        (activeMenu.panel.contains(event.target) || activeMenu.trigger.contains(event.target))
      ) {
        return;
      }
      closeActive(false);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && activeMenu) {
        event.preventDefault();
        closeActive(true);
      }
    });
    window.addEventListener('scroll', () => closeActive(false), true);
    window.addEventListener('resize', () => closeActive(false));
  }
}

export function initCopyButtons(): void {
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-action^="copy-target:"], [data-copy-text]');
  buttons.forEach((btn) => {
    if (btn.dataset.boundCopy === 'true') return;
    btn.dataset.boundCopy = 'true';
    btn.addEventListener('click', async () => {
      const literal = btn.dataset.copyText;
      let value = literal?.trim() ?? '';
      if (!value) {
        const action = btn.getAttribute('data-action') ?? '';
        const targetId = action.slice('copy-target:'.length);
        if (!targetId) return;
        const target = document.getElementById(targetId);
        value = target?.textContent?.trim() ?? '';
      }
      if (!value || !navigator.clipboard?.writeText) return;
      const labelNode = btn.querySelector<HTMLElement>('span') ?? btn;
      const original = labelNode.textContent ?? 'Copy';
      try {
        await navigator.clipboard.writeText(value);
        labelNode.textContent = 'Copied';
        pushAdminToast({ tone: 'success', message: 'Copied to clipboard.' });
        window.setTimeout(() => {
          labelNode.textContent = original;
        }, 2000);
      } catch {
        // Ignore clipboard denial in restricted environments.
      }
    });
  });
}

if (typeof document !== 'undefined') {
  initThemeToggles();
  initSidebarCollapse();
  initImpactModals();
  initAdminSidebar();
  initCommandPalette();
  initPasswordToggles();
  initAdminSectionTabs();
  initDismissibleBanners();
  initRowActionMenus();
  initCopyButtons();
  initFlashToasts();
  initAdminNotifications();
}
