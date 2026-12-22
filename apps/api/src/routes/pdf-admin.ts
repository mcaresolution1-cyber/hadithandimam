import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { sql, type Db } from '@hl/db';
import { refreshPdfText, registerPdf } from '@hl/data';
import type { Storage } from '@hl/storage';
import { requireRole } from '../auth/plugin.js';
import { one, rows } from '../lib/db.js';
import { ApiError, badRequest, notFound } from '../lib/errors.js';
import type { JobQueue } from '../lib/jobs.js';
import { readUpload, requirePdf } from '../lib/upload.js';
import { ErrorBody } from '../schemas/common.js';
import { audit } from './admin.js';

const security: { [k: string]: string[] }[] = [{ bearerAuth: [] }, { cookieAuth: [] }];
const errors = {
  400: ErrorBody,
  401: ErrorBody,
  403: ErrorBody,
  404: ErrorBody,
  409: ErrorBody,
  413: ErrorBody,
  503: ErrorBody,
};
const iso = (v: string | Date | null) => (v ? new Date(v).toISOString() : null);
export const PDF_LANGS = ['ar', 'ur', 'fa', 'en'] as const;

const AdminPdf = z
  .object({
    id: z.number(),
    book: z.object({
      id: z.number(),
      slug: z.string(),
      title: z.string(),
      status: z.string(),
    }),
    volume: z.number().nullable(),
    pages: z.number().nullable(),
    language: z.string().nullable(),
    edition: z.string().nullable(),
    license: z.string().nullable(),
    hasTextLayer: z.boolean().nullable(),
    status: z.enum(['queued', 'extracting', 'ocr', 'review', 'indexed', 'failed']),
    error: z.string().nullable(),
    toReview: z.number(),
    reviewed: z.number(),
    meanConfidence: z.number().nullable(),
    uploadedBy: z.string().nullable(),
    createdAt: z.string(),
    ingestedAt: z.string().nullable(),
    log: z.array(z.object({ at: z.string(), msg: z.string() })),
  })
  .meta({ id: 'AdminPdf' });

const OcrReviewPage = z
  .object({
    id: z.number(),
    pdfId: z.number(),
    page: z.number(),
    book: z.object({ slug: z.string(), title: z.string() }),
    imageUrl: z.string(),
    text: z.string(),
    engine: z.string().nullable(),
    confidence: z.number().nullable(),
    lines: z.array(z.object({ text: z.string(), confidence: z.number() })),
  })
  .meta({ id: 'OcrReviewPage' });

export interface PdfAdminOptions {
  db: Db;
  storage: Storage;
  jobs: JobQueue | null;
  maxUploadBytes: number;
  reviewThreshold: number;
}

const slugFrom = (title: string) => {
  const latin = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  return `${latin || 'pdf'}-${Date.now().toString(36)}`;
};

/** Creates a draft PDF book. Publishing still goes through the licence gate in the Books screen. */
export async function createPdfBook(
  db: Db,
  b: { titleAr: string; titleEn?: string | null; sourceId: number; license?: string | null },
) {
  const src = await one<{ id: number }>(db, sql`select id from sources where id = ${b.sourceId}`);
  if (!src) throw badRequest('Unknown source: add it to the licence register first');
  const [row] =
    (await db.execute(sql`insert into books (slug, title_ar, title_en, category, kind, source_id,
      license, status) values (${slugFrom(b.titleEn || b.titleAr)}, ${b.titleAr}, ${b.titleEn ?? null},
      'pdf', 'pdf', ${b.sourceId}, ${b.license ?? null}, 'draft') returning id, slug`)) as unknown as {
      id: number;
      slug: string;
    }[];
  return { id: Number(row!.id), slug: row!.slug };
}

export const pdfAdminRoutes: FastifyPluginAsync<PdfAdminOptions> = async (app, opts) => {
  const { db, storage, jobs } = opts;
  const r = app.withTypeProvider<ZodTypeProvider>();
  app.addHook('onSend', async (req, reply) => {
    if (req.url.includes('/admin/')) reply.header('cache-control', 'private, no-store');
  });
  const enqueueOcr = async (pdfId: number) => {
    if (!jobs)
      throw new ApiError(503, 'unavailable', 'Background jobs are not configured (REDIS_URL)');
    await jobs.add('ocr', 'ingest', { pdfId }, { jobId: `ocr-${pdfId}-${Date.now()}` });
  };

  const list = async (where: ReturnType<typeof sql>, limit = 100) => {
    const out = await rows<Record<string, unknown>>(
      db,
      sql`select f.*, b.id as b_id, b.slug, coalesce(b.title_en, b.title_ar) as b_title, b.status::text as b_status,
                 v.number as volume, u.name as uploader,
                 (select count(*)::int from pdf_pages p where p.pdf_id = f.id and p.review_status = 'pending'
                    and p.reviewed_by is null and p.ocr_engine <> 'text-layer') as to_review,
                 (select count(*)::int from pdf_pages p where p.pdf_id = f.id and p.reviewed_by is not null) as reviewed,
                 (select avg(ocr_confidence)::float from pdf_pages p where p.pdf_id = f.id) as mean_conf
          from pdf_files f join books b on b.id = f.book_id left join volumes v on v.id = f.volume_id
          left join users u on u.id = f.uploaded_by
          where ${where} order by f.id desc limit ${limit}`,
    );
    return out.map((f) => ({
      id: Number(f.id),
      book: {
        id: Number(f.b_id),
        slug: f.slug as string,
        title: f.b_title as string,
        status: f.b_status as string,
      },
      volume: (f.volume as number) ?? null,
      pages: (f.pages as number) ?? null,
      language: (f.language as string) ?? null,
      edition: (f.edition as string) ?? null,
      license: (f.license as string) ?? null,
      hasTextLayer: (f.has_text_layer as boolean) ?? null,
      status: f.ingest_status as z.infer<typeof AdminPdf>['status'],
      error: (f.ingest_error as string) ?? null,
      toReview: f.to_review as number,
      reviewed: f.reviewed as number,
      meanConfidence: f.mean_conf == null ? null : Math.round(Number(f.mean_conf) * 1000) / 1000,
      uploadedBy: (f.uploader as string) ?? null,
      createdAt: iso(f.created_at as string)!,
      ingestedAt: iso(f.ingested_at as string),
      log: (f.ingest_log as { at: string; msg: string }[]) ?? [],
    }));
  };

  r.get(
    '/admin/pdfs',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminListPdfs',
        summary: 'Ingestion monitor: every PDF with its status, log and review counts (reviewer)',
        security,
        querystring: z.object({
          status: z.enum(['queued', 'extracting', 'ocr', 'review', 'indexed', 'failed']).optional(),
        }),
        response: { 200: z.object({ items: z.array(AdminPdf) }), ...errors },
      },
    },
    async (req) => {
      requireRole(req, 'reviewer');
      const s = req.query.status;
      return { items: await list(s ? sql`f.ingest_status = ${s}` : sql`true`) };
    },
  );

  r.post(
    '/admin/pdfs',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminUploadPdf',
        summary:
          'Upload a PDF (multipart/form-data): `file`, `language` (ar, ur, fa, en), optional `license`, `edition`, `publisher`, `translator`, `volume`, and either `bookId` or a new draft book (`titleAr`, `titleEn`, `sourceId`). The original is stored, then text extraction or OCR runs in the workers (admin).',
        security,
        consumes: ['multipart/form-data'],
        response: {
          201: z.object({ id: z.number(), bookSlug: z.string(), existing: z.boolean() }),
          ...errors,
        },
      },
    },
    async (req, reply) => {
      const user = requireRole(req, 'admin');
      const up = await readUpload(req, opts.maxUploadBytes);
      const file = requirePdf(up.file);
      const f = z
        .object({
          language: z.enum(PDF_LANGS),
          license: z.string().trim().max(300).optional(),
          edition: z.string().trim().max(300).optional(),
          publisher: z.string().trim().max(300).optional(),
          translator: z.string().trim().max(300).optional(),
          volume: z.coerce.number().int().positive().optional(),
          bookId: z.coerce.number().int().positive().optional(),
          titleAr: z.string().trim().min(1).max(300).optional(),
          titleEn: z.string().trim().max(300).optional(),
          sourceId: z.coerce.number().int().positive().optional(),
        })
        .safeParse(Object.fromEntries(Object.entries(up.fields).filter(([, v]) => v !== '')));
      if (!f.success) throw badRequest('Invalid fields', f.error.issues);
      const d = f.data;
      let book: { id: number; slug: string };
      if (d.bookId) {
        const b = await one<{ id: number; slug: string }>(
          db,
          sql`select id, slug from books where id = ${d.bookId}`,
        );
        if (!b) throw notFound('Book');
        book = { id: Number(b.id), slug: b.slug };
      } else if (d.titleAr && d.sourceId)
        book = await createPdfBook(db, {
          titleAr: d.titleAr,
          titleEn: d.titleEn,
          sourceId: d.sourceId,
          license: d.license,
        });
      else throw badRequest('Give bookId, or titleAr and sourceId for a new book');
      let volumeId: number | null = null;
      if (d.volume) {
        const [v] =
          (await db.execute(sql`insert into volumes (book_id, number) values (${book.id}, ${d.volume})
          on conflict (book_id, number) do update set number = excluded.number returning id`)) as unknown as {
            id: number;
          }[];
        volumeId = Number(v!.id);
      }
      const reg = await registerPdf(db, storage, {
        bookId: book.id,
        volumeId,
        file,
        language: d.language,
        license: d.license,
        edition: d.edition,
        publisher: d.publisher,
        translator: d.translator,
        uploadedBy: user.id,
      });
      if (!reg.existing) await enqueueOcr(Number(reg.id));
      await audit(db, user.id, 'pdf.uploaded', 'pdf', reg.id, null, {
        book: book.slug,
        checksum: reg.checksum,
        bytes: file.length,
        filename: up.file!.filename,
      });
      return reply
        .code(201)
        .send({ id: Number(reg.id), bookSlug: book.slug, existing: reg.existing });
    },
  );

  r.post(
    '/admin/pdfs/:id/reingest',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminReingestPdf',
        summary: 'Run extraction and OCR again. Pages a reviewer saved keep their text (admin).',
        security,
        params: z.object({ id: z.coerce.number().int().positive() }),
        response: { 200: z.object({ queued: z.literal(true) }), ...errors },
      },
    },
    async (req) => {
      const user = requireRole(req, 'admin');
      const f = await one(db, sql`select id from pdf_files where id = ${req.params.id}`);
      if (!f) throw notFound('PDF');
      await enqueueOcr(req.params.id);
      await db.execute(
        sql`update pdf_files set ingest_status = 'queued', ingest_error = null where id = ${req.params.id}`,
      );
      await audit(db, user.id, 'pdf.reingest', 'pdf', req.params.id, null, null);
      return { queued: true as const };
    },
  );

  r.get(
    '/admin/pdfs/:id/pages/:n/image',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminPdfPageImage',
        summary: 'Page image of any PDF, published or not (reviewer)',
        security,
        params: z.object({
          id: z.coerce.number().int().positive(),
          n: z.coerce.number().int().positive(),
        }),
        response: { 404: ErrorBody, 401: ErrorBody, 403: ErrorBody },
      },
    },
    async (req, reply) => {
      requireRole(req, 'reviewer');
      const p = await one<{ image_r2_key: string | null }>(
        db,
        sql`select image_r2_key from pdf_pages where pdf_id = ${req.params.id} and page_no = ${req.params.n}`,
      );
      const buf = p?.image_r2_key ? await storage.get(p.image_r2_key) : null;
      if (!buf) throw notFound('Image');
      reply.header('cache-control', 'private, max-age=600');
      return reply.type('image/jpeg').send(buf as never);
    },
  );

  r.get(
    '/admin/ocr-review',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminOcrQueue',
        summary:
          'OCR review queue: unreviewed OCR pages, least confident first, with the page image beside the text (reviewer)',
        security,
        querystring: z.object({
          pdf: z.coerce.number().int().positive().optional(),
          /** Only pages below this confidence; default: the review threshold. Use 1 for all. */
          below: z.coerce.number().min(0).max(1).optional(),
          limit: z.coerce.number().int().min(1).max(50).default(10),
        }),
        response: {
          200: z.object({ total: z.number(), items: z.array(OcrReviewPage) }),
          ...errors,
        },
      },
    },
    async (req) => {
      requireRole(req, 'reviewer');
      const below = req.query.below ?? opts.reviewThreshold;
      const where = sql`p.review_status = 'pending' and p.reviewed_by is null and p.ocr_engine <> 'text-layer'
        and coalesce(p.ocr_confidence, 0) < ${below} ${req.query.pdf ? sql`and p.pdf_id = ${req.query.pdf}` : sql``}`;
      const [count] = await rows<{ n: number }>(
        db,
        sql`select count(*)::int as n from pdf_pages p where ${where}`,
      );
      const items = await rows<Record<string, unknown>>(
        db,
        sql`select p.*, b.slug, coalesce(b.title_en, b.title_ar) as b_title from pdf_pages p
            join pdf_files f on f.id = p.pdf_id join books b on b.id = f.book_id
            where ${where} order by p.ocr_confidence asc nulls first, p.pdf_id, p.page_no limit ${req.query.limit}`,
      );
      return {
        total: count?.n ?? 0,
        items: items.map((p) => ({
          id: Number(p.id),
          pdfId: Number(p.pdf_id),
          page: p.page_no as number,
          book: { slug: p.slug as string, title: p.b_title as string },
          imageUrl: `/v1/admin/pdfs/${p.pdf_id}/pages/${p.page_no}/image`,
          text: (p.ocr_text as string) ?? '',
          engine: (p.ocr_engine as string) ?? null,
          confidence: (p.ocr_confidence as number) ?? null,
          lines: (p.ocr_lines as { text: string; confidence: number }[]) ?? [],
        })),
      };
    },
  );

  r.post(
    '/admin/ocr-review/:id',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminReviewOcrPage',
        summary:
          'Approve a page (optionally with corrected text; the engine output stays in ocr_lines) or reject it (its text is left out of search and Ask). Re-ingestion never overwrites a reviewed page (reviewer).',
        security,
        params: z.object({ id: z.coerce.number().int().positive() }),
        body: z.object({
          action: z.enum(['approve', 'reject']),
          text: z.string().trim().min(1).max(50000).optional(),
        }),
        response: { 200: z.object({ status: z.string(), pdfStatus: z.string() }), ...errors },
      },
    },
    async (req) => {
      const user = requireRole(req, 'reviewer');
      const p = await one<{
        id: number;
        pdf_id: number;
        ocr_text: string | null;
        review_status: string;
        slug: string;
      }>(
        db,
        sql`select p.id, p.pdf_id, p.ocr_text, p.review_status, b.slug from pdf_pages p
            join pdf_files f on f.id = p.pdf_id join books b on b.id = f.book_id where p.id = ${req.params.id}`,
      );
      if (!p) throw notFound('Page');
      const status = req.body.action === 'approve' ? 'approved' : 'rejected';
      const text = req.body.text ?? p.ocr_text ?? '';
      await db.execute(sql`update pdf_pages set ocr_text = ${text}, review_status = ${status},
        reviewed_by = ${user.id}, reviewed_at = now() where id = ${p.id}`);
      await refreshPdfText(db, Number(p.pdf_id));
      if (status === 'rejected')
        await db.execute(
          sql`delete from chunks where entity_type = 'pdf_page' and entity_id = ${p.id}`,
        );
      // The PDF leaves "review" once no page below the threshold is waiting.
      const [left] = await rows<{ n: number }>(
        db,
        sql`select count(*)::int as n from pdf_pages where pdf_id = ${p.pdf_id} and review_status = 'pending'
            and reviewed_by is null and ocr_engine <> 'text-layer' and coalesce(ocr_confidence, 0) < ${opts.reviewThreshold}`,
      );
      const [f] = (await db.execute(sql`update pdf_files set ingest_status = case
          when ingest_status = 'review' and ${left?.n ?? 0} = 0 then 'indexed' else ingest_status end
        where id = ${p.pdf_id} returning ingest_status::text as s`)) as unknown as { s: string }[];
      await audit(
        db,
        user.id,
        `ocr.${status}`,
        'pdf_page',
        p.id,
        { text: p.ocr_text, status: p.review_status },
        { text: req.body.text ? text : undefined, status },
      );
      if (jobs)
        await jobs.add(
          'reindex',
          'after-review',
          { scopes: ['pages'], book: p.slug },
          { jobId: `reindex-pages-${p.slug}` },
        );
      return { status, pdfStatus: f?.s ?? 'unknown' };
    },
  );

  r.post(
    '/admin/sources',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminCreateSource',
        summary:
          'Add a source to the licence register (e.g. a library or family that gave written permission). A blank licence means none is stated: such a source cannot be cleared for publishing (admin).',
        security,
        body: z.object({
          key: z
            .string()
            .trim()
            .regex(/^[a-z0-9][a-z0-9-]{1,60}$/),
          name: z.string().trim().min(1).max(300),
          url: z.string().url().max(1000).optional(),
          license: z.string().trim().max(300).optional(),
          attributionText: z.string().trim().max(2000).optional(),
          permissionStatus: z.enum(['cleared', 'pending', 'denied']).default('pending'),
          commercialOk: z.boolean().default(false),
          notes: z.string().trim().max(4000).optional(),
        }),
        response: { 201: z.object({ id: z.number() }), ...errors },
      },
    },
    async (req, reply) => {
      const user = requireRole(req, 'admin');
      const b = req.body;
      if (b.permissionStatus === 'cleared' && !b.license)
        throw badRequest(
          'A source without a licence cannot be cleared; record the licence or written permission',
        );
      const exists = await one(db, sql`select 1 from sources where key = ${b.key}`);
      if (exists) throw new ApiError(409, 'conflict', 'A source with this key exists');
      const [row] =
        (await db.execute(sql`insert into sources (key, name, url, license, attribution_text,
          permission_status, commercial_ok, notes) values (${b.key}, ${b.name}, ${b.url ?? null},
          ${b.license ?? null}, ${b.attributionText ?? null}, ${b.permissionStatus}, ${b.commercialOk},
          ${b.notes ?? null}) returning id`)) as unknown as { id: number }[];
      await audit(db, user.id, 'source.created', 'source', row!.id, null, b);
      return reply.code(201).send({ id: Number(row!.id) });
    },
  );
};
