import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { eq, sql } from 'drizzle-orm';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AppDatabase } from '../src/db/index.ts';
import * as schema from '../src/db/schema/index.ts';
import {
  deleteCategory,
  getCategoryDetail,
  listCategories,
  listCategoryOptions,
  upsertCategory,
} from '../src/lib/catalog/categories.ts';
import { CatalogError } from '../src/lib/catalog/errors.ts';
import {
  deleteProduct,
  getProductDetail,
  listAssignableDocuments,
  listProducts,
  upsertProduct,
} from '../src/lib/catalog/products.ts';
import { recordPathChanges } from '../src/lib/catalog/redirects.ts';
import {
  parseCategoryForm,
  parseProductForm,
  parseSpecGroupForm,
  readIndexedRows,
} from '../src/lib/catalog/schemas.ts';
import { isValidSlug, slugify } from '../src/lib/catalog/slug.ts';
import {
  deleteSpecGroup,
  listSpecGroups,
  upsertSpecGroup,
} from '../src/lib/catalog/spec-groups.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const ACTOR = { userId: '10000000-0000-4000-8000-0000000000cc', ipAddress: '10.2.3.4' };

async function expectCatalogError(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toSatisfy(
    (err: unknown) => err instanceof CatalogError && err.code === code,
  );
}

describe('M2.3 — Slug, Indexed Form Parsing & Zod Validation', () => {
  it('slugifies titles safely and rejects invalid slugs', () => {
    expect(slugify('Class-D OEM Amplifier Modules (2026)!')).toBe('class-d-oem-amplifier-modules-2026');
    expect(slugify('Modul Penguat — Seri X')).toBe('modul-penguat-seri-x');
    expect(slugify('Café Électronique')).toBe('cafe-electronique');
    expect(isValidSlug('oem-amp-modules')).toBe(true);
    expect(isValidSlug('bad slug')).toBe(false);
    expect(isValidSlug('bad/slug')).toBe(false);
    expect(isValidSlug('-leading')).toBe(false);
    expect(isValidSlug('')).toBe(false);
  });

  it('reads indexed repeater rows in DOM order regardless of index gaps or reorder', () => {
    const form = new FormData();
    form.append('spec.7.specKey', 'channels');
    form.append('spec.7.labelEn', 'Channels');
    form.append('spec.2.specKey', 'power');
    form.append('spec.2.labelEn', 'Power');
    form.append('spec.bad.specKey', 'ignored');
    form.append('spec.3.unknown', 'ignored');

    const rows = readIndexedRows(form, 'spec', ['specKey', 'labelEn']);
    expect(rows).toEqual([
      { specKey: 'channels', labelEn: 'Channels' },
      { specKey: 'power', labelEn: 'Power' },
    ]);
  });

  it('validates category, spec group, and product forms (including duplicate spec keys & gallery media)', () => {
    const catForm = new FormData();
    catForm.set('slug', 'rack-amps');
    catForm.set('en.name', 'Rack Amplifiers');
    catForm.set('id.tagline', 'Tagline tanpa nama');
    expect(parseCategoryForm(catForm).success).toBe(false);
    catForm.set('id.name', 'Amplifier Rak');
    expect(parseCategoryForm(catForm).success).toBe(true);

    const sgForm = new FormData();
    sgForm.set('code', 'Bad Code!');
    sgForm.set('nameEn', 'Power');
    expect(parseSpecGroupForm(sgForm).success).toBe(false);
    sgForm.set('code', 'power_specs');
    expect(parseSpecGroupForm(sgForm).success).toBe(true);

    const groupId = '20000000-0000-4000-8000-000000000001';
    const catId = '20000000-0000-4000-8000-000000000002';
    const mediaId = '20000000-0000-4000-8000-000000000003';
    const prodForm = new FormData();
    prodForm.set('skuCode', 'DMO-X2500');
    prodForm.set('slug', 'dmo-x2500');
    prodForm.set('categoryId', catId);
    prodForm.set('status', 'draft');
    prodForm.set('en.name', 'DMO X2500');
    prodForm.set('applicationTags', 'Live, commercial, live, touring');
    // Duplicate spec keys rejected
    prodForm.set('spec.0.specGroupId', groupId);
    prodForm.set('spec.0.specKey', 'power');
    prodForm.set('spec.0.labelEn', 'Power');
    prodForm.set('spec.0.valueEn', '2500 W');
    prodForm.set('spec.1.specGroupId', groupId);
    prodForm.set('spec.1.specKey', 'power');
    prodForm.set('spec.1.labelEn', 'Power 2');
    prodForm.set('spec.1.valueEn', '1250 W');
    expect(parseProductForm(prodForm).success).toBe(false);

    // Fix spec key, test partial ID translation rejected
    prodForm.set('spec.1.specKey', 'channels');
    prodForm.set('spec.1.labelId', 'Kanal');
    expect(parseProductForm(prodForm).success).toBe(false);

    // Fix ID translation, test duplicate gallery media rejected
    prodForm.set('spec.1.valueId', '4');
    prodForm.set('gallery.0.mediaId', mediaId);
    prodForm.set('gallery.0.role', 'gallery');
    prodForm.set('gallery.1.mediaId', mediaId);
    prodForm.set('gallery.1.role', 'block_diagram');
    expect(parseProductForm(prodForm).success).toBe(false);

    prodForm.delete('gallery.1.mediaId');
    prodForm.delete('gallery.1.role');
    const ok = parseProductForm(prodForm);
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.applicationTags).toEqual(['live', 'commercial', 'touring']);
    }
  });
});

describe('M2.3 — Catalog Services (PostgreSQL PGlite: Hierarchy, Spec Groups, Dynamic Spec Builder, 301 Redirects)', () => {
  let client: PGlite;
  let db: AppDatabase;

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
      sql`TRUNCATE TABLE audit_logs, slug_redirects, inquiries, solution_products, solutions, product_document_translations, product_documents, product_spec_translations, product_specifications, spec_group_translations, spec_groups, product_media, product_translations, products, product_category_translations, product_categories, media_assets, users CASCADE`,
    );
    await db.insert(schema.users).values({
      id: ACTOR.userId,
      email: 'editor@dmo.test',
      fullName: 'Ed Editor',
      role: 'editor',
      passwordHash: 'x',
    });
  });

  const makeMedia = async (name = 'hero.webp') => {
    const [row] = await db
      .insert(schema.mediaAssets)
      .values({
        storedUuidName: `${crypto.randomUUID()}.webp`,
        originalFilename: name,
        mimeType: 'image/webp',
        sizeBytes: 1234,
        width: 800,
        height: 600,
      })
      .returning({ id: schema.mediaAssets.id });
    return row!.id;
  };

  const makeDoc = async (filename = 'spec.pdf', productId: string | null = null) => {
    const [row] = await db
      .insert(schema.productDocuments)
      .values({
        productId,
        docCategory: 'datasheet',
        versionLabel: '1.0',
        storedUuidName: `${crypto.randomUUID()}.pdf`,
        originalFilename: filename,
        mimeType: 'application/pdf',
        fileSizeBytes: 500,
        sha256Hash: 'a'.repeat(64),
        isPublished: true,
      })
      .returning({ id: schema.productDocuments.id });
    return row!.id;
  };

  const emptyCatTrans = { name: '', tagline: '', description: '', seoTitle: '', seoDescription: '' };
  const emptyProdTrans = {
    name: '',
    shortTagline: '',
    summary: '',
    descriptionMarkdown: '',
    keyFeatures: [] as string[],
    seoTitle: '',
    seoDescription: '',
  };

  it('prevents redirect chains and loops in recordPathChanges (EN + /id)', async () => {
    await recordPathChanges(db, [{ entityType: 'product', oldPath: '/products/a/x', newPath: '/products/a/y' }]);
    await recordPathChanges(db, [{ entityType: 'product', oldPath: '/products/a/y', newPath: '/products/a/z' }]);
    let rows = await db.select().from(schema.slugRedirects);
    const map = new Map(rows.map((r) => [r.oldPath, r.newPath]));
    expect(map.get('/products/a/x')).toBe('/products/a/z');
    expect(map.get('/products/a/y')).toBe('/products/a/z');
    expect(map.get('/id/products/a/x')).toBe('/id/products/a/z');

    // Moving back to /products/a/x removes the stale redirect from /products/a/x (no loop!)
    await recordPathChanges(db, [{ entityType: 'product', oldPath: '/products/a/z', newPath: '/products/a/x' }]);
    rows = await db.select().from(schema.slugRedirects);
    const mapAfter = new Map(rows.map((r) => [r.oldPath, r.newPath]));
    expect(mapAfter.has('/products/a/x')).toBe(false);
    expect(mapAfter.get('/products/a/z')).toBe('/products/a/x');
  });

  it('manages hierarchical categories, prevents cycles, clears optional ID cleanly, blocks delete when in use, and records 301 redirects', async () => {
    const parent = await upsertCategory(
      db,
      {
        id: null,
        slug: 'amplifiers',
        parentId: null,
        coverMediaId: null,
        sortOrder: 1,
        isActive: true,
        en: { ...emptyCatTrans, name: 'Amplifiers' },
        id_: { ...emptyCatTrans, name: 'Penguat Daya' },
      },
      ACTOR,
    );

    const child = await upsertCategory(
      db,
      {
        id: null,
        slug: 'oem-modules',
        parentId: parent.id,
        coverMediaId: null,
        sortOrder: 2,
        isActive: true,
        en: { ...emptyCatTrans, name: 'OEM Modules' },
        id_: emptyCatTrans,
      },
      ACTOR,
    );

    // Self-parent and descendant cycle must fail cleanly
    await expectCatalogError(
      upsertCategory(
        db,
        {
          id: parent.id,
          slug: 'amplifiers',
          parentId: parent.id,
          coverMediaId: null,
          sortOrder: 1,
          isActive: true,
          en: { ...emptyCatTrans, name: 'Amplifiers' },
          id_: emptyCatTrans,
        },
        ACTOR,
      ),
      'VALIDATION',
    );
    await expectCatalogError(
      upsertCategory(
        db,
        {
          id: parent.id,
          slug: 'amplifiers',
          parentId: child.id,
          coverMediaId: null,
          sortOrder: 1,
          isActive: true,
          en: { ...emptyCatTrans, name: 'Amplifiers' },
          id_: emptyCatTrans,
        },
        ACTOR,
      ),
      'VALIDATION',
    );

    // Parent dropdown excludes self and descendants
    const opts = await listCategoryOptions(db, parent.id);
    expect(opts).toEqual([]);

    // Duplicate slug rejected
    await expectCatalogError(
      upsertCategory(
        db,
        {
          id: child.id,
          slug: 'amplifiers',
          parentId: parent.id,
          coverMediaId: null,
          sortOrder: 2,
          isActive: true,
          en: { ...emptyCatTrans, name: 'OEM Modules' },
          id_: emptyCatTrans,
        },
        ACTOR,
      ),
      'DUPLICATE',
    );

    // Removing ID copy preserves EN copy!
    await upsertCategory(
      db,
      {
        id: parent.id,
        slug: 'amplifiers',
        parentId: null,
        coverMediaId: null,
        sortOrder: 1,
        isActive: true,
        en: { ...emptyCatTrans, name: 'Amplifiers Pro' },
        id_: emptyCatTrans,
      },
      ACTOR,
    );
    const detail = await getCategoryDetail(db, parent.id);
    expect(detail?.en.name).toBe('Amplifiers Pro');
    expect(detail?.id_.name).toBe('');

    // Deleting parent blocked while child exists
    await expectCatalogError(
      deleteCategory(db, { id: parent.id, actorUserId: ACTOR.userId }),
      'IN_USE',
    );

    // Add published product inside child, then rename child slug -> redirects BOTH category & child product!
    const prod = await upsertProduct(
      db,
      {
        id: null,
        skuCode: 'DMO-X2500',
        slug: 'x2500',
        categoryId: child.id,
        heroMediaId: null,
        applicationTags: ['live'],
        status: 'published',
        isFeatured: false,
        sortOrder: 0,
        en: { ...emptyProdTrans, name: 'X2500' },
        id_: emptyProdTrans,
        specs: [],
        gallery: [],
        attachDocIds: [],
        detachDocIds: [],
      },
      ACTOR,
    );

    const renamed = await upsertCategory(
      db,
      {
        id: child.id,
        slug: 'class-d-oem-modules',
        parentId: parent.id,
        coverMediaId: null,
        sortOrder: 2,
        isActive: true,
        en: { ...emptyCatTrans, name: 'Class-D OEM Modules' },
        id_: emptyCatTrans,
      },
      ACTOR,
    );
    expect(renamed.redirectsRecorded).toBe(4); // EN+ID category + EN+ID published product

    const redirects = await db.select().from(schema.slugRedirects);
    const map = new Map(redirects.map((r) => [r.oldPath, r.newPath]));
    expect(map.get('/products/oem-modules')).toBe('/products/class-d-oem-modules');
    expect(map.get('/id/products/oem-modules/x2500')).toBe('/id/products/class-d-oem-modules/x2500');

    // Tree order lists parent before child with depth 0 -> 1
    const tree = await listCategories(db);
    expect(tree.map((c) => [c.slug, c.depth, c.blockedDelete])).toEqual([
      ['amplifiers', 0, true],
      ['class-d-oem-modules', 1, true],
    ]);

    // Deleting product allows deleting child then parent
    await deleteProduct(db, { id: prod.id, actorUserId: ACTOR.userId });
    await deleteCategory(db, { id: child.id, actorUserId: ACTOR.userId });
    await deleteCategory(db, { id: parent.id, actorUserId: ACTOR.userId });
    expect(await listCategories(db)).toHaveLength(0);
  });

  it('manages spec groups and enforces ON DELETE RESTRICT when referenced by products', async () => {
    const powerGroup = await upsertSpecGroup(
      db,
      { id: null, code: 'power_output', sortOrder: 1, nameEn: 'Power Output', nameId: 'Daya Keluaran' },
      ACTOR,
    );
    await expectCatalogError(
      upsertSpecGroup(
        db,
        { id: null, code: 'power_output', sortOrder: 2, nameEn: 'Dup', nameId: '' },
        ACTOR,
      ),
      'DUPLICATE',
    );

    const cat = await upsertCategory(
      db,
      {
        id: null,
        slug: 'amps',
        parentId: null,
        coverMediaId: null,
        sortOrder: 0,
        isActive: true,
        en: { ...emptyCatTrans, name: 'Amps' },
        id_: emptyCatTrans,
      },
      ACTOR,
    );
    const prod = await upsertProduct(
      db,
      {
        id: null,
        skuCode: 'A1',
        slug: 'a1',
        categoryId: cat.id,
        heroMediaId: null,
        applicationTags: [],
        status: 'draft',
        isFeatured: false,
        sortOrder: 0,
        en: { ...emptyProdTrans, name: 'Amp 1' },
        id_: emptyProdTrans,
        specs: [
          {
            specGroupId: powerGroup.id,
            specKey: 'max_power',
            unit: 'W',
            isHighlight: true,
            showInMatrix: true,
            labelEn: 'Max Power',
            valueEn: '1200',
            labelId: 'Daya Maks',
            valueId: '1200',
          },
        ],
        gallery: [],
        attachDocIds: [],
        detachDocIds: [],
      },
      ACTOR,
    );

    const groups = await listSpecGroups(db);
    expect(groups[0]).toMatchObject({ code: 'power_output', usageCount: 1, blockedDelete: true });
    await expectCatalogError(
      deleteSpecGroup(db, { id: powerGroup.id, actorUserId: ACTOR.userId }),
      'IN_USE',
    );

    await deleteProduct(db, { id: prod.id, actorUserId: ACTOR.userId });
    await deleteSpecGroup(db, { id: powerGroup.id, actorUserId: ACTOR.userId });
    expect(await listSpecGroups(db)).toEqual([]);
  });

  it('creates/updates products with Dynamic Spec Builder order, gallery roles, safe document attach/detach, 301 redirects, and full impact preview', async () => {
    const catA = await upsertCategory(
      db,
      { id: null, slug: 'series-a', parentId: null, coverMediaId: null, sortOrder: 0, isActive: true, en: { ...emptyCatTrans, name: 'Series A' }, id_: emptyCatTrans },
      ACTOR,
    );
    const catB = await upsertCategory(
      db,
      { id: null, slug: 'series-b', parentId: null, coverMediaId: null, sortOrder: 1, isActive: true, en: { ...emptyCatTrans, name: 'Series B' }, id_: emptyCatTrans },
      ACTOR,
    );
    const group = await upsertSpecGroup(
      db,
      { id: null, code: 'audio', sortOrder: 0, nameEn: 'Audio', nameId: 'Audio' },
      ACTOR,
    );
    const mediaHero = await makeMedia('hero.webp');
    const mediaDiagram = await makeMedia('diagram.webp');
    const docFree = await makeDoc('free.pdf', null);

    // Other product owns docOwned — our product must NOT steal it!
    const otherProd = await upsertProduct(
      db,
      { id: null, skuCode: 'OTHER-1', slug: 'other-1', categoryId: catA.id, heroMediaId: null, applicationTags: [], status: 'draft', isFeatured: false, sortOrder: 0, en: { ...emptyProdTrans, name: 'Other' }, id_: emptyProdTrans, specs: [], gallery: [], attachDocIds: [], detachDocIds: [] },
      ACTOR,
    );
    const docOwned = await makeDoc('owned.pdf', otherProd.id);

    const created = await upsertProduct(
      db,
      {
        id: null,
        skuCode: 'DMO-R4800',
        slug: 'r4800',
        categoryId: catA.id,
        heroMediaId: mediaHero,
        applicationTags: ['live', 'touring'],
        status: 'published',
        isFeatured: true,
        sortOrder: 5,
        en: { ...emptyProdTrans, name: 'R4800 Touring Amp', keyFeatures: ['Dante', 'PFC'] },
        id_: { ...emptyProdTrans, name: 'Amplifier Tur R4800', keyFeatures: ['Dante', 'PFC'] },
        specs: [
          { specGroupId: group.id, specKey: 'channels', unit: 'ch', isHighlight: true, showInMatrix: true, labelEn: 'Channels', valueEn: '4', labelId: 'Kanal', valueId: '4' },
          { specGroupId: group.id, specKey: 'thd', unit: '%', isHighlight: false, showInMatrix: false, labelEn: 'THD+N', valueEn: '< 0.02', labelId: '', valueId: '' },
        ],
        gallery: [
          { mediaId: mediaHero, role: 'gallery' },
          { mediaId: mediaDiagram, role: 'block_diagram' },
        ],
        attachDocIds: [docFree, docOwned],
        detachDocIds: [],
      },
      ACTOR,
    );

    const detail = await getProductDetail(db, created.id);
    expect(detail?.specs.map((s) => s.specKey)).toEqual(['channels', 'thd']);
    expect(detail?.gallery.map((g) => g.role)).toEqual(['gallery', 'block_diagram']);
    expect(detail?.publishedAt).toBeInstanceOf(Date);
    expect(detail?.documents.filter((d) => d.attached).map((d) => d.id)).toEqual([docFree]);
    // docOwned stayed attached to otherProd!
    const [stillOwned] = await db.select().from(schema.productDocuments).where(eq(schema.productDocuments.id, docOwned));
    expect(stillOwned?.productId).toBe(otherProd.id);

    // Search/filter works cleanly
    const filtered = await listProducts(db, { query: 'R4800', status: 'published', categoryId: catA.id });
    expect(filtered.total).toBe(1);
    expect(filtered.items[0]).toMatchObject({ skuCode: 'DMO-R4800', specCount: 2, docCount: 1, hasIdTranslation: true });

    // Move category, rename slug, reorder specs, detach doc -> records 301 redirect!
    const updated = await upsertProduct(
      db,
      {
        id: created.id,
        skuCode: 'DMO-R4800',
        slug: 'r4800-mk2',
        categoryId: catB.id,
        heroMediaId: mediaHero,
        applicationTags: ['live'],
        status: 'draft', // Even moving back to draft records redirect because it was published before!
        isFeatured: false,
        sortOrder: 5,
        en: { ...emptyProdTrans, name: 'R4800 Mk2' },
        id_: emptyProdTrans,
        specs: [
          { specGroupId: group.id, specKey: 'thd', unit: '%', isHighlight: false, showInMatrix: true, labelEn: 'THD+N', valueEn: '< 0.015', labelId: '', valueId: '' },
        ],
        gallery: [{ mediaId: mediaDiagram, role: 'dimension_diagram' }],
        attachDocIds: [],
        detachDocIds: [docFree],
      },
      ACTOR,
    );
    expect(updated.redirectsRecorded).toBe(2);
    const redirects = await db.select().from(schema.slugRedirects);
    expect(redirects.map((r) => [r.oldPath, r.newPath]).sort()).toEqual([
      ['/id/products/series-a/r4800', '/id/products/series-b/r4800-mk2'],
      ['/products/series-a/r4800', '/products/series-b/r4800-mk2'],
    ]);

    const afterUpdate = await getProductDetail(db, created.id);
    expect(afterUpdate?.specs).toHaveLength(1);
    expect(afterUpdate?.specs[0]).toMatchObject({ specKey: 'thd', showInMatrix: true });
    expect(afterUpdate?.gallery).toEqual([{ mediaId: mediaDiagram, role: 'dimension_diagram' }]);
    expect(afterUpdate?.id_.name).toBe('');
    expect(await listAssignableDocuments(db, null)).toHaveLength(1);

    // Link an inquiry + doc, then verify impact preview & safe delete (ON DELETE SET NULL keeps doc + inquiry!)
    await db.update(schema.productDocuments).set({ productId: created.id }).where(eq(schema.productDocuments.id, docFree));
    await db.insert(schema.inquiries).values({
      referenceNo: 'DMO-202612-0001',
      inquiryType: 'request_quote',
      productId: created.id,
      fullName: 'Buyer',
      companyName: 'Audio Corp',
      workEmail: 'buyer@audio.test',
      country: 'ID',
      message: 'Need 50 units',
    });

    const del = await deleteProduct(db, { id: created.id, actorUserId: ACTOR.userId });
    expect(del.impacts.map((i) => i.relation)).toEqual([
      'Technical specifications',
      'Gallery & diagram slots',
      'Linked technical documents',
      'Linked B2B inquiries',
    ]);
    const [keptDoc] = await db.select().from(schema.productDocuments).where(eq(schema.productDocuments.id, docFree));
    const [keptInq] = await db.select().from(schema.inquiries);
    expect(keptDoc?.productId).toBeNull();
    expect(keptInq?.productId).toBeNull();

    // Ensure audit trail recorded without secrets
    const auditActions = (await db.select({ action: schema.auditLogs.action }).from(schema.auditLogs)).map((r) => r.action);
    expect(auditActions).toContain('product.create');
    expect(auditActions).toContain('product.update');
    expect(auditActions).toContain('product.delete');
  });
});
