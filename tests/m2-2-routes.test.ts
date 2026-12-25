import fs from 'node:fs';
import path from 'node:path';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const runtime = vi.hoisted(() => ({
  uploadMedia: vi.fn(),
  uploadDocument: vi.fn(),
  listMedia: vi.fn(),
  deleteMedia: vi.fn(),
  findMedia: vi.fn(),
  listDocuments: vi.fn(),
  listProductOptions: vi.fn(),
  setDocumentPublished: vi.fn(),
  deleteDocument: vi.fn(),
  findDownload: vi.fn(),
  countDownload: vi.fn(),
  storage: vi.fn(),
}));

vi.mock('../src/lib/admin/runtime', () => ({ adminRuntime: runtime }));

import { GET as downloadGet } from '../src/pages/api/downloads/[id]';
import { GET as mediaGet } from '../src/pages/api/media/[id]';
import { POST as uploadPost } from '../src/pages/api/admin/upload';
import MediaPage from '../src/pages/admin/assets/media.astro';
import DocumentsPage from '../src/pages/admin/assets/documents.astro';
import { UploadError } from '../src/lib/uploads/errors';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const ID = '0b1f6f0e-8a3c-4f5e-9d3a-1c2b3d4e5f60';
const editor = { id: 'u1', email: 'e@dmo.test', fullName: 'Ed Editor', role: 'editor' as const };
const sales = { id: 'u2', email: 's@dmo.test', fullName: 'Sam Sales', role: 'sales' as const };

async function multipartRequest(
  fields: Record<string, string>,
  file?: { name: string; type: string; bytes: Buffer },
  headers: Record<string, string> = {},
): Promise<Request> {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  if (file) form.set('file', new File([new Uint8Array(file.bytes)], file.name, { type: file.type }));
  const probe = new Response(form);
  const body = Buffer.from(await probe.arrayBuffer());
  return new Request('http://127.0.0.1:4321/api/admin/upload', {
    method: 'POST',
    headers: {
      'content-type': probe.headers.get('content-type')!,
      'content-length': String(body.length),
      ...headers,
    },
    body,
  });
}

function call<T extends (ctx: never) => unknown>(handler: T, ctx: Record<string, unknown>) {
  return handler(ctx as never) as Promise<Response>;
}

beforeEach(() => {
  for (const fn of Object.values(runtime)) fn.mockReset();
});

describe('M2.2 — POST /api/admin/upload', () => {
  const pdf = { name: 'a.pdf', type: 'application/pdf', bytes: Buffer.from('%PDF-1.7 test') };

  it('requires an authenticated super_admin/editor session', async () => {
    const req = await multipartRequest({ kind: 'media' }, pdf);
    expect((await call(uploadPost, { request: req, locals: {} })).status).toBe(401);
    const res = await call(uploadPost, { request: await multipartRequest({ kind: 'media' }, pdf), locals: { user: sales } });
    expect(res.status).toBe(403);
    expect(runtime.uploadMedia).not.toHaveBeenCalled();
  });

  it('rejects non-multipart, length-less and oversized bodies before buffering them', async () => {
    const json = new Request('http://127.0.0.1/api/admin/upload', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': '2' },
      body: '{}',
    });
    expect((await call(uploadPost, { request: json, locals: { user: editor } })).status).toBe(415);

    const noLength = await multipartRequest({ kind: 'media' }, pdf);
    const stripped = new Request(noLength.url, {
      method: 'POST',
      headers: { 'content-type': noLength.headers.get('content-type')! },
      body: await noLength.arrayBuffer(),
    });
    expect((await call(uploadPost, { request: stripped, locals: { user: editor } })).status).toBe(411);

    const huge = await multipartRequest({ kind: 'media' }, pdf, { 'content-length': String(500 * 1024 * 1024) });
    // Request() does not let us forge a length larger than the body for real streams, so assert on a stub.
    const forged = { headers: new Headers({ 'content-type': 'multipart/form-data; boundary=x', 'content-length': String(500 * 1024 * 1024) }), formData: vi.fn() };
    const res = await call(uploadPost, { request: forged, locals: { user: editor } });
    expect(res.status).toBe(413);
    expect(forged.formData).not.toHaveBeenCalled();
    expect(huge).toBeInstanceOf(Request);
    expect((await res.json()).error.code).toBe('FILE_TOO_LARGE');
  });

  it('validates the upload kind and the presence of a non-empty file', async () => {
    expect((await call(uploadPost, { request: await multipartRequest({ kind: 'script' }, pdf), locals: { user: editor } })).status).toBe(400);
    const none = await call(uploadPost, { request: await multipartRequest({ kind: 'media' }), locals: { user: editor } });
    expect(none.status).toBe(400);
    expect((await none.json()).error.code).toBe('FILE_REQUIRED');
  });

  it('delegates media uploads and returns 201 JSON with no-store', async () => {
    runtime.uploadMedia.mockResolvedValue({ kind: 'media', id: ID, url: `/api/media/${ID}` });
    const png = { name: 'hero.png', type: 'image/png', bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47]) };
    const res = await call(uploadPost, {
      request: await multipartRequest({ kind: 'media', altEn: 'Front', altId: 'Depan' }, png),
      locals: { user: editor, clientIp: '10.0.0.5' },
    });
    expect(res.status).toBe(201);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect((await res.json()).id).toBe(ID);

    const [actor, input] = runtime.uploadMedia.mock.calls[0]!;
    expect(actor).toEqual({ userId: 'u1', ipAddress: '10.0.0.5' });
    expect(input).toMatchObject({ filename: 'hero.png', altEn: 'Front', altId: 'Depan' });
    expect(Buffer.isBuffer(input.bytes)).toBe(true);
  });

  it('delegates document uploads with metadata and defaults to published', async () => {
    runtime.uploadDocument.mockResolvedValue({ kind: 'document', id: ID });
    const res = await call(uploadPost, {
      request: await multipartRequest({ kind: 'document', docCategory: 'datasheet', versionLabel: '2.0', titleEn: 'DS', productId: '', isPublished: 'false' }, pdf),
      locals: { user: editor },
    });
    expect(res.status).toBe(201);
    expect(runtime.uploadDocument.mock.calls[0]![1]).toMatchObject({
      docCategory: 'datasheet', versionLabel: '2.0', titleEn: 'DS', productId: null, isPublished: false,
    });
  });

  it('maps UploadError to its status and hides unexpected failures behind a generic 500', async () => {
    runtime.uploadMedia.mockRejectedValueOnce(new UploadError('UNSUPPORTED_TYPE', 'Only PNG, JPEG, or WebP images are accepted.'));
    const bad = await call(uploadPost, { request: await multipartRequest({ kind: 'media' }, pdf), locals: { user: editor } });
    expect(bad.status).toBe(415);
    expect((await bad.json()).error).toEqual({ code: 'UNSUPPORTED_TYPE', message: 'Only PNG, JPEG, or WebP images are accepted.' });

    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    runtime.uploadMedia.mockRejectedValueOnce(new Error('connect ECONNREFUSED 127.0.0.1:5432 password=secret'));
    const boom = await call(uploadPost, { request: await multipartRequest({ kind: 'media' }, pdf), locals: { user: editor } });
    expect(boom.status).toBe(500);
    const text = await boom.text();
    expect(text).not.toMatch(/ECONNREFUSED|secret|5432/);
    expect(spy.mock.calls.flat().join(' ')).not.toMatch(/secret|5432/);
    spy.mockRestore();
  });
});

describe('M2.2 — GET /api/media/[id]', () => {
  const streamOf = (text: string) => new Response(text).body!;

  it('404s for malformed ids and unknown assets without touching storage', async () => {
    expect((await call(mediaGet, { params: { id: '../etc/passwd' } })).status).toBe(404);
    expect((await call(mediaGet, { params: { id: 'x' } })).status).toBe(404);
    runtime.findMedia.mockResolvedValue(null);
    expect((await call(mediaGet, { params: { id: ID } })).status).toBe(404);
    expect(runtime.storage).not.toHaveBeenCalled();
  });

  it('redirects to the CDN when a public URL exists (production R2)', async () => {
    runtime.findMedia.mockResolvedValue({ id: ID, storedUuidName: `${ID}.webp`, mimeType: 'image/webp' });
    runtime.storage.mockReturnValue({ publicUrl: (key: string) => `https://cdn.example.com/${key}`, get: vi.fn() });
    const res = await call(mediaGet, { params: { id: ID } });
    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toBe(`https://cdn.example.com/media/${ID}.webp`);
  });

  it('streams from storage with immutable caching and nosniff otherwise', async () => {
    runtime.findMedia.mockResolvedValue({ id: ID, storedUuidName: `${ID}.webp`, mimeType: 'image/webp' });
    runtime.storage.mockReturnValue({
      publicUrl: () => null,
      get: vi.fn().mockResolvedValue({ body: streamOf('RIFFdata'), contentLength: 8 }),
    });
    const res = await call(mediaGet, { params: { id: ID } });
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('image/webp');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
    expect(res.headers.get('Content-Length')).toBe('8');
    expect(await res.text()).toBe('RIFFdata');
  });

  it('never serves a non-WebP mime type as an inline image', async () => {
    runtime.findMedia.mockResolvedValue({ id: ID, storedUuidName: `${ID}.webp`, mimeType: 'image/svg+xml' });
    runtime.storage.mockReturnValue({ publicUrl: () => null, get: vi.fn().mockResolvedValue({ body: streamOf('<svg/>'), contentLength: null }) });
    const res = await call(mediaGet, { params: { id: ID } });
    expect(res.headers.get('Content-Type')).toBe('application/octet-stream');
  });
});

describe('M2.2 — GET /api/downloads/[id]', () => {
  const streamOf = (text: string) => new Response(text).body!;
  const target = (over: Record<string, unknown> = {}) => ({
    id: ID, storedUuidName: `${ID}.pdf`, originalFilename: 'DMO X2500 "Datasheet".pdf', mimeType: 'application/pdf', isPublished: true, ...over,
  });
  const withObject = () =>
    runtime.storage.mockReturnValue({ get: vi.fn().mockResolvedValue({ body: streamOf('%PDF-1.7'), contentLength: 8 }) });
  const get = (locals: Record<string, unknown> = {}, method = 'GET') =>
    call(downloadGet, { params: { id: ID }, request: new Request(`http://127.0.0.1/api/downloads/${ID}`, { method }), locals });

  it('validates ids and hides unpublished documents from the public (404, not 403)', async () => {
    expect((await call(downloadGet, { params: { id: 'abc' }, request: new Request('http://x/'), locals: {} })).status).toBe(404);
    runtime.findDownload.mockResolvedValue(null);
    expect((await get()).status).toBe(404);

    runtime.findDownload.mockResolvedValue(target({ isPublished: false }));
    withObject();
    expect((await get()).status).toBe(404);
    expect((await get({ user: sales })).status).toBe(404);
    expect(runtime.countDownload).not.toHaveBeenCalled();
    expect((await get({ user: editor })).status).toBe(200);
  });

  it('streams attachments with nosniff, safe disposition, private caching and counts public downloads', async () => {
    runtime.findDownload.mockResolvedValue(target());
    withObject();
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/pdf');
    expect(res.headers.get('Content-Disposition')).toMatch(/^attachment; filename="DMO X2500 _Datasheet_\.pdf"; filename\*=UTF-8''/);
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await res.text()).toBe('%PDF-1.7');
    expect(runtime.countDownload).toHaveBeenCalledTimes(1);
    expect(runtime.countDownload).toHaveBeenCalledWith(ID);
  });

  it('does not count admin previews or HEAD probes, and 404s when the object is missing', async () => {
    runtime.findDownload.mockResolvedValue(target());
    withObject();
    await get({ user: editor });
    await get({}, 'HEAD');
    expect(runtime.countDownload).not.toHaveBeenCalled();

    runtime.storage.mockReturnValue({ get: vi.fn().mockResolvedValue(null) });
    expect((await get()).status).toBe(404);
    expect(runtime.countDownload).not.toHaveBeenCalled();
  });

  it('downgrades unknown stored mime types to octet-stream and returns a generic 500 on failures', async () => {
    runtime.findDownload.mockResolvedValue(target({ mimeType: 'text/html' }));
    withObject();
    expect((await get()).headers.get('Content-Type')).toBe('application/octet-stream');

    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    runtime.findDownload.mockRejectedValue(new Error('relation "product_documents" does not exist'));
    const res = await get();
    expect(res.status).toBe(500);
    expect(await res.text()).toBe('Internal Server Error');
    spy.mockRestore();
  });
});

describe('M2.2 — Admin Media & Documents Pages', () => {
  const mediaItem = {
    id: ID, originalFilename: 'hero.webp', mimeType: 'image/webp', sizeBytes: 20480, width: 1920, height: 1080,
    altEn: 'Hero', altId: '', createdAt: new Date('2026-01-01T00:00:00Z'),
    impacts: [{ relation: 'Product hero images', count: 2, detail: 'Hero image will be cleared.' }],
  };
  const docItem = {
    id: ID, title: 'X2500 Datasheet', originalFilename: 'x2500.pdf', docCategory: 'datasheet', versionLabel: '2.0',
    mimeType: 'application/pdf', fileSizeBytes: 1_500_000, isPublished: true, downloadCount: 42, productSku: 'DMO-X2500',
    createdAt: new Date('2026-01-01T00:00:00Z'),
    impacts: [
      { relation: 'Public download link', count: 1, detail: 'Published' },
      { relation: 'Recorded downloads', count: 42 },
      { relation: 'Linked product', count: 1 },
    ],
  };

  it('media page: renders uploader (XHR + progress), library cards and a per-asset impact modal', async () => {
    runtime.listMedia.mockResolvedValue({ items: [mediaItem], total: 1, page: 1 });
    const container = await AstroContainer.create();
    const res = await container.renderToResponse(MediaPage, {
      request: new Request('http://127.0.0.1:4321/admin/assets/media'),
      locals: { cspNonce: 'n', csrfToken: 'tok.en', user: editor },
    });
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('data-upload-form="true"');
    expect(html).toContain('data-upload-endpoint="/api/admin/upload"');
    expect(html).toContain('name="csrf_token" value="tok.en"');
    expect(html).toContain('name="kind" value="media"');
    expect(html).toContain('accept="image/png,image/jpeg,image/webp"');
    expect(html).toContain('data-progress-track="true"');
    expect(html).toContain('data-linear-activity="true"');
    expect(html).toContain(`src="/api/media/${ID}"`);
    expect(html).toContain(`id="delete-media-${ID}"`);
    expect(html).toContain('Product hero images');
    expect(html).toContain('name="deleteId"');
    expect(html).toContain('action="/admin/assets/media"');
    expect(html).not.toContain('animate-spin');
  });

  it('media page: shows a graceful notice when the library cannot be loaded and blocks sales', async () => {
    runtime.listMedia.mockRejectedValue(new Error('db down'));
    const container = await AstroContainer.create();
    const res = await container.renderToResponse(MediaPage, {
      request: new Request('http://127.0.0.1:4321/admin/assets/media'),
      locals: { csrfToken: 't', user: editor },
    });
    expect(await res.text()).toContain('temporarily unavailable');

    const denied = await container.renderToResponse(MediaPage, {
      request: new Request('http://127.0.0.1:4321/admin/assets/media'),
      locals: { user: sales },
    });
    expect(denied.status).toBe(302);
    expect(denied.headers.get('Location')).toBe('/admin');
  });

  it('media page: deletion needs a valid UUID POST and goes through the service', async () => {
    runtime.listMedia.mockResolvedValue({ items: [], total: 0, page: 1 });
    runtime.deleteMedia.mockResolvedValue({ impacts: [] });
    const container = await AstroContainer.create();
    const post = (value: string) =>
      container.renderToResponse(MediaPage, {
        request: new Request('http://127.0.0.1:4321/admin/assets/media', {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ deleteId: value }),
        }),
        locals: { csrfToken: 't', user: editor, clientIp: '10.0.0.8' },
      });

    expect((await post('not-a-uuid')).status).toBe(400);
    expect(runtime.deleteMedia).not.toHaveBeenCalled();

    const ok = await post(ID);
    expect(ok.status).toBe(303);
    expect(ok.headers.get('Location')).toBe('/admin/assets/media?status=deleted');
    expect(runtime.deleteMedia).toHaveBeenCalledWith({ id: ID, actorUserId: 'u1', ipAddress: '10.0.0.8' });
  });

  it('documents page: renders uploader fields, table, explicit publish toggle and impact modal', async () => {
    runtime.listDocuments.mockResolvedValue({ items: [docItem], total: 1, page: 1 });
    runtime.listProductOptions.mockResolvedValue([{ id: ID, skuCode: 'DMO-X2500' }]);
    const container = await AstroContainer.create();
    const res = await container.renderToResponse(DocumentsPage, {
      request: new Request('http://127.0.0.1:4321/admin/assets/documents'),
      locals: { cspNonce: 'n', csrfToken: 'tok.en', user: editor },
    });
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('name="kind" value="document"');
    expect(html).toContain('name="docCategory"');
    expect(html).toContain('name="isPublished"');
    expect(html).toContain('DMO-X2500');
    expect(html).toContain('X2500 Datasheet');
    expect(html).toContain(`href="/api/downloads/${ID}"`);
    expect(html).toContain('name="publishId"');
    expect(html).toContain(`id="delete-doc-${ID}"`);
    expect(html).toContain('Recorded downloads');
    expect(html).not.toContain('animate-spin');
  });

  it('documents page: publish toggle and delete are explicit validated POSTs', async () => {
    runtime.listDocuments.mockResolvedValue({ items: [], total: 0, page: 1 });
    runtime.listProductOptions.mockResolvedValue([]);
    runtime.setDocumentPublished.mockResolvedValue(undefined);
    runtime.deleteDocument.mockResolvedValue(undefined);
    const container = await AstroContainer.create();
    const post = (params: Record<string, string>) =>
      container.renderToResponse(DocumentsPage, {
        request: new Request('http://127.0.0.1:4321/admin/assets/documents', {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams(params),
        }),
        locals: { csrfToken: 't', user: editor },
      });

    expect((await post({})).status).toBe(400);
    expect((await post({ publishId: ID, publish: 'maybe' })).status).toBe(400);
    expect(runtime.setDocumentPublished).not.toHaveBeenCalled();

    const toggled = await post({ publishId: ID, publish: 'false' });
    expect(toggled.status).toBe(303);
    expect(runtime.setDocumentPublished).toHaveBeenCalledWith({ id: ID, isPublished: false, actorUserId: 'u1', ipAddress: null });

    const deleted = await post({ deleteId: ID });
    expect(deleted.headers.get('Location')).toBe('/admin/assets/documents?status=deleted');
    expect(runtime.deleteDocument).toHaveBeenCalledWith({ id: ID, actorUserId: 'u1', ipAddress: null });
  });
});

describe('M2.2 — Static Security & UX Checks', () => {
  // Executable code only: strip block/line/HTML comments so documentation prose cannot trip the scans.
  const read = (rel: string) =>
    fs
      .readFileSync(path.join(ROOT_DIR, rel), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/^\s*\/\/.*$/gm, '');

  it('client uploader: no innerHTML/alert/spinner/web-storage/blob-URLs; CSRF via header; progress then activity bar', () => {
    const script = read('src/scripts/uploader.ts');
    expect(script).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|alert\(|confirm\(|prompt\(/);
    expect(script).not.toMatch(/localStorage|sessionStorage|spinner/i);
    expect(script).not.toContain('createObjectURL');
    expect(script).toContain('readAsDataURL');
    expect(script).toContain("setRequestHeader('X-CSRF-Token'");
    expect(script).toContain('xhr.upload.addEventListener(\'progress\'');
    expect(script).toContain('showProcessing');
  });

  it('uploader component keeps the % progress bar and the activity bar in separate containers (never combined)', () => {
    const component = read('src/components/admin/FileUploader.astro');
    expect(component).toMatch(/data-upload-progress="true"[^>]*hidden[\s\S]*<ProgressTrack/);
    expect(component).toMatch(/data-upload-processing="true"[^>]*hidden[\s\S]*<LinearActivityBar/);
    expect(component).not.toMatch(/animate-spin|spinner/i);
  });

  it('keeps storage credentials and DB access out of pages and client code', () => {
    for (const rel of [
      'src/pages/admin/assets/media.astro', 'src/pages/admin/assets/documents.astro', 'src/components/admin/FileUploader.astro',
      'src/scripts/uploader.ts', 'src/pages/api/admin/upload.ts', 'src/pages/api/media/[id].ts', 'src/pages/api/downloads/[id].ts',
    ]) {
      const code = read(rel);
      expect(code, rel).not.toMatch(/R2_SECRET|R2_ACCESS|@aws-sdk|drizzle-orm|from ['"][^'"]*\/db\//);
      expect(code, rel).not.toMatch(/innerHTML|set:html/);
    }
  });

  it('documents R2 / env contract in .env.example without real secrets', () => {
    const env = fs.readFileSync(path.join(ROOT_DIR, '.env.example'), 'utf8');
    expect(env).toMatch(/STORAGE_DRIVER=local/);
    expect(env).toMatch(/MAX_IMAGE_UPLOAD_MB=5/);
    expect(env).toMatch(/MAX_DOCUMENT_UPLOAD_MB=25/);
    expect(env).toMatch(/R2_SECRET_ACCESS_KEY=\s*$/m);
  });
});
