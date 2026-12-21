import { and, asc, count, eq, inArray } from 'drizzle-orm';
import type { AppDatabase } from '../../db/index.ts';
import {
  inquiries,
  mediaAssets,
  products,
  solutionProducts,
  solutionTranslations,
  solutions,
} from '../../db/schema/index.ts';
import { recordAuditLog } from '../auth/audit.ts';
import type { ImpactRelation } from '../admin/media.ts';
import { CatalogError } from '../catalog/errors.ts';
import { extractPgErrorCode } from '../catalog/pg-errors.ts';
import { recordPathChanges } from '../catalog/redirects.ts';
import type { SolutionFormInput } from './schemas.ts';

export interface ContentActor {
  readonly userId: string;
  readonly ipAddress?: string | null;
}

export interface SolutionTranslationFields {
  readonly title: string;
  readonly subtitle: string;
  readonly challengeMarkdown: string;
  readonly approachMarkdown: string;
  readonly highlights: readonly string[];
  readonly seoTitle: string;
  readonly seoDescription: string;
}

export interface SolutionListItem {
  readonly id: string;
  readonly solutionKind: 'application' | 'partnership_model';
  readonly slug: string;
  readonly titleEn: string;
  readonly hasIdTranslation: boolean;
  readonly sortOrder: number;
  readonly isPublished: boolean;
  readonly productCount: number;
  readonly inquiryCount: number;
  readonly impacts: readonly ImpactRelation[];
}

export interface SolutionDetail {
  readonly id: string;
  readonly solutionKind: 'application' | 'partnership_model';
  readonly slug: string;
  readonly heroMediaId: string | null;
  readonly sortOrder: number;
  readonly isPublished: boolean;
  readonly productIds: readonly string[];
  readonly en: SolutionTranslationFields;
  readonly id_: SolutionTranslationFields;
  readonly impacts: readonly ImpactRelation[];
}

export function emptySolutionTranslation(): SolutionTranslationFields {
  return {
    title: '',
    subtitle: '',
    challengeMarkdown: '',
    approachMarkdown: '',
    highlights: [],
    seoTitle: '',
    seoDescription: '',
  };
}

function buildImpacts(productCount: number, inquiryCount: number): ImpactRelation[] {
  const impacts: ImpactRelation[] = [];
  if (productCount > 0) {
    impacts.push({ relation: 'Recommended product links', count: productCount, detail: 'Links removed (products remain intact).' });
  }
  if (inquiryCount > 0) {
    impacts.push({ relation: 'Linked B2B inquiries', count: inquiryCount, detail: 'Inquiries kept with solution reference cleared.' });
  }
  return impacts;
}

export async function listSolutions(db: AppDatabase): Promise<SolutionListItem[]> {
  const [rows, translations, prodCounts, inqCounts] = await Promise.all([
    db.select().from(solutions).orderBy(asc(solutions.solutionKind), asc(solutions.sortOrder), asc(solutions.slug)),
    db.select({ solutionId: solutionTranslations.solutionId, locale: solutionTranslations.locale, title: solutionTranslations.title }).from(solutionTranslations),
    db.select({ solutionId: solutionProducts.solutionId, total: count() }).from(solutionProducts).groupBy(solutionProducts.solutionId),
    db.select({ solutionId: inquiries.solutionId, total: count() }).from(inquiries).groupBy(inquiries.solutionId),
  ]);

  const transMap = new Map<string, { en?: string; id?: string }>();
  for (const tr of translations) {
    const entry = transMap.get(tr.solutionId) ?? {};
    entry[tr.locale] = tr.title;
    transMap.set(tr.solutionId, entry);
  }
  const prodMap = new Map<string, number>(prodCounts.map((r) => [r.solutionId, r.total]));
  const inqMap = new Map<string, number>();
  for (const r of inqCounts) {
    if (r.solutionId) inqMap.set(r.solutionId, r.total);
  }

  return rows.map((row) => {
    const productCount = prodMap.get(row.id) ?? 0;
    const inquiryCount = inqMap.get(row.id) ?? 0;
    return {
      id: row.id,
      solutionKind: row.solutionKind,
      slug: row.slug,
      titleEn: transMap.get(row.id)?.en ?? row.slug,
      hasIdTranslation: Boolean(transMap.get(row.id)?.id),
      sortOrder: row.sortOrder,
      isPublished: row.isPublished,
      productCount,
      inquiryCount,
      impacts: buildImpacts(productCount, inquiryCount),
    };
  });
}

export async function getSolutionDetail(db: AppDatabase, id: string): Promise<SolutionDetail | null> {
  const [row] = await db.select().from(solutions).where(eq(solutions.id, id)).limit(1);
  if (!row) return null;

  const [translations, prodLinks, inqRows] = await Promise.all([
    db.select().from(solutionTranslations).where(eq(solutionTranslations.solutionId, id)),
    db.select({ productId: solutionProducts.productId }).from(solutionProducts).where(eq(solutionProducts.solutionId, id)).orderBy(asc(solutionProducts.sortOrder)),
    db.select({ total: count() }).from(inquiries).where(eq(inquiries.solutionId, id)),
  ]);

  const toFields = (tr?: typeof translations[number]): SolutionTranslationFields =>
    tr
      ? {
          title: tr.title,
          subtitle: tr.subtitle ?? '',
          challengeMarkdown: tr.challengeMarkdown ?? '',
          approachMarkdown: tr.approachMarkdown ?? '',
          highlights: Array.isArray(tr.highlightsJson) ? tr.highlightsJson : [],
          seoTitle: tr.seoTitle ?? '',
          seoDescription: tr.seoDescription ?? '',
        }
      : emptySolutionTranslation();

  return {
    id: row.id,
    solutionKind: row.solutionKind,
    slug: row.slug,
    heroMediaId: row.heroMediaId,
    sortOrder: row.sortOrder,
    isPublished: row.isPublished,
    productIds: prodLinks.map((p) => p.productId),
    en: toFields(translations.find((t) => t.locale === 'en')),
    id_: toFields(translations.find((t) => t.locale === 'id')),
    impacts: buildImpacts(prodLinks.length, inqRows[0]?.total ?? 0),
  };
}

export async function upsertSolution(
  db: AppDatabase,
  input: SolutionFormInput,
  actor: ContentActor,
): Promise<{ readonly id: string; readonly slug: string; readonly redirectsRecorded: number }> {
  if (input.heroMediaId) {
    const [media] = await db.select({ id: mediaAssets.id }).from(mediaAssets).where(eq(mediaAssets.id, input.heroMediaId)).limit(1);
    if (!media) {
      throw new CatalogError('INVALID_REFERENCE', 'Selected hero image does not exist.', { heroMediaId: 'Media asset not found.' });
    }
  }
  if (input.productIds.length > 0) {
    const found = await db.select({ id: products.id }).from(products).where(inArray(products.id, input.productIds));
    if (found.length !== input.productIds.length) {
      throw new CatalogError('INVALID_REFERENCE', 'One or more recommended products do not exist.', { productIds: 'Refresh and reselect products.' });
    }
  }

  try {
    return await db.transaction(async (tx) => {
      const txDb = tx as unknown as AppDatabase;
      let existing: typeof solutions.$inferSelect | undefined;
      if (input.id) {
        const [found] = await tx.select().from(solutions).where(eq(solutions.id, input.id)).limit(1);
        if (!found) throw new CatalogError('NOT_FOUND', 'Solution not found.');
        existing = found;
      }

      const dups = await tx.select({ id: solutions.id }).from(solutions).where(eq(solutions.slug, input.slug)).limit(2);
      if (dups.some((r) => r.id !== input.id)) {
        throw new CatalogError('DUPLICATE', 'A solution with this slug already exists.', { slug: 'Slug is already in use.' });
      }

      const now = new Date();
      let solutionId: string;
      let redirectsRecorded = 0;

      if (existing) {
        await tx
          .update(solutions)
          .set({
            solutionKind: input.solutionKind,
            slug: input.slug,
            heroMediaId: input.heroMediaId,
            sortOrder: input.sortOrder,
            isPublished: input.isPublished,
            updatedAt: now,
          })
          .where(eq(solutions.id, existing.id));
        solutionId = existing.id;

        if (existing.slug !== input.slug && existing.isPublished) {
          redirectsRecorded = await recordPathChanges(txDb, [
            { entityType: 'solution', oldPath: `/solutions/${existing.slug}`, newPath: `/solutions/${input.slug}` },
          ]);
        }
      } else {
        const [inserted] = await tx
          .insert(solutions)
          .values({
            solutionKind: input.solutionKind,
            slug: input.slug,
            heroMediaId: input.heroMediaId,
            sortOrder: input.sortOrder,
            isPublished: input.isPublished,
            createdAt: now,
            updatedAt: now,
          })
          .returning({ id: solutions.id });
        solutionId = inserted!.id;
      }

      const enValues = {
        title: input.en.title,
        subtitle: input.en.subtitle || null,
        challengeMarkdown: input.en.challengeMarkdown || null,
        approachMarkdown: input.en.approachMarkdown || null,
        highlightsJson: [...input.en.highlights],
        seoTitle: input.en.seoTitle || null,
        seoDescription: input.en.seoDescription || null,
      };
      await tx
        .insert(solutionTranslations)
        .values({ solutionId, locale: 'en', ...enValues })
        .onConflictDoUpdate({ target: [solutionTranslations.solutionId, solutionTranslations.locale], set: enValues });

      const hasId = Object.entries(input.id_).some(([, v]) => (Array.isArray(v) ? v.length > 0 : v !== ''));
      if (hasId && input.id_.title) {
        const idValues = {
          title: input.id_.title,
          subtitle: input.id_.subtitle || null,
          challengeMarkdown: input.id_.challengeMarkdown || null,
          approachMarkdown: input.id_.approachMarkdown || null,
          highlightsJson: [...input.id_.highlights],
          seoTitle: input.id_.seoTitle || null,
          seoDescription: input.id_.seoDescription || null,
        };
        await tx
          .insert(solutionTranslations)
          .values({ solutionId, locale: 'id', ...idValues })
          .onConflictDoUpdate({ target: [solutionTranslations.solutionId, solutionTranslations.locale], set: idValues });
      } else {
        await tx
          .delete(solutionTranslations)
          .where(and(eq(solutionTranslations.solutionId, solutionId), eq(solutionTranslations.locale, 'id')));
      }

      await tx.delete(solutionProducts).where(eq(solutionProducts.solutionId, solutionId));
      if (input.productIds.length > 0) {
        await tx.insert(solutionProducts).values(
          input.productIds.map((productId, idx) => ({ solutionId, productId, sortOrder: idx })),
        );
      }

      await recordAuditLog(txDb, {
        actorUserId: actor.userId,
        action: existing ? 'solution.update' : 'solution.create',
        entityType: 'solution',
        entityId: solutionId,
        metadata: { slug: input.slug, kind: input.solutionKind, isPublished: input.isPublished, redirectsRecorded },
        ipAddress: actor.ipAddress ?? null,
      });

      return { id: solutionId, slug: input.slug, redirectsRecorded };
    });
  } catch (err) {
    if (err instanceof CatalogError) throw err;
    if (extractPgErrorCode(err) === '23505') {
      throw new CatalogError('DUPLICATE', 'A solution with this slug already exists.', { slug: 'Slug is already in use.' });
    }
    throw err;
  }
}

export async function listSolutionProductChoices(
  db: AppDatabase,
): Promise<{ readonly id: string; readonly skuCode: string; readonly nameEn: string }[]> {
  const rows = await db
    .select({
      id: products.id,
      skuCode: products.skuCode,
    })
    .from(products)
    .orderBy(asc(products.skuCode))
    .limit(300);
  return rows.map((row) => ({ id: row.id, skuCode: row.skuCode, nameEn: row.skuCode }));
}

export async function deleteSolution(
  db: AppDatabase,
  input: { readonly id: string; readonly actorUserId: string; readonly ipAddress?: string | null },
): Promise<void> {
  const [existing] = await db.select({ id: solutions.id, slug: solutions.slug }).from(solutions).where(eq(solutions.id, input.id)).limit(1);
  if (!existing) throw new CatalogError('NOT_FOUND', 'Solution not found.');

  await db.transaction(async (tx) => {
    await tx.delete(solutions).where(eq(solutions.id, input.id));
    await recordAuditLog(tx as unknown as AppDatabase, {
      actorUserId: input.actorUserId,
      action: 'solution.delete',
      entityType: 'solution',
      entityId: input.id,
      metadata: { slug: existing.slug },
      ipAddress: input.ipAddress ?? null,
    });
  });
}
