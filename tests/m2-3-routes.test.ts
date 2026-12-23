import fs from 'node:fs';
import path from 'node:path';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const runtime = vi.hoisted(() => ({
  listCategories: vi.fn(),
  listCategoryOptions: vi.fn(),
  getCategory: vi.fn(),
  upsertCategory: vi.fn(),
  deleteCategory: vi.fn(),
  listSpecGroups: vi.fn(),
  upsertSpecGroup: vi.fn(),
  deleteSpecGroup: vi.fn(),
  listProducts: vi.fn(),
  getProduct: vi.fn(),
  upsertProduct: vi.fn(),
  deleteProduct: vi.fn(),
  listMediaOptions: vi.fn(),
  listAssignableDocuments: vi.fn(),
}));

vi.mock('../src/lib/catalog/runtime', () => ({ catalogRuntime: runtime }));

import CategoriesPage from '../src/pages/admin/catalog/categories/index.astro';
import CategoryEditPage from '../src/pages/admin/catalog/categories/[id].astro';
import SpecGroupsPage from '../src/pages/admin/catalog/spec-groups.astro';
import ProductsPage from '../src/pages/admin/catalog/products/index.astro';
import ProductEditPage from '../src/pages/admin/catalog/products/[id].astro';
import { CatalogError } from '../src/lib/catalog/errors';
import { getNavItemsForRole } from '../src/lib/auth/rbac';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const ID = '0b1f6f0e-8a3c-4f5e-9d3a-1c2b3d4e5f60';
const CAT_ID = '1b1f6f0e-8a3c-4f5e-9d3a-1c2b3d4e5f61';
const GROUP_ID = '2b1f6f0e-8a3c-4f5e-9d3a-1c2b3d4e5f62';
const editor = { id: 'u1', email: 'e@dmo.test', fullName: 'Ed Editor', role: 'editor' as const };
const sales = { id: 'u2', email: 's@dmo.test', fullName: 'Sam Sales', role: 'sales' as const };

beforeEach(() => {
  for (const fn of Object.values(runtime)) fn.mockReset();
});

describe('M2.3 — Admin Categories, Spec Groups & Products Pages', () => {
  it('activates Categories, Products, and Spec Groups links in the editor/super_admin sidebar', () => {
    const editorNav = getNavItemsForRole('editor');
    for (const label of ['Categories', 'Products', 'Spec Groups']) {
      expect(editorNav.find((i) => i.label === label)?.available).toBe(true);
    }
    expect(getNavItemsForRole('sales').find((i) => i.label === 'Products')).toBeUndefined();
  });

  it('categories list & edit pages: block sales, render hierarchy, block-in-use modal, and validate POSTs', async () => {
    const container = await AstroContainer.create();
    const denied = await container.renderToResponse(CategoriesPage, {
      request: new Request('http://127.0.0.1:4321/admin/catalog/categories'),
      locals: { user: sales },
    });
    expect(denied.status).toBe(302);

    runtime.listCategories.mockResolvedValue([
      {
        id: CAT_ID, parentId: null, parentName: null, depth: 0, slug: 'amplifiers',
        nameEn: 'Amplifiers', nameId: 'Penguat', hasIdTranslation: true, sortOrder: 0,
        isActive: true, childCount: 1, productCount: 2, blockedDelete: true,
        impacts: [{ relation: 'Sub-categories (blocks delete)', count: 1 }],
      },
    ]);
    const listRes = await container.renderToResponse(CategoriesPage, {
      request: new Request('http://127.0.0.1:4321/admin/catalog/categories'),
      locals: { user: editor, csrfToken: 'tok' },
    });
    expect(listRes.status).toBe(200);
    const listHtml = await listRes.text();
    expect(listHtml).toContain('Amplifiers');
    expect(listHtml).toContain('In use…');
    expect(listHtml).toContain('Cannot delete category yet');
    expect(listHtml).not.toContain('animate-spin');

    // Invalid non-UUID edit route returns 404 without calling DB
    const badId = await container.renderToResponse(CategoryEditPage, {
      params: { id: 'not-a-uuid' },
      request: new Request('http://127.0.0.1:4321/admin/catalog/categories/not-a-uuid'),
      locals: { user: editor, csrfToken: 'tok' },
    });
    expect(badId.status).toBe(404);
    expect(runtime.getCategory).not.toHaveBeenCalled();

    // New category form POST saves & redirects with 303
    runtime.listCategoryOptions.mockResolvedValue([]);
    runtime.listMediaOptions.mockResolvedValue([]);
    runtime.upsertCategory.mockResolvedValue({ id: CAT_ID, slug: 'dsp-modules', redirectsRecorded: 0 });
    const createRes = await container.renderToResponse(CategoryEditPage, {
      params: { id: 'new' },
      request: new Request('http://127.0.0.1:4321/admin/catalog/categories/new', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ slug: 'dsp-modules', 'en.name': 'DSP Modules', isActive: 'on' }),
      }),
      locals: { user: editor, csrfToken: 'tok', clientIp: '10.0.0.1' },
    });
    expect(createRes.status).toBe(303);
    expect(createRes.headers.get('Location')).toBe(`/admin/catalog/categories/${CAT_ID}?status=saved`);
  });

  it('spec-groups page: renders list, handles duplicate error cleanly, and enforces impact modal', async () => {
    runtime.listSpecGroups.mockResolvedValue([
      {
        id: GROUP_ID, code: 'power', sortOrder: 1, nameEn: 'Power', nameId: 'Daya',
        usageCount: 3, blockedDelete: true,
        impacts: [{ relation: 'Product specification rows (blocks delete)', count: 3 }],
      },
    ]);
    const container = await AstroContainer.create();
    const res = await container.renderToResponse(SpecGroupsPage, {
      request: new Request('http://127.0.0.1:4321/admin/catalog/spec-groups'),
      locals: { user: editor, csrfToken: 'tok' },
    });
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('power');
    expect(html).toContain('Cannot delete specification group');

    runtime.upsertSpecGroup.mockRejectedValue(
      new CatalogError('DUPLICATE', 'A specification group with this code already exists.', { code: 'Code is already in use.' }),
    );
    const dupRes = await container.renderToResponse(SpecGroupsPage, {
      request: new Request('http://127.0.0.1:4321/admin/catalog/spec-groups', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ code: 'power', nameEn: 'Power Dup' }),
      }),
      locals: { user: editor, csrfToken: 'tok' },
    });
    expect(dupRes.status).toBe(409);
    expect(await dupRes.text()).toContain('Code is already in use.');
  });

  it('products list & Dynamic Spec Builder editor render cleanly and submit structured specs', async () => {
    runtime.listProducts.mockResolvedValue({
      total: 1, page: 1,
      items: [
        {
          id: ID, skuCode: 'DMO-X2500', slug: 'x2500', nameEn: 'DMO X2500', hasIdTranslation: true,
          categoryName: 'Amps', categorySlug: 'amps', heroMediaId: null, status: 'published',
          isFeatured: true, sortOrder: 0, specCount: 2, docCount: 1, updatedAt: new Date(),
          impacts: [{ relation: 'Technical specifications', count: 2 }],
        },
      ],
    });
    runtime.listCategoryOptions.mockResolvedValue([{ id: CAT_ID, label: 'Amps', slug: 'amps', depth: 0 }]);

    const container = await AstroContainer.create();
    const listRes = await container.renderToResponse(ProductsPage, {
      request: new Request('http://127.0.0.1:4321/admin/catalog/products'),
      locals: { user: editor, csrfToken: 'tok' },
    });
    expect(listRes.status).toBe(200);
    const listHtml = await listRes.text();
    expect(listHtml).toContain('DMO-X2500');
    expect(listHtml).toContain('Technical specifications');

    runtime.listSpecGroups.mockResolvedValue([
      { id: GROUP_ID, code: 'power', sortOrder: 0, nameEn: 'Power', nameId: 'Daya', usageCount: 0, blockedDelete: false, impacts: [] },
    ]);
    runtime.listMediaOptions.mockResolvedValue([{ id: ID, originalFilename: 'hero.webp', altEn: 'Hero', width: 1920, height: 1080 }]);
    runtime.listAssignableDocuments.mockResolvedValue([]);

    const editRes = await container.renderToResponse(ProductEditPage, {
      params: { id: 'new' },
      request: new Request('http://127.0.0.1:4321/admin/catalog/products/new'),
      locals: { user: editor, csrfToken: 'tok' },
    });
    expect(editRes.status).toBe(200);
    const editHtml = await editRes.text();
    expect(editHtml).toContain('Dynamic Spec Builder');
    expect(editHtml).toContain('data-repeater="spec"');
    expect(editHtml).toContain('data-repeater-template="true"');
    expect(editHtml).toContain('data-locale-tabs="true"');
    expect(editHtml).toContain('name="csrf_token" value="tok"');
    expect(editHtml).not.toContain('animate-spin');

    runtime.upsertProduct.mockResolvedValue({ id: ID, slug: 'dmo-x2500', redirectsRecorded: 0 });
    const postRes = await container.renderToResponse(ProductEditPage, {
      params: { id: 'new' },
      request: new Request('http://127.0.0.1:4321/admin/catalog/products/new', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          skuCode: 'DMO-X2500',
          slug: 'dmo-x2500',
          categoryId: CAT_ID,
          status: 'draft',
          'en.name': 'DMO X2500',
          'spec.0.specGroupId': GROUP_ID,
          'spec.0.specKey': 'max_power',
          'spec.0.unit': 'W',
          'spec.0.showInMatrix': 'on',
          'spec.0.labelEn': 'Max Power',
          'spec.0.valueEn': '2500',
        }),
      }),
      locals: { user: editor, csrfToken: 'tok' },
    });
    expect(postRes.status).toBe(303);
    expect(postRes.headers.get('Location')).toBe(`/admin/catalog/products/${ID}?status=saved`);
    expect(runtime.upsertProduct).toHaveBeenCalledTimes(1);
    expect(runtime.upsertProduct.mock.calls[0]![0].specs).toEqual([
      {
        specGroupId: GROUP_ID,
        specKey: 'max_power',
        unit: 'W',
        isHighlight: false,
        showInMatrix: true,
        labelEn: 'Max Power',
        valueEn: '2500',
        labelId: '',
        valueId: '',
      },
    ]);
  });
});

describe('M2.3 — Static Security & Layering Checks', () => {
  const readCode = (rel: string) =>
    fs
      .readFileSync(path.join(ROOT_DIR, rel), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/^\s*\/\/.*$/gm, '');

  it('keeps DB queries out of pages/components and forbids unsafe DOM APIs, alerts, or web storage', () => {
    const files = [
      'src/scripts/catalog-admin.ts',
      'src/components/admin/ProductSpecRow.astro',
      'src/components/admin/ProductGalleryRow.astro',
      'src/pages/admin/catalog/categories/index.astro',
      'src/pages/admin/catalog/categories/[id].astro',
      'src/pages/admin/catalog/spec-groups.astro',
      'src/pages/admin/catalog/products/index.astro',
      'src/pages/admin/catalog/products/[id].astro',
    ];
    for (const rel of files) {
      const code = readCode(rel);
      expect(code, rel).not.toMatch(/drizzle-orm|from ['"][^'"]*\/db\//);
      expect(code, rel).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|set:html/);
      expect(code, rel).not.toMatch(/\balert\(|\bconfirm\(|\bprompt\(/);
      expect(code, rel).not.toMatch(/localStorage|sessionStorage/);
      expect(code, rel).not.toMatch(/animate-spin/);
    }
  });
});
