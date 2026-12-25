import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { schema, seedBase, sql, eq, type Db } from '@hl/db';
import { freshDatabase } from '@hl/db/testing';
import { importGlossary, ingestPdf, registerPdf, type PdfTools } from '@hl/data';
import { DEV_LABEL } from '@hl/ai';
import { MARK_START } from '@hl/search';
import { localStorage, type Storage } from '@hl/storage';
import { buildApp } from './app.js';
import { devMailer } from './auth/mail.js';
import { loadEnv } from './env.js';
import { recordingJobs } from './lib/jobs.js';

/*
 * PDF reader, page translation, admin upload and OCR review. Ingestion runs with stubbed tools
 * (the real poppler/Tesseract run is tested in @hl/data); files go to a temporary directory.
 */
const env = loadEnv({
  NODE_ENV: 'test',
  RATE_LIMIT_MAX: '10000',
  AUTH_RATE_LIMIT_MAX: '10000',
  WEB_URL: 'http://web.test',
  PDF_UPLOAD_MAX_MB: '1',
});
let db: Db;
let close: () => Promise<void>;
let storage: Storage;
let app: FastifyInstance;
let noBudget: FastifyInstance;
let noAi: FastifyInstance;
const jobs = recordingJobs();
type Who = { cookie: string; id: string };
let reader: Who, reviewer: Who, admin: Who;
let pdfId: number;
let sourceId: number;
let textPdf: Buffer;

const LAYER =
  'الكافي\nحدثنا محمد بن يعقوب عن علي بن ابراهيم عن ابيه عن الحسن بن ابي الحسين الفارسي\n1';
const OCR = 'باب فرض العلم ووجوب طلبه والحث عليه';

/** Page 1 has a good text layer; page 2 is a scan that OCR reads with low confidence. */
const tools: PdfTools = {
  pages: async () => 2,
  text: async (_f, p) => (p === 1 ? LAYER : ''),
  render: async (_f, _p, out) => {
    await writeFile(`${out}.jpg`, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
    return `${out}.jpg`;
  },
  ocr: async (image) =>
    image.includes('check-')
      ? { text: LAYER, lines: [], confidence: 0.95, words: 14 }
      : { text: OCR, lines: [{ text: OCR, confidence: 0.42 }], confidence: 0.42, words: 6 },
  ocrEngine: async () => 'tesseract 5.3.4',
  ocrLangs: async () => ['ara'],
};

async function signUp(email: string, name: string, role = 'reader'): Promise<Who> {
  const res = await app.inject({
    method: 'POST',
    url: '/v1/auth/register',
    payload: { email, password: 'correct horse battery', name },
  });
  const c = res.cookies.find((x) => x.name === 'hl_session')!;
  const id = res.json().user.id as string;
  await db.execute(sql`update users set role = ${role} where id = ${id}`);
  return { cookie: `hl_session=${c.value}`, id };
}
const call = (
  method: 'GET' | 'POST',
  url: string,
  who?: Who,
  payload?: object,
  a: FastifyInstance = app,
) =>
  a.inject({
    method,
    url: `/v1${url}`,
    headers: who ? { cookie: who.cookie, 'x-hl-csrf': '1' } : {},
    ...(payload ? { payload } : {}),
  });

function multipart(fields: Record<string, string>, file?: { name: string; data: Buffer }) {
  const boundary = `----hltest${Math.random().toString(16).slice(2)}`;
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields))
    parts.push(
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`),
    );
  if (file)
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: application/pdf\r\n\r\n`,
      ),
      file.data,
      Buffer.from('\r\n'),
    );
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    payload: Buffer.concat(parts),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}
const upload = (
  url: string,
  who: Who,
  fields: Record<string, string>,
  file?: { name: string; data: Buffer },
) => {
  const m = multipart(fields, file);
  return app.inject({
    method: 'POST',
    url: `/v1${url}`,
    headers: { ...m.headers, cookie: who.cookie, 'x-hl-csrf': '1' },
    payload: m.payload,
  });
};

beforeAll(async () => {
  const conn = await freshDatabase({ suffix: 'pdf_api' });
  db = conn.db;
  close = () => conn.client.end();
  await seedBase(db);
  await importGlossary(db);
  storage = localStorage(await mkdtemp(join(tmpdir(), 'hl-api-pdf-')));
  textPdf = await readFile(join(process.env.RAW_DIR!, 'pdf', 'kafi-text.pdf'));
  const [src] = await db.select().from(schema.sources).where(eq(schema.sources.key, 'thaqalayn'));
  sourceId = src!.id;
  const [book] = await db
    .insert(schema.books)
    .values({
      slug: 'pdf-book',
      titleAr: 'كتاب',
      titleEn: 'PDF book [FIXTURE]',
      category: 'pdf',
      kind: 'pdf',
      sourceId,
      license: 'CC BY 4.0',
      status: 'published',
    })
    .returning({ id: schema.books.id });
  const reg = await registerPdf(db, storage, { bookId: book!.id, file: textPdf, language: 'ar' });
  pdfId = Number(reg.id);
  await ingestPdf(db, pdfId, { storage, tools });

  const deps = { db, logger: false, push: null, mailer: devMailer(), meili: null, jobs, storage };
  app = await buildApp({ env, ...deps });
  noBudget = await buildApp({ env: { ...env, AI_DAILY_BUDGET: 0 }, ...deps });
  noAi = await buildApp({ env, ...deps, ai: null });
  reader = await signUp('reader@pdf.test', 'Reader [FIXTURE]');
  reviewer = await signUp('reviewer@pdf.test', 'Reviewer [FIXTURE]', 'reviewer');
  admin = await signUp('admin@pdf.test', 'Admin [FIXTURE]', 'admin');
});
afterAll(async () => {
  await app?.close();
  await noBudget?.close();
  await noAi?.close();
  await close?.();
});

describe('PDF reader', () => {
  it('describes a PDF with its licence and how the text was obtained', async () => {
    const res = await call('GET', `/pdfs/${pdfId}`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      id: pdfId,
      book: { slug: 'pdf-book' },
      pages: 2,
      license: 'CC BY 4.0',
      hasTextLayer: true,
      ocr: { textLayerPages: 1, reviewedPages: 0, unreviewedPages: 1, engine: 'tesseract 5.3.4' },
      fileUrl: `/v1/pdfs/${pdfId}/file`,
    });
    const list = (await call('GET', '/pdfs')).json().items;
    expect(list).toEqual([
      expect.objectContaining({
        id: pdfId,
        book: expect.objectContaining({ slug: 'pdf-book' }),
        pages: 2,
        license: 'CC BY 4.0',
        status: 'review',
      }),
    ]);
    const book = (await call('GET', '/books/pdf-book')).json();
    expect(book.pdfs).toEqual([
      { id: pdfId, volume: null, pages: 2, language: 'ar', edition: null, text: 'ocr-unreviewed' },
    ]);
  });

  it('serves pages with a trust badge, doubtful OCR lines and a citation', async () => {
    const p1 = (await call('GET', `/pdfs/${pdfId}/pages/1`)).json();
    expect(p1).toMatchObject({ page: 1, pages: 2, badge: 'text-layer', confidence: null });
    expect(p1.text).toContain('محمد بن يعقوب');
    const p2 = (await call('GET', `/pdfs/${pdfId}/pages/2`)).json();
    expect(p2).toMatchObject({
      badge: 'ocr-unreviewed',
      confidence: 0.42,
      doubtfulLines: [OCR],
      imageUrl: `/v1/pdfs/${pdfId}/pages/2/image`,
      citation: { book: 'PDF book [FIXTURE]', page: 2, url: `http://web.test/pdf/${pdfId}?page=2` },
    });
    const img = await call('GET', `/pdfs/${pdfId}/pages/2/image`);
    expect(img.statusCode).toBe(200);
    expect(img.headers['content-type']).toBe('image/jpeg');
    expect(img.rawPayload.subarray(0, 2).toString('hex')).toBe('ffd8');
    const file = await call('GET', `/pdfs/${pdfId}/file`);
    expect(file.headers['content-type']).toBe('application/pdf');
    expect(file.rawPayload.length).toBe(textPdf.length);
    expect((await call('GET', `/pdfs/${pdfId}/pages/3`)).statusCode).toBe(404);
  });

  it('searches inside the book, text layer and OCR pages, ignoring diacritics', async () => {
    const res = (
      await call('GET', `/pdfs/${pdfId}/search?q=${encodeURIComponent('عَنْ أَبِيهِ')}`)
    ).json();
    expect(res.total).toBe(1);
    expect(res.hits[0]).toMatchObject({ page: 1, count: 1 });
    expect(res.hits[0].snippet).toContain(`${MARK_START}عن ابيه`);
    const ocr = (
      await call('GET', `/pdfs/${pdfId}/search?q=${encodeURIComponent('فرض العلم')}`)
    ).json();
    expect(ocr.hits.map((h: { page: number }) => h.page)).toEqual([2]);
  });

  it('hides PDFs of unpublished books and PDFs still being processed', async () => {
    await db.execute(sql`update books set status = 'draft' where slug = 'pdf-book'`);
    expect((await call('GET', `/pdfs/${pdfId}`)).statusCode).toBe(404);
    expect((await call('GET', '/pdfs')).json().items).toEqual([]);
    expect((await call('GET', `/pdfs/${pdfId}/pages/1/image`)).statusCode).toBe(404);
    await db.execute(sql`update books set status = 'published' where slug = 'pdf-book'`);
    await db.execute(sql`update pdf_files set ingest_status = 'ocr' where id = ${pdfId}`);
    expect((await call('GET', `/pdfs/${pdfId}`)).statusCode).toBe(404);
    await db.execute(sql`update pdf_files set ingest_status = 'review' where id = ${pdfId}`);
  });
});

describe('page translation', () => {
  it('needs a signed-in reader, then caches one machine translation per page and language', async () => {
    expect(
      (await call('POST', `/pdfs/${pdfId}/pages/2/translate`, undefined, { lang: 'ur' }))
        .statusCode,
    ).toBe(401);
    const first = await call('POST', `/pdfs/${pdfId}/pages/2/translate`, reader, { lang: 'ur' });
    expect(first.statusCode).toBe(201);
    expect(first.json()).toMatchObject({
      cached: false,
      translation: {
        lang: 'ur',
        origin: 'machine',
        model: 'dev-fallback',
        reviewStatus: 'pending',
      },
    });
    expect(first.json().translation.text).toContain(DEV_LABEL);
    const again = await call('POST', `/pdfs/${pdfId}/pages/2/translate`, admin, { lang: 'ur' });
    expect(again.statusCode).toBe(200);
    expect(again.json()).toMatchObject({
      cached: true,
      translation: { id: first.json().translation.id },
    });
    const page = (await call('GET', `/pdfs/${pdfId}/pages/2`)).json();
    expect(page.translations).toHaveLength(1);
    const [job] = (await db.execute(
      sql`select kind, cost_usd from ai_jobs where kind = 'page-translate'`,
    )) as unknown as { kind: string; cost_usd: number }[];
    expect(job).toMatchObject({ kind: 'page-translate', cost_usd: 0 });
  });

  it('refuses when AI is off or the daily budget is spent, and for a page already in that language', async () => {
    const off = await call(
      'POST',
      `/pdfs/${pdfId}/pages/1/translate`,
      reader,
      { lang: 'en' },
      noAi,
    );
    expect(off.statusCode).toBe(503);
    expect(off.json().error.code).toBe('unavailable');
    const spent = await call(
      'POST',
      `/pdfs/${pdfId}/pages/1/translate`,
      reader,
      { lang: 'en' },
      noBudget,
    );
    expect(spent.statusCode).toBe(503);
    expect(spent.json().error.message).toMatch(/budget/);
    // A cached translation is still served when the budget is spent.
    const cached = await call(
      'POST',
      `/pdfs/${pdfId}/pages/2/translate`,
      reader,
      { lang: 'ur' },
      noBudget,
    );
    expect(cached.statusCode).toBe(200);
    await db.execute(sql`update pdf_files set language = 'en' where id = ${pdfId}`);
    expect(
      (await call('POST', `/pdfs/${pdfId}/pages/1/translate`, reader, { lang: 'en' })).statusCode,
    ).toBe(400);
    await db.execute(sql`update pdf_files set language = 'ar' where id = ${pdfId}`);
  });
});

describe('ingestion monitor and OCR review', () => {
  it('is for reviewers, lists PDFs with status, log and pages to review', async () => {
    expect((await call('GET', '/admin/pdfs', reader)).statusCode).toBe(403);
    const res = await call('GET', '/admin/pdfs', reviewer);
    expect(res.headers['cache-control']).toBe('private, no-store');
    const item = res.json().items.find((x: { id: number }) => x.id === pdfId);
    expect(item).toMatchObject({
      status: 'review',
      pages: 2,
      toReview: 1,
      reviewed: 0,
      hasTextLayer: true,
    });
    expect(item.log.map((l: { msg: string }) => l.msg).join('\n')).toMatch(
      /agreement with OCR 1: using it/,
    );
  });

  it('shows the least confident pages beside their image; approving with edits publishes them', async () => {
    const queue = (await call('GET', '/admin/ocr-review', reviewer)).json();
    expect(queue.total).toBe(1);
    const p = queue.items[0];
    expect(p).toMatchObject({ pdfId, page: 2, confidence: 0.42, text: OCR });
    expect((await call('GET', p.imageUrl.replace('/v1', ''), reviewer)).statusCode).toBe(200);
    expect((await call('GET', p.imageUrl.replace('/v1', ''), reader)).statusCode).toBe(403);

    const fixed = 'باب فرض العلم ووجوب طلبه والحث عليه (مصحح)';
    const res = await call('POST', `/admin/ocr-review/${p.id}`, reviewer, {
      action: 'approve',
      text: fixed,
    });
    expect(res.json()).toEqual({ status: 'approved', pdfStatus: 'indexed' });
    const page = (await call('GET', `/pdfs/${pdfId}/pages/2`)).json();
    expect(page).toMatchObject({ badge: 'ocr-reviewed', text: fixed, doubtfulLines: [] });
    const [chunk] = (await db.execute(
      sql`select content from chunks where entity_type = 'pdf_page' and entity_id = ${p.id}`,
    )) as unknown as { content: string }[];
    expect(chunk!.content).toBe(fixed);
    expect(jobs.added.at(-1)).toMatchObject({
      queue: 'reindex',
      data: { scopes: ['pages'], book: 'pdf-book' },
    });
    const [a] = (await db.execute(
      sql`select action from audit_log where entity_type = 'pdf_page' and entity_id = ${String(p.id)}`,
    )) as unknown as { action: string }[];
    expect(a!.action).toBe('ocr.approved');
    // Re-ingesting keeps the reviewer's text.
    await ingestPdf(db, pdfId, { storage, tools });
    expect((await call('GET', `/pdfs/${pdfId}/pages/2`)).json().text).toBe(fixed);
  });
});

describe('uploads', () => {
  it('lets admins upload a PDF into a new draft book and queues OCR', async () => {
    const fields = {
      language: 'ar',
      titleAr: 'كتاب جديد',
      titleEn: 'New book',
      sourceId: String(sourceId),
    };
    expect(
      (await upload('/admin/pdfs', reviewer, fields, { name: 'a.pdf', data: textPdf })).statusCode,
    ).toBe(403);
    expect(
      (await upload('/admin/pdfs', admin, fields, { name: 'a.txt', data: Buffer.from('hello') }))
        .statusCode,
    ).toBe(400);
    expect(
      (await upload('/admin/pdfs', admin, { language: 'ar' }, { name: 'a.pdf', data: textPdf }))
        .statusCode,
    ).toBe(400);
    const big = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(1.2 * 1024 * 1024)]);
    const tooBig = await upload('/admin/pdfs', admin, fields, { name: 'big.pdf', data: big });
    expect(tooBig.statusCode).toBe(413);
    expect(tooBig.json().error.code).toBe('too_large');

    const res = await upload('/admin/pdfs', admin, fields, { name: 'a.pdf', data: textPdf });
    expect(res.statusCode).toBe(201);
    const { id, bookSlug, existing } = res.json();
    expect(existing).toBe(false);
    expect(bookSlug).toMatch(/^new-book-/);
    expect(jobs.added.at(-1)).toMatchObject({ queue: 'ocr', data: { pdfId: id } });
    const [b] = (await db.execute(
      sql`select status::text, kind::text from books where slug = ${bookSlug}`,
    )) as unknown as { status: string; kind: string }[];
    expect(b).toEqual({ status: 'draft', kind: 'pdf' });
  });

  it('takes PDFs from readers privately; only an admin with a source turns one into a draft book', async () => {
    const fields = {
      title: 'رسالة مخطوطة',
      language: 'ar',
      permission: 'Family copy; the owner gave written permission to publish',
    };
    const res = await upload('/submissions/pdf', reader, fields, { name: 'r.pdf', data: textPdf });
    expect(res.statusCode).toBe(201);
    const sub = res.json();
    expect(sub).toMatchObject({
      kind: 'pdf',
      status: 'pending',
      payload: { title: 'رسالة مخطوطة' },
    });
    expect(await storage.get(sub.payload.r2Key)).not.toBeNull();

    const decide = (who: Who, body: object) =>
      call('POST', `/admin/submissions/${sub.id}/decision`, who, body);
    expect((await decide(reviewer, { action: 'approve', sourceId })).statusCode).toBe(403);
    expect((await decide(admin, { action: 'approve' })).statusCode).toBe(400);
    const ok = await decide(admin, { action: 'approve', sourceId });
    expect(ok.json()).toEqual({ status: 'approved', applied: true });
    const [f] =
      (await db.execute(sql`select f.id, f.uploaded_by, b.status::text as status from pdf_files f
      join books b on b.id = f.book_id where b.title_ar = 'رسالة مخطوطة'`)) as unknown as {
        id: number;
        uploaded_by: string;
        status: string;
      }[];
    expect(f).toMatchObject({ uploaded_by: reader.id, status: 'draft' });
    expect(jobs.added.at(-1)).toMatchObject({ queue: 'ocr', data: { pdfId: Number(f!.id) } });
  });

  it('records new sources, refusing to clear one without a licence', async () => {
    const body = {
      key: 'family-library',
      name: 'A family library [FIXTURE]',
      permissionStatus: 'cleared',
    };
    expect((await call('POST', '/admin/sources', admin, body)).statusCode).toBe(400);
    const res = await call('POST', '/admin/sources', admin, {
      ...body,
      license: 'Written permission (2026)',
    });
    expect(res.statusCode).toBe(201);
    expect(
      (await call('POST', '/admin/sources', admin, { ...body, license: 'x' })).statusCode,
    ).toBe(409);
  });
});
