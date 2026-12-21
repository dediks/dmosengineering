import { and, desc, eq } from 'drizzle-orm';
import type { AppDatabase } from '../../db/index.ts';
import { articleTranslations, articles, mediaAssets } from '../../db/schema/index.ts';
import { recordAuditLog } from '../auth/audit.ts';
import { CatalogError } from '../catalog/errors.ts';
import { extractPgErrorCode } from '../catalog/pg-errors.ts';
import { recordPathChanges } from '../catalog/redirects.ts';
import { estimateReadingMinutes } from '../security/markdown.ts';
import type { ArticleFormInput } from './schemas.ts';
import type { ContentActor } from './solutions.ts';

export interface ArticleTranslationFields {
  readonly title: string;
  readonly excerpt: string;
  readonly bodyMarkdown: string;
  readonly readingMinutes: string;
  readonly seoTitle: string;
  readonly seoDescription: string;
}

export interface ArticleListItem {
  readonly id: string;
  readonly articleType: 'engineering_insight' | 'whitepaper' | 'company_news';
  readonly slug: string;
  readonly titleEn: string;
  readonly hasIdTranslation: boolean;
  readonly status: 'draft' | 'published';
  readonly readingMinutes: number;
  readonly publishedAt: Date | null;
  readonly updatedAt: Date;
}

export interface ArticleDetail {
  readonly id: string;
  readonly articleType: 'engineering_insight' | 'whitepaper' | 'company_news';
  readonly slug: string;
  readonly coverMediaId: string | null;
  readonly status: 'draft' | 'published';
  readonly publishedAt: Date | null;
  readonly en: ArticleTranslationFields;
  readonly id_: ArticleTranslationFields;
}

export function emptyArticleTranslation(): ArticleTranslationFields {
  return { title: '', excerpt: '', bodyMarkdown: '', readingMinutes: '', seoTitle: '', seoDescription: '' };
}

export async function listArticles(db: AppDatabase): Promise<ArticleListItem[]> {
  const [rows, translations] = await Promise.all([
    db.select().from(articles).orderBy(desc(articles.updatedAt)),
    db.select({ articleId: articleTranslations.articleId, locale: articleTranslations.locale, title: articleTranslations.title, readingMinutes: articleTranslations.readingMinutes }).from(articleTranslations),
  ]);

  const transMap = new Map<string, { en?: typeof translations[number]; id?: typeof translations[number] }>();
  for (const tr of translations) {
    const entry = transMap.get(tr.articleId) ?? {};
    entry[tr.locale] = tr;
    transMap.set(tr.articleId, entry);
  }

  return rows.map((row) => ({
    id: row.id,
    articleType: row.articleType,
    slug: row.slug,
    titleEn: transMap.get(row.id)?.en?.title ?? row.slug,
    hasIdTranslation: Boolean(transMap.get(row.id)?.id?.title),
    status: row.status,
    readingMinutes: transMap.get(row.id)?.en?.readingMinutes ?? 3,
    publishedAt: row.publishedAt,
    updatedAt: row.updatedAt,
  }));
}

export async function getArticleDetail(db: AppDatabase, id: string): Promise<ArticleDetail | null> {
  const [row] = await db.select().from(articles).where(eq(articles.id, id)).limit(1);
  if (!row) return null;

  const translations = await db.select().from(articleTranslations).where(eq(articleTranslations.articleId, id));
  const toFields = (tr?: typeof translations[number]): ArticleTranslationFields =>
    tr
      ? {
          title: tr.title,
          excerpt: tr.excerpt ?? '',
          bodyMarkdown: tr.bodyMarkdown,
          readingMinutes: String(tr.readingMinutes),
          seoTitle: tr.seoTitle ?? '',
          seoDescription: tr.seoDescription ?? '',
        }
      : emptyArticleTranslation();

  return {
    id: row.id,
    articleType: row.articleType,
    slug: row.slug,
    coverMediaId: row.coverMediaId,
    status: row.status,
    publishedAt: row.publishedAt,
    en: toFields(translations.find((t) => t.locale === 'en')),
    id_: toFields(translations.find((t) => t.locale === 'id')),
  };
}

export async function upsertArticle(
  db: AppDatabase,
  input: ArticleFormInput,
  actor: ContentActor,
): Promise<{ readonly id: string; readonly slug: string; readonly redirectsRecorded: number }> {
  if (input.coverMediaId) {
    const [media] = await db.select({ id: mediaAssets.id }).from(mediaAssets).where(eq(mediaAssets.id, input.coverMediaId)).limit(1);
    if (!media) {
      throw new CatalogError('INVALID_REFERENCE', 'Selected cover image does not exist.', { coverMediaId: 'Media asset not found.' });
    }
  }

  try {
    return await db.transaction(async (tx) => {
      const txDb = tx as unknown as AppDatabase;
      let existing: typeof articles.$inferSelect | undefined;
      if (input.id) {
        const [found] = await tx.select().from(articles).where(eq(articles.id, input.id)).limit(1);
        if (!found) throw new CatalogError('NOT_FOUND', 'Article not found.');
        existing = found;
      }

      const dups = await tx.select({ id: articles.id }).from(articles).where(eq(articles.slug, input.slug)).limit(2);
      if (dups.some((r) => r.id !== input.id)) {
        throw new CatalogError('DUPLICATE', 'An article with this slug already exists.', { slug: 'Slug is already in use.' });
      }

      const now = new Date();
      const publishedAt =
        input.status === 'published'
          ? (existing?.publishedAt ?? now)
          : (existing?.publishedAt ?? null);

      let articleId: string;
      let redirectsRecorded = 0;

      if (existing) {
        await tx
          .update(articles)
          .set({
            articleType: input.articleType,
            slug: input.slug,
            coverMediaId: input.coverMediaId,
            status: input.status,
            publishedAt,
            updatedAt: now,
          })
          .where(eq(articles.id, existing.id));
        articleId = existing.id;

        if (existing.slug !== input.slug && (existing.status === 'published' || existing.publishedAt !== null)) {
          redirectsRecorded = await recordPathChanges(txDb, [
            { entityType: 'article', oldPath: `/insights/${existing.slug}`, newPath: `/insights/${input.slug}` },
          ]);
        }
      } else {
        const [inserted] = await tx
          .insert(articles)
          .values({
            articleType: input.articleType,
            slug: input.slug,
            coverMediaId: input.coverMediaId,
            authorId: actor.userId,
            status: input.status,
            publishedAt,
            createdAt: now,
            updatedAt: now,
          })
          .returning({ id: articles.id });
        articleId = inserted!.id;
      }

      const enValues = {
        title: input.en.title,
        excerpt: input.en.excerpt || null,
        bodyMarkdown: input.en.bodyMarkdown,
        readingMinutes: input.en.readingMinutes ?? estimateReadingMinutes(input.en.bodyMarkdown),
        seoTitle: input.en.seoTitle || null,
        seoDescription: input.en.seoDescription || null,
      };
      await tx
        .insert(articleTranslations)
        .values({ articleId, locale: 'en', ...enValues })
        .onConflictDoUpdate({ target: [articleTranslations.articleId, articleTranslations.locale], set: enValues });

      if (input.id_.title && input.id_.bodyMarkdown) {
        const idValues = {
          title: input.id_.title,
          excerpt: input.id_.excerpt || null,
          bodyMarkdown: input.id_.bodyMarkdown,
          readingMinutes: input.id_.readingMinutes ?? estimateReadingMinutes(input.id_.bodyMarkdown),
          seoTitle: input.id_.seoTitle || null,
          seoDescription: input.id_.seoDescription || null,
        };
        await tx
          .insert(articleTranslations)
          .values({ articleId, locale: 'id', ...idValues })
          .onConflictDoUpdate({ target: [articleTranslations.articleId, articleTranslations.locale], set: idValues });
      } else {
        await tx
          .delete(articleTranslations)
          .where(and(eq(articleTranslations.articleId, articleId), eq(articleTranslations.locale, 'id')));
      }

      await recordAuditLog(txDb, {
        actorUserId: actor.userId,
        action: existing ? 'article.update' : 'article.create',
        entityType: 'article',
        entityId: articleId,
        metadata: { slug: input.slug, type: input.articleType, status: input.status, redirectsRecorded },
        ipAddress: actor.ipAddress ?? null,
      });

      return { id: articleId, slug: input.slug, redirectsRecorded };
    });
  } catch (err) {
    if (err instanceof CatalogError) throw err;
    if (extractPgErrorCode(err) === '23505') {
      throw new CatalogError('DUPLICATE', 'An article with this slug already exists.', { slug: 'Slug is already in use.' });
    }
    throw err;
  }
}

export async function deleteArticle(
  db: AppDatabase,
  input: { readonly id: string; readonly actorUserId: string; readonly ipAddress?: string | null },
): Promise<void> {
  const [existing] = await db.select({ id: articles.id, slug: articles.slug }).from(articles).where(eq(articles.id, input.id)).limit(1);
  if (!existing) throw new CatalogError('NOT_FOUND', 'Article not found.');

  await db.transaction(async (tx) => {
    await tx.delete(articles).where(eq(articles.id, input.id));
    await recordAuditLog(tx as unknown as AppDatabase, {
      actorUserId: input.actorUserId,
      action: 'article.delete',
      entityType: 'article',
      entityId: input.id,
      metadata: { slug: existing.slug },
      ipAddress: input.ipAddress ?? null,
    });
  });
}
