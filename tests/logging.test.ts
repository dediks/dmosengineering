import type { APIContext } from 'astro';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  assertSafeLogDirectory,
  createAppLogger,
  DailyFileWriter,
  formatLocalDateStamp,
  formatLogEntry,
  resolveDefaultLogDir,
  resolveLoggerConfig,
  sanitizeFilePrefix,
  sanitizeLogText,
} from '../src/lib/logging';
import createAstroDailyLogDestination from '../src/lib/logging/astro-destination';
import { createSecurityMiddleware } from '../src/middleware';

const createdTempDirs: string[] = [];

async function makeTempLogDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dmos-logging-test-'));
  createdTempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  vi.restoreAllMocks();
  while (createdTempDirs.length > 0) {
    const dir = createdTempDirs.pop();
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
});

describe('Laravel-Style Daily Backend Logging', () => {
  it('writes formatted daily log files and rotates cleanly across dates', async () => {
    const tempDir = await makeTempLogDir();
    let currentTime = new Date(2026, 11, 27, 23, 59, 50);

    const logger = createAppLogger({
      channel: 'daily',
      level: 'info',
      dailyDays: 14,
      logDir: tempDir,
      envName: 'production',
      now: () => currentTime,
    });

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});

    logger.info('Server boot completed', { port: 4321 });
    logger.error('[db] Connection timeout', { requestId: 'req_123456' }, new Error('ECONNREFUSED'));

    currentTime = new Date(2026, 11, 28, 0, 0, 5);
    logger.warning('Slow query detected', { durationMs: 850 });
    await logger.flush();

    // `daily` channel writes to disk only without duplicating to console.
    expect(errSpy).not.toHaveBeenCalled();
    expect(infoSpy).not.toHaveBeenCalled();

    const day1Path = path.join(tempDir, 'app-2026-12-27.log');
    const day2Path = path.join(tempDir, 'app-2026-12-28.log');

    const day1Content = await fs.readFile(day1Path, 'utf8');
    const day2Content = await fs.readFile(day2Path, 'utf8');

    expect(day1Content).toContain('production.INFO: Server boot completed {"port":4321}');
    expect(day1Content).toContain('production.ERROR: [db] Connection timeout');
    expect(day1Content).toContain('"requestId":"req_123456"');
    expect(day1Content).toContain('"errorMessage":"ECONNREFUSED"');
    expect(day1Content).toContain('[stacktrace]');

    expect(day2Content).toContain('production.WARNING: Slow query detected {"durationMs":850}');
  });

  it('supports single, stack, stderr, and null channels with PSR-3 level filtering', async () => {
    const tempDir = await makeTempLogDir();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});

    // stack = daily file + console
    const stackLogger = createAppLogger({
      channel: 'stack',
      level: 'warning',
      logDir: tempDir,
      envName: 'production',
      now: () => new Date(2026, 11, 27, 10, 0, 0),
    });

    stackLogger.debug('ignored debug');
    stackLogger.info('ignored info');
    stackLogger.warning('disk threshold reached', { percent: 85 });
    stackLogger.critical(
      'database pool exhausted',
      { pool: 'primary' },
      new Error('connect ECONNREFUSED 127.0.0.1:5432'),
    );
    await stackLogger.flush();

    expect(infoSpy).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(errSpy).toHaveBeenCalledTimes(1);
    // Console stays compact and omits internal ports/stacks; private daily file gets full stack.
    expect(String(errSpy.mock.calls[0]?.[0])).not.toContain('5432');
    expect(String(errSpy.mock.calls[0]?.[0])).not.toContain('[stacktrace]');

    const stackLog = await fs.readFile(path.join(tempDir, 'app-2026-12-27.log'), 'utf8');
    expect(stackLog).not.toContain('ignored debug');
    expect(stackLog).not.toContain('ignored info');
    expect(stackLog).toContain('production.WARNING: disk threshold reached');
    expect(stackLog).toContain('production.CRITICAL: database pool exhausted');
    expect(stackLog).toContain('ECONNREFUSED 127.0.0.1:5432');
    expect(stackLog).toContain('[stacktrace]');

    // single = app.log
    const singleDir = await makeTempLogDir();
    const singleLogger = createAppLogger({
      channel: 'single',
      level: 'info',
      logDir: singleDir,
      envName: 'development',
    });
    singleLogger.info('Single log line');
    await singleLogger.flush();
    const singleLog = await fs.readFile(path.join(singleDir, 'app.log'), 'utf8');
    expect(singleLog).toContain('development.INFO: Single log line');

    // stderr = console only, no files created
    const stderrDir = await makeTempLogDir();
    const stderrLogger = createAppLogger({
      channel: 'stderr',
      level: 'error',
      logDir: stderrDir,
    });
    stderrLogger.error('Only stderr');
    await stderrLogger.flush();
    expect(await fs.readdir(stderrDir)).toEqual([]);

    // null = completely silent
    const nullDir = await makeTempLogDir();
    const nullLogger = createAppLogger({
      channel: 'null',
      level: 'debug',
      logDir: nullDir,
    });
    nullLogger.emergency('Dropped');
    await nullLogger.flush();
    expect(await fs.readdir(nullDir)).toEqual([]);
  });

  it('automatically prunes expired daily logs while preserving recent and unrelated files', async () => {
    const tempDir = await makeTempLogDir();
    const today = new Date(2026, 11, 27, 12, 0, 0);

    // Create 16 days old (expired for 14-day retention), 14 days old (expired),
    // 13 days old (kept), today (kept), and an unrelated file (never touched).
    await fs.writeFile(path.join(tempDir, 'app-2026-12-10.log'), 'expired-1\n');
    await fs.writeFile(path.join(tempDir, 'app-2026-12-13.log'), 'expired-2\n');
    await fs.writeFile(path.join(tempDir, 'app-2026-12-14.log'), 'keep-boundary\n');
    await fs.writeFile(path.join(tempDir, 'notes.txt'), 'keep-unrelated\n');

    const writer = new DailyFileWriter({
      logDir: tempDir,
      mode: 'daily',
      retentionDays: 14,
    });

    writer.write('[2026-12-27 12:00:00+07:00] production.INFO: trigger prune\n', today);
    await writer.flush();

    const remaining = (await fs.readdir(tempDir)).sort();
    expect(remaining).toEqual(['app-2026-12-14.log', 'app-2026-12-27.log', 'notes.txt']);
  });

  it('resolves environment configuration cleanly with safe test defaults', () => {
    const testCfg = resolveLoggerConfig({ NODE_ENV: 'test' });
    expect(testCfg.channel).toBe('stderr');
    expect(testCfg.dailyDays).toBe(14);

    const customCfg = resolveLoggerConfig({
      NODE_ENV: 'production',
      LOG_CHANNEL: 'daily',
      LOG_LEVEL: 'warn',
      LOG_DAILY_DAYS: '30',
      PRIVATE_STORAGE_ROOT: '/var/lib/dmosengineering/storage',
    });
    expect(customCfg.channel).toBe('daily');
    expect(customCfg.level).toBe('warning');
    expect(customCfg.dailyDays).toBe(30);
    expect(customCfg.logDir).toBe(path.resolve('/var/lib/dmosengineering/storage', 'logs'));

    expect(
      resolveDefaultLogDir({
        NODE_ENV: 'production',
        LOG_DIR: '/tmp/custom-dmos-logs',
        PRIVATE_STORAGE_ROOT: '/var/lib/dmosengineering/storage',
      }),
    ).toBe(path.resolve('/tmp/custom-dmos-logs'));
  });
});

describe('Logging Security Hardening (Zero-PII, Anti-Injection, Path Safety)', () => {
  it('refuses log directories inside public/ and invalid file prefixes', () => {
    expect(() => assertSafeLogDirectory('./public')).toThrow(/outside public/);
    expect(() => assertSafeLogDirectory('./public/logs')).toThrow(/outside public/);
    expect(() => sanitizeFilePrefix('../escape')).toThrow(/Invalid log file prefix/);
    expect(() => sanitizeFilePrefix('app/sub')).toThrow(/Invalid log file prefix/);
    expect(sanitizeFilePrefix('app')).toBe('app');
  });

  it('redacts secrets, credentials, JWTs, DB URIs, emails, and phones in messages, errors, and context', () => {
    const rawErr = new Error(
      'Failed connecting to postgresql://dmos_app:SuperSecret99!@127.0.0.1:5432/dmos with Bearer tok_secret_value_123456 for dedik@dmosengineering.com',
    );
    const formatted = formatLogEntry({
      timestamp: new Date(2026, 11, 27, 18, 0, 0),
      env: 'production',
      level: 'error',
      message:
        'Auth failed password=MySecretPass123 jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3OCJ9.abc123def456',
      context: {
        email: 'sales@company.example',
        phone: '+62 812-3456-8910',
        csrfToken: 'csrf-secret-value',
        password: 'plain-password',
        authorization: 'Bearer abcdef1234567890',
        safeField: 'kept',
      },
      error: rawErr,
    });

    expect(formatted).not.toContain('SuperSecret99!');
    expect(formatted).not.toContain('tok_secret_value_123456');
    expect(formatted).not.toContain('MySecretPass123');
    expect(formatted).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(formatted).not.toContain('csrf-secret-value');
    expect(formatted).not.toContain('plain-password');
    expect(formatted).not.toContain('abcdef1234567890');
    expect(formatted).not.toContain('dedik@dmosengineering.com');
    expect(formatted).not.toContain('sales@company.example');
    expect(formatted).not.toContain('3456-8910');

    expect(formatted).toContain('postgresql://[REDACTED]@127.0.0.1:5432/dmos');
    expect(formatted).toContain('Bearer [REDACTED]');
    expect(formatted).toContain('[REDACTED_JWT]');
    expect(formatted).toContain('d***@dmosengineering.com');
    expect(formatted).toContain('s***@company.example');
    expect(formatted).toContain('+62 ***-****-8910');
    expect(formatted).toContain('"safeField":"kept"');
  });

  it('neutralizes CRLF and ANSI escape log injection (CWE-117)', () => {
    const injected = 'GET /products\r\n[2026-12-27] production.INFO: Forged admin login\u001b[31m';
    const sanitized = sanitizeLogText(injected);
    expect(sanitized).not.toContain('\n');
    expect(sanitized).not.toContain('\r');
    expect(sanitized).not.toContain('\u001b');
    expect(sanitized).toContain('\\n');
  });

  it('refuses to follow a symlink at the daily log target path (O_NOFOLLOW)', async () => {
    const tempDir = await makeTempLogDir();
    const victimPath = path.join(tempDir, 'victim.txt');
    await fs.writeFile(victimPath, 'ORIGINAL_CONTENT', 'utf8');

    const date = new Date(2026, 11, 27, 12, 0, 0);
    const symlinkTarget = path.join(tempDir, `app-${formatLocalDateStamp(date)}.log`);
    await fs.symlink(victimPath, symlinkTarget);

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const logger = createAppLogger({
      channel: 'daily',
      level: 'info',
      logDir: tempDir,
      now: () => date,
    });

    logger.error('Should never write through symlink');
    await logger.flush();

    expect(await fs.readFile(victimPath, 'utf8')).toBe('ORIGINAL_CONTENT');
    expect(errSpy).toHaveBeenCalledTimes(1);
  });

  it('degrades gracefully without throwing when the log directory is unwritable', async () => {
    const tempDir = await makeTempLogDir();
    // Create a regular file where a directory is expected to trigger ENOTDIR / EEXIST failure.
    const blockingFile = path.join(tempDir, 'not-a-directory');
    await fs.writeFile(blockingFile, 'blocker', 'utf8');

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const logger = createAppLogger({
      channel: 'daily',
      level: 'error',
      logDir: blockingFile,
    });

    expect(() => logger.error('First failure')).not.toThrow();
    expect(() => logger.error('Second failure')).not.toThrow();
    await logger.flush();

    // Fallback console error is throttled to once until disk recovers.
    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(errSpy.mock.calls[0]?.[0]).toContain('[logging] Unable to write to daily log file');
  });
});

describe('Astro 7 Custom Logger Destination & Middleware Integration', () => {
  it('writes Astro runtime warnings and errors into the daily log file while filtering info/debug', async () => {
    const tempDir = await makeTempLogDir();
    const prevChannel = process.env.LOG_CHANNEL;
    process.env.LOG_CHANNEL = 'daily';

    try {
      const dest = createAstroDailyLogDestination({
        level: 'warn',
        logDir: tempDir,
        dailyDays: 14,
      });

      dest.write({ label: 'router', level: 'info', message: 'Should be skipped' });
      dest.write({ label: 'adapter', level: 'warn', message: '\u001b[33mSlow response\u001b[0m' });
      dest.write({
        label: 'adapter',
        level: 'error',
        message: 'Could not render /products/missing',
      });
      await dest.flush?.();

      const todayFile = path.join(tempDir, `app-${formatLocalDateStamp(new Date())}.log`);
      const content = await fs.readFile(todayFile, 'utf8');
      expect(content).not.toContain('Should be skipped');
      expect(content).toContain('[astro:adapter] Slow response');
      expect(content).toContain('[astro:adapter] Could not render /products/missing');
      expect(content).not.toContain('\u001b[');
    } finally {
      if (prevChannel === undefined) {
        delete process.env.LOG_CHANNEL;
      } else {
        process.env.LOG_CHANNEL = prevChannel;
      }
    }
  });

  it('captures unhandled middleware crashes in daily logs with requestId while returning generic 500', async () => {
    const tempDir = await makeTempLogDir();
    const fixedDate = new Date(2026, 11, 27, 15, 30, 0);
    const dailyLogger = createAppLogger({
      channel: 'daily',
      level: 'info',
      logDir: tempDir,
      envName: 'production',
      now: () => fixedDate,
    });

    const middleware = createSecurityMiddleware({
      env: {
        NODE_ENV: 'test',
        PUBLIC_SITE_URL: 'http://127.0.0.1:4321',
        CSRF_PUBLIC_SECRET: 'test-csrf-secret-key-at-least-32-chars-long',
      },
      logger: dailyLogger,
      isDev: false,
    });

    const request = new Request('http://127.0.0.1:4321/api/media/crash-test', { method: 'GET' });
    const context = {
      request,
      url: new URL(request.url),
      clientAddress: '127.0.0.1',
      cookies: {
        get: () => undefined,
        set: () => {},
        delete: () => {},
        has: () => false,
      },
      locals: {},
    } as unknown as APIContext;

    const response = await middleware(context, async () => {
      throw new Error('SELECT * FROM internal_secrets WHERE password=topsecret');
    });

    await dailyLogger.flush();

    expect(response.status).toBe(500);
    const responseBody = await response.text();
    expect(responseBody).not.toContain('internal_secrets');
    expect(responseBody).not.toContain('topsecret');
    expect(context.locals.requestId).toMatch(/^req_[a-f0-9]{12}$/);

    const logContent = await fs.readFile(path.join(tempDir, 'app-2026-12-27.log'), 'utf8');
    expect(logContent).toContain('[security] Unhandled error during GET /api/media/crash-test');
    expect(logContent).toContain(`"requestId":"${context.locals.requestId}"`);
    expect(logContent).toContain('[stacktrace]');
    expect(logContent).not.toContain('topsecret');
    expect(logContent).toContain('password=[REDACTED]');
  });
});
