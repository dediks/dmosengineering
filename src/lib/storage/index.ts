import { LocalStorageProvider } from './local.ts';
import { R2StorageProvider } from './r2.ts';
import type { StorageProvider } from './types.ts';

export * from './keys.ts';
export * from './types.ts';
export { LocalStorageProvider } from './local.ts';
export { R2StorageProvider } from './r2.ts';

type EnvSource = Readonly<Record<string, string | undefined>>;

function requireEnv(env: EnvSource, name: string): string {
  const value = env[name]?.trim();
  if (!value) {
    throw new Error(`[storage] Missing required environment variable ${name} for STORAGE_DRIVER=r2.`);
  }
  return value;
}

/**
 * Selects the storage driver from env. Production defaults to (and requires) `r2`;
 * `local` is for offline development/testing only.
 */
export function createStorageProvider(env: EnvSource = process.env): StorageProvider {
  const isProd = env.NODE_ENV === 'production';
  const driver = (env.STORAGE_DRIVER ?? (isProd ? 'r2' : 'local')).trim().toLowerCase();

  if (driver === 'local') {
    if (isProd) {
      throw new Error('[storage] STORAGE_DRIVER=local is not permitted in production.');
    }
    return new LocalStorageProvider(env.PRIVATE_STORAGE_ROOT?.trim() || './storage');
  }

  if (driver === 'r2') {
    return new R2StorageProvider({
      accountId: requireEnv(env, 'R2_ACCOUNT_ID'),
      accessKeyId: requireEnv(env, 'R2_ACCESS_KEY_ID'),
      secretAccessKey: requireEnv(env, 'R2_SECRET_ACCESS_KEY'),
      bucket: requireEnv(env, 'R2_BUCKET_NAME'),
      publicMediaUrl: env.R2_PUBLIC_MEDIA_URL?.trim() || undefined,
    });
  }

  throw new Error('[storage] STORAGE_DRIVER must be "r2" or "local".');
}

let singleton: StorageProvider | null = null;

export function getStorage(): StorageProvider {
  singleton ??= createStorageProvider();
  return singleton;
}

export function resetStorageForTests(): void {
  singleton = null;
}
