import crypto from 'node:crypto';

export type SecretEnvName = 'SESSION_SECRET' | 'CSRF_PUBLIC_SECRET';

const MIN_PROD_SECRET_LENGTH = 32;
const MIN_DEV_CONFIGURED_LENGTH = 16;

const ephemeralSecrets = new Map<SecretEnvName, Buffer>();
const warnedSecrets = new Set<SecretEnvName>();

/**
 * Multi-tiered secret resolver (Zero hardcoded literal secrets).
 * - In `production`: fails closed if the environment variable is unset or < 32 chars.
 * - In `development`/`test`: uses configured env secret if present, otherwise generates
 *   an ephemeral 256-bit CSPRNG key in memory and emits a one-time warning without logging the secret.
 */
export function resolveSecret(
  name: SecretEnvName,
  envOverrides?: Readonly<Record<string, string | undefined>>,
): Buffer {
  const nodeEnv = envOverrides?.NODE_ENV ?? process.env.NODE_ENV ?? 'development';
  const rawValue = (envOverrides?.[name] ?? process.env[name] ?? '').trim();

  if (nodeEnv === 'production') {
    if (rawValue.length < MIN_PROD_SECRET_LENGTH) {
      throw new Error(
        `[security] Mandatory secret ${name} must be set with at least ${MIN_PROD_SECRET_LENGTH} characters in production.`,
      );
    }
    return crypto.createHash('sha256').update(rawValue, 'utf8').digest();
  }

  if (rawValue.length >= MIN_DEV_CONFIGURED_LENGTH) {
    return crypto.createHash('sha256').update(rawValue, 'utf8').digest();
  }

  const existing = ephemeralSecrets.get(name);
  if (existing) {
    return existing;
  }

  const generated = crypto.randomBytes(32);
  ephemeralSecrets.set(name, generated);

  if (!warnedSecrets.has(name)) {
    warnedSecrets.add(name);
    console.warn(
      `[security] ${name} is unset; generated ephemeral per-process CSPRNG key (local dev/test only, not horizontally scalable).`,
    );
  }

  return generated;
}

export function clearEphemeralSecretsForTests(): void {
  ephemeralSecrets.clear();
  warnedSecrets.clear();
}
