import fs from 'node:fs';
import path from 'node:path';
import { DailyFileWriter } from './daily-writer.ts';
import { formatConsoleLogLine, formatLogEntry, sanitizeLogText } from './sanitize.ts';
import {
  LOG_LEVELS,
  type LogChannel,
  type LogContext,
  type LogLevel,
  type Logger,
  type LoggerConfig,
} from './types.ts';

type EnvSource = Readonly<Record<string, string | undefined>>;

const DEFAULT_VPS_STORAGE_ROOT = '/var/lib/dmosengineering/storage';
const DEFAULT_DAILY_RETENTION_DAYS = 14;

const VALID_CHANNELS: ReadonlySet<string> = new Set(['stack', 'daily', 'single', 'stderr', 'null']);
const VALID_LEVELS: ReadonlySet<string> = new Set(Object.keys(LOG_LEVELS));

function parseChannel(raw: string | undefined, nodeEnv: string): LogChannel {
  const normalized = raw?.trim().toLowerCase();
  if (normalized && VALID_CHANNELS.has(normalized)) {
    return normalized as LogChannel;
  }
  // Keep automated Vitest runs clean on disk unless LOG_CHANNEL is explicitly configured.
  if (nodeEnv === 'test') {
    return 'stderr';
  }
  return 'stack';
}

function parseLevel(raw: string | undefined, nodeEnv: string): LogLevel {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === 'warn') return 'warning';
  if (normalized && VALID_LEVELS.has(normalized)) {
    return normalized as LogLevel;
  }
  if (nodeEnv === 'test') {
    return 'warning';
  }
  return 'info';
}

function parseDailyDays(raw: string | undefined): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return DEFAULT_DAILY_RETENTION_DAYS;
  }
  return Math.min(365, Math.floor(parsed));
}

/**
 * Resolves the private log directory (always outside `public/`):
 * 1. Explicit `LOG_DIR`
 * 2. `<PRIVATE_STORAGE_ROOT>/logs`
 * 3. In production, `/var/lib/dmosengineering/storage/logs` when systemd's writable root exists
 * 4. `./storage/logs`
 */
export function resolveDefaultLogDir(env: EnvSource = process.env): string {
  const explicitDir = env.LOG_DIR?.trim();
  if (explicitDir) {
    return path.resolve(explicitDir);
  }

  const privateRoot = env.PRIVATE_STORAGE_ROOT?.trim();
  if (privateRoot) {
    return path.resolve(privateRoot, 'logs');
  }

  const isProd = (env.NODE_ENV ?? '').trim().toLowerCase() === 'production';
  if (isProd) {
    try {
      if (fs.existsSync(DEFAULT_VPS_STORAGE_ROOT)) {
        return path.resolve(DEFAULT_VPS_STORAGE_ROOT, 'logs');
      }
    } catch {
      // Fall through to local relative path.
    }
  }

  return path.resolve('./storage/logs');
}

export function resolveLoggerConfig(
  env: EnvSource = process.env,
  overrides: Partial<LoggerConfig> = {},
): LoggerConfig {
  const nodeEnv = (env.NODE_ENV ?? (import.meta.env?.PROD ? 'production' : 'development'))
    .trim()
    .toLowerCase();

  return {
    channel: overrides.channel ?? parseChannel(env.LOG_CHANNEL, nodeEnv),
    level: overrides.level ?? parseLevel(env.LOG_LEVEL, nodeEnv),
    dailyDays: overrides.dailyDays ?? parseDailyDays(env.LOG_DAILY_DAYS),
    logDir: overrides.logDir ?? resolveDefaultLogDir(env),
    envName: overrides.envName ?? (nodeEnv || 'production'),
    filePrefix: overrides.filePrefix ?? 'app',
  };
}

export interface CreateAppLoggerOptions extends Partial<LoggerConfig> {
  readonly env?: EnvSource;
  readonly now?: () => Date;
}

export class AppLogger implements Logger {
  private readonly config: LoggerConfig;
  private readonly minPriority: number;
  private readonly fileWriter: DailyFileWriter | null;
  private readonly emitToConsole: boolean;
  private readonly now: () => Date;

  constructor(options: CreateAppLoggerOptions = {}) {
    this.config = resolveLoggerConfig(options.env ?? process.env, options);
    this.minPriority = LOG_LEVELS[this.config.level];
    this.now = options.now ?? (() => new Date());

    const usesFile =
      this.config.channel === 'stack' ||
      this.config.channel === 'daily' ||
      this.config.channel === 'single';

    this.emitToConsole = this.config.channel === 'stack' || this.config.channel === 'stderr';

    this.fileWriter = usesFile
      ? new DailyFileWriter({
          logDir: this.config.logDir,
          mode: this.config.channel === 'single' ? 'single' : 'daily',
          retentionDays: this.config.dailyDays,
          filePrefix: this.config.filePrefix,
          onWriteError: (err) => {
            const code =
              err && typeof err === 'object' && 'code' in err
                ? sanitizeLogText(String((err as { code?: unknown }).code), 40)
                : 'IO_ERROR';
            console.error(
              `[logging] Unable to write to daily log file (${code}); continuing with console output.`,
            );
          },
        })
      : null;
  }

  getConfig(): LoggerConfig {
    return this.config;
  }

  log(level: LogLevel, message: string, context?: LogContext, error?: unknown): void {
    if (this.config.channel === 'null') return;
    if (LOG_LEVELS[level] < this.minPriority) return;

    const timestamp = this.now();
    const record = {
      timestamp,
      env: this.config.envName,
      level,
      message,
      context,
      error,
    };

    if (this.fileWriter) {
      this.fileWriter.write(formatLogEntry(record), timestamp);
    }

    if (this.emitToConsole) {
      const consoleLine = formatConsoleLogLine(record);
      if (LOG_LEVELS[level] >= LOG_LEVELS.error) {
        console.error(consoleLine);
      } else if (LOG_LEVELS[level] >= LOG_LEVELS.warning) {
        console.warn(consoleLine);
      } else {
        console.info(consoleLine);
      }
    }
  }

  debug(message: string, context?: LogContext): void {
    this.log('debug', message, context);
  }

  info(message: string, context?: LogContext): void {
    this.log('info', message, context);
  }

  notice(message: string, context?: LogContext): void {
    this.log('notice', message, context);
  }

  warning(message: string, context?: LogContext, error?: unknown): void {
    this.log('warning', message, context, error);
  }

  warn(message: string, context?: LogContext, error?: unknown): void {
    this.log('warning', message, context, error);
  }

  error(message: string, context?: LogContext, error?: unknown): void {
    this.log('error', message, context, error);
  }

  critical(message: string, context?: LogContext, error?: unknown): void {
    this.log('critical', message, context, error);
  }

  emergency(message: string, context?: LogContext, error?: unknown): void {
    this.log('emergency', message, context, error);
  }

  async flush(): Promise<void> {
    await this.fileWriter?.flush();
  }

  async close(): Promise<void> {
    await this.fileWriter?.close();
  }
}

export function createAppLogger(options: CreateAppLoggerOptions = {}): AppLogger {
  return new AppLogger(options);
}

let singletonLogger: AppLogger | null = null;

export function getAppLogger(): AppLogger {
  singletonLogger ??= createAppLogger();
  return singletonLogger;
}

export function setAppLoggerForTests(logger: AppLogger | null): void {
  singletonLogger = logger;
}

/**
 * Shared Laravel-style application logger singleton (`stack` -> daily file + stderr).
 */
export const appLogger: Logger = {
  log: (level, message, context, error) => getAppLogger().log(level, message, context, error),
  debug: (message, context) => getAppLogger().debug(message, context),
  info: (message, context) => getAppLogger().info(message, context),
  notice: (message, context) => getAppLogger().notice(message, context),
  warning: (message, context, error) => getAppLogger().warning(message, context, error),
  warn: (message, context, error) => getAppLogger().warn(message, context, error),
  error: (message, context, error) => getAppLogger().error(message, context, error),
  critical: (message, context, error) => getAppLogger().critical(message, context, error),
  emergency: (message, context, error) => getAppLogger().emergency(message, context, error),
  flush: () => getAppLogger().flush(),
  close: () => getAppLogger().close(),
};
