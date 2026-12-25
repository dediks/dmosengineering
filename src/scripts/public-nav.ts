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

import { initCatalogLiveFilter } from './catalog-live';

function initMegaMenus(): void {
  const header = document.querySelector<HTMLElement>('.dmo-site-header');
  const menus = Array.from(document.querySelectorAll<HTMLElement>('[data-mega-menu]'));
  if (menus.length === 0) return;

  const syncHeaderState = (): void => {
    if (!header) return;
    const anyOpen = menus.some((menu) => {
      const panel = menu.querySelector<HTMLElement>('[data-mega-panel]');
      return panel !== null && !panel.hidden;
    });
    header.dataset.megaOpen = anyOpen ? 'true' : 'false';
  };

  const closeAll = (except?: HTMLElement): void => {
    menus.forEach((menu) => {
      if (menu === except) return;
      const trigger = menu.querySelector<HTMLButtonElement>('[data-mega-trigger]');
      const panel = menu.querySelector<HTMLElement>('[data-mega-panel]');
      if (trigger) trigger.setAttribute('aria-expanded', 'false');
      if (panel) panel.hidden = true;
    });
    syncHeaderState();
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
      syncHeaderState();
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
    const isId = document.documentElement.lang === 'id';
    const openLabel = isId ? 'Tutup' : 'Close';
    const closedLabel = 'Menu';
    const openAriaLabel = isId ? 'Tutup menu navigasi' : 'Close navigation menu';
    const closedAriaLabel = isId ? 'Buka menu navigasi' : 'Open navigation menu';
    const labelEl = mobileToggle.querySelector<HTMLElement>('[data-mobile-nav-label]');
    const menuIcon = mobileToggle.querySelector<SVGElement>('[data-mobile-nav-icon="menu"]');
    const closeIcon = mobileToggle.querySelector<SVGElement>('[data-mobile-nav-icon="close"]');
    const syncToggle = (open: boolean): void => {
      mobileToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      const ariaLabel = open ? openAriaLabel : closedAriaLabel;
      mobileToggle.setAttribute('aria-label', ariaLabel);
      mobileToggle.title = ariaLabel;
      if (labelEl) {
        labelEl.textContent = open ? openLabel : closedLabel;
      }
      menuIcon?.classList.toggle('hidden', open);
      closeIcon?.classList.toggle('hidden', !open);
      document.body.classList.toggle('overflow-hidden', open);
      if (header) header.dataset.mobileOpen = open ? 'true' : 'false';
    };
    const closeMobile = (): void => {
      mobileDrawer.hidden = true;
      syncToggle(false);
    };
    mobileToggle.addEventListener('click', () => {
      const opening = Boolean(mobileDrawer.hidden);
      mobileDrawer.hidden = !opening;
      syncToggle(opening);
    });
    mobileDrawer.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', closeMobile);
    });
    window.addEventListener('resize', () => {
      if (window.innerWidth >= 1024 && !mobileDrawer.hidden) {
        closeMobile();
      }
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !mobileDrawer.hidden) {
        closeMobile();
      }
    });
  }
}

function initProductGallery(): void {
  const root = document.querySelector<HTMLElement>('[data-product-gallery]');
  if (!root || root.dataset.boundGallery === 'true') return;
  root.dataset.boundGallery = 'true';

  const mainImg = root.querySelector<HTMLImageElement>('[data-gallery-main-img]');
  const mainCaption = root.querySelector<HTMLElement>('[data-gallery-main-caption]');
  const thumbs = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-gallery-thumb]'));
  if (!mainImg || thumbs.length === 0) return;

  thumbs.forEach((btn) => {
    btn.addEventListener('click', () => {
      const src = btn.dataset.gallerySrc ?? '';
      if (!isSafeRelativeHref(src)) return;
      const alt = btn.dataset.galleryAlt ?? '';
      const roleLabel = btn.dataset.galleryCaption ?? '';
      const width = Number(btn.dataset.galleryWidth ?? '');
      const height = Number(btn.dataset.galleryHeight ?? '');

      mainImg.src = src;
      mainImg.alt = alt;
      if (Number.isFinite(width) && width > 0) mainImg.width = width;
      if (Number.isFinite(height) && height > 0) mainImg.height = height;
      if (mainCaption) {
        mainCaption.textContent = roleLabel;
      }

      thumbs.forEach((t) => {
        const active = t === btn;
        t.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    });
  });
}

function initGlobalSearch(): void {
  const dialog = document.getElementById('dmo-global-search-dialog');
  if (!(dialog instanceof HTMLDialogElement) || dialog.dataset.boundSearch === 'true') return;
  dialog.dataset.boundSearch = 'true';

  const input = dialog.querySelector<HTMLInputElement>('[data-search-input]');
  const resultsBox = dialog.querySelector<HTMLElement>('[data-search-results]');
  const statusEl = dialog.querySelector<HTMLElement>('[data-search-status]');
  const quickLinks = dialog.querySelector<HTMLElement>('[data-search-quicklinks]');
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
    title.className = 'px-3 text-xs font-medium uppercase tracking-[0.14em] text-[var(--brand-eucalyptus)]';
    title.textContent = heading;
    section.appendChild(title);

    const list = document.createElement('ul');
    list.className = 'space-y-0.5';

    items.forEach((item) => {
      if (!isSafeRelativeHref(item.href)) return;
      const li = document.createElement('li');
      const link = document.createElement('a');
      link.href = item.href;
      link.className = 'group flex items-center justify-between gap-3 rounded-md px-3 py-2.5 text-sm transition-colors hover:bg-[var(--surface-stone)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-accent)]';

      const name = document.createElement('span');
      name.className = 'min-w-0 truncate font-semibold text-[var(--foreground)]';
      name.textContent = item.title;

      const sub = document.createElement('span');
      sub.className = 'tabular-specs shrink-0 text-xs text-[var(--foreground-muted)]';
      sub.textContent = item.subtitle;

      link.append(name, sub);
      link.addEventListener('click', () => dialog.close('navigate'));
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
      if (query.length === 0) {
        statusEl.textContent = '';
        statusEl.hidden = true;
        if (quickLinks) quickLinks.hidden = false;
      } else {
        statusEl.textContent = msgMin;
        statusEl.hidden = false;
        if (quickLinks) quickLinks.hidden = true;
      }
      return;
    }

    const controller = new AbortController();
    activeController = controller;
    setBusy(true);
    statusEl.textContent = '';
    statusEl.hidden = true;
    if (quickLinks) quickLinks.hidden = true;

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
        statusEl.hidden = false;
      } else {
        resultsBox.replaceChildren(...groups);
        statusEl.textContent = '';
        statusEl.hidden = true;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      resultsBox.replaceChildren();
      statusEl.textContent = msgError;
      statusEl.hidden = false;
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

function initHeroCarousel(): void {
  const carousel = document.querySelector<HTMLElement>('[data-hero-carousel]');
  if (!carousel || carousel.dataset.boundHero === 'true') return;
  carousel.dataset.boundHero = 'true';

  const slides = Array.from(carousel.querySelectorAll<HTMLElement>('[data-hero-slide]'));
  const segments = Array.from(carousel.querySelectorAll<HTMLButtonElement>('[data-hero-segment]'));
  const toggle = carousel.querySelector<HTMLButtonElement>('[data-hero-toggle]');
  if (slides.length <= 1 || segments.length !== slides.length) return;

  // Auto-advance loops continuously driven by the CSS progress animation (`animationend`), so
  // the visual progress bar and slide transitions stay in sync. Hovering or clicking a slide tab
  // never pauses playback; it pauses only when explicitly stopped via the Pause/Play button or
  // while scrolled out of view. Under prefers-reduced-motion, CSS stops the animation naturally.
  const PROGRESS_ANIMATION = 'dmo-hero-progress';
  let current = 0;
  const pauseReasons = new Set<'offscreen' | 'user'>();

  const syncPaused = (): void => {
    carousel.dataset.heroPaused = pauseReasons.size > 0 ? 'true' : 'false';
    if (toggle) {
      const userPaused = pauseReasons.has('user');
      const label = (userPaused ? toggle.dataset.labelPlay : toggle.dataset.labelPause) ?? '';
      toggle.dataset.state = userPaused ? 'paused' : 'playing';
      toggle.setAttribute('aria-label', label);
      toggle.title = label;
    }
  };

  const pause = (reason: 'offscreen' | 'user'): void => {
    pauseReasons.add(reason);
    syncPaused();
  };

  const resume = (reason: 'offscreen' | 'user'): void => {
    pauseReasons.delete(reason);
    syncPaused();
  };

  const goTo = (index: number): void => {
    current = (index + slides.length) % slides.length;
    slides.forEach((slide, idx) => {
      const active = idx === current;
      slide.dataset.slideActive = active ? 'true' : 'false';
      slide.setAttribute('aria-hidden', active ? 'false' : 'true');
      slide.querySelectorAll('a, button').forEach((el) => {
        if (active) {
          el.removeAttribute('tabindex');
        } else {
          el.setAttribute('tabindex', '-1');
        }
      });
    });

    segments.forEach((seg, idx) => {
      const active = idx === current;
      if (active) {
        // Force reflow so the pure CSS progress animation always restarts cleanly from 0.
        seg.setAttribute('aria-selected', 'false');
        void seg.offsetWidth;
      }
      seg.setAttribute('aria-selected', active ? 'true' : 'false');
      seg.tabIndex = active ? 0 : -1;
    });
  };

  carousel.addEventListener('animationend', (event) => {
    if (event.animationName !== PROGRESS_ANIMATION) return;
    const target = event.target instanceof Element ? event.target.closest('[data-hero-segment]') : null;
    if (!target || target.getAttribute('aria-selected') !== 'true') return;
    goTo(current + 1);
  });

  segments.forEach((seg, idx) => {
    seg.addEventListener('click', () => goTo(idx));
  });

  toggle?.addEventListener('click', () => {
    if (pauseReasons.has('user')) {
      resume('user');
    } else {
      pause('user');
    }
  });

  // Tablist keyboard pattern: arrows / Home / End move between tabs and keep focus on the tab row.
  carousel.addEventListener('keydown', (event) => {
    if (!(event.target instanceof HTMLElement) || !event.target.matches('[data-hero-segment]')) return;
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = current + 1;
    else if (event.key === 'ArrowLeft') next = current - 1;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = slides.length - 1;
    if (next === null) return;
    event.preventDefault();
    goTo(next);
    segments[current]?.focus();
  });

  // Horizontal touch swipe support for mobile/tablet carousels (passive listeners keep vertical scroll smooth).
  let touchStartX = 0;
  let touchStartY = 0;
  let touchStartAt = 0;
  let trackingSwipe = false;

  carousel.addEventListener(
    'touchstart',
    (event) => {
      if (event.touches.length !== 1) {
        trackingSwipe = false;
        return;
      }
      if (event.target instanceof Element && event.target.closest('button, a')) {
        trackingSwipe = false;
        return;
      }
      const touch = event.touches[0];
      if (!touch) return;
      touchStartX = touch.clientX;
      touchStartY = touch.clientY;
      touchStartAt = Date.now();
      trackingSwipe = true;
    },
    { passive: true },
  );

  carousel.addEventListener(
    'touchend',
    (event) => {
      if (!trackingSwipe) return;
      trackingSwipe = false;
      const touch = event.changedTouches[0];
      if (!touch) return;
      const dx = touch.clientX - touchStartX;
      const dy = touch.clientY - touchStartY;
      const elapsed = Date.now() - touchStartAt;
      if (elapsed <= 700 && Math.abs(dx) >= 44 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        goTo(dx < 0 ? current + 1 : current - 1);
      }
    },
    { passive: true },
  );

  carousel.addEventListener(
    'touchcancel',
    () => {
      trackingSwipe = false;
    },
    { passive: true },
  );

  // Hold the slideshow while the hero is scrolled out of view so visitors never miss a slide.
  if (typeof IntersectionObserver === 'function') {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            resume('offscreen');
          } else {
            pause('offscreen');
          }
        });
      },
      { threshold: 0.25 },
    );
    observer.observe(carousel);
  }

  goTo(0);
  syncPaused();
}

function initSearchToolbars(): void {
  const containers = document.querySelectorAll<HTMLElement>('[data-search-toolbar-form]');
  containers.forEach((container) => {
    if (container.dataset.boundToolbar === 'true') return;
    container.dataset.boundToolbar = 'true';

    const toggle = container.querySelector<HTMLButtonElement>('[data-toolbar-filter-toggle]');
    const panel = container.querySelector<HTMLElement>('[data-toolbar-filter-panel]');
    if (!toggle || !panel) return;

    const isDrawer = panel.dataset.toolbarFilterDrawer === 'true';
    const sheet = panel.querySelector<HTMLElement>('[data-toolbar-filter-sheet]');
    const floatingWrap = container.querySelector<HTMLElement>('[data-catalog-floating-filter="true"]');

    const setOpen = (open: boolean, focusToggle = false): void => {
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      panel.classList.toggle('hidden', !open);

      if (isDrawer) {
        panel.classList.toggle('flex', open);
        panel.dataset.drawerOpen = open ? 'true' : 'false';
        if (floatingWrap) {
          floatingWrap.dataset.hiddenByDrawer = open ? 'true' : 'false';
        }
        document.body.classList.toggle('overflow-hidden', open && window.innerWidth < 1024);
        if (sheet) {
          if (open && window.innerWidth < 1024) {
            sheet.setAttribute('role', 'dialog');
            sheet.setAttribute('aria-modal', 'true');
            sheet.setAttribute('aria-labelledby', 'catalog-filter-heading');
          } else {
            sheet.removeAttribute('role');
            sheet.removeAttribute('aria-modal');
            sheet.removeAttribute('aria-labelledby');
          }
        }
      }

      if (open) {
        const firstControl = Array.from(
          panel.querySelectorAll<HTMLElement>('select, input, a, button'),
        ).find((el) => el.offsetParent !== null);
        firstControl?.focus();
      } else if (focusToggle) {
        toggle.focus();
      }
    };

    toggle.addEventListener('click', () => {
      const isOpen = toggle.getAttribute('aria-expanded') === 'true';
      setOpen(!isOpen);
    });

    panel.addEventListener('click', (event) => {
      if (!(event.target instanceof Element)) return;
      const hitClose =
        Boolean(event.target.closest('[data-toolbar-filter-close="true"]')) ||
        Boolean(event.target.closest('[data-toolbar-filter-backdrop="true"]'));
      if (hitClose) {
        setOpen(false, true);
      }
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
        setOpen(false, true);
      }
    });

    if (isDrawer) {
      window.addEventListener('resize', () => {
        if (window.innerWidth >= 1024 && toggle.getAttribute('aria-expanded') === 'true') {
          setOpen(false, false);
        }
      });

      const closingCta = document.querySelector<HTMLElement>('[data-catalog-closing-cta="true"]');
      if (floatingWrap && closingCta && typeof IntersectionObserver === 'function') {
        const observer = new IntersectionObserver(
          (entries) => {
            const ctaVisible = entries.some((entry) => entry.isIntersecting);
            floatingWrap.dataset.visible = ctaVisible ? 'false' : 'true';
          },
          { threshold: 0.12 },
        );
        observer.observe(closingCta);
      }
    }
  });
}

function initAutoSubmitSelects(): void {
  const selects = document.querySelectorAll<HTMLSelectElement>('[data-auto-submit-select]');
  selects.forEach((select) => {
    if (select.closest('[data-catalog-root="true"]')) return;
    if (select.dataset.boundAutoSubmit === 'true') return;
    select.dataset.boundAutoSubmit = 'true';

    select.addEventListener('change', () => {
      const form = select.closest('form');
      if (form) form.submit();
    });
  });
}

function initAmp3DLoaders(): void {
  const viewers = document.querySelectorAll<HTMLElement>('[data-amp3d-viewer]');
  if (viewers.length === 0) return;

  const markFallback = (): void => {
    viewers.forEach((viewer) => {
      viewer.dataset.amp3dState = 'fallback';
    });
  };

  // Skip downloading Three.js chunks when WebGL is unavailable or Data Saver is enabled.
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (typeof window === 'undefined' || !('WebGLRenderingContext' in window) || conn?.saveData === true) {
    markFallback();
    return;
  }

  let loaded = false;
  const load = (): void => {
    if (loaded) return;
    loaded = true;
    void import('./amp-3d-viewer')
      .then((mod) => mod.initAmp3DViewers())
      .catch(() => {
        markFallback();
      });
  };

  if (typeof IntersectionObserver === 'function') {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          load();
        }
      },
      { rootMargin: '200px 0px' },
    );
    viewers.forEach((viewer) => observer.observe(viewer));
  } else {
    load();
  }
}

function initProductShowcaseRail(): void {
  const rails = document.querySelectorAll<HTMLElement>('[data-product-rail]');
  rails.forEach((rail) => {
    if (rail.dataset.boundProductRail === 'true') return;
    rail.dataset.boundProductRail = 'true';

    const track = rail.querySelector<HTMLElement>('[data-product-rail-track]');
    const items = Array.from(rail.querySelectorAll<HTMLElement>('[data-product-rail-item]'));
    const dots = Array.from(rail.querySelectorAll<HTMLButtonElement>('[data-product-rail-dot]'));
    if (!track || items.length === 0 || dots.length !== items.length) return;

    const setActive = (activeIndex: number): void => {
      dots.forEach((dot, idx) => {
        const active = idx === activeIndex;
        dot.dataset.active = active ? 'true' : 'false';
        dot.setAttribute('aria-current', active ? 'true' : 'false');
      });
    };

    dots.forEach((dot, idx) => {
      dot.addEventListener('click', () => {
        const target = items[idx];
        if (!target) return;
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        target.scrollIntoView({
          behavior: reducedMotion ? 'auto' : 'smooth',
          block: 'nearest',
          inline: 'start',
        });
        setActive(idx);
      });
    });

    if (typeof IntersectionObserver === 'function') {
      const observer = new IntersectionObserver(
        (entries) => {
          let bestIndex = -1;
          let bestRatio = 0;
          entries.forEach((entry) => {
            if (!entry.isIntersecting || entry.intersectionRatio < 0.55) return;
            const idx = Number((entry.target as HTMLElement).dataset.productRailItem ?? -1);
            if (idx >= 0 && entry.intersectionRatio > bestRatio) {
              bestRatio = entry.intersectionRatio;
              bestIndex = idx;
            }
          });
          if (bestIndex >= 0) {
            setActive(bestIndex);
          }
        },
        { root: track, threshold: [0.55, 0.8] },
      );
      items.forEach((item) => observer.observe(item));
    }
  });
}

function initHeaderScrollState(): void {
  const header = document.querySelector<HTMLElement>('.dmo-site-header');
  if (!header || header.dataset.boundScroll === 'true') return;
  header.dataset.boundScroll = 'true';

  const sync = (): void => {
    header.dataset.scrolled = window.scrollY > 24 ? 'true' : 'false';
  };
  sync();
  window.addEventListener('scroll', sync, { passive: true });
}

if (typeof document !== 'undefined') {
  initHeaderScrollState();
  initMegaMenus();
  initGlobalSearch();
  initSearchToolbars();
  initAutoSubmitSelects();
  initCatalogLiveFilter();
  initProductGallery();
  initHeroCarousel();
  initProductShowcaseRail();
  initAmp3DLoaders();
}
