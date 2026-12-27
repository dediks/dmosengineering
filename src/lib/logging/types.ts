export const LOG_LEVELS = {
  debug: 100,
  info: 200,
  notice: 250,
  warning: 300,
  error: 400,
  critical: 500,
  alert: 550,
  emergency: 600,
} as const;

export type LogLevel = keyof typeof LOG_LEVELS;

export type LogChannel = 'stack' | 'daily' | 'single' | 'stderr' | 'null';

export type LogContext = Readonly<Record<string, unknown>>;

export interface LogRecord {
  readonly timestamp: Date;
  readonly env: string;
  readonly level: LogLevel;
  readonly message: string;
  readonly context?: LogContext;
  readonly error?: unknown;
}

export interface LoggerConfig {
  readonly channel: LogChannel;
  readonly level: LogLevel;
  readonly dailyDays: number;
  readonly logDir: string;
  readonly envName: string;
  readonly filePrefix?: string;
}

export interface Logger {
  log(level: LogLevel, message: string, context?: LogContext, error?: unknown): void;
  debug(message: string, context?: LogContext): void;
  info(message: string, context?: LogContext): void;
  notice(message: string, context?: LogContext): void;
  warning(message: string, context?: LogContext, error?: unknown): void;
  warn(message: string, context?: LogContext, error?: unknown): void;
  error(message: string, context?: LogContext, error?: unknown): void;
  critical(message: string, context?: LogContext, error?: unknown): void;
  emergency(message: string, context?: LogContext, error?: unknown): void;
  flush(): Promise<void>;
  close(): Promise<void>;
}
