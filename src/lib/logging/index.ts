import { appLogger } from './logger.ts';

export {
  assertSafeLogDirectory,
  DailyFileWriter,
  sanitizeFilePrefix,
  type DailyFileWriterOptions,
} from './daily-writer.ts';
export {
  AppLogger,
  appLogger,
  createAppLogger,
  getAppLogger,
  resolveDefaultLogDir,
  resolveLoggerConfig,
  setAppLoggerForTests,
  type CreateAppLoggerOptions,
} from './logger.ts';
export {
  formatConsoleLogLine,
  formatLocalDateStamp,
  formatLogEntry,
  formatLogTimestamp,
  sanitizeLogText,
  serializeSafeContext,
  serializeSafeError,
  type SerializedError,
} from './sanitize.ts';
export {
  LOG_LEVELS,
  type LogChannel,
  type LogContext,
  type LogLevel,
  type LogRecord,
  type Logger,
  type LoggerConfig,
} from './types.ts';

const PROCESS_HOOKS_SYMBOL = Symbol.for('dmos.logging.processHooksInstalled');

/**
 * Installs idempotent Node.js process-level error hooks (`unhandledRejection` & `warning`)
 * so asynchronous background failures outside request middleware are captured in daily logs.
 * Skipped automatically under `NODE_ENV=test` to avoid interfering with Vitest runners.
 */
export function installProcessErrorLogging(
  env: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  if ((env.NODE_ENV ?? '').trim().toLowerCase() === 'test') {
    return false;
  }

  const globalRegistry = globalThis as Record<symbol, boolean | undefined>;
  if (globalRegistry[PROCESS_HOOKS_SYMBOL]) {
    return false;
  }
  globalRegistry[PROCESS_HOOKS_SYMBOL] = true;

  process.on('unhandledRejection', (reason: unknown) => {
    appLogger.critical('[process] Unhandled promise rejection', undefined, reason);
  });

  process.on('uncaughtExceptionMonitor', (err: Error, origin: string) => {
    appLogger.emergency('[process] Uncaught exception detected', { origin }, err);
  });

  return true;
}
