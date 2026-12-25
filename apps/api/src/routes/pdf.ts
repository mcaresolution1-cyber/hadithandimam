import type { FastifyPluginAsync, FastifyReply } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { sql, type Db } from '@hl/db';
import {
  buildTranslationRequest,
  costUsd,
  devTranslation,
  glossaryVersion,
  parseTranslation,
  type AiProvider,
  type GlossaryTerm,
} from '@hl/ai';
import { MARK_END, MARK_START } from '@hl/search';
import { normalizeQuery } from '@hl/shared';
import type { Storage } from '@hl/storage';
import { requireUser } from '../auth/plugin.js';
import { one, rows } from '../lib/db.js';
import { ApiError, notFound } from '../lib/errors.js';
import { publicCache } from '../lib/cache.js';
import { visibleBook } from '../lib/visibility.js';
import { ErrorBody } from '../schemas/common.js';

const security: { [k: string]: string[] }[] = [{ bearerAuth: [] }, { cookieAuth: [] }];
const errors = {
  400: ErrorBody,
  401: ErrorBody,
  403: ErrorBody,
  404: ErrorBody,
  429: ErrorBody,
  503: ErrorBody,
};

/** How far the page text can be trusted (spec §1.6 trust labels). */
export const TextBadge = z.enum(['text-layer', 'ocr-reviewed', 'ocr-unreviewed']);
const badge = (engine: string | null, status: string): z.infer<typeof TextBadge> =>
  engine === 'text-layer'
    ? 'text-layer'
    : status === 'approved'
      ? 'ocr-reviewed'
      : 'ocr-unreviewed';

const PdfInfo = z
  .object({
    id: z.number(),
    book: z.object({
      slug: z.string(),
      title: z.object({
        ar: z.string().nullable(),
        en: z.string().nullable(),
        ur: z.string().nullable(),
      }),
    }),
    volume: z.number().nullable(),
    pages: z.number(),
    language: z.string().nullable(),
    edition: z.string().nullable(),
    publisher: z.string().nullable(),
    translator: z.string().nullable(),
    license: z.string().nullable(),
    attribution: z.string().nullable(),
    source: z.object({ name: z.string(), url: z.string().nullable() }),
    hasTextLayer: z.boolean().nullable(),
    ocr: z.object({
      textLayerPages: z.number(),
      reviewedPages: z.number(),
      unreviewedPages: z.number(),
      engine: z.string().nullable(),
    }),
    fileUrl: z.string(),
  })
  .meta({ id: 'PdfInfo' });

export const PageTranslation = z
  .object({
    id: z.number(),
    lang: z.string(),
    text: z.string(),
    origin: z.enum(['published', 'machine', 'community']),
    translator: z.string(),
    model: z.string().nullable(),
    reviewStatus: z.enum(['pending', 'approved', 'rejected']),
  })
  .meta({ id: 'PageTranslation' });

const PdfPage = z
  .object({
    pdfId: z.number(),
    /** Id of the page itself (bookmarks and reading progress use entity type "pdf_page"). */
    pageId: z.number(),
    page: z.number(),
    pages: z.number(),
    imageUrl: z.string(),
    thumbUrl: z.string(),
    text: z.string(),
    badge: TextBadge,
    engine: z.string().nullable(),
    confidence: z.number().nullable(),
    /** OCR lines below 0.6 confidence, for highlighting doubtful text. */
    doubtfulLines: z.array(z.string()),
    translations: z.array(PageTranslation),
    citation: z.object({
      book: z.string(),
      volume: z.number().nullable(),
      page: z.number(),
      url: z.string(),
    }),
  })
  .meta({ id: 'PdfPage' });

interface PdfRow {
  id: number;
  book_id: number;
  r2_key: string;
  pages: number | null;
  language: string | null;
  edition: string | null;
  publisher: string | null;
  translator: string | null;
  license: string | null;
  has_text_layer: boolean | null;
  slug: string;
  title_ar: string | null;
  title_en: string | null;
  title_ur: string | null;
  b_license: string | null;
  s_license: string | null;
  source_name: string;
  source_url: string | null;
  attribution_text: string | null;
  volume: number | null;
}

export interface PdfRouteOptions {
  db: Db;
  storage: Storage;
  ai: AiProvider | null;
  env: Record<string, string | undefined>;
  aiDailyBudget: number;
  webUrl: string;
}

/** USD spent today on reader-triggered AI calls (page translation, speech, Ask). */
export async function aiSpentToday(db: Db) {
  const r = await one<{ usd: number }>(
    db,
    sql`select coalesce(sum(cost_usd), 0)::float as usd from ai_jobs
        where kind in ('page-translate', 'ask', 'tts') and created_at >= date_trunc('day', now())`,
  );
  return r?.usd ?? 0;
}

export const pdfRoutes: FastifyPluginAsync<PdfRouteOptions> = async (app, opts) => {
  const { db, storage, ai, env } = opts;
  const r = app.withTypeProvider<ZodTypeProvider>();
  const Id = z.object({ id: z.coerce.number().int().positive() });
  const IdPage = Id.extend({ n: z.coerce.number().int().positive() });

  const visiblePdf = async (id: number) => {
    const row = await one<PdfRow>(
      db,
      sql`select f.id, f.book_id, f.r2_key, f.pages, f.language, f.edition, f.publisher, f.translator,
                 f.license, f.has_text_layer, b.slug, b.title_ar, b.title_en, b.title_ur,
                 b.license as b_license, s.license as s_license, s.name as source_name, s.url as source_url,
                 s.attribution_text, v.number as volume
          from pdf_files f join books b on b.id = f.book_id join sources s on s.id = b.source_id
          left join volumes v on v.id = f.volume_id
          where f.id = ${id} and ${visibleBook(env)} and f.ingest_status in ('indexed', 'review')`,
    );
    if (!row) throw notFound('PDF');
    return row;
  };
  const page = async (pdfId: number, n: number) => {
    const p = await one<{
      id: number;
      page_no: number;
      image_r2_key: string | null;
      thumb_r2_key: string | null;
      ocr_text: string | null;
      ocr_engine: string | null;
      ocr_confidence: number | null;
      ocr_lines: { text: string; confidence: number }[] | null;
      review_status: string;
    }>(db, sql`select * from pdf_pages where pdf_id = ${pdfId} and page_no = ${n}`);
    if (!p) throw notFound('Page');
    return p;
  };
  const bookTitle = (f: PdfRow) => f.title_en ?? f.title_ar ?? f.slug;
  const sendImage = async (reply: FastifyReply, key: string | null) => {
    const buf = key ? await storage.get(key) : null;
    if (!buf) throw notFound('Image');
    // Keys change when the file changes (they carry its checksum), so the bytes behind a URL are stable.
    reply.header('cache-control', 'public, max-age=86400, s-maxage=604800');
    return reply.type('image/jpeg').send(buf as never);
  };

  r.get(
    '/pdfs',
    {
      schema: {
        tags: ['pdf'],
        operationId: 'listPdfs',
        summary: 'Readable PDFs (scanned or born-digital books), grouped by book in library order',
        querystring: z.object({
          lang: z
            .string()
            .regex(/^[a-z]{2}$/)
            .optional()
            .describe('Only PDFs in this language'),
        }),
        response: {
          200: z
            .object({
              items: z.array(
                z.object({
                  id: z.number(),
                  book: z.object({
                    slug: z.string(),
                    title: z.object({
                      ar: z.string().nullable(),
                      en: z.string().nullable(),
                      ur: z.string().nullable(),
                    }),
                  }),
                  volume: z.number().nullable(),
                  pages: z.number(),
                  language: z.string().nullable(),
                  edition: z.string().nullable(),
                  license: z.string().nullable(),
                  hasTextLayer: z.boolean().nullable(),
                  status: z
                    .enum(['indexed', 'review'])
                    .describe('review: some OCR pages are not yet checked by a person'),
                }),
              ),
            })
            .meta({ id: 'PdfList' }),
          400: ErrorBody,
        },
      },
    },
    async (req, reply) => {
      const items = await rows<Record<string, unknown>>(
        db,
        sql`select f.id, f.pages, f.language, f.edition, f.has_text_layer, f.ingest_status,
                   coalesce(f.license, b.license, s.license) as license,
                   b.slug, b.title_ar, b.title_en, b.title_ur, v.number as volume
            from pdf_files f join books b on b.id = f.book_id join sources s on s.id = b.source_id
            left join volumes v on v.id = f.volume_id
            where ${visibleBook(env)} and f.ingest_status in ('indexed', 'review')
              ${req.query.lang ? sql`and f.language = ${req.query.lang}` : sql``}
            order by b.title_en nulls last, b.slug, v.number nulls first, f.id`,
      );
      publicCache(reply);
      return {
        items: items.map((f) => ({
          id: Number(f.id),
          book: {
            slug: f.slug as string,
            title: {
              ar: (f.title_ar as string) ?? null,
              en: (f.title_en as string) ?? null,
              ur: (f.title_ur as string) ?? null,
            },
          },
          volume: f.volume != null ? Number(f.volume) : null,
          pages: Number(f.pages ?? 0),
          language: (f.language as string) ?? null,
          edition: (f.edition as string) ?? null,
          license: (f.license as string) ?? null,
          hasTextLayer: (f.has_text_layer as boolean) ?? null,
          status: f.ingest_status as 'indexed' | 'review',
        })),
      };
    },
  );

  r.get(
    '/pdfs/:id',
    {
      schema: {
        tags: ['pdf'],
        operationId: 'getPdf',
        summary: 'A PDF: book, edition, licence and how its text was obtained',
        params: Id,
        response: { 200: PdfInfo, 404: ErrorBody },
      },
    },
    async (req, reply) => {
      const f = await visiblePdf(req.params.id);
      const [c] = await rows<{ t: number; rv: number; un: number; engine: string | null }>(
        db,
        sql`select count(*) filter (where ocr_engine = 'text-layer')::int as t,
                   count(*) filter (where ocr_engine <> 'text-layer' and review_status = 'approved')::int as rv,
                   count(*) filter (where ocr_engine <> 'text-layer' and review_status <> 'approved')::int as un,
                   max(ocr_engine) filter (where ocr_engine <> 'text-layer') as engine
            from pdf_pages where pdf_id = ${f.id}`,
      );
      publicCache(reply);
      return {
        id: Number(f.id),
        book: { slug: f.slug, title: { ar: f.title_ar, en: f.title_en, ur: f.title_ur } },
        volume: f.volume,
        pages: f.pages ?? 0,
        language: f.language,
        edition: f.edition,
        publisher: f.publisher,
        translator: f.translator,
        license: f.license ?? f.b_license ?? f.s_license,
        attribution: f.attribution_text,
        source: { name: f.source_name, url: f.source_url },
        hasTextLayer: f.has_text_layer,
        ocr: {
          textLayerPages: c?.t ?? 0,
          reviewedPages: c?.rv ?? 0,
          unreviewedPages: c?.un ?? 0,
          engine: c?.engine?.split(':')[0] ?? null,
        },
        fileUrl: `/v1/pdfs/${f.id}/file`,
      };
    },
  );

  r.get(
    '/pdfs/:id/pages/:n',
    {
      schema: {
        tags: ['pdf'],
        operationId: 'getPdfPage',
        summary:
          'One page: image URLs, its text with a trust badge (text layer, OCR reviewed or unreviewed) and cached translations. Machine translations carry their review status; rejected ones are never shown.',
        params: IdPage,
        response: { 200: PdfPage, 404: ErrorBody },
      },
    },
    async (req, reply) => {
      const f = await visiblePdf(req.params.id);
      const p = await page(f.id, req.params.n);
      if (p.review_status === 'rejected') throw notFound('Page text');
      const translations = await rows<z.infer<typeof PageTranslation>>(
        db,
        sql`select id::int, lang, text, origin::text as origin, translator, model,
                   review_status::text as "reviewStatus"
            from translations where entity_type = 'pdf_page' and entity_id = ${p.id}
              and review_status <> 'rejected' order by lang, (origin = 'machine'), id`,
      );
      const base = `/v1/pdfs/${f.id}/pages/${p.page_no}`;
      publicCache(reply, { maxAge: 120 });
      return {
        pdfId: Number(f.id),
        pageId: Number(p.id),
        page: p.page_no,
        pages: f.pages ?? 0,
        imageUrl: `${base}/image`,
        thumbUrl: `${base}/thumb`,
        text: p.ocr_text ?? '',
        badge: badge(p.ocr_engine, p.review_status),
        engine: p.ocr_engine,
        confidence: p.ocr_confidence,
        doubtfulLines:
          p.review_status === 'approved'
            ? []
            : (p.ocr_lines ?? []).filter((l) => l.confidence < 0.6).map((l) => l.text),
        translations,
        citation: {
          book: bookTitle(f),
          volume: f.volume,
          page: p.page_no,
          url: `${opts.webUrl}/pdf/${f.id}?page=${p.page_no}`,
        },
      };
    },
  );

  for (const kind of ['image', 'thumb'] as const)
    r.get(
      `/pdfs/:id/pages/:n/${kind}`,
      {
        schema: {
          tags: ['pdf'],
          operationId: kind === 'image' ? 'getPdfPageImage' : 'getPdfPageThumb',
          summary: kind === 'image' ? 'Page image (JPEG, 150 dpi)' : 'Page thumbnail (JPEG)',
          params: IdPage,
          response: { 404: ErrorBody },
        },
      },
      async (req, reply) => {
        const f = await visiblePdf(req.params.id);
        const p = await page(f.id, req.params.n);
        return sendImage(reply, kind === 'image' ? p.image_r2_key : p.thumb_r2_key);
      },
    );

  r.get(
    '/pdfs/:id/file',
    {
      schema: {
        tags: ['pdf'],
        operationId: 'getPdfFile',
        summary: 'The original PDF file',
        params: Id,
        response: { 404: ErrorBody },
      },
    },
    async (req, reply) => {
      const f = await visiblePdf(req.params.id);
      const buf = await storage.get(f.r2_key);
      if (!buf) throw notFound('File');
      reply.header('cache-control', 'public, max-age=86400');
      reply.header('content-disposition', `inline; filename="${f.slug}-${f.id}.pdf"`);
      return reply.type('application/pdf').send(buf as never);
    },
  );

  r.get(
    '/pdfs/:id/search',
    {
      schema: {
        tags: ['pdf'],
        operationId: 'searchPdf',
        summary:
          'Search inside one PDF. Arabic and Urdu are normalised (diacritics, letter forms) on both sides. Matches are marked with U+E000 … U+E001.',
        params: Id,
        querystring: z.object({
          q: z.string().trim().min(2).max(200),
          limit: z.coerce.number().int().min(1).max(100).default(50),
        }),
        response: {
          200: z
            .object({
              total: z.number(),
              hits: z.array(z.object({ page: z.number(), count: z.number(), snippet: z.string() })),
            })
            .meta({ id: 'PdfSearchResult' }),
          ...errors,
        },
      },
    },
    async (req, reply) => {
      const f = await visiblePdf(req.params.id);
      const q = normalizeQuery(req.query.q);
      const like = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
      const found = await rows<{ page_no: number; t: string }>(
        db,
        sql`select page_no, ocr_text_norm as t from pdf_pages
            where pdf_id = ${f.id} and review_status <> 'rejected' and lower(ocr_text_norm) like ${like}
            order by page_no`,
      );
      publicCache(reply, { maxAge: 300 });
      return {
        total: found.length,
        hits: found.slice(0, req.query.limit).map((p) => {
          const lower = p.t.toLocaleLowerCase('en');
          const at = lower.indexOf(q);
          const from = Math.max(0, at - 60);
          const to = Math.min(p.t.length, at + q.length + 60);
          return {
            page: p.page_no,
            count: lower.split(q).length - 1,
            snippet:
              (from > 0 ? '…' : '') +
              p.t.slice(from, at) +
              MARK_START +
              p.t.slice(at, at + q.length) +
              MARK_END +
              p.t.slice(at + q.length, to) +
              (to < p.t.length ? '…' : ''),
          };
        }),
      };
    },
  );

  r.post(
    '/pdfs/:id/pages/:n/translate',
    {
      schema: {
        tags: ['pdf'],
        operationId: 'translatePdfPage',
        summary:
          'Machine-translate one page to Urdu or English (signed-in readers). Cached per page and language: later readers get the stored text. Shown as "Machine translated · pending review" until a reviewer approves it. 503 when AI is off or today’s AI budget is spent.',
        security,
        params: IdPage,
        body: z.object({ lang: z.enum(['ur', 'en']) }),
        response: {
          200: z.object({ cached: z.boolean(), translation: PageTranslation }),
          201: z.object({ cached: z.boolean(), translation: PageTranslation }),
          ...errors,
        },
      },
      config: { rateLimit: { max: 30, timeWindow: '1 hour' } },
    },
    async (req, reply) => {
      const user = requireUser(req);
      const f = await visiblePdf(req.params.id);
      const p = await page(f.id, req.params.n);
      const lang = req.body.lang;
      if (p.review_status === 'rejected' || !(p.ocr_text ?? '').trim())
        throw new ApiError(400, 'bad_request', 'This page has no text to translate');
      const select = sql`select id::int, lang, text, origin::text as origin, translator, model,
          review_status::text as "reviewStatus" from translations
          where entity_type = 'pdf_page' and entity_id = ${p.id} and lang = ${lang}`;
      const cached = await one<z.infer<typeof PageTranslation>>(
        db,
        sql`${select} and review_status <> 'rejected' order by (origin = 'machine'), id limit 1`,
      );
      if (cached) return reply.code(200).send({ cached: true, translation: cached });
      if (f.language === lang)
        throw new ApiError(400, 'bad_request', 'The page is already in that language');
      if (!ai) throw new ApiError(503, 'unavailable', 'Translation is not available (no AI key)');
      if ((await aiSpentToday(db)) >= opts.aiDailyBudget)
        throw new ApiError(503, 'unavailable', 'Today’s AI budget is used up; try again tomorrow');

      const terms = await rows<GlossaryTerm>(
        db,
        sql`select term_ar as "termAr", preferred_ur as "preferredUr", preferred_en as "preferredEn", notes from glossary_terms`,
      );
      const version = glossaryVersion(terms);
      let text: string;
      let usage = { inputTokens: 0, outputTokens: 0 };
      if (ai.kind === 'dev') text = devTranslation(lang);
      else {
        const res = await ai.generate(
          buildTranslationRequest({
            key: String(p.id),
            arabic: p.ocr_text!,
            lang,
            glossary: terms,
          }),
        );
        usage = res.usage;
        try {
          text = parseTranslation(res.text, lang);
        } catch (e) {
          throw new ApiError(503, 'unavailable', `The translation failed: ${(e as Error).message}`);
        }
      }
      const cost = ai.kind === 'dev' ? 0 : costUsd(ai.model, usage);
      await db.execute(sql`insert into ai_jobs (kind, model, params, status, item_count, input_tokens,
          output_tokens, cost_usd, created_by, finished_at)
        values ('page-translate', ${ai.model}, ${JSON.stringify({ pdfId: f.id, page: p.page_no, lang })}::jsonb,
          'succeeded', 1, ${usage.inputTokens}, ${usage.outputTokens}, ${cost}, ${user.id}, now())`);
      await db.execute(sql`insert into translations (entity_type, entity_id, lang, text, translator, origin,
          model, glossary_version, review_status)
        values ('pdf_page', ${p.id}, ${lang}, ${text}, ${`Machine translation (${ai.model})`}, 'machine',
          ${ai.model}, ${version}, 'pending')
        on conflict (entity_type, entity_id, lang, translator, origin) do update
          set text = excluded.text, glossary_version = excluded.glossary_version, review_status = 'pending',
              reviewed_by = null, reviewed_at = null
          where translations.review_status = 'rejected'`);
      const saved = await one<z.infer<typeof PageTranslation>>(
        db,
        sql`${select} and origin = 'machine' and model = ${ai.model}`,
      );
      return reply.code(201).send({ cached: false, translation: saved! });
    },
  );
};
