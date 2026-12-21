import { getDb } from '../../db/index.ts';
import {
  deleteCategory,
  getCategoryDetail,
  listCategories,
  listCategoryOptions,
  upsertCategory,
  type CategoryActor,
} from './categories.ts';
import {
  deleteProduct,
  getProductDetail,
  listAssignableDocuments,
  listMediaOptions,
  listProducts,
  upsertProduct,
  type ProductActor,
} from './products.ts';
import type { CategoryFormInput, ProductFormInput, SpecGroupFormInput } from './schemas.ts';
import {
  deleteSpecGroup,
  listSpecGroups,
  upsertSpecGroup,
  type SpecGroupActor,
} from './spec-groups.ts';

/**
 * Runtime facade binding catalog CMS domain services to the live PostgreSQL pool.
 * `.astro` admin pages call this; they never import `drizzle-orm` or `src/db/*`.
 */
export const catalogRuntime = {
  listCategories: () => listCategories(getDb()),
  listCategoryOptions: (excludeSubtreeOf?: string) => listCategoryOptions(getDb(), excludeSubtreeOf),
  getCategory: (id: string) => getCategoryDetail(getDb(), id),
  upsertCategory: (input: CategoryFormInput, actor: CategoryActor) =>
    upsertCategory(getDb(), input, actor),
  deleteCategory: (input: { id: string; actorUserId: string; ipAddress?: string | null }) =>
    deleteCategory(getDb(), input),

  listSpecGroups: () => listSpecGroups(getDb()),
  upsertSpecGroup: (input: SpecGroupFormInput, actor: SpecGroupActor) =>
    upsertSpecGroup(getDb(), input, actor),
  deleteSpecGroup: (input: { id: string; actorUserId: string; ipAddress?: string | null }) =>
    deleteSpecGroup(getDb(), input),

  listProducts: (options?: { page?: number; query?: string; status?: string; categoryId?: string }) =>
    listProducts(getDb(), options),
  getProduct: (id: string) => getProductDetail(getDb(), id),
  upsertProduct: (input: ProductFormInput, actor: ProductActor) =>
    upsertProduct(getDb(), input, actor),
  deleteProduct: (input: { id: string; actorUserId: string; ipAddress?: string | null }) =>
    deleteProduct(getDb(), input),

  listMediaOptions: () => listMediaOptions(getDb()),
  listAssignableDocuments: (productId: string | null) =>
    listAssignableDocuments(getDb(), productId),
};
