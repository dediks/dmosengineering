/**
 * Progressive-enhancement instant filtering for the B2B Product Catalog.
 *
 * Security & SEO invariants:
 * - Same-origin + strict catalog route allow-list (`/^(\/id)?\/products(\/[a-z0-9-]+)?\/?$/i`)
 *   validated both before fetch and on the final redirected response URL.
 * - Zero `innerHTML`, `outerHTML`, `insertAdjacentHTML`, or `document.write`: adopts sanitized
 *   SSR fragments from `DOMParser` after stripping active tags (`script`, `iframe`, `object`,
 *   `embed`, `base`, `meta[http-equiv]`) and swaps via `replaceChildren()`.
 * - Preserves full SSR crawlability (`<a href>` & `<form method="GET">`), updates history via
 *   `history.pushState` + `popstate`, syncs `<title>`, `<meta>`, `<link rel="canonical">`,
 *   `hreflang`, and EN/ID language switchers, and displays only a linear horizontal activity
 *   scanner (never a rotating spinner).
 */

const CATALOG_ROUTE_RE = /^(\/id)?\/products(\/[a-z0-9-]+)?\/?$/i;
const SEARCH_DEBOUNCE_MS = 260;

export function parseSafeCatalogUrl(rawHref: string, origin: string): URL | null {
  try {
    const parsed = new URL(rawHref, origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.origin !== origin) return null;
    if (!CATALOG_ROUTE_RE.test(parsed.pathname)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function buildCatalogFormUrl(form: HTMLFormElement, origin: string): URL | null {
  const action = form.getAttribute('action') || window.location.pathname;
  const baseUrl = parseSafeCatalogUrl(action, origin);
  if (!baseUrl) return null;

  const params = new URLSearchParams();
  const data = new FormData(form);
  for (const [key, rawVal] of data.entries()) {
    if (typeof rawVal !== 'string') continue;
    const val = rawVal.trim();
    if (!val) continue;
    if (key === 'sort' && val === 'default') continue;
    if (key === 'view' && val === 'grid') continue;
    params.set(key, key === 'q' ? val.slice(0, 80) : val);
  }

  baseUrl.search = params.toString();
  baseUrl.hash = '';
  return baseUrl;
}

function stripActiveElements(container: ParentNode): void {
  container
    .querySelectorAll('script, iframe, object, embed, base, meta[http-equiv]')
    .forEach((node) => node.remove());
}

function swapRegion(current: Element | null, incoming: Element | null): void {
  if (!current || !incoming) return;
  const clone = incoming.cloneNode(true) as Element;
  stripActiveElements(clone);
  const adoptedChildren = Array.from(clone.childNodes).map((child) => document.adoptNode(child));
  current.replaceChildren(...adoptedChildren);
}

function syncHeadAndLocaleLinks(incomingDoc: Document, origin: string): void {
  if (incomingDoc.title) {
    document.title = incomingDoc.title;
  }

  for (const name of ['description', 'robots']) {
    const nextContent = incomingDoc.head
      .querySelector<HTMLMetaElement>(`meta[name="${name}"]`)
      ?.getAttribute('content');
    const curMeta = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
    if (curMeta && nextContent !== null && nextContent !== undefined) {
      curMeta.setAttribute('content', nextContent);
    }
  }

  const nextCanonical = incomingDoc.head
    .querySelector<HTMLLinkElement>('link[rel="canonical"]')
    ?.getAttribute('href');
  const curCanonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (curCanonical && nextCanonical) {
    try {
      const parsed = new URL(nextCanonical, origin);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        curCanonical.setAttribute('href', parsed.href);
      }
    } catch {
      // Ignore malformed canonical URL
    }
  }

  for (const lang of ['en', 'id', 'x-default']) {
    const nextAlt = incomingDoc.head
      .querySelector<HTMLLinkElement>(`link[rel="alternate"][hreflang="${lang}"]`)
      ?.getAttribute('href');
    const curAlt = document.head.querySelector<HTMLLinkElement>(
      `link[rel="alternate"][hreflang="${lang}"]`,
    );
    if (curAlt && nextAlt) {
      try {
        const parsed = new URL(nextAlt, origin);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          curAlt.setAttribute('href', parsed.href);
        }
      } catch {
        // Ignore malformed alternate URL
      }
    }
  }

  for (const key of ['toggle', 'en', 'id']) {
    const nextHref = incomingDoc
      .querySelector<HTMLAnchorElement>(`a[data-locale-switch="${key}"]`)
      ?.getAttribute('href');
    if (!nextHref || !nextHref.startsWith('/')) continue;
    document
      .querySelectorAll<HTMLAnchorElement>(`a[data-locale-switch="${key}"]`)
      .forEach((el) => el.setAttribute('href', nextHref));
  }
}

export function initCatalogLiveFilter(): void {
  const root = document.querySelector<HTMLElement>('[data-catalog-root="true"]');
  if (!root || root.dataset.boundCatalogLive === 'true') return;
  root.dataset.boundCatalogLive = 'true';

  const progressBar = root.querySelector<HTMLElement>('[data-catalog-progress="true"]');
  const drawerProgressBar = root.querySelector<HTMLElement>('[data-catalog-drawer-progress="true"]');
  const liveStatus = root.querySelector<HTMLElement>('[data-catalog-live-status="true"]');
  const searchForm = root.querySelector<HTMLFormElement>('[data-catalog-search-form="true"]');
  const searchInput = searchForm?.querySelector<HTMLInputElement>('input[name="q"]') ?? null;
  const mobileFilterToggle = root.querySelector<HTMLButtonElement>('[data-toolbar-filter-toggle="true"]');
  const mobileFilterPanel = root.querySelector<HTMLElement>('[data-toolbar-filter-panel="true"]');

  let activeController: AbortController | null = null;
  let searchDebounceTimer: number | null = null;

  const setLoading = (busy: boolean): void => {
    const workspace = root.querySelector<HTMLElement>('[data-catalog-workspace="true"]');
    if (progressBar) progressBar.hidden = !busy;
    if (drawerProgressBar) drawerProgressBar.hidden = !busy;
    if (workspace) {
      workspace.setAttribute('aria-busy', busy ? 'true' : 'false');
      workspace.classList.toggle('opacity-65', busy);
    }
  };

  const closeMobileFiltersIfOpen = (): void => {
    if (window.innerWidth >= 1024) return;
    if (!mobileFilterToggle || !mobileFilterPanel) return;
    if (mobileFilterToggle.getAttribute('aria-expanded') === 'true') {
      mobileFilterToggle.setAttribute('aria-expanded', 'false');
      mobileFilterPanel.classList.add('hidden');
      mobileFilterPanel.classList.remove('flex');
      mobileFilterPanel.dataset.drawerOpen = 'false';
      const floatingWrap = root.querySelector<HTMLElement>('[data-catalog-floating-filter="true"]');
      if (floatingWrap) floatingWrap.dataset.hiddenByDrawer = 'false';
      document.body.classList.remove('overflow-hidden');
      const sheet = mobileFilterPanel.querySelector<HTMLElement>('[data-toolbar-filter-sheet]');
      sheet?.removeAttribute('role');
      sheet?.removeAttribute('aria-modal');
      sheet?.removeAttribute('aria-labelledby');
    }
  };

  const syncSearchFormState = (incomingDoc: Document, syncInputValue: boolean): void => {
    if (!searchForm) return;
    const incomingForm = incomingDoc.querySelector<HTMLFormElement>('[data-catalog-search-form="true"]');
    if (!incomingForm) return;

    const nextAction = incomingForm.getAttribute('action');
    if (nextAction && parseSafeCatalogUrl(nextAction, window.location.origin)) {
      searchForm.setAttribute('action', nextAction);
    }

    swapRegion(
      searchForm.querySelector('[data-catalog-search-hidden="true"]'),
      incomingForm.querySelector('[data-catalog-search-hidden="true"]'),
    );
    swapRegion(
      searchForm.querySelector('[data-catalog-search-clear="true"]'),
      incomingForm.querySelector('[data-catalog-search-clear="true"]'),
    );

    if (searchInput) {
      const incomingQuery =
        incomingForm.querySelector<HTMLInputElement>('input[name="q"]')?.value ?? '';
      if (syncInputValue || document.activeElement !== searchInput) {
        searchInput.value = incomingQuery;
      }
      const hasQuery = Boolean(searchInput.value.trim());
      searchInput.classList.toggle('pr-10', hasQuery);
      searchInput.classList.toggle('pr-3', !hasQuery);
      searchInput.classList.toggle('sm:pr-4', !hasQuery);
    }
  };

  const applyCatalogUpdate = async (
    targetUrl: URL,
    opts: {
      pushHistory: boolean;
      syncSearchInput: boolean;
      closeMobileDrawer: boolean;
      fallbackToNavigation: boolean;
    },
  ): Promise<void> => {
    const fetchHref = `${targetUrl.pathname}${targetUrl.search}`;
    activeController?.abort();
    const controller = new AbortController();
    activeController = controller;
    setLoading(true);

    try {
      const response = await fetch(fetchHref, {
        method: 'GET',
        credentials: 'same-origin',
        signal: controller.signal,
        headers: {
          Accept: 'text/html',
          'X-Requested-With': 'catalog-live',
        },
      });

      const finalUrl = parseSafeCatalogUrl(response.url || targetUrl.href, window.location.origin);
      const contentType = response.headers.get('content-type') ?? '';
      if (!response.ok || !finalUrl || !contentType.includes('text/html')) {
        throw new Error('Unexpected catalog response');
      }

      const html = await response.text();
      if (controller.signal.aborted) return;

      const incomingDoc = new DOMParser().parseFromString(html, 'text/html');
      const incomingRoot = incomingDoc.querySelector<HTMLElement>('[data-catalog-root="true"]');
      if (!incomingRoot) {
        throw new Error('Catalog root missing in response');
      }

      // Preserve vertical scroll position inside the open mobile filter drawer across swaps.
      const facetsEl = root.querySelector<HTMLElement>('[data-catalog-facets="true"]');
      const prevFacetsScrollTop = facetsEl?.scrollTop ?? 0;

      swapRegion(
        root.querySelector('[data-catalog-hero="true"]'),
        incomingRoot.querySelector('[data-catalog-hero="true"]'),
      );
      swapRegion(
        root.querySelector('[data-catalog-mobile-category="true"]'),
        incomingRoot.querySelector('[data-catalog-mobile-category="true"]'),
      );
      swapRegion(
        root.querySelector('[data-catalog-controls="true"]'),
        incomingRoot.querySelector('[data-catalog-controls="true"]'),
      );
      swapRegion(
        root.querySelector('[data-catalog-desktop-header="true"]'),
        incomingRoot.querySelector('[data-catalog-desktop-header="true"]'),
      );
      swapRegion(
        root.querySelector('[data-catalog-mobile-filter-badge="true"]'),
        incomingRoot.querySelector('[data-catalog-mobile-filter-badge="true"]'),
      );
      swapRegion(
        facetsEl,
        incomingRoot.querySelector('[data-catalog-facets="true"]'),
      );
      if (facetsEl && prevFacetsScrollTop > 0) {
        facetsEl.scrollTop = prevFacetsScrollTop;
      }
      swapRegion(
        root.querySelector('[data-catalog-mobile-drawer-footer="true"]'),
        incomingRoot.querySelector('[data-catalog-mobile-drawer-footer="true"]'),
      );
      swapRegion(
        root.querySelector('[data-catalog-workspace="true"]'),
        incomingRoot.querySelector('[data-catalog-workspace="true"]'),
      );

      syncSearchFormState(incomingDoc, opts.syncSearchInput);
      syncHeadAndLocaleLinks(incomingDoc, window.location.origin);

      if (opts.pushHistory) {
        const nextRelative = `${finalUrl.pathname}${finalUrl.search}`;
        const curRelative = `${window.location.pathname}${window.location.search}`;
        if (nextRelative !== curRelative) {
          window.history.pushState({ catalogLive: true }, '', nextRelative);
        }
      }

      if (opts.closeMobileDrawer) {
        closeMobileFiltersIfOpen();
      }

      if (liveStatus) {
        const countText =
          incomingRoot.querySelector('[data-catalog-count="true"]')?.textContent?.trim() ?? '';
        liveStatus.textContent = countText;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (opts.fallbackToNavigation) {
        window.location.assign(targetUrl.href);
      }
    } finally {
      if (activeController === controller) {
        setLoading(false);
      }
    }
  };

  // 1. Intercept all catalog filter, category, sub-series, active-chip, reset, and Grid/Specs links.
  root.addEventListener('click', (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    const target =
      event.target instanceof Element
        ? event.target.closest<HTMLAnchorElement>(
            'a[data-catalog-nav="true"], [data-catalog-hero="true"] a[href], [data-catalog-workspace="true"] a[href]',
          )
        : null;
    if (
      !target ||
      target.target === '_blank' ||
      target.hasAttribute('download') ||
      target.hasAttribute('data-catalog-full-nav')
    ) {
      return;
    }

    const rawHref = target.getAttribute('href');
    if (!rawHref || rawHref.startsWith('#')) return;

    const safeUrl = parseSafeCatalogUrl(rawHref, window.location.origin);
    if (!safeUrl) return;

    event.preventDefault();
    if (searchDebounceTimer !== null) {
      window.clearTimeout(searchDebounceTimer);
      searchDebounceTimer = null;
    }

    void applyCatalogUpdate(safeUrl, {
      pushHistory: true,
      syncSearchInput: true,
      closeMobileDrawer: false,
      fallbackToNavigation: true,
    });
  });

  // 2. Intercept search submission (Enter / submit icon) + debounced live search as user types.
  if (searchForm) {
    searchForm.addEventListener('submit', (event) => {
      const safeUrl = buildCatalogFormUrl(searchForm, window.location.origin);
      if (!safeUrl) return;
      event.preventDefault();
      if (searchDebounceTimer !== null) {
        window.clearTimeout(searchDebounceTimer);
        searchDebounceTimer = null;
      }
      void applyCatalogUpdate(safeUrl, {
        pushHistory: true,
        syncSearchInput: false,
        closeMobileDrawer: false,
        fallbackToNavigation: true,
      });
    });

    searchInput?.addEventListener('input', () => {
      if (searchDebounceTimer !== null) {
        window.clearTimeout(searchDebounceTimer);
      }
      const hasQuery = Boolean(searchInput.value.trim());
      searchInput.classList.toggle('pr-10', hasQuery);
      searchInput.classList.toggle('pr-3', !hasQuery);
      searchInput.classList.toggle('sm:pr-4', !hasQuery);

      searchDebounceTimer = window.setTimeout(() => {
        searchDebounceTimer = null;
        const safeUrl = buildCatalogFormUrl(searchForm, window.location.origin);
        if (!safeUrl) return;
        void applyCatalogUpdate(safeUrl, {
          pushHistory: true,
          syncSearchInput: false,
          closeMobileDrawer: false,
          fallbackToNavigation: false,
        });
      }, SEARCH_DEBOUNCE_MS);
    });
  }

  // 3. Intercept Mobile Category Selector & Sort selector changes via event delegation.
  root.addEventListener('change', (event) => {
    if (!(event.target instanceof HTMLSelectElement)) return;

    if (event.target.matches('[data-catalog-category-select="true"]')) {
      const selectedOption = event.target.selectedOptions[0];
      const safeUrl = parseSafeCatalogUrl(event.target.value, window.location.origin);
      if (!safeUrl) return;
      if (selectedOption?.dataset.fullNav === 'true') {
        window.location.assign(safeUrl.href);
        return;
      }
      void applyCatalogUpdate(safeUrl, {
        pushHistory: true,
        syncSearchInput: true,
        closeMobileDrawer: false,
        fallbackToNavigation: true,
      });
      return;
    }

    if (!event.target.matches('[data-auto-submit-select="true"]')) return;
    const form = event.target.closest('form');
    if (!form) return;
    const safeUrl = buildCatalogFormUrl(form, window.location.origin);
    if (!safeUrl) return;

    void applyCatalogUpdate(safeUrl, {
      pushHistory: true,
      syncSearchInput: false,
      closeMobileDrawer: false,
      fallbackToNavigation: true,
    });
  });

  // 4. Support browser Back / Forward navigation seamlessly without full-page reload.
  window.addEventListener('popstate', () => {
    const safeUrl = parseSafeCatalogUrl(window.location.href, window.location.origin);
    if (!safeUrl) return;
    void applyCatalogUpdate(safeUrl, {
      pushHistory: false,
      syncSearchInput: true,
      closeMobileDrawer: false,
      fallbackToNavigation: true,
    });
  });
}
