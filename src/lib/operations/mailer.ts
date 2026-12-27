import nodemailer from 'nodemailer';
import { appLogger } from '../logging/index.ts';

export interface SmtpConfig {
  readonly host: string;
  readonly port: number;
  readonly secure: boolean;
  readonly user: string;
  readonly pass: string;
  readonly from: string;
  readonly defaultRecipient: string;
}

export interface InquiryEmailPayload {
  readonly referenceNo: string;
  readonly inquiryType: string;
  readonly fullName: string;
  readonly companyName: string;
  readonly workEmail: string;
  readonly phone?: string | null;
  readonly country: string;
  readonly estimatedQty?: string | null;
  readonly productSku?: string | null;
  readonly solutionTitle?: string | null;
  readonly message: string;
  readonly sourceLocale: 'en' | 'id';
}

export interface MailSendResult {
  readonly sent: boolean;
  readonly reason?: 'not_configured' | 'send_failed';
}

/** Strips CR/LF/control chars to prevent SMTP header injection. */
export function sanitizeMailHeader(value: string, maxLength = 200): string {
  return value.replace(/[\r\n\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, maxLength);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function resolveSmtpConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
): SmtpConfig | null {
  const host = (env.SMTP_HOST ?? '').trim();
  const from = sanitizeMailHeader(env.SMTP_FROM_ADDRESS ?? '', 255);
  const defaultRecipient = sanitizeMailHeader(env.INQUIRY_DEFAULT_RECIPIENT ?? '', 255);
  if (!host || !from || !defaultRecipient) {
    return null;
  }

  const parsedPort = Number.parseInt(env.SMTP_PORT ?? '587', 10);
  const port = Number.isFinite(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : 587;
  const secure = env.SMTP_SECURE === 'true' || port === 465;

  return {
    host,
    port,
    secure,
    user: (env.SMTP_USER ?? '').trim(),
    pass: env.SMTP_PASS ?? '',
    from,
    defaultRecipient,
  };
}

export function buildInquiryEmailContent(payload: InquiryEmailPayload) {
  const ref = sanitizeMailHeader(payload.referenceNo, 40);
  const company = sanitizeMailHeader(payload.companyName, 160);
  const subject = `[${ref}] New B2B Inquiry (${payload.inquiryType}) — ${company}`;

  const rows: [string, string][] = [
    ['Reference', ref],
    ['Type', payload.inquiryType],
    ['Name', payload.fullName],
    ['Company', payload.companyName],
    ['Work Email', payload.workEmail],
    ['Phone', payload.phone || '—'],
    ['Country', payload.country],
    ['Estimated Qty', payload.estimatedQty || '—'],
    ['Product', payload.productSku || '—'],
    ['Solution', payload.solutionTitle || '—'],
    ['Locale', payload.sourceLocale.toUpperCase()],
  ];

  const text = [
    `New B2B inquiry received (${ref})`,
    '',
    ...rows.map(([k, v]) => `${k}: ${v}`),
    '',
    'Message:',
    payload.message,
  ].join('\n');

  const htmlRows = rows
    .map(
      ([k, v]) =>
        `<tr><th align="left" style="padding:6px 10px;border:1px solid #ddd;background:#f4f4f4">${escapeHtml(k)}</th><td style="padding:6px 10px;border:1px solid #ddd">${escapeHtml(v)}</td></tr>`,
    )
    .join('');

  const html = `<!doctype html><html><body style="font-family:sans-serif;color:#332F29"><h2>New B2B Inquiry: ${escapeHtml(ref)}</h2><table style="border-collapse:collapse;font-size:14px">${htmlRows}</table><h3>Message</h3><pre style="white-space:pre-wrap;font-family:inherit;background:#f4f4f4;padding:12px;border-radius:6px">${escapeHtml(payload.message)}</pre></body></html>`;

  return { subject, text, html };
}

/**
 * Sends a transactional B2B inquiry notification via SMTP (`nodemailer`).
 * Never throws on SMTP failure so lead persistence always succeeds (`FR-09`).
 * Never logs credentials, tokens, or raw PII payloads.
 */
export async function sendInquiryNotificationEmail(
  payload: InquiryEmailPayload,
  options?: {
    readonly env?: Readonly<Record<string, string | undefined>>;
    readonly recipientOverride?: string | null;
  },
): Promise<MailSendResult> {
  const config = resolveSmtpConfig(options?.env);
  if (!config) {
    return { sent: false, reason: 'not_configured' };
  }

  const recipient = sanitizeMailHeader(options?.recipientOverride || config.defaultRecipient, 255);
  if (!recipient || !recipient.includes('@')) {
    return { sent: false, reason: 'not_configured' };
  }

  const content = buildInquiryEmailContent(payload);
  try {
    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      connectionTimeout: 5_000,
      socketTimeout: 10_000,
      ...(config.user ? { auth: { user: config.user, pass: config.pass } } : {}),
    });

    await transporter.sendMail({
      from: config.from,
      to: recipient,
      replyTo: sanitizeMailHeader(payload.workEmail, 255),
      subject: content.subject,
      text: content.text,
      html: content.html,
    });
    return { sent: true };
  } catch (err) {
    appLogger.error(
      '[mailer] Inquiry notification failed; lead persisted safely',
      { referenceNo: payload.referenceNo, inquiryType: payload.inquiryType },
      err,
    );
    return { sent: false, reason: 'send_failed' };
  }
}
