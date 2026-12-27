import { DailyFileWriter } from './daily-writer.ts';
import { resolveLoggerConfig } from './logger.ts';
import { formatLogEntry, sanitizeLogText } from './sanitize.ts';
import type { LogLevel } from './types.ts';

type AstroLogLevel = 'debug' | 'info' | 'warn' | 'error' | 'silent';

interface AstroLogEvent {
  readonly label: string | null;
  readonly level: AstroLogLevel;
  readonly message: string;
  readonly newLine?: boolean;
}

export interface AstroDailyLogDestinationConfig {
  readonly level?: AstroLogLevel;
  readonly logDir?: string;
  readonly dailyDays?: number;
  readonly filePrefix?: string;
}

export interface AstroLogDestination {
  write: (chunk: AstroLogEvent) => void;
  flush?: () => Promise<void> | void;
  close?: () => Promise<void> | void;
}

const ASTRO_LEVEL_PRIORITY: Readonly<Record<AstroLogLevel, number>> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 99,
};

function mapAstroLevel(level: AstroLogLevel): LogLevel {
  if (level === 'warn') return 'warning';
  if (level === 'error') return 'error';
  if (level === 'debug') return 'debug';
  return 'info';
}

function isBuildOrCheckCliCommand(): boolean {
  const args = process.argv.slice(1).join(' ');
  return /\bastro(?:\.mjs)?\s+(?:build|check|sync)\b/.test(args);
}

/**
 * Astro 7 custom logger destination (`astro.config.mjs`).
 * Composed alongside `logHandlers.node()` so Astro keeps normal terminal output while
 * persisting runtime warnings/errors (including `@astrojs/node` render failures and
 * `Astro.logger.error(...)`) into the Laravel-style daily log file without duplicate console lines.
 */
export default function createAstroDailyLogDestination(
  options: AstroDailyLogDestinationConfig = {},
): AstroLogDestination {
  const minLevel: AstroLogLevel = options.level ?? 'warn';
  const minPriority = ASTRO_LEVEL_PRIORITY[minLevel] ?? ASTRO_LEVEL_PRIORITY.warn;
  const resolved = resolveLoggerConfig(process.env, {
    ...(options.logDir ? { logDir: options.logDir } : {}),
    ...(options.dailyDays ? { dailyDays: options.dailyDays } : {}),
    ...(options.filePrefix ? { filePrefix: options.filePrefix } : {}),
  });

  // Never pollute daily app logs during `astro build`, `astro check`, `astro sync`,
  // or when the user explicitly disabled file logging (`stderr` / `null`).
  const fileEnabled =
    !isBuildOrCheckCliCommand() &&
    (resolved.channel === 'stack' ||
      resolved.channel === 'daily' ||
      resolved.channel === 'single');

  const writer = fileEnabled
    ? new DailyFileWriter({
        logDir: resolved.logDir,
        mode: resolved.channel === 'single' ? 'single' : 'daily',
        retentionDays: resolved.dailyDays,
        filePrefix: resolved.filePrefix,
        onWriteError: (err) => {
          const code =
            err && typeof err === 'object' && 'code' in err
              ? sanitizeLogText(String((err as { code?: unknown }).code), 40)
              : 'IO_ERROR';
          console.error(`[logging] Astro daily log write failed (${code}).`);
        },
      })
    : null;

  return {
    write(event: AstroLogEvent): void {
      if (!writer) return;
      if (event.level === 'silent') return;
      const eventPriority = ASTRO_LEVEL_PRIORITY[event.level] ?? ASTRO_LEVEL_PRIORITY.info;
      if (eventPriority < minPriority) return;

      const labelPrefix =
        event.label && event.label !== 'SKIP_FORMAT' ? `[astro:${event.label}] ` : '[astro] ';
      const now = new Date();
      const formatted = formatLogEntry({
        timestamp: now,
        env: resolved.envName,
        level: mapAstroLevel(event.level),
        message: `${labelPrefix}${event.message}`,
      });
      writer.write(formatted, now);
    },
    flush(): Promise<void> {
      return writer ? writer.flush() : Promise.resolve();
    },
    close(): Promise<void> {
      return writer ? writer.close() : Promise.resolve();
    },
  };
}
