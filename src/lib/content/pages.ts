import { and, asc, eq } from 'drizzle-orm';
import type { AppDatabase } from '../../db/index.ts';
import { contentPageTranslations, contentPages } from '../../db/schema/index.ts';
import { recordAuditLog } from '../auth/audit.ts';
import { CatalogError } from '../catalog/errors.ts';
import { extractPgErrorCode } from '../catalog/pg-errors.ts';
import { recordPathChanges } from '../catalog/redirects.ts';
import type { ContentPageFormInput } from './schemas.ts';
import type { ContentActor } from './solutions.ts';

export interface ContentPageTranslationFields {
  readonly title: string;
  readonly subtitle: string;
  readonly bodyMarkdown: string;
  readonly seoTitle: string;
  readonly seoDescription: string;
}

export interface ContentPageListItem {
  readonly id: string;
  readonly pageGroup: 'company' | 'policy' | 'esg';
  readonly slug: string;
  readonly titleEn: string;
  readonly hasIdTranslation: boolean;
  readonly showInFooter: boolean;
  readonly sortOrder: number;
  readonly isPublished: boolean;
  readonly updatedAt: Date;
}

export interface ContentPageDetail {
  readonly id: string;
  readonly pageGroup: 'company' | 'policy' | 'esg';
  readonly slug: string;
  readonly showInFooter: boolean;
  readonly sortOrder: number;
  readonly isPublished: boolean;
  readonly en: ContentPageTranslationFields;
  readonly id_: ContentPageTranslationFields;
}

export function emptyPageTranslation(): ContentPageTranslationFields {
  return { title: '', subtitle: '', bodyMarkdown: '', seoTitle: '', seoDescription: '' };
}

function publicPathForPage(slug: string): string {
  return slug === 'about' ? '/about' : `/policies/${slug}`;
}

export async function listContentPages(db: AppDatabase): Promise<ContentPageListItem[]> {
  const [rows, translations] = await Promise.all([
    db.select().from(contentPages).orderBy(asc(contentPages.pageGroup), asc(contentPages.sortOrder), asc(contentPages.slug)),
    db.select({ pageId: contentPageTranslations.pageId, locale: contentPageTranslations.locale, title: contentPageTranslations.title }).from(contentPageTranslations),
  ]);

  const transMap = new Map<string, { en?: string; id?: string }>();
  for (const tr of translations) {
    const entry = transMap.get(tr.pageId) ?? {};
    entry[tr.locale] = tr.title;
    transMap.set(tr.pageId, entry);
  }

  return rows.map((row) => ({
    id: row.id,
    pageGroup: row.pageGroup,
    slug: row.slug,
    titleEn: transMap.get(row.id)?.en ?? row.slug,
    hasIdTranslation: Boolean(transMap.get(row.id)?.id),
    showInFooter: row.showInFooter,
    sortOrder: row.sortOrder,
    isPublished: row.isPublished,
    updatedAt: row.updatedAt,
  }));
}

export async function getContentPageDetail(db: AppDatabase, id: string): Promise<ContentPageDetail | null> {
  const [row] = await db.select().from(contentPages).where(eq(contentPages.id, id)).limit(1);
  if (!row) return null;

  const translations = await db.select().from(contentPageTranslations).where(eq(contentPageTranslations.pageId, id));
  const toFields = (tr?: typeof translations[number]): ContentPageTranslationFields =>
    tr
      ? {
          title: tr.title,
          subtitle: tr.subtitle ?? '',
          bodyMarkdown: tr.bodyMarkdown,
          seoTitle: tr.seoTitle ?? '',
          seoDescription: tr.seoDescription ?? '',
        }
      : emptyPageTranslation();

  return {
    id: row.id,
    pageGroup: row.pageGroup,
    slug: row.slug,
    showInFooter: row.showInFooter,
    sortOrder: row.sortOrder,
    isPublished: row.isPublished,
    en: toFields(translations.find((t) => t.locale === 'en')),
    id_: toFields(translations.find((t) => t.locale === 'id')),
  };
}

export async function upsertContentPage(
  db: AppDatabase,
  input: ContentPageFormInput,
  actor: ContentActor,
): Promise<{ readonly id: string; readonly slug: string; readonly redirectsRecorded: number }> {
  try {
    return await db.transaction(async (tx) => {
      const txDb = tx as unknown as AppDatabase;
      let existing: typeof contentPages.$inferSelect | undefined;
      if (input.id) {
        const [found] = await tx.select().from(contentPages).where(eq(contentPages.id, input.id)).limit(1);
        if (!found) throw new CatalogError('NOT_FOUND', 'Page not found.');
        existing = found;
      }

      const dups = await tx.select({ id: contentPages.id }).from(contentPages).where(eq(contentPages.slug, input.slug)).limit(2);
      if (dups.some((r) => r.id !== input.id)) {
        throw new CatalogError('DUPLICATE', 'A page with this slug already exists.', { slug: 'Slug is already in use.' });
      }

      const now = new Date();
      let pageId: string;
      let redirectsRecorded = 0;

      if (existing) {
        await tx
          .update(contentPages)
          .set({
            pageGroup: input.pageGroup,
            slug: input.slug,
            showInFooter: input.showInFooter,
            sortOrder: input.sortOrder,
            isPublished: input.isPublished,
            updatedAt: now,
          })
          .where(eq(contentPages.id, existing.id));
        pageId = existing.id;

        if (existing.slug !== input.slug && existing.isPublished) {
          redirectsRecorded = await recordPathChanges(txDb, [
            { entityType: 'page', oldPath: publicPathForPage(existing.slug), newPath: publicPathForPage(input.slug) },
          ]);
        }
      } else {
        const [inserted] = await tx
          .insert(contentPages)
          .values({
            pageGroup: input.pageGroup,
            slug: input.slug,
            showInFooter: input.showInFooter,
            sortOrder: input.sortOrder,
            isPublished: input.isPublished,
            updatedAt: now,
          })
          .returning({ id: contentPages.id });
        pageId = inserted!.id;
      }

      const enValues = {
        title: input.en.title,
        subtitle: input.en.subtitle || null,
        bodyMarkdown: input.en.bodyMarkdown,
        seoTitle: input.en.seoTitle || null,
        seoDescription: input.en.seoDescription || null,
      };
      await tx
        .insert(contentPageTranslations)
        .values({ pageId, locale: 'en', ...enValues })
        .onConflictDoUpdate({ target: [contentPageTranslations.pageId, contentPageTranslations.locale], set: enValues });

      if (input.id_.title && input.id_.bodyMarkdown) {
        const idValues = {
          title: input.id_.title,
          subtitle: input.id_.subtitle || null,
          bodyMarkdown: input.id_.bodyMarkdown,
          seoTitle: input.id_.seoTitle || null,
          seoDescription: input.id_.seoDescription || null,
        };
        await tx
          .insert(contentPageTranslations)
          .values({ pageId, locale: 'id', ...idValues })
          .onConflictDoUpdate({ target: [contentPageTranslations.pageId, contentPageTranslations.locale], set: idValues });
      } else {
        await tx
          .delete(contentPageTranslations)
          .where(and(eq(contentPageTranslations.pageId, pageId), eq(contentPageTranslations.locale, 'id')));
      }

      await recordAuditLog(txDb, {
        actorUserId: actor.userId,
        action: existing ? 'page.update' : 'page.create',
        entityType: 'content_page',
        entityId: pageId,
        metadata: { slug: input.slug, pageGroup: input.pageGroup, isPublished: input.isPublished, redirectsRecorded },
        ipAddress: actor.ipAddress ?? null,
      });

      return { id: pageId, slug: input.slug, redirectsRecorded };
    });
  } catch (err) {
    if (err instanceof CatalogError) throw err;
    if (extractPgErrorCode(err) === '23505') {
      throw new CatalogError('DUPLICATE', 'A page with this slug already exists.', { slug: 'Slug is already in use.' });
    }
    throw err;
  }
}

export async function deleteContentPage(
  db: AppDatabase,
  input: { readonly id: string; readonly actorUserId: string; readonly ipAddress?: string | null },
): Promise<void> {
  const [existing] = await db.select({ id: contentPages.id, slug: contentPages.slug }).from(contentPages).where(eq(contentPages.id, input.id)).limit(1);
  if (!existing) throw new CatalogError('NOT_FOUND', 'Page not found.');

  await db.transaction(async (tx) => {
    await tx.delete(contentPages).where(eq(contentPages.id, input.id));
    await recordAuditLog(tx as unknown as AppDatabase, {
      actorUserId: input.actorUserId,
      action: 'page.delete',
      entityType: 'content_page',
      entityId: input.id,
      metadata: { slug: existing.slug },
      ipAddress: input.ipAddress ?? null,
    });
  });
}
