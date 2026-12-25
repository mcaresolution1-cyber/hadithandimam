import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { sql, type Db, type SQL } from '@hl/db';
import { ROLES } from '../auth/service.js';
import { decideSyncDiff, StaleDiffError } from '@hl/data';
import { requireRole } from '../auth/plugin.js';
import { one, rows } from '../lib/db.js';
import { ApiError, badRequest, notFound } from '../lib/errors.js';
import type { JobQueue } from '../lib/jobs.js';
import { ErrorBody } from '../schemas/common.js';
import { notify } from '../notify/notify.js';
import type { PushSender } from '../notify/push.js';
import { Submission, toSubmission, type SubmissionRow } from './contrib.js';
import { createPdfBook } from './pdf-admin.js';
import { registerPdf } from '@hl/data';
import type { Storage } from '@hl/storage';
import { createHash } from 'node:crypto';
import { readUpload } from '../lib/upload.js';
import { COVER_MAX_BYTES, COVER_PREFIX, coverPath, sniffImage } from './covers.js';

const security: { [k: string]: string[] }[] = [{ bearerAuth: [] }, { cookieAuth: [] }];
const errors = {
  400: ErrorBody,
  401: ErrorBody,
  403: ErrorBody,
  404: ErrorBody,
  409: ErrorBody,
  503: ErrorBody,
};
const Ok = z.object({ ok: z.literal(true) });
const iso = (v: string | Date | null) => (v ? new Date(v).toISOString() : null);
const Paging = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  /** Keyset cursor: the last id of the previous page. */
  before: z.coerce.number().int().positive().optional(),
});

export async function audit(
  db: Db | Parameters<Parameters<Db['transaction']>[0]>[0],
  actorId: string,
  action: string,
  entityType: string,
  entityId: string | number,
  before: unknown,
  after: unknown,
) {
  await db.execute(sql`insert into audit_log (actor_id, action, entity_type, entity_id, before, after)
    values (${actorId}, ${action}, ${entityType}, ${String(entityId)},
      ${before === null ? null : JSON.stringify(before)}::jsonb, ${after === null ? null : JSON.stringify(after)}::jsonb)`);
}

const AdminTranslation = z
  .object({
    id: z.number().int(),
    entityType: z.string(),
    entityId: z.number().int(),
    lang: z.string(),
    text: z.string(),
    translator: z.string(),
    origin: z.enum(['published', 'machine', 'community']),
    model: z.string().nullable(),
    glossaryVersion: z.string().nullable(),
    reviewStatus: z.enum(['pending', 'approved', 'rejected']),
    reviewer: z.string().nullable(),
    reviewedAt: z.string().nullable(),
    createdAt: z.string(),
    arabic: z.string().nullable().describe('The canonical Arabic text, for side-by-side review'),
    context: z
      .object({ book: z.string(), bookTitle: z.string().nullable(), ref: z.string() })
      .nullable(),
    devFallback: z.boolean().describe('Placeholder from the dev AI fallback, not a translation'),
  })
  .meta({ id: 'AdminTranslation' });

/** Where the search index needs refreshing after a change to this entity. */
async function reindexTarget(db: Db, entityType: string, entityId: number) {
  if (entityType === 'hadith') {
    const r = await one<{ slug: string }>(
      db,
      sql`select b.slug from hadith h join chapters c on c.id = h.chapter_id join sections se on se.id = c.section_id
        join volumes v on v.id = se.volume_id join books b on b.id = v.book_id where h.id = ${entityId}`,
    );
    return r ? { book: r.slug } : null;
  }
  if (entityType === 'ayah') return { scopes: ['quran'] };
  if (entityType === 'dua') return { scopes: ['duas'] };
  return null;
}

export const adminRoutes: FastifyPluginAsync<{
  db: Db;
  jobs: JobQueue | null;
  push: PushSender | null;
  storage?: Storage | null;
}> = async (app, { db, jobs, push, storage }) => {
  const r = app.withTypeProvider<ZodTypeProvider>();
  // Everything here is per-user and changes often.
  app.addHook('onSend', async (_req, reply) => {
    reply.header('cache-control', 'private, no-store');
  });
  const enqueue = async (
    queue: string,
    name: string,
    data: Record<string, unknown>,
    jobId?: string,
  ) => {
    if (!jobs) return null;
    return jobs.add(queue, name, data, jobId ? { jobId } : undefined);
  };
  const reindex = async (entityType: string, entityId: number) => {
    const target = await reindexTarget(db, entityType, entityId);
    // A waiting job per target absorbs repeated approvals.
    if (target)
      await enqueue(
        'reindex',
        'after-review',
        target,
        `reindex-${JSON.stringify(target).replace(/\W+/g, '-')}`,
      );
  };
  const needJobs = () => {
    if (!jobs)
      throw new ApiError(503, 'unavailable', 'Background jobs are not configured (REDIS_URL)');
  };

  // ---- Dashboard ----
  r.get(
    '/admin/stats',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminStats',
        summary: 'Content and queue counts for the admin dashboard (reviewer)',
        security,
        response: {
          200: z.object({
            books: z.record(z.string(), z.number()),
            hadith: z.number(),
            pdfs: z.number(),
            translations: z.array(
              z.object({ lang: z.string(), origin: z.string(), status: z.string(), n: z.number() }),
            ),
            users: z.record(z.string(), z.number()),
            submissionsPending: z.number(),
            syncDiffsPending: z.number(),
            requestsOpen: z.number(),
            aiQueries: z.object({ total: z.number(), last7Days: z.number() }),
            aiJobs: z.object({ running: z.number(), costUsd30Days: z.number() }),
          }),
          ...errors,
        },
      },
    },
    async (req) => {
      requireRole(req, 'reviewer');
      const count = async (q: SQL) => Number((await one<{ n: number }>(db, q))!.n);
      const group = async (q: SQL) =>
        Object.fromEntries(
          (await rows<{ k: string; n: number }>(db, q)).map((x) => [x.k, Number(x.n)]),
        );
      const [books, users, translations] = await Promise.all([
        group(sql`select status::text as k, count(*)::int as n from books group by 1`),
        group(
          sql`select role::text as k, count(*)::int as n from users where disabled_at is null group by 1`,
        ),
        rows<{ lang: string; origin: string; status: string; n: number }>(
          db,
          sql`select lang, origin::text as origin, review_status::text as status, count(*)::int as n
            from translations group by 1, 2, 3 order by 1, 2, 3`,
        ),
      ]);
      return {
        books,
        users,
        translations: translations.map((t) => ({ ...t, n: Number(t.n) })),
        hadith: await count(sql`select count(*)::int as n from hadith`),
        pdfs: await count(sql`select count(*)::int as n from pdf_files`),
        submissionsPending: await count(
          sql`select count(*)::int as n from submissions where status = 'pending'`,
        ),
        syncDiffsPending: await count(
          sql`select count(*)::int as n from sync_diffs where status = 'pending'`,
        ),
        requestsOpen: await count(
          sql`select count(*)::int as n from book_requests where status = 'open'`,
        ),
        aiQueries: {
          total: await count(sql`select count(*)::int as n from ai_queries`),
          last7Days: await count(
            sql`select count(*)::int as n from ai_queries where created_at > now() - interval '7 days'`,
          ),
        },
        aiJobs: {
          running: await count(
            sql`select count(*)::int as n from ai_jobs where status in ('queued', 'running')`,
          ),
          costUsd30Days: Number(
            (await one<{ c: number }>(
              db,
              sql`select coalesce(sum(cost_usd), 0)::float8 as c from ai_jobs where created_at > now() - interval '30 days'`,
            ))!.c,
          ),
        },
      };
    },
  );

  // ---- Translation review queue (spec §7.5) ----
  r.get(
    '/admin/translations',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminListTranslations',
        summary: 'Translation review queue: drafts with the Arabic beside them (reviewer)',
        security,
        querystring: Paging.extend({
          status: z.enum(['pending', 'approved', 'rejected']).default('pending'),
          origin: z.enum(['machine', 'community', 'published']).optional(),
          lang: z.string().max(5).optional(),
          book: z.string().max(100).optional(),
        }),
        response: {
          200: z.object({
            items: z.array(AdminTranslation),
            total: z.number(),
            next: z.number().nullable(),
          }),
          ...errors,
        },
      },
    },
    async (req) => {
      requireRole(req, 'reviewer');
      const q = req.query;
      const where = sql`t.review_status = ${q.status}
        ${q.origin ? sql`and t.origin = ${q.origin}` : sql``}
        ${q.lang ? sql`and t.lang = ${q.lang}` : sql``}
        ${q.book ? sql`and t.entity_type = 'hadith' and b.slug = ${q.book}` : sql``}`;
      const from = sql`from translations t
        left join hadith h on t.entity_type = 'hadith' and h.id = t.entity_id
        left join chapters c on c.id = h.chapter_id left join sections se on se.id = c.section_id
        left join volumes v on v.id = se.volume_id left join books b on b.id = v.book_id
        left join ayahs a on t.entity_type = 'ayah' and a.id = t.entity_id
        left join users u on u.id = t.reviewed_by`;
      const list = await rows<{
        id: number;
        entity_type: string;
        entity_id: number;
        lang: string;
        text: string;
        translator: string;
        origin: 'published' | 'machine' | 'community';
        model: string | null;
        glossary_version: string | null;
        review_status: 'pending' | 'approved' | 'rejected';
        reviewer: string | null;
        reviewed_at: string | null;
        created_at: string;
        arabic: string | null;
        slug: string | null;
        title_en: string | null;
        ref: string | null;
      }>(
        db,
        sql`select t.id, t.entity_type, t.entity_id, t.lang, t.text, t.translator, t.origin, t.model,
            t.glossary_version, t.review_status, u.name as reviewer, t.reviewed_at, t.created_at,
            coalesce(h.text_ar_full, a.text_uthmani) as arabic, b.slug, b.title_en,
            case when h.id is not null then concat(v.number, ':', se.number, ':', c.number, ':', h.number)
                 when a.id is not null then a.verse_key end as ref
          ${from} where ${where} ${q.before ? sql`and t.id < ${q.before}` : sql``}
          order by t.id desc limit ${q.limit}`,
      );
      const total = Number(
        (await one<{ n: number }>(db, sql`select count(*)::int as n ${from} where ${where}`))!.n,
      );
      return {
        total,
        next: list.length === q.limit ? Number(list[list.length - 1]!.id) : null,
        items: list.map((t) => ({
          id: Number(t.id),
          entityType: t.entity_type,
          entityId: Number(t.entity_id),
          lang: t.lang,
          text: t.text,
          translator: t.translator,
          origin: t.origin,
          model: t.model,
          glossaryVersion: t.glossary_version,
          reviewStatus: t.review_status,
          reviewer: t.reviewer,
          reviewedAt: iso(t.reviewed_at),
          createdAt: iso(t.created_at)!,
          arabic: t.arabic,
          context: t.ref ? { book: t.slug ?? 'quran', bookTitle: t.title_en, ref: t.ref } : null,
          devFallback: t.model === 'dev-fallback',
        })),
      };
    },
  );

  r.post(
    '/admin/translations/:id/review',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminReviewTranslation',
        summary:
          'Approve (optionally with edits) or reject a machine or community translation (reviewer)',
        security,
        params: z.object({ id: z.coerce.number().int().positive() }),
        body: z.object({
          action: z.enum(['approve', 'reject']),
          text: z.string().trim().min(1).max(20000).optional(),
        }),
        response: {
          200: z.object({ id: z.number(), reviewStatus: z.string(), text: z.string() }),
          ...errors,
        },
      },
    },
    async (req) => {
      const user = requireRole(req, 'reviewer');
      const result = await db.transaction(async (tx) => {
        const [t] =
          (await tx.execute(sql`select id, entity_type, entity_id, text, origin, model, review_status
          from translations where id = ${req.params.id} for update`)) as unknown as {
            id: number;
            entity_type: string;
            entity_id: number;
            text: string;
            origin: string;
            model: string | null;
            review_status: string;
          }[];
        if (!t) throw notFound('Translation');
        // Published translations belong to their translators: never edited or rejected here.
        if (t.origin === 'published')
          throw new ApiError(409, 'conflict', 'Published translations are not reviewed here');
        if (req.body.action === 'approve' && t.model === 'dev-fallback' && !req.body.text)
          throw badRequest(
            'This is a dev-fallback placeholder: write the translation before approving',
          );
        const status = req.body.action === 'approve' ? 'approved' : 'rejected';
        const text = req.body.action === 'approve' && req.body.text ? req.body.text : t.text;
        await tx.execute(sql`update translations set review_status = ${status}, text = ${text},
          reviewed_by = ${user.id}, reviewed_at = now() where id = ${t.id}`);
        await audit(
          tx,
          user.id,
          `translation.${status}`,
          'translation',
          t.id,
          { text: t.text, status: t.review_status },
          { text, status, edited: text !== t.text },
        );
        return {
          id: Number(t.id),
          reviewStatus: status,
          text,
          entity: [t.entity_type, Number(t.entity_id)] as const,
        };
      });
      await reindex(result.entity[0], result.entity[1]);
      // Ask reads approved translations: refresh chunks and embed what changed. One waiting job
      // absorbs a run of approvals.
      if (result.entity[0] === 'hadith')
        await enqueue('embed', 'refresh', { chunks: true }, 'embed-refresh');
      return { id: result.id, reviewStatus: result.reviewStatus, text: result.text };
    },
  );

  // ---- Contributor submissions (spec §6, §7.6) ----
  r.get(
    '/admin/submissions',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminListSubmissions',
        summary: 'Contributor submissions waiting for review (reviewer)',
        security,
        querystring: z.object({
          status: z.enum(['pending', 'approved', 'rejected']).default('pending'),
          kind: z.enum(['correction', 'translation', 'book', 'pdf']).optional(),
        }),
        response: {
          200: z.object({
            items: z.array(
              Submission.extend({
                user: z.object({ id: z.string(), name: z.string().nullable() }),
                current: z.string().nullable().describe('The text the suggestion would change'),
                arabic: z.string().nullable(),
              }),
            ),
          }),
          ...errors,
        },
      },
    },
    async (req) => {
      requireRole(req, 'reviewer');
      const list = await rows<
        SubmissionRow & {
          user_id: string;
          user_name: string | null;
          current: string | null;
          arabic: string | null;
        }
      >(
        db,
        sql`select s.id, s.kind, s.entity_type, s.entity_id, s.payload, s.status, s.reviewer_note, s.created_at,
            s.decided_at, s.user_id, u.name as user_name,
            coalesce(
              (select t.text from translations t where t.id = (s.payload->>'translationId')::bigint),
              case when s.payload->>'field' = 'arabic' and s.entity_type = 'hadith'
                then (select h.text_ar_full from hadith h where h.id = s.entity_id) end) as current,
            coalesce(
              case when s.entity_type = 'hadith' then (select h.text_ar_full from hadith h where h.id = s.entity_id) end,
              case when s.entity_type = 'ayah' then (select a.text_uthmani from ayahs a where a.id = s.entity_id) end,
              (select h.text_ar_full from translations t join hadith h on t.entity_type = 'hadith' and h.id = t.entity_id
                where t.id = (s.payload->>'translationId')::bigint)) as arabic
          from submissions s join users u on u.id = s.user_id
          where s.status = ${req.query.status} ${req.query.kind ? sql`and s.kind = ${req.query.kind}` : sql``}
          order by s.created_at ${req.query.status === 'pending' ? sql`asc` : sql`desc`} limit 200`,
      );
      return {
        items: list.map((s) => ({
          ...toSubmission(s),
          user: { id: s.user_id, name: s.user_name },
          current: s.current,
          arabic: s.arabic,
        })),
      };
    },
  );

  r.post(
    '/admin/submissions/:id/decision',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminDecideSubmission',
        summary:
          'Approve or decline a submission. Approved translations go live as community translations credited to the contributor; approved fixes to machine or community translations are applied. Other corrections are marked accepted for an editor to apply (reviewer).',
        security,
        params: z.object({ id: z.string().uuid() }),
        body: z.object({
          action: z.enum(['approve', 'reject']),
          note: z.string().trim().max(2000).optional(),
          /** Reviewer's final wording, replacing the suggestion when applied. */
          text: z.string().trim().min(1).max(20000).optional(),
          /** PDF submissions: the licence-register source to file the new draft book under (admin). */
          sourceId: z.number().int().positive().optional(),
        }),
        response: { 200: z.object({ status: z.string(), applied: z.boolean() }), ...errors },
      },
    },
    async (req) => {
      const user = requireRole(req, 'reviewer');
      let pdfId: number | null = null;
      const out = await db.transaction(async (tx) => {
        const [s] = (await tx.execute(sql`select s.*, u.name as user_name from submissions s
          join users u on u.id = s.user_id where s.id = ${req.params.id} for update of s`)) as unknown as (SubmissionRow & {
          user_id: string;
          user_name: string | null;
        })[];
        if (!s) throw notFound('Submission');
        if (s.status !== 'pending') throw new ApiError(409, 'conflict', `Already ${s.status}`);
        const status = req.body.action === 'approve' ? 'approved' : 'rejected';
        const p = s.payload as Record<string, unknown>;
        let applied = false;
        let touched: [string, number] | null = null;
        if (status === 'approved' && s.kind === 'pdf') {
          // A PDF becomes a draft book under a source an admin chose; publishing is a separate step.
          if (user.role !== 'admin')
            throw new ApiError(403, 'forbidden', 'Only admins approve PDFs');
          if (!req.body.sourceId)
            throw badRequest('Choose the source (licence register) for this PDF');
          if (!storage) throw new ApiError(503, 'unavailable', 'File storage is not configured');
          const file = await storage.get(String(p.r2Key));
          if (!file)
            throw new ApiError(409, 'conflict', 'The uploaded file is missing from storage');
          const t = tx as unknown as Db;
          const book = await createPdfBook(t, {
            titleAr: String(p.title),
            titleEn: null,
            sourceId: req.body.sourceId,
            license: (p.license as string) ?? null,
          });
          const reg = await registerPdf(t, storage, {
            bookId: book.id,
            file,
            language: String(p.language),
            license: (p.license as string) ?? null,
            uploadedBy: s.user_id,
          });
          pdfId = Number(reg.id);
          await tx.execute(sql`update submissions set payload = payload || ${JSON.stringify({ bookSlug: book.slug, pdfId })}::jsonb
            where id = ${s.id}`);
          applied = true;
        } else if (status === 'approved' && s.kind === 'translation') {
          const text = req.body.text ?? String(p.text);
          await tx.execute(sql`insert into translations (entity_type, entity_id, lang, text, translator, origin,
              review_status, reviewed_by, reviewed_at)
            values (${s.entity_type}, ${s.entity_id}, ${String(p.lang)}, ${text}, ${s.user_name || 'Community contributor'},
              'community', 'approved', ${user.id}, now())
            on conflict (entity_type, entity_id, lang, translator, origin) do update
              set text = excluded.text, review_status = 'approved', reviewed_by = excluded.reviewed_by, reviewed_at = now()`);
          applied = true;
          touched = [s.entity_type!, Number(s.entity_id)];
        } else if (status === 'approved' && s.kind === 'correction' && p.translationId) {
          const [t] = (await tx.execute(
            sql`select id, origin, entity_type, entity_id, text from translations where id = ${Number(p.translationId)} for update`,
          )) as unknown as {
            id: number;
            origin: string;
            entity_type: string;
            entity_id: number;
            text: string;
          }[];
          // Published translations are never overwritten; the correction is recorded for their editors.
          if (t && t.origin !== 'published') {
            const text = req.body.text ?? String(p.suggested);
            await tx.execute(sql`update translations set text = ${text}, review_status = 'approved',
              reviewed_by = ${user.id}, reviewed_at = now() where id = ${t.id}`);
            await audit(
              tx,
              user.id,
              'translation.corrected',
              'translation',
              t.id,
              { text: t.text },
              { text, submission: s.id },
            );
            applied = true;
            touched = [t.entity_type, Number(t.entity_id)];
          }
        }
        await tx.execute(sql`update submissions set status = ${status}, reviewer_id = ${user.id},
          reviewer_note = ${req.body.note ?? null}, decided_at = now() where id = ${s.id}`);
        await audit(
          tx,
          user.id,
          `submission.${status}`,
          'submission',
          s.id,
          { kind: s.kind, payload: p },
          { applied, note: req.body.note ?? null },
        );
        return { status, applied, touched, userId: s.user_id, kind: s.kind };
      });
      if (out.touched) await reindex(out.touched[0], out.touched[1]);
      if (pdfId) await enqueue('ocr', 'ingest', { pdfId }, `ocr-${pdfId}-${Date.now()}`);
      await notify(db, push, out.userId, {
        type: 'submission',
        title:
          out.status === 'approved'
            ? 'Your suggestion was approved'
            : 'Your suggestion was reviewed',
        body:
          req.body.note ??
          (out.status === 'approved'
            ? 'Thank you for your contribution.'
            : 'It was not accepted this time.'),
        url: '/en/me/contributions',
        data: { submission: req.params.id, status: out.status },
      });
      return { status: out.status, applied: out.applied };
    },
  );

  // ---- Glossary (spec §7.2) ----
  const Term = z
    .object({
      id: z.number(),
      termAr: z.string(),
      preferredUr: z.string().nullable(),
      preferredEn: z.string().nullable(),
      notes: z.string().nullable(),
      updatedAt: z.string(),
    })
    .meta({ id: 'GlossaryTerm' });
  const TermInput = z.object({
    termAr: z.string().trim().min(1).max(200),
    preferredUr: z.string().trim().max(300).nullable().optional(),
    preferredEn: z.string().trim().max(300).nullable().optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
  });
  const toTerm = (t: {
    id: number;
    term_ar: string;
    preferred_ur: string | null;
    preferred_en: string | null;
    notes: string | null;
    updated_at: string;
  }) => ({
    id: Number(t.id),
    termAr: t.term_ar,
    preferredUr: t.preferred_ur,
    preferredEn: t.preferred_en,
    notes: t.notes,
    updatedAt: iso(t.updated_at)!,
  });
  r.get(
    '/admin/glossary',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminListGlossary',
        summary: 'Glossary used in every machine-translation prompt (reviewer)',
        security,
        response: { 200: z.object({ items: z.array(Term) }), ...errors },
      },
    },
    async (req) => {
      requireRole(req, 'reviewer');
      const list = await rows<Parameters<typeof toTerm>[0]>(
        db,
        sql`select id, term_ar, preferred_ur, preferred_en, notes, updated_at from glossary_terms order by term_ar`,
      );
      return { items: list.map(toTerm) };
    },
  );
  r.put(
    '/admin/glossary',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminSaveGlossaryTerm',
        summary: 'Add or update a glossary term, matched on its Arabic form (reviewer)',
        security,
        body: TermInput,
        response: { 200: Term, ...errors },
      },
    },
    async (req) => {
      const user = requireRole(req, 'reviewer');
      const b = req.body;
      const before = await one(
        db,
        sql`select preferred_ur, preferred_en, notes from glossary_terms where term_ar = ${b.termAr}`,
      );
      const [t] = await rows<Parameters<typeof toTerm>[0]>(
        db,
        sql`insert into glossary_terms (term_ar, preferred_ur, preferred_en, notes)
          values (${b.termAr}, ${b.preferredUr ?? null}, ${b.preferredEn ?? null}, ${b.notes ?? null})
          on conflict (term_ar) do update set preferred_ur = excluded.preferred_ur,
            preferred_en = excluded.preferred_en, notes = excluded.notes
          returning id, term_ar, preferred_ur, preferred_en, notes, updated_at`,
      );
      await audit(
        db,
        user.id,
        before ? 'glossary.update' : 'glossary.create',
        'glossary_term',
        t!.id,
        before ?? null,
        b,
      );
      return toTerm(t!);
    },
  );
  r.delete(
    '/admin/glossary/:id',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminDeleteGlossaryTerm',
        summary: 'Remove a glossary term (reviewer)',
        security,
        params: z.object({ id: z.coerce.number().int().positive() }),
        response: { 200: Ok, ...errors },
      },
    },
    async (req) => {
      const user = requireRole(req, 'reviewer');
      const [t] = await rows(
        db,
        sql`delete from glossary_terms where id = ${req.params.id} returning term_ar, preferred_ur, preferred_en`,
      );
      if (!t) throw notFound('Term');
      await audit(db, user.id, 'glossary.delete', 'glossary_term', req.params.id, t, null);
      return { ok: true as const };
    },
  );

  // ---- Machine translation jobs (admin) ----
  const AiJob = z.object({
    id: z.number(),
    kind: z.string(),
    model: z.string(),
    status: z.string(),
    params: z.record(z.string(), z.unknown()),
    itemCount: z.number(),
    stats: z.record(z.string(), z.number()),
    costUsd: z.number(),
    error: z.string().nullable(),
    createdAt: z.string(),
    finishedAt: z.string().nullable(),
  });
  r.get(
    '/admin/ai-jobs',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminListAiJobs',
        summary: 'Recent machine-translation runs with token cost (admin)',
        security,
        response: { 200: z.object({ items: z.array(AiJob) }), ...errors },
      },
    },
    async (req) => {
      requireRole(req, 'admin');
      const list = await rows<{
        id: number;
        kind: string;
        model: string;
        status: string;
        params: Record<string, unknown>;
        item_count: number;
        stats: Record<string, number>;
        cost_usd: number;
        error: string | null;
        created_at: string;
        finished_at: string | null;
      }>(db, sql`select * from ai_jobs order by id desc limit 50`);
      return {
        items: list.map((j) => ({
          id: Number(j.id),
          kind: j.kind,
          model: j.model,
          status: j.status,
          params: j.params,
          itemCount: j.item_count,
          stats: j.stats,
          costUsd: Number(j.cost_usd),
          error: j.error,
          createdAt: iso(j.created_at)!,
          finishedAt: iso(j.finished_at),
        })),
      };
    },
  );
  r.post(
    '/admin/translate',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminStartTranslation',
        summary:
          'Queue machine translation of hadith that have none in the language. Results arrive as pending drafts in the review queue (admin)',
        security,
        body: z.object({
          lang: z.enum(['ur', 'en']),
          book: z.string().max(100).optional(),
          limit: z.number().int().min(1).max(5000).default(50),
          mode: z.enum(['direct', 'batch']).default('direct'),
        }),
        response: { 202: z.object({ jobId: z.string().nullable() }), ...errors },
      },
    },
    async (req, reply) => {
      const user = requireRole(req, 'admin');
      needJobs();
      const jobId = await enqueue('translate', 'run', { ...req.body, createdBy: user.id });
      await audit(db, user.id, 'translate.start', 'ai_job', jobId ?? '-', null, req.body);
      reply.code(202);
      return { jobId };
    },
  );

  // ---- Monthly sync diffs (spec §5) ----
  const SyncDiff = z.object({
    id: z.number(),
    source: z.string(),
    entityType: z.string(),
    entityId: z.number().nullable(),
    diff: z.record(z.string(), z.unknown()),
    status: z.string(),
    decidedBy: z.string().nullable(),
    decidedAt: z.string().nullable(),
    createdAt: z.string(),
  });
  r.get(
    '/admin/sync-diffs',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminListSyncDiffs',
        summary: 'Differences found by the monthly source sync, waiting for approval (admin)',
        security,
        querystring: Paging.extend({
          status: z.enum(['pending', 'approved', 'rejected']).default('pending'),
        }),
        response: {
          200: z.object({
            items: z.array(SyncDiff),
            total: z.number(),
            next: z.number().nullable(),
          }),
          ...errors,
        },
      },
    },
    async (req) => {
      requireRole(req, 'admin');
      const q = req.query;
      const list = await rows<{
        id: number;
        source: string;
        entity_type: string;
        entity_id: number | null;
        diff: Record<string, unknown>;
        status: string;
        decided_by: string | null;
        decided_at: string | null;
        created_at: string;
      }>(
        db,
        sql`select d.id, s.key as source, d.entity_type, d.entity_id, d.diff, d.status, u.name as decided_by,
            d.decided_at, d.created_at
          from sync_diffs d join sources s on s.id = d.source_id left join users u on u.id = d.decided_by
          where d.status = ${q.status} ${q.before ? sql`and d.id < ${q.before}` : sql``}
          order by d.id desc limit ${q.limit}`,
      );
      const total = Number(
        (await one<{ n: number }>(
          db,
          sql`select count(*)::int as n from sync_diffs where status = ${q.status}`,
        ))!.n,
      );
      return {
        total,
        next: list.length === q.limit ? Number(list[list.length - 1]!.id) : null,
        items: list.map((d) => ({
          id: Number(d.id),
          source: d.source,
          entityType: d.entity_type,
          entityId: d.entity_id === null ? null : Number(d.entity_id),
          diff: d.diff,
          status: d.status,
          decidedBy: d.decided_by,
          decidedAt: iso(d.decided_at),
          createdAt: iso(d.created_at)!,
        })),
      };
    },
  );
  r.post(
    '/admin/sync-diffs/:id/decision',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminDecideSyncDiff',
        summary: 'Apply (approve) or discard (reject) one sync difference (admin)',
        security,
        params: z.object({ id: z.coerce.number().int().positive() }),
        body: z.object({ action: z.enum(['approve', 'reject']) }),
        response: { 200: z.object({ status: z.string() }), ...errors },
      },
    },
    async (req) => {
      const user = requireRole(req, 'admin');
      try {
        const res = await decideSyncDiff(db, req.params.id, {
          approve: req.body.action === 'approve',
          userId: user.id,
        });
        if (res.status === 'approved')
          await enqueue('reindex', 'after-sync', { book: res.book }, `reindex-sync-${res.book}`);
        return { status: res.status };
      } catch (err) {
        if (err instanceof StaleDiffError) throw new ApiError(409, 'conflict', err.message);
        if ((err as Error).message === 'not_found') throw notFound('Diff');
        throw err;
      }
    },
  );
  r.post(
    '/admin/sync',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminStartSync',
        summary: 'Run the Thaqalayn sync now instead of waiting for the monthly run (admin)',
        security,
        body: z.object({ book: z.string().max(100).optional(), full: z.boolean().default(false) }),
        response: { 202: z.object({ jobId: z.string().nullable() }), ...errors },
      },
    },
    async (req, reply) => {
      const user = requireRole(req, 'admin');
      needJobs();
      const jobId = await enqueue('sync', 'thaqalayn', req.body);
      await audit(db, user.id, 'sync.start', 'sync', jobId ?? '-', null, req.body);
      reply.code(202);
      return { jobId };
    },
  );

  // ---- Licence register and publishing (spec §5: no publishing without a cleared licence) ----
  const AdminSource = z.object({
    id: z.number(),
    key: z.string(),
    name: z.string(),
    url: z.string().nullable(),
    license: z.string().nullable(),
    attributionText: z.string().nullable(),
    termsUrl: z.string().nullable(),
    commercialOk: z.boolean(),
    permissionStatus: z.enum(['cleared', 'pending', 'denied']),
    notes: z.string().nullable(),
    importedAt: z.string().nullable(),
    books: z.number(),
  });
  const sourceRow = async (id?: number) =>
    (
      await rows<{
        id: number;
        key: string;
        name: string;
        url: string | null;
        license: string | null;
        attribution_text: string | null;
        terms_url: string | null;
        commercial_ok: boolean;
        permission_status: 'cleared' | 'pending' | 'denied';
        notes: string | null;
        imported_at: string | null;
        books: number;
      }>(
        db,
        sql`select s.*, (select count(*)::int from books b where b.source_id = s.id) as books from sources s
          ${id ? sql`where s.id = ${id}` : sql``} order by s.name`,
      )
    ).map((s) => ({
      id: Number(s.id),
      key: s.key,
      name: s.name,
      url: s.url,
      license: s.license,
      attributionText: s.attribution_text,
      termsUrl: s.terms_url,
      commercialOk: s.commercial_ok,
      permissionStatus: s.permission_status,
      notes: s.notes,
      importedAt: iso(s.imported_at),
      books: Number(s.books),
    }));
  r.get(
    '/admin/sources',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminListSources',
        summary: 'Licence register: every source with its licence and permission status (admin)',
        security,
        response: { 200: z.object({ items: z.array(AdminSource) }), ...errors },
      },
    },
    async (req) => {
      requireRole(req, 'admin');
      return { items: await sourceRow() };
    },
  );

  /** Turns the database's publish-gate errors into a 409 the admin can act on. */
  const gate = async <T>(fn: () => Promise<T>) => {
    try {
      return await fn();
    } catch (err) {
      const msg = String(
        (err as { cause?: { message?: string } }).cause?.message ?? (err as Error).message,
      );
      const m = /(publish_gate|publish_guard)[^:]*: (.*)/.exec(msg);
      if (m) throw new ApiError(409, 'conflict', m[2]!);
      throw err;
    }
  };

  r.patch(
    '/admin/sources/:id',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminUpdateSource',
        summary:
          'Record a licence or permission. A source cannot lose its clearance while it has published books (admin)',
        security,
        params: z.object({ id: z.coerce.number().int().positive() }),
        body: z
          .object({
            license: z.string().trim().max(300).nullable(),
            attributionText: z.string().trim().max(2000).nullable(),
            termsUrl: z.string().url().max(1000).nullable(),
            commercialOk: z.boolean(),
            permissionStatus: z.enum(['cleared', 'pending', 'denied']),
            notes: z.string().trim().max(4000).nullable(),
          })
          .partial(),
        response: { 200: AdminSource, ...errors },
      },
    },
    async (req) => {
      const user = requireRole(req, 'admin');
      const [before] = await sourceRow(req.params.id);
      if (!before) throw notFound('Source');
      const b = req.body;
      const sets: SQL[] = [];
      if (b.license !== undefined) sets.push(sql`license = ${b.license}`);
      if (b.attributionText !== undefined) sets.push(sql`attribution_text = ${b.attributionText}`);
      if (b.termsUrl !== undefined) sets.push(sql`terms_url = ${b.termsUrl}`);
      if (b.commercialOk !== undefined) sets.push(sql`commercial_ok = ${b.commercialOk}`);
      if (b.permissionStatus !== undefined)
        sets.push(sql`permission_status = ${b.permissionStatus}`);
      if (b.notes !== undefined) sets.push(sql`notes = ${b.notes}`);
      if (!sets.length) return before;
      await gate(() =>
        db.execute(sql`update sources set ${sql.join(sets, sql`, `)} where id = ${req.params.id}`),
      );
      await audit(db, user.id, 'source.update', 'source', req.params.id, before, b);
      return (await sourceRow(req.params.id))[0]!;
    },
  );

  const AdminBook = z.object({
    id: z.number(),
    slug: z.string(),
    titleEn: z.string().nullable(),
    titleAr: z.string().nullable(),
    kind: z.string(),
    status: z.enum(['draft', 'review', 'published']),
    license: z.string().nullable(),
    source: z
      .object({ key: z.string(), license: z.string().nullable(), permissionStatus: z.string() })
      .nullable(),
    contentVersion: z.number(),
    publishable: z.boolean().describe('Has a source with cleared permission and a licence'),
    coverUrl: z.string().nullable().describe('API path of the cover image'),
    coverPermission: z
      .string()
      .nullable()
      .describe('Where the cover came from and who allowed its use'),
  });
  const bookRows = async (where: SQL) =>
    (
      await rows<{
        id: number;
        slug: string;
        title_en: string | null;
        title_ar: string | null;
        kind: string;
        status: 'draft' | 'review' | 'published';
        license: string | null;
        source_key: string | null;
        source_license: string | null;
        permission_status: string | null;
        content_version: number;
        cover_r2_key: string | null;
        cover_permission: string | null;
      }>(
        db,
        sql`select b.id, b.slug, b.title_en, b.title_ar, b.kind, b.status, b.license, b.content_version,
            b.cover_r2_key, b.cover_permission,
            s.key as source_key, s.license as source_license, s.permission_status
          from books b left join sources s on s.id = b.source_id where ${where} order by b.title_en`,
      )
    ).map((b) => ({
      id: Number(b.id),
      slug: b.slug,
      titleEn: b.title_en,
      titleAr: b.title_ar,
      kind: b.kind,
      status: b.status,
      license: b.license,
      source: b.source_key
        ? { key: b.source_key, license: b.source_license, permissionStatus: b.permission_status! }
        : null,
      contentVersion: Number(b.content_version),
      publishable:
        b.permission_status === 'cleared' && !!(b.license?.trim() || b.source_license?.trim()),
      coverUrl: b.cover_r2_key ? coverPath(b.cover_r2_key) : null,
      coverPermission: b.cover_permission,
    }));
  r.get(
    '/admin/books',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminListBooks',
        summary: 'Every book with its publishing status and licence state (admin)',
        security,
        querystring: z.object({ status: z.enum(['draft', 'review', 'published']).optional() }),
        response: { 200: z.object({ items: z.array(AdminBook) }), ...errors },
      },
    },
    async (req) => {
      requireRole(req, 'admin');
      return {
        items: await bookRows(req.query.status ? sql`b.status = ${req.query.status}` : sql`true`),
      };
    },
  );
  r.patch(
    '/admin/books/:id',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminUpdateBook',
        summary:
          'Change a book’s status or licence. Publishing needs a cleared source and a licence (admin)',
        security,
        params: z.object({ id: z.coerce.number().int().positive() }),
        body: z
          .object({
            status: z.enum(['draft', 'review', 'published']),
            license: z.string().trim().max(300).nullable(),
          })
          .partial(),
        response: { 200: AdminBook, ...errors },
      },
    },
    async (req) => {
      const user = requireRole(req, 'admin');
      const [before] = await bookRows(sql`b.id = ${req.params.id}`);
      if (!before) throw notFound('Book');
      const sets: SQL[] = [];
      if (req.body.status !== undefined) sets.push(sql`status = ${req.body.status}`);
      if (req.body.license !== undefined) sets.push(sql`license = ${req.body.license}`);
      if (sets.length) {
        await gate(() =>
          db.execute(sql`update books set ${sql.join(sets, sql`, `)}, content_version = content_version + 1
            where id = ${req.params.id}`),
        );
        await audit(
          db,
          user.id,
          'book.update',
          'book',
          req.params.id,
          { status: before.status, license: before.license },
          req.body,
        );
        await enqueue('reindex', 'after-publish', {}, 'reindex-after-publish');
      }
      return (await bookRows(sql`b.id = ${req.params.id}`))[0]!;
    },
  );

  // ---- Book covers ----
  const BookId = z.object({ id: z.coerce.number().int().positive() });
  r.put(
    '/admin/books/:id/cover',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminSetBookCover',
        summary:
          'Upload a book’s cover (JPEG, PNG or WebP, at most 5 MB) as multipart/form-data with ' +
          'a `file` and a `permission` note saying where it came from and who allowed its use (admin)',
        security,
        params: BookId,
        consumes: ['multipart/form-data'],
        response: { 200: AdminBook, ...errors },
      },
    },
    async (req) => {
      const user = requireRole(req, 'admin');
      if (!storage) throw new ApiError(503, 'unavailable', 'File storage is not configured');
      const [before] = await bookRows(sql`b.id = ${req.params.id}`);
      if (!before) throw notFound('Book');
      const up = await readUpload(req, COVER_MAX_BYTES);
      if (!up.file) throw badRequest('Attach an image file');
      const type = sniffImage(up.file.buffer);
      if (!type) throw badRequest('The file is not a JPEG, PNG or WebP image');
      const permission = (up.fields.permission ?? '').trim();
      if (permission.length < 3 || permission.length > 500)
        throw badRequest(
          'Say where the cover came from and who allowed its use (3–500 characters)',
        );
      const hash = createHash('sha256').update(up.file.buffer).digest('hex').slice(0, 16);
      const key = `${COVER_PREFIX}${before.slug}-${hash}.${type.ext}`;
      await storage.put(key, up.file.buffer, type.mime);
      const [old] = await rows<{ cover_r2_key: string | null }>(
        db,
        sql`select cover_r2_key from books where id = ${req.params.id}`,
      );
      await db.execute(sql`update books set cover_r2_key = ${key}, cover_permission = ${permission},
          content_version = content_version + 1 where id = ${req.params.id}`);
      if (old?.cover_r2_key && old.cover_r2_key !== key)
        await storage.delete(old.cover_r2_key).catch(() => {});
      await audit(
        db,
        user.id,
        'book.cover',
        'book',
        req.params.id,
        { cover: old?.cover_r2_key ?? null, permission: before.coverPermission },
        { cover: key, permission },
      );
      return (await bookRows(sql`b.id = ${req.params.id}`))[0]!;
    },
  );
  r.delete(
    '/admin/books/:id/cover',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminRemoveBookCover',
        summary: 'Remove a book’s cover; the generated cover is shown again (admin)',
        security,
        params: BookId,
        response: { 200: AdminBook, ...errors },
      },
    },
    async (req) => {
      const user = requireRole(req, 'admin');
      const [old] = await rows<{ cover_r2_key: string | null; cover_permission: string | null }>(
        db,
        sql`select cover_r2_key, cover_permission from books where id = ${req.params.id}`,
      );
      if (!old) throw notFound('Book');
      if (old.cover_r2_key) {
        await db.execute(sql`update books set cover_r2_key = null, cover_permission = null,
            content_version = content_version + 1 where id = ${req.params.id}`);
        await storage?.delete(old.cover_r2_key).catch(() => {});
        await audit(
          db,
          user.id,
          'book.cover.remove',
          'book',
          req.params.id,
          { cover: old.cover_r2_key, permission: old.cover_permission },
          null,
        );
      }
      return (await bookRows(sql`b.id = ${req.params.id}`))[0]!;
    },
  );

  // ---- Users and roles ----
  const AdminUser = z.object({
    id: z.string(),
    email: z.string(),
    name: z.string().nullable(),
    role: z.enum(ROLES),
    emailVerified: z.boolean(),
    disabled: z.boolean(),
    createdAt: z.string(),
  });
  const userRows = async (where: SQL) =>
    (
      await rows<{
        id: string;
        email: string;
        name: string | null;
        role: (typeof ROLES)[number];
        email_verified: boolean;
        disabled_at: string | null;
        created_at: string;
      }>(
        db,
        sql`select id, email, name, role, email_verified, disabled_at, created_at from users where ${where}
          order by (role = 'reader'), created_at desc limit 100`,
      )
    ).map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      emailVerified: u.email_verified,
      disabled: !!u.disabled_at,
      createdAt: iso(u.created_at)!,
    }));
  r.get(
    '/admin/users',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminListUsers',
        summary: 'Find users by email or name (admin)',
        security,
        querystring: z.object({ q: z.string().trim().max(200).optional() }),
        response: { 200: z.object({ items: z.array(AdminUser) }), ...errors },
      },
    },
    async (req) => {
      requireRole(req, 'admin');
      const q = req.query.q;
      return {
        items: await userRows(
          q
            ? sql`(lower(email) like ${`%${q.toLowerCase()}%`} or lower(coalesce(name, '')) like ${`%${q.toLowerCase()}%`})`
            : sql`true`,
        ),
      };
    },
  );
  r.patch(
    '/admin/users/:id',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminUpdateUser',
        summary: 'Change a user’s role or disable the account (admin). You cannot change your own',
        security,
        params: z.object({ id: z.string().uuid() }),
        body: z.object({ role: z.enum(ROLES), disabled: z.boolean() }).partial(),
        response: { 200: AdminUser, ...errors },
      },
    },
    async (
      req: FastifyRequest<{
        Params: { id: string };
        Body: { role?: (typeof ROLES)[number]; disabled?: boolean };
      }>,
    ) => {
      const me = requireRole(req, 'admin');
      if (req.params.id === me.id)
        throw new ApiError(409, 'conflict', 'Ask another admin to change your own account');
      const [before] = await userRows(sql`id = ${req.params.id}`);
      if (!before) throw notFound('User');
      const sets: SQL[] = [];
      if (req.body.role) sets.push(sql`role = ${req.body.role}`);
      if (req.body.disabled !== undefined)
        sets.push(sql`disabled_at = ${req.body.disabled ? sql`now()` : null}`);
      if (sets.length) {
        await db.execute(
          sql`update users set ${sql.join(sets, sql`, `)} where id = ${req.params.id}`,
        );
        // Disabling ends every session at once.
        if (req.body.disabled)
          await db.execute(sql`delete from sessions where user_id = ${req.params.id}`);
        await audit(
          db,
          me.id,
          'user.update',
          'user',
          req.params.id,
          { role: before.role, disabled: before.disabled },
          req.body,
        );
      }
      return (await userRows(sql`id = ${req.params.id}`))[0]!;
    },
  );

  // ---- Audit log ----
  r.get(
    '/admin/audit',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminAuditLog',
        summary: 'Who changed what, newest first (admin)',
        security,
        querystring: Paging.extend({
          entityType: z.string().max(50).optional(),
          action: z.string().max(80).optional(),
        }),
        response: {
          200: z.object({
            items: z.array(
              z.object({
                id: z.number(),
                actor: z.string().nullable(),
                action: z.string(),
                entityType: z.string(),
                entityId: z.string().nullable(),
                before: z.unknown(),
                after: z.unknown(),
                at: z.string(),
              }),
            ),
            next: z.number().nullable(),
          }),
          ...errors,
        },
      },
    },
    async (req) => {
      requireRole(req, 'admin');
      const q = req.query;
      const list = await rows<{
        id: number;
        actor: string | null;
        action: string;
        entity_type: string;
        entity_id: string | null;
        before: unknown;
        after: unknown;
        at: string;
      }>(
        db,
        sql`select a.id, coalesce(u.name, u.email) as actor, a.action, a.entity_type, a.entity_id, a.before, a.after, a.at
          from audit_log a left join users u on u.id = a.actor_id
          where true ${q.entityType ? sql`and a.entity_type = ${q.entityType}` : sql``}
            ${q.action ? sql`and a.action like ${`${q.action}%`}` : sql``}
            ${q.before ? sql`and a.id < ${q.before}` : sql``}
          order by a.id desc limit ${q.limit}`,
      );
      return {
        next: list.length === q.limit ? Number(list[list.length - 1]!.id) : null,
        items: list.map((a) => ({
          id: Number(a.id),
          actor: a.actor,
          action: a.action,
          entityType: a.entity_type,
          entityId: a.entity_id,
          before: a.before,
          after: a.after,
          at: iso(a.at)!,
        })),
      };
    },
  );
};
