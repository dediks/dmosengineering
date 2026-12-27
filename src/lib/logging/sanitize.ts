import { maskEmail, redactSensitiveData } from '../security/pii-masker.ts';
import type { LogContext, LogRecord } from './types.ts';

const ANSI_ESCAPE_RE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*[A-Za-z]`, 'g');
const CONTROL_CHAR_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

// Inline secret/credential patterns inside free-form messages or stack traces.
const URI_CREDENTIALS_RE = /\b([a-z][a-z0-9+.-]{1,20}:\/\/)([^/\s:@]+):([^/\s@]+)@/gi;
const BEARER_TOKEN_RE = /\b(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const KV_SECRET_RE =
  /\b(password|passwd|pwd|secret|token|csrf[_-]?token|api[_-]?key|access[_-]?key|session|cookie|authorization)\s*([=:])\s*(['"]?)([^\s'",;&}]+)\3/gi;
const INLINE_EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

const MAX_MESSAGE_CHARS = 2_000;
const MAX_ERROR_MESSAGE_CHARS = 1_500;
const MAX_STACK_FRAMES = 25;
const MAX_STACK_LINE_CHARS = 400;
const MAX_CONTEXT_JSON_CHARS = 4_000;

function clampString(value: string, maxLen: number): string {
  if (value.length <= maxLen) return value;
  return `${value.slice(0, maxLen)}...[truncated]`;
}

/**
 * Strips ANSI escape sequences, neutralizes CR/LF log injection (CWE-117),
 * redacts inline credentials/tokens, and masks embedded email addresses.
 */
export function sanitizeLogText(input: string, maxLen: number = MAX_MESSAGE_CHARS): string {
  let clean = input
    .replace(ANSI_ESCAPE_RE, '')
    .replace(/\r\n|\r|\n/g, ' \\n ')
    .replace(CONTROL_CHAR_RE, '');

  clean = clean
    .replace(URI_CREDENTIALS_RE, '$1[REDACTED]@')
    .replace(BEARER_TOKEN_RE, '$1[REDACTED]')
    .replace(JWT_RE, '[REDACTED_JWT]')
    .replace(KV_SECRET_RE, '$1$2[REDACTED]')
    .replace(INLINE_EMAIL_RE, (email) => maskEmail(email));

  return clampString(clean.trim(), maxLen);
}

/**
 * Sanitizes a single stack trace line without collapsing intentional multi-line formatting.
 */
function sanitizeStackLine(line: string): string {
  return sanitizeLogText(line, MAX_STACK_LINE_CHARS);
}

export interface SerializedError {
  readonly name: string;
  readonly message: string;
  readonly code?: string;
  readonly stackLines: readonly string[];
}

export function serializeSafeError(err: unknown): SerializedError | null {
  if (err === undefined || err === null) return null;

  if (err instanceof Error) {
    const rawCode = (err as NodeJS.ErrnoException & { code?: unknown }).code;
    const code =
      typeof rawCode === 'string' || typeof rawCode === 'number'
        ? sanitizeLogText(String(rawCode), 64)
        : undefined;

    const rawStack = typeof err.stack === 'string' ? err.stack : '';
    const stackLines = rawStack
      ? rawStack
          .split(/\r?\n/)
          .slice(0, MAX_STACK_FRAMES)
          .map((line) => sanitizeStackLine(line))
          .filter((line) => line.length > 0)
      : [];

    return {
      name: sanitizeLogText(err.name || 'Error', 120),
      message: sanitizeLogText(err.message || '', MAX_ERROR_MESSAGE_CHARS),
      ...(code ? { code } : {}),
      stackLines,
    };
  }

  return {
    name: 'NonErrorThrown',
    message: sanitizeLogText(typeof err === 'string' ? err : Object.prototype.toString.call(err), 300),
    stackLines: [],
  };
}

function sanitizeContextValue(value: unknown, depth: number = 0): unknown {
  if (depth > 6) return '[MAX_DEPTH]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return sanitizeLogText(value, 500);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? 'InvalidDate' : value.toISOString();
  if (value instanceof Error) {
    const safeErr = serializeSafeError(value);
    return safeErr
      ? { name: safeErr.name, message: safeErr.message, ...(safeErr.code ? { code: safeErr.code } : {}) }
      : '[Error]';
  }
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizeContextValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[sanitizeLogText(k, 80)] = sanitizeContextValue(v, depth + 1);
    }
    return out;
  }
  return String(value);
}

/**
 * Redacts credentials/PII via `redactSensitiveData` and neutralizes control chars/secrets
 * inside string values before JSON serialization.
 */
export function serializeSafeContext(context: LogContext | undefined): string {
  if (!context || Object.keys(context).length === 0) return '';
  const redacted = redactSensitiveData(context);
  const sanitized = sanitizeContextValue(redacted);
  try {
    const json = JSON.stringify(sanitized);
    if (!json || json === '{}') return '';
    return clampString(json, MAX_CONTEXT_JSON_CHARS);
  } catch {
    return '{"_context":"[UNSERIALIZABLE]"}';
  }
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Formats a timestamp in Laravel style with explicit local timezone offset:
 * `2026-12-27 18:45:12+07:00`
 */
export function formatLogTimestamp(date: Date): string {
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  const hours = pad2(date.getHours());
  const minutes = pad2(date.getMinutes());
  const seconds = pad2(date.getSeconds());

  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absOffset = Math.abs(offsetMinutes);
  const offsetHours = pad2(Math.floor(absOffset / 60));
  const offsetMins = pad2(absOffset % 60);

  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}${sign}${offsetHours}:${offsetMins}`;
}

/**
 * Formats a `YYYY-MM-DD` local date stamp used for Laravel-style daily log filenames (`app-YYYY-MM-DD.log`).
 */
export function formatLocalDateStamp(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/**
 * Formats a complete Laravel-style log entry:
 * `[2026-12-27 18:45:12+07:00] production.ERROR: Message {"requestId":"req_..."}`
 * followed by a sanitized `[stacktrace]` block when an `Error` is attached.
 */
export function formatLogEntry(record: LogRecord): string {
  const ts = formatLogTimestamp(record.timestamp);
  const envLabel = sanitizeLogText(record.env || 'production', 32).replace(/\s+/g, '_');
  const levelLabel = record.level.toUpperCase();
  const message = sanitizeLogText(record.message);

  const safeError = serializeSafeError(record.error);
  const mergedContext: Record<string, unknown> = { ...(record.context ?? {}) };
  if (safeError) {
    if (mergedContext.errorName === undefined) mergedContext.errorName = safeError.name;
    if (safeError.code && mergedContext.errorCode === undefined) {
      mergedContext.errorCode = safeError.code;
    }
    if (safeError.message && mergedContext.errorMessage === undefined) {
      mergedContext.errorMessage = safeError.message;
    }
  }

  const contextJson = serializeSafeContext(mergedContext);
  const headerLine = contextJson
    ? `[${ts}] ${envLabel}.${levelLabel}: ${message} ${contextJson}`
    : `[${ts}] ${envLabel}.${levelLabel}: ${message}`;

  if (safeError && safeError.stackLines.length > 0) {
    const stackBlock = safeError.stackLines.map((line, index) => `  #${index} ${line}`).join('\n');
    return `${headerLine}\n[stacktrace]\n${stackBlock}\n`;
  }

  return `${headerLine}\n`;
}

/**
 * Formats a compact single-line summary for `stdout`/`stderr` (`journald`) without
 * emitting raw error messages, internal connection strings/ports, or multi-line stacks.
 * Full sanitized diagnostics and stack traces are persisted only to the private `0640` log file.
 */
export function formatConsoleLogLine(record: LogRecord): string {
  const ts = formatLogTimestamp(record.timestamp);
  const envLabel = sanitizeLogText(record.env || 'production', 32).replace(/\s+/g, '_');
  const levelLabel = record.level.toUpperCase();
  const message = sanitizeLogText(record.message);

  const safeError = serializeSafeError(record.error);
  const mergedContext: Record<string, unknown> = { ...(record.context ?? {}) };
  if (safeError) {
    if (mergedContext.errorName === undefined) mergedContext.errorName = safeError.name;
    if (safeError.code && mergedContext.errorCode === undefined) {
      mergedContext.errorCode = safeError.code;
    }
  }

  const contextJson = serializeSafeContext(mergedContext);
  return contextJson
    ? `[${ts}] ${envLabel}.${levelLabel}: ${message} ${contextJson}`
    : `[${ts}] ${envLabel}.${levelLabel}: ${message}`;
}
