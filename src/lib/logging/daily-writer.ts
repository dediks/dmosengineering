import { constants as fsConstants } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { formatLocalDateStamp } from './sanitize.ts';

const SAFE_PREFIX_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const DAILY_FILE_DATE_SUFFIX_RE = /^([a-z0-9][a-z0-9_-]{0,31})-(\d{4})-(\d{2})-(\d{2})\.log$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface DailyFileWriterOptions {
  readonly logDir: string;
  readonly mode: 'daily' | 'single';
  readonly retentionDays: number;
  readonly filePrefix?: string;
  readonly onWriteError?: (err: unknown, targetPath: string) => void;
}

/**
 * Ensures the log directory is never located inside `public/` so log files can never
 * be accidentally exposed as static web assets.
 */
export function assertSafeLogDirectory(logDir: string): string {
  const resolved = path.resolve(logDir);
  const publicDir = path.resolve('public');
  if (resolved === publicDir || resolved.startsWith(publicDir + path.sep)) {
    throw new Error('[logging] Log directory must be outside public/.');
  }
  return resolved;
}

export function sanitizeFilePrefix(prefix: string | undefined): string {
  const normalized = (prefix ?? 'app').trim().toLowerCase();
  if (!SAFE_PREFIX_RE.test(normalized)) {
    throw new Error('[logging] Invalid log file prefix.');
  }
  return normalized;
}

/**
 * Non-blocking, append-only file writer with Laravel-style daily rotation (`app-YYYY-MM-DD.log`),
 * automatic retention pruning, `O_NOFOLLOW` symlink hardening, and fail-safe error degradation.
 */
export class DailyFileWriter {
  private readonly logDir: string;
  private readonly mode: 'daily' | 'single';
  private readonly retentionDays: number;
  private readonly filePrefix: string;
  private readonly onWriteError?: (err: unknown, targetPath: string) => void;

  private writeChain: Promise<void> = Promise.resolve();
  private lastPrunedDateStamp: string | null = null;
  private dirVerified = false;
  private reportedWriteFailure = false;
  private closed = false;

  constructor(options: DailyFileWriterOptions) {
    this.logDir = assertSafeLogDirectory(options.logDir);
    this.mode = options.mode;
    this.retentionDays = Math.min(365, Math.max(1, Math.floor(options.retentionDays)));
    this.filePrefix = sanitizeFilePrefix(options.filePrefix);
    this.onWriteError = options.onWriteError;
  }

  getDirectory(): string {
    return this.logDir;
  }

  resolveFilename(date: Date): string {
    if (this.mode === 'single') {
      return `${this.filePrefix}.log`;
    }
    return `${this.filePrefix}-${formatLocalDateStamp(date)}.log`;
  }

  resolveTargetPath(date: Date): string {
    const filename = path.basename(this.resolveFilename(date));
    const resolved = path.resolve(this.logDir, filename);
    if (!resolved.startsWith(this.logDir + path.sep)) {
      throw new Error('[logging] Resolved log file path escapes log directory.');
    }
    return resolved;
  }

  write(formattedEntry: string, timestamp: Date = new Date()): void {
    if (this.closed) return;

    this.writeChain = this.writeChain
      .then(() => this.appendSafely(formattedEntry, timestamp))
      .catch(() => {
        // Error already handled inside appendSafely; keep chain alive.
      });
  }

  async flush(): Promise<void> {
    await this.writeChain;
  }

  async close(): Promise<void> {
    this.closed = true;
    await this.writeChain;
  }

  /**
   * Prunes expired daily log files (`<prefix>-YYYY-MM-DD.log`) older than `retentionDays`.
   * Leaves unrelated files untouched and enforces strict directory boundary checks.
   */
  async pruneExpiredLogs(now: Date = new Date()): Promise<number> {
    if (this.mode !== 'daily') return 0;

    let entries: string[];
    try {
      entries = await fs.readdir(this.logDir);
    } catch {
      return 0;
    }

    const todayMidnightUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const cutoffUtc = todayMidnightUtc - (this.retentionDays - 1) * MS_PER_DAY;
    let deletedCount = 0;

    for (const rawName of entries) {
      const safeName = path.basename(rawName);
      if (safeName !== rawName) continue;

      const match = DAILY_FILE_DATE_SUFFIX_RE.exec(safeName);
      if (!match || match[1] !== this.filePrefix) continue;

      const year = Number(match[2]);
      const month = Number(match[3]);
      const day = Number(match[4]);
      const fileDayUtc = Date.UTC(year, month - 1, day);
      if (!Number.isFinite(fileDayUtc)) continue;

      if (fileDayUtc < cutoffUtc) {
        const candidatePath = path.resolve(this.logDir, safeName);
        if (!candidatePath.startsWith(this.logDir + path.sep)) continue;
        try {
          const stat = await fs.lstat(candidatePath);
          if (!stat.isFile()) continue;
          await fs.unlink(candidatePath);
          deletedCount += 1;
        } catch {
          // Best-effort cleanup; ignore concurrent deletions or permission errors.
        }
      }
    }

    return deletedCount;
  }

  private async appendSafely(formattedEntry: string, timestamp: Date): Promise<void> {
    let targetPath = this.logDir;
    try {
      if (!this.dirVerified) {
        await fs.mkdir(this.logDir, { recursive: true, mode: 0o750 });
        this.dirVerified = true;
      }

      targetPath = this.resolveTargetPath(timestamp);
      const flags =
        fsConstants.O_WRONLY |
        fsConstants.O_CREAT |
        fsConstants.O_APPEND |
        (typeof fsConstants.O_NOFOLLOW === 'number' ? fsConstants.O_NOFOLLOW : 0);

      const handle = await fs.open(targetPath, flags, 0o640);
      try {
        await handle.writeFile(formattedEntry, 'utf8');
      } finally {
        await handle.close();
      }

      // Reset failure throttle once disk writes recover.
      this.reportedWriteFailure = false;

      if (this.mode === 'daily') {
        const todayStamp = formatLocalDateStamp(timestamp);
        if (this.lastPrunedDateStamp !== todayStamp) {
          this.lastPrunedDateStamp = todayStamp;
          await this.pruneExpiredLogs(timestamp);
        }
      }
    } catch (err) {
      this.dirVerified = false;
      if (!this.reportedWriteFailure) {
        this.reportedWriteFailure = true;
        this.onWriteError?.(err, targetPath);
      }
    }
  }
}
