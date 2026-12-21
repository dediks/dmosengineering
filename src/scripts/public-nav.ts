/**
 * Public Mega-Menu & Global Search Controller (`Cmd/Ctrl + K`).
 * Security Invariants:
 * - Zero `innerHTML`, `outerHTML`, `insertAdjacentHTML`, or `document.write`.
 * - Search results rendered strictly via `createElement`, `textContent`, and `replaceChildren`.
 * - Uses `LinearActivityBar` (never a spinner).
 * - Only validates relative `/` hrefs before rendering links.
 */

interface SearchResultItem {
  readonly title: string;
  readonly subtitle: string;
  readonly href: string;
}

interface SearchPayload {
  readonly products: readonly SearchResultItem[];
  readonly documents: readonly SearchResultItem[];
  readonly solutions: readonly SearchResultItem[];
  readonly articles: readonly SearchResultItem[];
}

function isSafeRelativeHref(raw: string): boolean {
  return typeof raw === 'string' && raw.startsWith('/') && !raw.startsWith('//') && !raw.includes('\\');
}

function initMegaMenus(): void {
  const menus = Array.from(document.querySelectorAll<HTMLElement>('[data-mega-menu]'));
  if (menus.length === 0) return;

  const closeAll = (except?: HTMLElement): void => {
    menus.forEach((menu) => {
      if (menu === except) return;
      const trigger = menu.querySelector<HTMLButtonElement>('[data-mega-trigger]');
      const panel = menu.querySelector<HTMLElement>('[data-mega-panel]');
      if (trigger) trigger.setAttribute('aria-expanded', 'false');
      if (panel) panel.hidden = true;
    });
  };

  menus.forEach((menu) => {
    if (menu.dataset.boundMega === 'true') return;
    menu.dataset.boundMega = 'true';

    const trigger = menu.querySelector<HTMLButtonElement>('[data-mega-trigger]');
    const panel = menu.querySelector<HTMLElement>('[data-mega-panel]');
    if (!trigger || !panel) return;

    trigger.addEventListener('click', () => {
      const opening = panel.hidden;
      closeAll(opening ? menu : undefined);
      trigger.setAttribute('aria-expanded', opening ? 'true' : 'false');
      panel.hidden = !opening;
    });
  });

  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Node)) return;
    if (!menus.some((menu) => menu.contains(event.target as Node))) {
      closeAll();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeAll();
    }
  });

  const mobileToggle = document.querySelector<HTMLButtonElement>('[data-mobile-nav-toggle]');
  const mobileDrawer = document.querySelector<HTMLElement>('[data-mobile-nav-drawer]');
  if (mobileToggle && mobileDrawer && mobileToggle.dataset.boundMobile !== 'true') {
    mobileToggle.dataset.boundMobile = 'true';
    mobileToggle.addEventListener('click', () => {
      const opening = mobileDrawer.hidden;
      mobileDrawer.hidden = !opening;
      mobileToggle.setAttribute('aria-expanded', opening ? 'true' : 'false');
    });
  }
}

function initGlobalSearch(): void {
  const dialog = document.getElementById('dmo-global-search-dialog');
  if (!(dialog instanceof HTMLDialogElement) || dialog.dataset.boundSearch === 'true') return;
  dialog.dataset.boundSearch = 'true';

  const input = dialog.querySelector<HTMLInputElement>('[data-search-input]');
  const resultsBox = dialog.querySelector<HTMLElement>('[data-search-results]');
  const statusEl = dialog.querySelector<HTMLElement>('[data-search-status]');
  const activityBar = dialog.querySelector<HTMLElement>('[data-linear-activity]');
  const locale = dialog.dataset.locale === 'id' ? 'id' : 'en';

  const labelProducts = dialog.dataset.labelProducts ?? 'Products';
  const labelDocuments = dialog.dataset.labelDocuments ?? 'Documents';
  const labelSolutions = dialog.dataset.labelSolutions ?? 'Solutions';
  const labelArticles = dialog.dataset.labelArticles ?? 'Insights';
  const msgEmpty = dialog.dataset.msgEmpty ?? 'No matching results found.';
  const msgMin = dialog.dataset.msgMin ?? 'Enter at least 2 characters to search.';
  const msgError = dialog.dataset.msgError ?? 'Search is temporarily unavailable.';

  const setBusy = (busy: boolean): void => {
    if (!activityBar) return;
    activityBar.setAttribute('aria-busy', busy ? 'true' : 'false');
    activityBar.dataset.active = busy ? 'true' : 'false';
    activityBar.classList.toggle('opacity-100', busy);
    activityBar.classList.toggle('opacity-0', !busy);
  };

  const openModal = (): void => {
    if (!dialog.open) {
      dialog.showModal();
      input?.focus();
      input?.select();
    }
  };

  document.querySelectorAll<HTMLButtonElement>('[data-open-global-search]').forEach((btn) => {
    btn.addEventListener('click', openModal);
  });

  dialog.querySelectorAll<HTMLButtonElement>('[data-close-global-search]').forEach((btn) => {
    btn.addEventListener('click', () => dialog.close('close'));
  });

  dialog.addEventListener('click', (event) => {
    const panel = dialog.querySelector<HTMLElement>('[data-search-panel]');
    if (panel && event.target instanceof Node && !panel.contains(event.target)) {
      dialog.close('backdrop');
    }
  });

  document.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      openModal();
    }
  });

  let debounceTimer: number | null = null;
  let activeController: AbortController | null = null;

  const renderGroup = (heading: string, items: readonly SearchResultItem[]): HTMLElement | null => {
    if (!items || items.length === 0) return null;
    const section = document.createElement('section');
    section.className = 'space-y-1.5';

    const title = document.createElement('h3');
    title.className = 'px-2 text-[11px] font-bold uppercase tracking-wider text-[var(--foreground-muted)]';
    title.textContent = heading;
    section.appendChild(title);

    const list = document.createElement('ul');
    list.className = 'space-y-1';

    items.forEach((item) => {
      if (!isSafeRelativeHref(item.href)) return;
      const li = document.createElement('li');
      const link = document.createElement('a');
      link.href = item.href;
      link.className = 'flex items-baseline justify-between gap-3 rounded-lg px-3 py-2 text-sm hover:bg-[var(--brand-paper)] focus-visible:outline-2 focus-visible:outline-[var(--brand-accent)]';

      const name = document.createElement('span');
      name.className = 'font-bold text-[var(--foreground)]';
      name.textContent = item.title;

      const sub = document.createElement('span');
      sub.className = 'tabular-specs shrink-0 text-xs text-[var(--foreground-muted)]';
      sub.textContent = item.subtitle;

      link.append(name, sub);
      li.appendChild(link);
      list.appendChild(li);
    });

    if (list.children.length === 0) return null;
    section.appendChild(list);
    return section;
  };

  const runSearch = async (query: string): Promise<void> => {
    if (!resultsBox || !statusEl) return;
    activeController?.abort();

    if (query.length < 2) {
      setBusy(false);
      resultsBox.replaceChildren();
      statusEl.textContent = msgMin;
      return;
    }

    const controller = new AbortController();
    activeController = controller;
    setBusy(true);
    statusEl.textContent = '';

    try {
      const response = await fetch(
        `/api/search?q=${encodeURIComponent(query)}&locale=${encodeURIComponent(locale)}`,
        { signal: controller.signal, headers: { Accept: 'application/json' } },
      );
      if (!response.ok) throw new Error('Search HTTP error');
      const data = (await response.json()) as SearchPayload;

      const groups = [
        renderGroup(labelProducts, data.products),
        renderGroup(labelDocuments, data.documents),
        renderGroup(labelSolutions, data.solutions),
        renderGroup(labelArticles, data.articles),
      ].filter((el): el is HTMLElement => el !== null);

      if (groups.length === 0) {
        resultsBox.replaceChildren();
        statusEl.textContent = msgEmpty;
      } else {
        resultsBox.replaceChildren(...groups);
        statusEl.textContent = '';
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      resultsBox.replaceChildren();
      statusEl.textContent = msgError;
    } finally {
      if (activeController === controller) {
        setBusy(false);
      }
    }
  };

  input?.addEventListener('input', () => {
    if (debounceTimer !== null) window.clearTimeout(debounceTimer);
    const trimmed = input.value.trim();
    debounceTimer = window.setTimeout(() => {
      void runSearch(trimmed);
    }, 200);
  });
}

if (typeof document !== 'undefined') {
  initMegaMenus();
  initGlobalSearch();
}
