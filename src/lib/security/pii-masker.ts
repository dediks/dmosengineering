const SENSITIVE_KEY_RE =
  /(password|passwd|secret|token|cookie|authorization|csrf|api[_-]?key|hash)/i;
const EMAIL_KEY_RE = /email/i;
const PHONE_KEY_RE = /(phone|mobile|whatsapp|tel)/i;

/**
 * Masks an email address for `/admin` overview list tables (`dedik@company.com` -> `d***@company.com`).
 * Never returns raw malformed input if `@` or domain is invalid.
 */
export function maskEmail(email: string | null | undefined): string {
  if (typeof email !== 'string') return '***';
  const trimmed = email.trim();
  if (!trimmed) return '***';

  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0 || atIndex !== trimmed.lastIndexOf('@')) {
    return '***';
  }

  const localPart = trimmed.slice(0, atIndex);
  const domainPart = trimmed.slice(atIndex + 1);
  if (!localPart || !domainPart.includes('.') || domainPart.startsWith('.') || domainPart.endsWith('.')) {
    return '***';
  }

  const visiblePrefix = localPart[0];
  return `${visiblePrefix}***@${domainPart}`;
}

/**
 * Masks a phone number while preserving optional international `+CC` prefix and last 4 digits
 * (`+62 812-3456-8910` -> `+62 ***-****-8910`).
 */
export function maskPhone(phone: string | null | undefined): string {
  if (typeof phone !== 'string') return '***';
  const trimmed = phone.trim();
  if (!trimmed) return '***';

  const intlMatch = /^\+(\d{1,3})[\s.-]+(.*)$/.exec(trimmed);
  if (intlMatch && intlMatch[1] && intlMatch[2]) {
    const countryCode = intlMatch[1];
    const restDigits = intlMatch[2].replace(/\D/g, '');
    if (restDigits.length < 4) return '***';
    return `+${countryCode} ***-****-${restDigits.slice(-4)}`;
  }

  const allDigits = trimmed.replace(/\D/g, '');
  if (allDigits.length < 5) {
    return '***';
  }

  if (trimmed.startsWith('+') && allDigits.length >= 7) {
    const countryCode = allDigits.slice(0, 2);
    const lastFour = allDigits.slice(-4);
    return `+${countryCode} ***-****-${lastFour}`;
  }

  return `***-****-${allDigits.slice(-4)}`;
}

/**
 * Sanitizes diagnostic / audit metadata objects before persistence or logging:
 * - Redacts credentials, tokens, hashes, cookies, and secrets (`[REDACTED]`).
 * - Masks email and phone properties automatically.
 */
export function redactSensitiveData(value: unknown, depth: number = 0): unknown {
  if (depth > 6) return '[MAX_DEPTH]';
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;

  if (Array.isArray(value)) {
    return value.map((entry) => redactSensitiveData(entry, depth + 1));
  }

  const inputRecord = value as Record<string, unknown>;
  const sanitized: Record<string, unknown> = {};

  for (const [key, entryVal] of Object.entries(inputRecord)) {
    if (SENSITIVE_KEY_RE.test(key)) {
      sanitized[key] = '[REDACTED]';
    } else if (EMAIL_KEY_RE.test(key) && typeof entryVal === 'string') {
      sanitized[key] = maskEmail(entryVal);
    } else if (PHONE_KEY_RE.test(key) && typeof entryVal === 'string') {
      sanitized[key] = maskPhone(entryVal);
    } else {
      sanitized[key] = redactSensitiveData(entryVal, depth + 1);
    }
  }

  return sanitized;
}
