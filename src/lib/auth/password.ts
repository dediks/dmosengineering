import crypto from 'node:crypto';

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_RECOMMENDED_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

const DEFAULT_MEMORY_KIB = 65_536; // 64 MiB (OWASP Argon2id baseline)
const DEFAULT_PASSES = 3;
const DEFAULT_PARALLELISM = 1;
const DEFAULT_TAG_LENGTH = 32;
const SALT_BYTES = 16;

const PHC_ARGON2ID_RE =
  /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

export interface HashPasswordOptions {
  readonly memoryKiB?: number;
  readonly passes?: number;
  readonly parallelism?: number;
}

export function validatePasswordPolicy(plainPassword: string): void {
  if (typeof plainPassword !== 'string') {
    throw new Error('Password must be a string.');
  }
  if (plainPassword.length < PASSWORD_MIN_LENGTH) {
    throw new Error(
      `Password must be at least ${PASSWORD_MIN_LENGTH} characters (${PASSWORD_RECOMMENDED_LENGTH}+ recommended).`,
    );
  }
  if (plainPassword.length > PASSWORD_MAX_LENGTH) {
    throw new Error(`Password must not exceed ${PASSWORD_MAX_LENGTH} characters.`);
  }
}

function toBase64NoPad(buf: Buffer): string {
  return buf.toString('base64').replace(/=+$/g, '');
}

function fromBase64NoPad(encoded: string): Buffer {
  const padLen = (4 - (encoded.length % 4)) % 4;
  return Buffer.from(`${encoded}${'='.repeat(padLen)}`, 'base64');
}

function deriveArgon2id(params: {
  readonly message: string;
  readonly nonce: Buffer;
  readonly memory: number;
  readonly passes: number;
  readonly parallelism: number;
  readonly tagLength: number;
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.argon2(
      'argon2id',
      {
        message: params.message,
        nonce: params.nonce,
        memory: params.memory,
        passes: params.passes,
        parallelism: params.parallelism,
        tagLength: params.tagLength,
      },
      (err, derivedKey) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(Buffer.from(derivedKey));
      },
    );
  });
}

/**
 * Hashes a password with Node 26 native Argon2id (`crypto.argon2('argon2id', ...)`),
 * encoding a standard RFC 9106 PHC string (`$argon2id$v=19$m=...,t=...,p=...$<salt>$<hash>`).
 *
 * TODO(security): Integrate HIBP k-anonymity leaked password check in future hardening phase.
 */
export async function hashPassword(
  plainPassword: string,
  options?: HashPasswordOptions,
): Promise<string> {
  validatePasswordPolicy(plainPassword);

  const memory = options?.memoryKiB ?? DEFAULT_MEMORY_KIB;
  const passes = options?.passes ?? DEFAULT_PASSES;
  const parallelism = options?.parallelism ?? DEFAULT_PARALLELISM;

  if (!Number.isInteger(memory) || memory < 8 * parallelism) {
    throw new Error('Invalid Argon2id memory parameter.');
  }
  if (!Number.isInteger(passes) || passes < 1) {
    throw new Error('Invalid Argon2id passes parameter.');
  }
  if (!Number.isInteger(parallelism) || parallelism < 1) {
    throw new Error('Invalid Argon2id parallelism parameter.');
  }

  const salt = crypto.randomBytes(SALT_BYTES);
  const derived = await deriveArgon2id({
    message: plainPassword,
    nonce: salt,
    memory,
    passes,
    parallelism,
    tagLength: DEFAULT_TAG_LENGTH,
  });

  return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${toBase64NoPad(salt)}$${toBase64NoPad(derived)}`;
}

/**
 * Verifies a plaintext password against a PHC Argon2id hash using `crypto.timingSafeEqual`.
 * Fails closed (`false`) on malformed hashes or out-of-range inputs without throwing.
 */
export async function verifyPassword(
  plainPassword: string,
  phcHash: string | null | undefined,
): Promise<boolean> {
  if (
    typeof plainPassword !== 'string' ||
    plainPassword.length < 1 ||
    plainPassword.length > PASSWORD_MAX_LENGTH ||
    typeof phcHash !== 'string'
  ) {
    return false;
  }

  const match = PHC_ARGON2ID_RE.exec(phcHash.trim());
  if (!match) {
    return false;
  }

  const memory = Number.parseInt(match[1] ?? '', 10);
  const passes = Number.parseInt(match[2] ?? '', 10);
  const parallelism = Number.parseInt(match[3] ?? '', 10);
  const saltB64 = match[4] ?? '';
  const hashB64 = match[5] ?? '';

  if (
    !Number.isFinite(memory) ||
    !Number.isFinite(passes) ||
    !Number.isFinite(parallelism) ||
    memory < 8 ||
    memory > 1_048_576 ||
    passes < 1 ||
    passes > 64 ||
    parallelism < 1 ||
    parallelism > 16
  ) {
    return false;
  }

  try {
    const salt = fromBase64NoPad(saltB64);
    const expectedTag = fromBase64NoPad(hashB64);
    if (salt.byteLength < 8 || expectedTag.byteLength < 16) {
      return false;
    }

    const computedTag = await deriveArgon2id({
      message: plainPassword,
      nonce: salt,
      memory,
      passes,
      parallelism,
      tagLength: expectedTag.byteLength,
    });

    if (computedTag.byteLength !== expectedTag.byteLength) {
      return false;
    }

    return crypto.timingSafeEqual(computedTag, expectedTag);
  } catch {
    return false;
  }
}
