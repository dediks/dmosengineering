export type SlugRedirectLookup = (
  normalizedOldPath: string,
) => Promise<string | null | undefined> | string | null | undefined;

let activeSlugRedirectLookup: SlugRedirectLookup | null = null;

/**
 * Registers the dynamic `slug_redirects` lookup (backed by PostgreSQL Drizzle ORM in M1.3+).
 */
export function setSlugRedirectLookup(lookup: SlugRedirectLookup): void {
  activeSlugRedirectLookup = lookup;
}

export function resetSlugRedirectLookup(): void {
  activeSlugRedirectLookup = null;
}

export function hasSlugRedirectLookup(): boolean {
  return activeSlugRedirectLookup !== null;
}

/**
 * Validates that a redirect destination is strictly an internal relative path.
 * Blocks protocol-relative `//evil.com`, backslash-prefixed `/\evil.com`, CRLF, and external origins.
 */
export function isSafeInternalRedirectPath(candidate: string): boolean {
  if (typeof candidate !== 'string' || !candidate.startsWith('/')) {
    return false;
  }
  if (candidate.startsWith('//') || candidate.startsWith('/\\') || candidate.includes('\\')) {
    return false;
  }
  if (/[\x00-\x1f\x7f]/.test(candidate)) {
    return false;
  }

  try {
    const base = 'http://127.0.0.1';
    const parsed = new URL(candidate, base);
    return parsed.origin === base && parsed.pathname.startsWith('/');
  } catch {
    return false;
  }
}

export function normalizeLookupPath(pathname: string): string {
  const collapsed = pathname.replace(/\/{2,}/g, '/');
  if (collapsed.length > 1 && collapsed.endsWith('/')) {
    return collapsed.slice(0, -1);
  }
  return collapsed || '/';
}

function appendSafeSearch(targetPath: string, search: string): string {
  if (!search || search === '?') return targetPath;
  if (/[\x00-\x1f\x7f\\]/.test(search)) return targetPath;
  const normalizedSearch = search.startsWith('?') ? search : `?${search}`;
  const candidate = `${targetPath}${normalizedSearch}`;
  return isSafeInternalRedirectPath(candidate) ? candidate : targetPath;
}

/**
 * Canonical default-locale redirect (`PRD Section 5.1` — `prefixDefaultLocale: false`):
 * `/en` -> `/` (`301`), `/en/products/x2500` -> `/products/x2500` (`301`).
 */
export function resolveCanonicalEnRedirect(pathname: string, search: string = ''): string | null {
  if (pathname === '/en' || pathname === '/en/') {
    return appendSafeSearch('/', search);
  }

  if (pathname.startsWith('/en/')) {
    const rawRest = pathname.slice(3);
    if (!isSafeInternalRedirectPath(rawRest)) {
      return null;
    }
    const stripped = normalizeLookupPath(rawRest);
    if (!isSafeInternalRedirectPath(stripped)) {
      return null;
    }
    return appendSafeSearch(stripped, search);
  }

  return null;
}

export function shouldCheckSlugRedirect(pathname: string): boolean {
  if (
    pathname.startsWith('/_astro/') ||
    pathname.startsWith('/_actions/') ||
    pathname.startsWith('/api/') ||
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    pathname.startsWith('/fonts/') ||
    pathname === '/favicon.svg' ||
    pathname === '/favicon-96x96.png' ||
    pathname === '/apple-touch-icon.png' ||
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml'
  ) {
    return false;
  }
  return true;
}

/**
 * Resolves historical renamed entity paths from `slug_redirects` (`FR-01`) into safe `301` targets.
 */
export async function resolveSlugRedirect(
  pathname: string,
  search: string = '',
): Promise<string | null> {
  if (!activeSlugRedirectLookup || !shouldCheckSlugRedirect(pathname)) {
    return null;
  }

  const normalizedOldPath = normalizeLookupPath(pathname);
  const mappedNewPath = await activeSlugRedirectLookup(normalizedOldPath);
  if (!mappedNewPath || typeof mappedNewPath !== 'string') {
    return null;
  }

  const rawTarget = mappedNewPath.trim();
  if (!isSafeInternalRedirectPath(rawTarget)) {
    return null;
  }

  const normalizedNewPath = normalizeLookupPath(rawTarget);
  if (normalizedNewPath === normalizedOldPath || !isSafeInternalRedirectPath(normalizedNewPath)) {
    return null;
  }

  return appendSafeSearch(normalizedNewPath, search);
}
