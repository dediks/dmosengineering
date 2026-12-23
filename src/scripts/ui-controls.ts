/**
 * Safe Client UI Controls (`ThemeToggle` & `ImpactModal`).
 * Security Invariants:
 * - Zero `innerHTML`, `outerHTML`, `insertAdjacentHTML`, or `document.write`.
 * - Zero `alert()`, `confirm()`, or `prompt()`.
 * - Only non-sensitive UI theme flag (`dmo-theme` = 'light' | 'dark') is read/written;
 *   never store session IDs, CSRF tokens, or user PII in Web Storage.
 */

const THEME_STORAGE_KEY = 'dmo-theme';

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

export function initCopyButtons(): void {
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-action^="copy-target:"]');
  buttons.forEach((btn) => {
    if (btn.dataset.boundCopy === 'true') return;
    btn.dataset.boundCopy = 'true';
    btn.addEventListener('click', async () => {
      const action = btn.getAttribute('data-action') ?? '';
      const targetId = action.slice('copy-target:'.length);
      if (!targetId) return;
      const target = document.getElementById(targetId);
      const value = target?.textContent?.trim();
      if (!value || !navigator.clipboard?.writeText) return;
      const original = btn.textContent ?? 'Copy';
      try {
        await navigator.clipboard.writeText(value);
        btn.textContent = 'Copied';
        window.setTimeout(() => {
          btn.textContent = original;
        }, 2000);
      } catch {
        // Ignore clipboard denial in restricted environments.
      }
    });
  });
}

if (typeof document !== 'undefined') {
  initThemeToggles();
  initImpactModals();
  initAdminSidebar();
  initCopyButtons();
}
