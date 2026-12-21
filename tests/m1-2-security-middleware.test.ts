import type { APIContext } from 'astro';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SlidingWindowRateLimiter,
  applySecurityHeaders,
  buildContentSecurityPolicy,
  clearEphemeralSecretsForTests,
  createCsrfToken,
  extractSubmittedCsrfToken,
  generateCspNonce,
  generateCsrfSeed,
  isSafeInternalRedirectPath,
  maskEmail,
  maskPhone,
  redactSensitiveData,
  resetSlugRedirectLookup,
  resolveCanonicalEnRedirect,
  resolveClientIp,
  resolveHardenedCookieSpec,
  resolveSecret,
  resolveSlugRedirect,
  sanitizeR2Origin,
  setSlugRedirectLookup,
  verifyCsrfToken,
  verifyRequestOrigin,
} from '../src/lib/security';
import { createSecurityMiddleware } from '../src/middleware';

interface MockCookieEntry {
  value: string;
  options?: Record<string, unknown>;
}

function createMockContext(options: {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: BodyInit | null;
  clientAddress?: string;
  initialCookies?: Record<string, string>;
  locals?: Record<string, unknown>;
}) {
  const cookieJar = new Map<string, MockCookieEntry>();
  for (const [k, v] of Object.entries(options.initialCookies ?? {})) {
    cookieJar.set(k, { value: v });
  }

  const desiredMethod = options.method ?? 'GET';
  const fetchSafeMethod = desiredMethod === 'TRACE' ? 'GET' : desiredMethod;
  const request = new Request(options.url, {
    method: fetchSafeMethod,
    headers: options.headers,
    body: options.body ?? null,
  });
  if (desiredMethod === 'TRACE') {
    Object.defineProperty(request, 'method', { value: 'TRACE' });
  }

  const cookies = {
    get(name: string) {
      const hit = cookieJar.get(name);
      return hit ? { value: hit.value } : undefined;
    },
    set(name: string, value: string, cookieOpts?: Record<string, unknown>) {
      cookieJar.set(name, { value, options: cookieOpts });
    },
    delete(name: string) {
      cookieJar.delete(name);
    },
    has(name: string) {
      return cookieJar.has(name);
    },
  };

  const context = {
    request,
    url: new URL(options.url),
    clientAddress: options.clientAddress ?? '127.0.0.1',
    cookies,
    locals: { ...(options.locals ?? {}) },
  } as unknown as APIContext;

  return { context, cookieJar, request };
}

afterEach(() => {
  resetSlugRedirectLookup();
  clearEphemeralSecretsForTests();
  vi.restoreAllMocks();
});

describe('M1.2 — Secret Resolution (No Hardcoded Fallbacks)', () => {
  it('fails closed in production when SESSION_SECRET or CSRF_PUBLIC_SECRET is missing or too short', () => {
    expect(() =>
      resolveSecret('SESSION_SECRET', { NODE_ENV: 'production', SESSION_SECRET: '' }),
    ).toThrow(/Mandatory secret SESSION_SECRET/);

    expect(() =>
      resolveSecret('CSRF_PUBLIC_SECRET', {
        NODE_ENV: 'production',
        CSRF_PUBLIC_SECRET: 'too-short-secret',
      }),
    ).toThrow(/at least 32 characters/);

    const validKey = resolveSecret('SESSION_SECRET', {
      NODE_ENV: 'production',
      SESSION_SECRET: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6',
    });
    expect(validKey.byteLength).toBe(32);
  });

  it('generates an ephemeral CSPRNG secret in local dev/test without logging secret material', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const key1 = resolveSecret('CSRF_PUBLIC_SECRET', { NODE_ENV: 'test' });
    const key2 = resolveSecret('CSRF_PUBLIC_SECRET', { NODE_ENV: 'test' });

    expect(key1.byteLength).toBe(32);
    expect(key1.equals(key2)).toBe(true);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]?.[0]).not.toContain(key1.toString('hex'));
  });
});

describe('M1.2 — Nonce Content-Security-Policy & Hardened HTTP Headers', () => {
  it('generates unique 128-bit CSP nonces and builds strict production CSP with zero unsafe-inline', () => {
    const nonceA = generateCspNonce();
    const nonceB = generateCspNonce();
    expect(nonceA).not.toBe(nonceB);

    const csp = buildContentSecurityPolicy({
      nonce: nonceA,
      r2PublicMediaUrl: 'https://cdn.dmoengineering.com/media-prefix',
      isDev: false,
    });

    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain(`script-src 'self' 'nonce-${nonceA}'`);
    expect(csp).toContain(`style-src 'self' 'nonce-${nonceA}'`);
    expect(csp).toContain("img-src 'self' data: https://cdn.dmoengineering.com");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain('unsafe-eval');

    // In `astro dev`, style-src must omit nonce so browsers honor `'unsafe-inline'` for Vite HMR
    // style tags, while `script-src` remains strictly nonced without `'unsafe-inline'`.
    const devCsp = buildContentSecurityPolicy({ nonce: nonceB, isDev: true });
    expect(devCsp).toContain(`script-src 'self' 'nonce-${nonceB}'`);
    expect(devCsp).toContain("style-src 'self' 'unsafe-inline'");
    expect(devCsp).not.toContain(`style-src 'self' 'nonce-${nonceB}'`);
    expect(devCsp).toContain("connect-src 'self' ws://127.0.0.1:* ws://localhost:*");
  });

  it('rejects wildcard, credentialed, or non-HTTPS remote R2 origins in CSP img-src', () => {
    expect(sanitizeR2Origin('https://*.dmoengineering.com')).toBeNull();
    expect(sanitizeR2Origin('http://cdn.dmoengineering.com')).toBeNull();
    expect(sanitizeR2Origin('https://user:pass@cdn.dmoengineering.com')).toBeNull();
    expect(sanitizeR2Origin('https://cdn.dmoengineering.com')).toBe(
      'https://cdn.dmoengineering.com',
    );
  });

  it('applies anti-clickjacking, nosniff, HSTS, no-store on /admin, and strips wildcard CORS', () => {
    const headers = new Headers({ 'Access-Control-Allow-Origin': '*' });
    applySecurityHeaders(headers, {
      nonce: generateCspNonce(),
      pathname: '/admin/products',
      isHttps: true,
      isDev: false,
    });

    expect(headers.get('X-Frame-Options')).toBe('DENY');
    expect(headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(headers.get('Permissions-Policy')).toContain('camera=()');
    expect(headers.get('Strict-Transport-Security')).toContain('max-age=31536000');
    expect(headers.get('Cache-Control')).toBe('no-store, no-cache, must-revalidate');
    expect(headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});

describe('M1.2 — CSRF Token, Hardened Cookie Naming & Strict Origin Check', () => {
  it('enforces __Host- cookie prefix on HTTPS/prod and fails closed on non-localhost HTTP', () => {
    const prodSpec = resolveHardenedCookieSpec(
      'session',
      new URL('https://dmoengineering.com/admin'),
      true,
    );
    expect(prodSpec.name).toBe('__Host-session');
    expect(prodSpec.options.secure).toBe(true);
    expect(prodSpec.options.httpOnly).toBe(true);
    expect(prodSpec.options.sameSite).toBe('lax');
    expect('domain' in prodSpec.options).toBe(false);

    const localSpec = resolveHardenedCookieSpec(
      'csrf',
      new URL('http://127.0.0.1:4321/'),
      false,
    );
    expect(localSpec.name).toBe('dmo_local_csrf');

    expect(() =>
      resolveHardenedCookieSpec('csrf', new URL('http://192.168.1.50:4321/'), false),
    ).toThrow(/Refusing to issue csrf cookie/);
  });

  it('signs and verifies salted HMAC CSRF tokens in constant time and preserves downstream request body', async () => {
    const key = resolveSecret('CSRF_PUBLIC_SECRET', {
      NODE_ENV: 'test',
      CSRF_PUBLIC_SECRET: '0123456789abcdef0123456789abcdef',
    });
    const seed = generateCsrfSeed();
    const token = createCsrfToken(seed, key);

    expect(verifyCsrfToken(token, seed, key)).toBe(true);
    const tamperedToken = `${token.slice(0, -1)}${token.endsWith('0') ? '1' : '0'}`;
    expect(verifyCsrfToken(tamperedToken, seed, key)).toBe(false);
    expect(verifyCsrfToken(token, generateCsrfSeed(), key)).toBe(false);
    expect(verifyCsrfToken('malformed-token', seed, key)).toBe(false);

    const postReq = new Request('http://127.0.0.1:4321/_actions/submitInquiry', {
      method: 'POST',
      headers: {
        Origin: 'http://127.0.0.1:4321',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ csrf_token: token, companyName: 'Acme Audio OEM' }),
    });

    expect(verifyRequestOrigin(postReq)).toBe(true);
    const extracted = await extractSubmittedCsrfToken(postReq);
    expect(extracted).toBe(token);

    // Downstream handler must still be able to consume original request JSON body!
    const downstreamBody = (await postReq.json()) as { companyName: string };
    expect(downstreamBody.companyName).toBe('Acme Audio OEM');
  });

  it('rejects missing, null, or cross-site Origin headers', () => {
    const noOrigin = new Request('http://127.0.0.1:4321/api/admin/upload', { method: 'POST' });
    const nullOrigin = new Request('http://127.0.0.1:4321/api/admin/upload', {
      method: 'POST',
      headers: { Origin: 'null' },
    });
    const crossOrigin = new Request('http://127.0.0.1:4321/api/admin/upload', {
      method: 'POST',
      headers: { Origin: 'https://attacker.example' },
    });

    expect(verifyRequestOrigin(noOrigin)).toBe(false);
    expect(verifyRequestOrigin(nullOrigin)).toBe(false);
    expect(verifyRequestOrigin(crossOrigin)).toBe(false);
  });
});

describe('M1.2 — Sliding-Window Rate Limiter & Anti-Spoofing IP Resolution', () => {
  it('throttles bursts beyond window limit, computes Retry-After, recovers after window, and caps keys', () => {
    const limiter = new SlidingWindowRateLimiter({ maxTrackedKeys: 3 });
    const baseTime = 1_700_000_000_000;

    for (let i = 0; i < 5; i += 1) {
      const res = limiter.consume('inquiry', '203.0.113.10', baseTime + i * 1000);
      expect(res.allowed).toBe(true);
    }

    const blocked = limiter.consume('inquiry', '203.0.113.10', baseTime + 5_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(890);

    // Advance past 15-minute window
    const recovered = limiter.consume('inquiry', '203.0.113.10', baseTime + 15 * 60_000 + 1);
    expect(recovered.allowed).toBe(true);

    // Bounded memory cap check (maxTrackedKeys = 3)
    limiter.consume('search', '198.51.100.1', baseTime);
    limiter.consume('search', '198.51.100.2', baseTime);
    limiter.consume('search', '198.51.100.3', baseTime);
    limiter.consume('search', '198.51.100.4', baseTime);
    expect(limiter.size).toBeLessThanOrEqual(3);
  });

  it('ignores spoofed X-Forwarded-For unless trustProxy is true and socket peer is loopback', () => {
    const spoofedReq = new Request('http://127.0.0.1:4321/api/search', {
      headers: { 'X-Forwarded-For': '1.2.3.4' },
    });

    expect(resolveClientIp(spoofedReq, '198.51.100.77', false)).toBe('198.51.100.77');
    expect(resolveClientIp(spoofedReq, '198.51.100.77', true)).toBe('198.51.100.77');
    expect(resolveClientIp(spoofedReq, '127.0.0.1', true)).toBe('1.2.3.4');
  });
});

describe('M1.2 — PII Masker & Audit Metadata Redaction', () => {
  it('masks email addresses and phone numbers cleanly without leaking malformed inputs', () => {
    expect(maskEmail('dedik@company.com')).toBe('d***@company.com');
    expect(maskEmail('a@client-oem.co.id')).toBe('a***@client-oem.co.id');
    expect(maskEmail('invalid-raw-string')).toBe('***');
    expect(maskEmail('')).toBe('***');

    expect(maskPhone('+62 812-3456-8910')).toBe('+62 ***-****-8910');
    expect(maskPhone('081234568910')).toBe('***-****-8910');
    expect(maskPhone('123')).toBe('***');
  });

  it('redacts secrets/tokens/hashes and masks PII inside nested audit metadata objects', () => {
    const sanitized = redactSensitiveData({
      action: 'inquiry.create',
      work_email: 'engineer@partner-audio.dk',
      phone: '+45 20 12 34 56',
      password_hash: '$argon2id$v=19$...',
      nested: {
        csrf_secret: 'deadbeef',
        sku: 'DMO-X2500-DSP',
      },
    }) as Record<string, unknown>;

    expect(sanitized.work_email).toBe('e***@partner-audio.dk');
    expect(sanitized.phone).toBe('+45 ***-****-3456');
    expect(sanitized.password_hash).toBe('[REDACTED]');
    expect((sanitized.nested as Record<string, unknown>).csrf_secret).toBe('[REDACTED]');
    expect((sanitized.nested as Record<string, unknown>).sku).toBe('DMO-X2500-DSP');
  });
});

describe('M1.2 — Canonical /en/* & 301 Slug Redirects with Open-Redirect Protection', () => {
  it('redirects /en and /en/* to canonical unprefixed paths without touching /engineering', () => {
    expect(resolveCanonicalEnRedirect('/en')).toBe('/');
    expect(resolveCanonicalEnRedirect('/en/', '?q=dsp')).toBe('/?q=dsp');
    expect(resolveCanonicalEnRedirect('/en/products/x2500', '?tab=specs')).toBe(
      '/products/x2500?tab=specs',
    );
    expect(resolveCanonicalEnRedirect('/en//evil.example')).toBeNull();
    expect(resolveCanonicalEnRedirect('/engineering')).toBeNull();
  });

  it('resolves 301 slug_redirects while blocking self-loops, //evil.com, and backslash /\\evil.com', async () => {
    expect(isSafeInternalRedirectPath('/products/new-slug')).toBe(true);
    expect(isSafeInternalRedirectPath('//evil.example/phish')).toBe(false);
    expect(isSafeInternalRedirectPath('/\\evil.example/phish')).toBe(false);
    expect(isSafeInternalRedirectPath('https://evil.example')).toBe(false);

    const table = new Map<string, string>([
      ['/products/amps/old-x2000', '/products/amps/dmo-x2500'],
      ['/products/self-loop', '/products/self-loop'],
      ['/products/malicious', '//evil.example/attack'],
    ]);
    setSlugRedirectLookup((oldPath) => table.get(oldPath) ?? null);

    expect(await resolveSlugRedirect('/products/amps/old-x2000/', '?ref=pdf')).toBe(
      '/products/amps/dmo-x2500?ref=pdf',
    );
    expect(await resolveSlugRedirect('/products/self-loop')).toBeNull();
    expect(await resolveSlugRedirect('/products/malicious')).toBeNull();
  });
});

describe('M1.2 — Central Astro Security Middleware Pipeline Integration', () => {
  const testEnv = {
    NODE_ENV: 'test',
    CSRF_PUBLIC_SECRET: '0123456789abcdef0123456789abcdef0123456789abcdef',
    R2_PUBLIC_MEDIA_URL: 'https://cdn.dmoengineering.com',
  };

  it('blocks disallowed HTTP methods (PUT, DELETE, TRACE) with 405 and security headers', async () => {
    const middleware = createSecurityMiddleware({ env: testEnv, isDev: false });
    for (const method of ['PUT', 'DELETE', 'PATCH', 'TRACE', 'OPTIONS']) {
      const { context } = createMockContext({
        url: 'http://127.0.0.1:4321/api/admin/upload',
        method,
      });
      const res = await middleware(context, async () => new Response('should-not-run'));
      expect(res.status).toBe(405);
      expect(res.headers.get('Allow')).toBe('GET, POST, HEAD');
      expect(res.headers.get('X-Frame-Options')).toBe('DENY');
      expect(res.headers.get('Cache-Control')).toContain('no-store');
    }
  });

  it('handles 301 canonical /en/* and slug_redirects in middleware with security headers', async () => {
    setSlugRedirectLookup((oldPath) =>
      oldPath === '/products/legacy-amp' ? '/products/dmo-x2500' : null,
    );
    const middleware = createSecurityMiddleware({ env: testEnv, isDev: false });

    const enMock = createMockContext({ url: 'http://127.0.0.1:4321/en/solutions/oem' });
    const enRes = await middleware(enMock.context, async () => new Response('ok'));
    expect(enRes.status).toBe(301);
    expect(enRes.headers.get('Location')).toBe('/solutions/oem');
    expect(enRes.headers.get('X-Content-Type-Options')).toBe('nosniff');

    const slugMock = createMockContext({ url: 'http://127.0.0.1:4321/products/legacy-amp' });
    const slugRes = await middleware(slugMock.context, async () => new Response('ok'));
    expect(slugRes.status).toBe(301);
    expect(slugRes.headers.get('Location')).toBe('/products/dmo-x2500');
  });

  it('enforces CSRF cookie + token + Origin on POST while letting valid requests consume JSON body', async () => {
    const middleware = createSecurityMiddleware({ env: testEnv, isDev: false });

    // Step 1: Visitor loads GET /contact -> receives HttpOnly CSRF cookie and locals.csrfToken
    const getMock = createMockContext({ url: 'http://127.0.0.1:4321/contact' });
    const getRes = await middleware(getMock.context, async () => new Response('contact-page'));
    expect(getRes.status).toBe(200);

    const csrfSeed = getMock.cookieJar.get('dmo_local_csrf')?.value;
    const issuedToken = getMock.context.locals.csrfToken;
    expect(csrfSeed).toBeDefined();
    expect(issuedToken).toBeDefined();

    // Step 2: Attacker POST without CSRF token -> 403
    const missingCsrfMock = createMockContext({
      url: 'http://127.0.0.1:4321/_actions/submitInquiry',
      method: 'POST',
      headers: {
        Origin: 'http://127.0.0.1:4321',
        'Content-Type': 'application/json',
      },
      initialCookies: { dmo_local_csrf: csrfSeed! },
      body: JSON.stringify({ message: 'Missing token' }),
    });
    const missingRes = await middleware(
      missingCsrfMock.context,
      async () => new Response('should-not-execute'),
    );
    expect(missingRes.status).toBe(403);

    // Step 3: Legitimate POST with matching Origin, CSRF cookie, and valid CSRF token -> 200
    const validPostMock = createMockContext({
      url: 'http://127.0.0.1:4321/_actions/submitInquiry',
      method: 'POST',
      headers: {
        Origin: 'http://127.0.0.1:4321',
        'Content-Type': 'application/json',
      },
      initialCookies: { dmo_local_csrf: csrfSeed! },
      body: JSON.stringify({ csrf_token: issuedToken, company: 'Nordic Sound Labs' }),
    });

    const okRes = await middleware(validPostMock.context, async () => {
      const payload = (await validPostMock.request.json()) as { company: string };
      return new Response(JSON.stringify({ savedCompany: payload.company }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    expect(okRes.status).toBe(200);
    const json = (await okRes.json()) as { savedCompany: string };
    expect(json.savedCompany).toBe('Nordic Sound Labs');
  });

  it('throttles excessive API requests with 429 + Retry-After and sanitizes unhandled route crashes to generic 500', async () => {
    const limiter = new SlidingWindowRateLimiter();
    const middleware = createSecurityMiddleware({
      env: testEnv,
      rateLimiter: limiter,
      isDev: false,
    });

    for (let i = 0; i < 30; i += 1) {
      const { context } = createMockContext({
        url: 'http://127.0.0.1:4321/api/downloads/doc-uuid',
      });
      const res = await middleware(context, async () => new Response('pdf-stream'));
      expect(res.status).toBe(200);
    }

    const { context: burstCtx } = createMockContext({
      url: 'http://127.0.0.1:4321/api/downloads/doc-uuid',
    });
    const throttledRes = await middleware(burstCtx, async () => new Response('pdf-stream'));
    expect(throttledRes.status).toBe(429);
    expect(throttledRes.headers.get('Retry-After')).toBeTruthy();

    // Unhandled exception fail-safe check (never leaks SQL/internal message)
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { context: crashCtx } = createMockContext({ url: 'http://127.0.0.1:4321/api/media/1' });
    const crashRes = await middleware(crashCtx, async () => {
      throw new Error('SELECT * FROM secret_internal_table WHERE id = 1');
    });
    expect(crashRes.status).toBe(500);
    const crashBody = await crashRes.text();
    expect(crashBody).not.toContain('secret_internal_table');
    expect(errSpy).toHaveBeenCalledTimes(1);
  });
});
