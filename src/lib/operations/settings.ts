import { eq } from 'drizzle-orm';
import type { AppDatabase } from '../../db/index.ts';
import { siteSettings } from '../../db/schema/index.ts';
import { recordAuditLog } from '../auth/audit.ts';
import {
  DEFAULT_MAINTENANCE_MODE,
  parseMaintenanceSetting,
} from './maintenance.ts';
import {
  companyProfileSettingSchema,
  inquiryRoutingSettingSchema,
  seoDefaultsSettingSchema,
  type AllSiteSettings,
  type CompanyProfileSetting,
  type InquiryRoutingSetting,
  type SeoDefaultsSetting,
} from './schemas.ts';

export const DEFAULT_SITE_SETTINGS: AllSiteSettings = {
  companyProfile: {
    brandName: 'DMOS Engineering',
    legalName: 'PT DMOS Engineering Indonesia',
    headquarters: 'Surabaya & Jakarta, Indonesia',
    supportEmail: 'support@dmosengineering.com',
    salesEmail: 'sales@dmosengineering.com',
    salesContactName: 'Ulung',
    salesPhone: '+62 857-0200-2636',
    supportContactName: 'Didiek',
    supportPhone: '+62 812-2967-2600',
    phone: '+62 857-0200-2636',
  },
  seoDefaults: {
    defaultLocale: 'en',
    titleTemplateEn: '%s | DMOS Engineering',
    titleTemplateId: '%s | DMOS Engineering Indonesia',
    defaultDescriptionEn: 'High-efficiency Class-D audio amplifier modules, rack amplifiers, DSP controllers, and custom OEM platforms.',
    defaultDescriptionId: 'Modul amplifier Class-D efisiensi tinggi, amplifier rak, kontroler DSP, dan platform OEM kustom.',
  },
  inquiryRouting: {
    referencePrefix: 'DMO',
    notifyOnNewInquiry: true,
    recipientEmail: '',
    supportRecipientEmail: '',
    autoAcknowledgeSender: false,
  },
  maintenanceMode: DEFAULT_MAINTENANCE_MODE,
};

export async function getSiteSettings(db: AppDatabase): Promise<AllSiteSettings> {
  const rows = await db.select().from(siteSettings);
  const byKey = new Map<string, Record<string, unknown>>(rows.map((r) => [r.key, r.valueJson]));

  const companyParsed = companyProfileSettingSchema.safeParse({
    ...DEFAULT_SITE_SETTINGS.companyProfile,
    ...(byKey.get('company_profile') ?? {}),
  });
  const seoParsed = seoDefaultsSettingSchema.safeParse({
    ...DEFAULT_SITE_SETTINGS.seoDefaults,
    ...(byKey.get('seo_defaults') ?? {}),
  });
  const routingParsed = inquiryRoutingSettingSchema.safeParse({
    ...DEFAULT_SITE_SETTINGS.inquiryRouting,
    ...(byKey.get('inquiry_routing') ?? {}),
  });

  return {
    companyProfile: companyParsed.success ? companyParsed.data : DEFAULT_SITE_SETTINGS.companyProfile,
    seoDefaults: seoParsed.success ? seoParsed.data : DEFAULT_SITE_SETTINGS.seoDefaults,
    inquiryRouting: routingParsed.success ? routingParsed.data : DEFAULT_SITE_SETTINGS.inquiryRouting,
    maintenanceMode: parseMaintenanceSetting(byKey.get('maintenance_mode')),
  };
}

export async function updateSiteSettings(
  db: AppDatabase,
  input: {
    readonly companyProfile?: CompanyProfileSetting;
    readonly seoDefaults?: SeoDefaultsSetting;
    readonly inquiryRouting?: InquiryRoutingSetting;
  },
  actor: { readonly userId: string; readonly ipAddress?: string | null },
): Promise<void> {
  const now = new Date();
  const updatedKeys: string[] = [];

  await db.transaction(async (tx) => {
    const save = async (key: string, valueJson: Record<string, unknown>) => {
      await tx
        .insert(siteSettings)
        .values({ key, valueJson, updatedAt: now })
        .onConflictDoUpdate({
          target: siteSettings.key,
          set: { valueJson, updatedAt: now },
        });
      updatedKeys.push(key);
    };

    if (input.companyProfile) await save('company_profile', input.companyProfile);
    if (input.seoDefaults) await save('seo_defaults', input.seoDefaults);
    if (input.inquiryRouting) await save('inquiry_routing', input.inquiryRouting);

    await recordAuditLog(tx as unknown as AppDatabase, {
      actorUserId: actor.userId,
      action: 'settings.update',
      entityType: 'site_settings',
      metadata: { updatedKeys },
      ipAddress: actor.ipAddress ?? null,
    });
  });
}

export async function getSettingByKey(db: AppDatabase, key: string) {
  const [row] = await db.select().from(siteSettings).where(eq(siteSettings.key, key)).limit(1);
  return row?.valueJson ?? null;
}
