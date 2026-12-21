import { getDb } from '../../db/index.ts';
import { listMediaOptions } from '../catalog/products.ts';
import { deleteArticle, getArticleDetail, listArticles, upsertArticle } from './articles.ts';
import { deleteContentPage, getContentPageDetail, listContentPages, upsertContentPage } from './pages.ts';
import type { ArticleFormInput, ContentPageFormInput, SolutionFormInput } from './schemas.ts';
import {
  deleteSolution,
  getSolutionDetail,
  listSolutionProductChoices,
  listSolutions,
  upsertSolution,
  type ContentActor,
} from './solutions.ts';

/**
 * Runtime facade binding extended CMS content services to PostgreSQL.
 */
export const contentRuntime = {
  listSolutions: () => listSolutions(getDb()),
  getSolution: (id: string) => getSolutionDetail(getDb(), id),
  upsertSolution: (input: SolutionFormInput, actor: ContentActor) => upsertSolution(getDb(), input, actor),
  deleteSolution: (input: { id: string; actorUserId: string; ipAddress?: string | null }) =>
    deleteSolution(getDb(), input),

  listArticles: () => listArticles(getDb()),
  getArticle: (id: string) => getArticleDetail(getDb(), id),
  upsertArticle: (input: ArticleFormInput, actor: ContentActor) => upsertArticle(getDb(), input, actor),
  deleteArticle: (input: { id: string; actorUserId: string; ipAddress?: string | null }) =>
    deleteArticle(getDb(), input),

  listPages: () => listContentPages(getDb()),
  getPage: (id: string) => getContentPageDetail(getDb(), id),
  upsertPage: (input: ContentPageFormInput, actor: ContentActor) => upsertContentPage(getDb(), input, actor),
  deletePage: (input: { id: string; actorUserId: string; ipAddress?: string | null }) =>
    deleteContentPage(getDb(), input),

  listMediaOptions: () => listMediaOptions(getDb()),
  listProductOptions: () => listSolutionProductChoices(getDb()),
};
