import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { eq, sql } from 'drizzle-orm';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppDatabase } from '../src/db/index.ts';
import * as schema from '../src/db/schema/index.ts';
import { createSession, validateSession } from '../src/lib/auth/session.ts';
import { verifyPassword } from '../src/lib/auth/password.ts';
import { listAuditLogs } from '../src/lib/operations/audit-view.ts';
import {
  deleteInquiry,
  generateInquiryReferenceNo,
  getInquiryDetail,
  listInquiries,
  resolveInquiryRecipient,
  submitInquiry,
  updateInquiry,
} from '../src/lib/operations/inquiries.ts';
import {
  buildInquiryEmailContent,
  resolveSmtpConfig,
  sanitizeMailHeader,
  sendInquiryNotificationEmail,
} from '../src/lib/operations/mailer.ts';
import { inquirySubmitSchema } from '../src/lib/operations/schemas.ts';
import { getSiteSettings, updateSiteSettings } from '../src/lib/operations/settings.ts';
import {
  changeAdminUserRole,
  createAdminUser,
  listAdminUsers,
  toggleAdminUserActive,
} from '../src/lib/operations/users.ts';
import { getNavItemsForRole } from '../src/lib/auth/rbac.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

describe('M3.2 — Mailer Header Injection & Config Safety', () => {
  it('strips CR/LF from email headers and escapes HTML bodies', () => {
    expect(sanitizeMailHeader('Acme\r\nBcc: evil@attacker.test')).toBe('Acme Bcc: evil@attacker.test');
    const content = buildInquiryEmailContent({
      referenceNo: 'DMO-202612-AB12',
      inquiryType: 'request_quote',
      fullName: 'Bob <script>alert(1)</script>',
      companyName: 'Evil\r\nBcc: x@y.com',
      workEmail: 'bob@corp.test',
      country: 'Indonesia',
      message: 'Need <b>100</b> modules',
      sourceLocale: 'en',
    });
    expect(content.subject).not.toMatch(/[\r\n]/);
    expect(content.html).not.toContain('<script>');
    expect(content.html).toContain('&lt;script&gt;');
    expect(content.html).not.toContain('<b>100</b>');
  });

  it('degrades gracefully when SMTP is unconfigured', async () => {
    expect(resolveSmtpConfig({})).toBeNull();
    const res = await sendInquiryNotificationEmail(
      {
        referenceNo: 'DMO-202612-0001',
        inquiryType: 'general',
        fullName: 'Jane',
        companyName: 'Acme',
        workEmail: 'jane@acme.test',
        country: 'ID',
        message: 'Hello engineering team',
        sourceLocale: 'en',
      },
      { env: {} },
    );
    expect(res).toEqual({ sent: false, reason: 'not_configured' });
  });

  it('activates all remaining admin navigation links per role', () => {
    expect(getNavItemsForRole('super_admin').every((i) => i.available)).toBe(true);
    expect(getNavItemsForRole('sales').find((i) => i.id === 'inquiries')?.available).toBe(true);
    expect(getNavItemsForRole('editor').find((i) => i.id === 'inquiries')).toBeUndefined();
    expect(getNavItemsForRole('sales').find((i) => i.id === 'users')).toBeUndefined();
  });
});

describe('M3.2 — Inquiries, Settings, Users & Audit Trail (PostgreSQL PGlite)', () => {
  let client: PGlite;
  let db: AppDatabase;
  let rootId = '';

  beforeAll(async () => {
    client = new PGlite();
    const pg = drizzlePglite(client, { schema });
    await migratePglite(pg, { migrationsFolder: path.join(ROOT_DIR, 'drizzle') });
    db = pg as unknown as AppDatabase;
  }, 60_000);

  afterAll(async () => {
    await client.close();
  });

  beforeEach(async () => {
    await db.execute(
      sql`TRUNCATE TABLE audit_logs, sessions, inquiries, site_settings, users CASCADE`,
    );
    const [root] = await db
      .insert(schema.users)
      .values({
        email: 'admin@dmo.test',
        fullName: 'Root Admin',
        role: 'super_admin',
        passwordHash: 'x',
      })
      .returning({ id: schema.users.id });
    rootId = root!.id;
  });

  it('generates DMO-YYYYMM-XXXX reference codes and silently drops honeypot spam', async () => {
    const ref = generateInquiryReferenceNo('DMO', new Date('2026-12-15T00:00:00Z'));
    expect(ref).toMatch(/^DMO-202612-[0-9A-F]{4}$/);

    const spam = inquirySubmitSchema.parse({
      inquiryType: 'general',
      productId: '',
      solutionId: '',
      fullName: 'Bot',
      companyName: 'Spam Co',
      workEmail: 'bot@spam.test',
      country: 'XX',
      message: 'Buy cheap watches right now!',
      website: 'https://spam.example',
    });
    const res = await submitInquiry(db, spam, { ipAddress: '198.51.100.1' });
    expect(res.spamDropped).toBe(true);
    expect(await db.select().from(schema.inquiries)).toHaveLength(0);
  });

  it('persists inquiry even when SMTP fails, masks PII in overview, allows detail update & delete', async () => {
    const input = inquirySubmitSchema.parse({
      inquiryType: 'oem_custom_project',
      productId: '',
      solutionId: '',
      fullName: 'Raka Pratama',
      companyName: 'PT Audio Nusantara',
      workEmail: 'raka.pratama@nusantara.co.id',
      phone: '+62 812-3456-7890',
      country: 'Indonesia',
      estimatedQty: '500 units/year',
      message: 'Interested in custom Class-D 2x1000W platform.',
      sourceLocale: 'id',
    });

    const failingMailer = vi.fn().mockResolvedValue({ sent: false, reason: 'send_failed' });
    const submitted = await submitInquiry(db, input, { ipAddress: '203.0.113.5', mailer: failingMailer });
    expect(submitted.referenceNo).toMatch(/^DMO-\d{6}-[0-9A-F]{4}$/);
    expect(submitted.emailSent).toBe(false);
    expect(failingMailer).toHaveBeenCalledTimes(1);

    // Overview masks email & phone strictly
    const list = await listInquiries(db);
    expect(list.total).toBe(1);
    expect(list.items[0]!.workEmailMasked).toBe('r***@nusantara.co.id');
    expect(list.items[0]!.phoneMasked).toContain('7890');
    expect(list.items[0]!.phoneMasked).not.toContain('3456');
    expect(JSON.stringify(list)).not.toContain('raka.pratama@nusantara.co.id');

    // Full detail visible for sales/super_admin
    const detail = await getInquiryDetail(db, list.items[0]!.id);
    expect(detail?.workEmail).toBe('raka.pratama@nusantara.co.id');

    // Workflow update + audit log
    await updateInquiry(
      db,
      { id: detail!.id, status: 'replied', assignedTo: rootId, internalNotes: 'Sent rev-A quote' },
      { userId: rootId, ipAddress: '10.0.0.1' },
    );
    expect((await getInquiryDetail(db, detail!.id))?.status).toBe('replied');

    // Successful mailer sets emailNotifiedAt
    const okMailer = vi.fn().mockResolvedValue({ sent: true });
    const sub2 = await submitInquiry(db, { ...input, workEmail: 'second@corp.test' }, { mailer: okMailer });
    expect(sub2.emailSent).toBe(true);
    const [row2] = await db.select().from(schema.inquiries).where(eq(schema.inquiries.referenceNo, sub2.referenceNo));
    expect(row2?.emailNotifiedAt).toBeInstanceOf(Date);

    // Audit trail never contains raw emails
    const audit = await listAuditLogs(db);
    expect(JSON.stringify(audit)).not.toContain('raka.pratama@nusantara.co.id');
    expect(JSON.stringify(audit)).not.toContain('second@corp.test');

    await deleteInquiry(db, { id: detail!.id, actorUserId: rootId });
    expect((await listInquiries(db)).total).toBe(1);
  });

  it('manages admin users with Argon2id, masked emails, last-root protection, and instant session revocation', async () => {
    const created = await createAdminUser(
      db,
      { email: 'sales1@dmo.test', fullName: 'Siti Sales', role: 'sales', password: 'StrongPassword!2026' },
      { userId: rootId },
      { argon2MemoryKiB: 256 },
    );
    const [row] = await db.select().from(schema.users).where(eq(schema.users.id, created.id));
    expect(row?.passwordHash.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword('StrongPassword!2026', row!.passwordHash)).toBe(true);

    // Overview list masks emails
    const usersList = await listAdminUsers(db);
    expect(JSON.stringify(usersList)).not.toContain('sales1@dmo.test');
    expect(usersList.find((u) => u.id === created.id)?.emailMasked).toBe('s***@dmo.test');

    // Cannot deactivate self or demote last active super_admin
    await expect(
      toggleAdminUserActive(db, { targetUserId: rootId, isActive: false, actorUserId: rootId }),
    ).rejects.toThrow();
    await expect(
      changeAdminUserRole(db, { targetUserId: rootId, role: 'editor', actorUserId: rootId }),
    ).rejects.toThrow();

    // Deactivating sales1 revokes her active session immediately
    const sess = await createSession(db, { userId: created.id });
    expect(await validateSession(db, sess.rawToken)).not.toBeNull();
    const { revokedSessions } = await toggleAdminUserActive(db, {
      targetUserId: created.id,
      isActive: false,
      actorUserId: rootId,
    });
    expect(revokedSessions).toBe(1);
    expect(await validateSession(db, sess.rawToken)).toBeNull();
  });

  it('routes technical_question inquiries to support@dmosengineering.com and quote/OEM inquiries to sales@dmosengineering.com', async () => {
    const defaults = await getSiteSettings(db);
    expect(defaults.companyProfile.supportEmail).toBe('support@dmosengineering.com');
    expect(defaults.companyProfile.salesEmail).toBe('sales@dmosengineering.com');
    expect(defaults.companyProfile.salesContactName).toBe('Ulung');
    expect(defaults.companyProfile.salesPhone).toBe('+62 857-0200-2636');
    expect(defaults.companyProfile.supportContactName).toBe('Didiek');
    expect(defaults.companyProfile.supportPhone).toBe('+62 812-2967-2600');

    expect(resolveInquiryRecipient('technical_question', defaults)).toBe('support@dmosengineering.com');
    expect(resolveInquiryRecipient('request_quote', defaults)).toBe('sales@dmosengineering.com');
    expect(resolveInquiryRecipient('oem_custom_project', defaults)).toBe('sales@dmosengineering.com');
    expect(resolveInquiryRecipient('general', defaults)).toBe('sales@dmosengineering.com');

    const techMailer = vi.fn().mockResolvedValue({ sent: true });
    await submitInquiry(
      db,
      inquirySubmitSchema.parse({
        inquiryType: 'technical_question',
        productId: '',
        solutionId: '',
        fullName: 'Budi Santoso',
        companyName: 'CV Suara Presisi',
        workEmail: 'budi@suarapresisi.id',
        country: 'Indonesia',
        message: 'Need pinout clarification for auxiliary +12V DSP rail on DMO-X2500.',
        sourceLocale: 'id',
      }),
      { ipAddress: '127.0.0.1', mailer: techMailer },
    );
    expect(techMailer).toHaveBeenCalledWith(
      expect.objectContaining({ inquiryType: 'technical_question' }),
      { recipientOverride: 'support@dmosengineering.com' },
    );

    expect(
      resolveInquiryRecipient('technical_question', {
        ...defaults,
        inquiryRouting: {
          ...defaults.inquiryRouting,
          supportRecipientEmail: 'lab-desk@dmosengineering.com',
        },
      }),
    ).toBe('lab-desk@dmosengineering.com');
  });

  it('reads defaults and persists validated site settings', async () => {
    const initial = await getSiteSettings(db);
    expect(initial.inquiryRouting.referencePrefix).toBe('DMO');

    await updateSiteSettings(
      db,
      {
        inquiryRouting: {
          referencePrefix: 'DMOE',
          notifyOnNewInquiry: false,
          recipientEmail: 'quotes@dmosengineering.com',
          supportRecipientEmail: 'support@dmosengineering.com',
          autoAcknowledgeSender: false,
        },
      },
      { userId: rootId },
    );
    const updated = await getSiteSettings(db);
    expect(updated.inquiryRouting.referencePrefix).toBe('DMOE');
    expect(updated.inquiryRouting.notifyOnNewInquiry).toBe(false);
    expect(updated.inquiryRouting.supportRecipientEmail).toBe('support@dmosengineering.com');
  });
});
