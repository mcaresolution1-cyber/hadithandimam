import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { sql, type Db } from '@hl/db';
import { requireRole, requireUser } from '../auth/plugin.js';
import { one, rows } from '../lib/db.js';
import { ApiError, badRequest, notFound } from '../lib/errors.js';
import { readUpload, requirePdf } from '../lib/upload.js';
import { sha256, type Storage } from '@hl/storage';
import { ErrorBody } from '../schemas/common.js';

const security: { [k: string]: string[] }[] = [{ bearerAuth: [] }, { cookieAuth: [] }];
const errors = { 400: ErrorBody, 401: ErrorBody, 403: ErrorBody, 404: ErrorBody, 409: ErrorBody };

const Target = z.object({
  entityType: z.enum(['hadith', 'ayah', 'dua', 'chapter', 'book', 'translation']),
  entityId: z.coerce.number().int().positive(),
});

/** What a reader can send (spec §7.6 and §8.10). Nothing goes live until a reviewer approves it. */
export const SubmissionBody = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('correction'),
    ...Target.shape,
    field: z.enum(['arabic', 'translation', 'grading', 'reference', 'other']),
    lang: z.string().max(5).optional(),
    suggested: z.string().trim().min(1).max(8000),
    note: z.string().trim().max(2000).optional(),
  }),
  z.object({
    kind: z.literal('translation'),
    entityType: z.enum(['hadith', 'ayah', 'dua']),
    entityId: z.coerce.number().int().positive(),
    lang: z.enum(['ur', 'en']),
    text: z.string().trim().min(1).max(20000),
    note: z.string().trim().max(2000).optional(),
  }),
  z.object({
    kind: z.literal('book'),
    title: z.string().trim().min(1).max(300),
    author: z.string().trim().max(300).optional(),
    url: z.string().url().max(1000).optional(),
    license: z.string().trim().max(300).optional(),
    note: z.string().trim().max(4000).optional(),
  }),
]);

export const Submission = z
  .object({
    id: z.string(),
    kind: z.enum(['correction', 'translation', 'book', 'pdf']),
    entityType: z.string().nullable(),
    entityId: z.number().nullable(),
    payload: z.record(z.string(), z.unknown()),
    status: z.enum(['pending', 'approved', 'rejected']),
    reviewerNote: z.string().nullable(),
    createdAt: z.string(),
    decidedAt: z.string().nullable(),
  })
  .meta({ id: 'Submission' });

export interface SubmissionRow {
  id: string;
  kind: 'correction' | 'translation' | 'book' | 'pdf';
  entity_type: string | null;
  entity_id: number | null;
  payload: Record<string, unknown>;
  status: 'pending' | 'approved' | 'rejected';
  reviewer_note: string | null;
  created_at: string;
  decided_at: string | null;
}
export const toSubmission = (r: SubmissionRow) => ({
  id: r.id,
  kind: r.kind,
  entityType: r.entity_type,
  entityId: r.entity_id === null ? null : Number(r.entity_id),
  payload: r.payload,
  status: r.status,
  reviewerNote: r.reviewer_note,
  createdAt: new Date(r.created_at).toISOString(),
  decidedAt: r.decided_at ? new Date(r.decided_at).toISOString() : null,
});

const TABLE: Record<string, string> = {
  hadith: 'hadith',
  ayah: 'ayahs',
  dua: 'duas',
  chapter: 'chapters',
  book: 'books',
  translation: 'translations',
};

const BookRequest = z
  .object({
    id: z.string(),
    title: z.string(),
    author: z.string().nullable(),
    votes: z.number().int(),
    status: z.string(),
    voted: z.boolean(),
    createdAt: z.string(),
  })
  .meta({ id: 'BookRequest' });

export interface ContribOptions {
  db: Db;
  /** PDF uploads are stored here, privately, until an admin approves them. */
  storage?: Storage | null;
  maxUploadBytes?: number;
}

export const contribRoutes: FastifyPluginAsync<ContribOptions> = async (
  app,
  { db, storage, maxUploadBytes = 100 * 1024 * 1024 },
) => {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.post(
    '/submissions/pdf',
    {
      schema: {
        tags: ['contribute'],
        operationId: 'submitPdf',
        summary:
          'Offer a PDF (multipart/form-data): `file`, `title`, `language` (ar, ur, fa, en), `permission` (who holds the rights and what they allow), optional `author`, `license`, `url`, `note`. It is stored privately; nothing is processed or published until an admin approves it and records the source and licence.',
        security,
        consumes: ['multipart/form-data'],
        response: { 201: Submission, ...errors, 413: ErrorBody, 503: ErrorBody },
      },
      config: { rateLimit: { max: 5, timeWindow: '1 hour' } },
    },
    async (req, reply) => {
      const user = requireUser(req);
      if (!storage) throw new ApiError(503, 'unavailable', 'File storage is not configured');
      const pending = await one<{ n: number }>(
        db,
        sql`select count(*)::int as n from submissions where user_id = ${user.id} and kind = 'pdf' and status = 'pending'`,
      );
      if (pending!.n >= 5)
        throw new ApiError(429, 'rate_limited', 'You have 5 PDFs waiting for review');
      const up = await readUpload(req, maxUploadBytes);
      const file = requirePdf(up.file);
      const f = z
        .object({
          title: z.string().trim().min(1).max(300),
          language: z.enum(['ar', 'ur', 'fa', 'en']),
          permission: z.string().trim().min(3).max(2000),
          author: z.string().trim().max(300).optional(),
          license: z.string().trim().max(300).optional(),
          url: z.string().url().max(1000).optional(),
          note: z.string().trim().max(4000).optional(),
        })
        .safeParse(Object.fromEntries(Object.entries(up.fields).filter(([, v]) => v !== '')));
      if (!f.success) throw badRequest('Invalid fields', f.error.issues);
      const checksum = sha256(file);
      const r2Key = `uploads/${checksum}.pdf`;
      if (!(await storage.get(r2Key))) await storage.put(r2Key, file, 'application/pdf');
      const [row] = await rows<SubmissionRow>(
        db,
        sql`insert into submissions (user_id, kind, payload)
          values (${user.id}, 'pdf', ${JSON.stringify({ ...f.data, r2Key, checksum, bytes: file.length, filename: up.file!.filename })}::jsonb)
          returning id, kind, entity_type, entity_id, payload, status, reviewer_note, created_at, decided_at`,
      );
      reply.code(201).header('cache-control', 'private, no-store');
      return toSubmission(row!);
    },
  );

  r.post(
    '/submissions',
    {
      schema: {
        tags: ['contribute'],
        operationId: 'createSubmission',
        summary:
          'Suggest a correction or translation, or propose a book (goes to the review queue)',
        security,
        body: SubmissionBody,
        response: { 201: Submission, ...errors },
      },
      config: { rateLimit: { max: 20, timeWindow: '1 hour' } },
    },
    async (req, reply) => {
      const user = requireUser(req);
      const { kind, ...payload } = req.body;
      const target = 'entityType' in req.body ? req.body : null;
      if (target) {
        const exists = await one(
          db,
          sql`select 1 as x from ${sql.raw(TABLE[target.entityType]!)} where id = ${target.entityId}`,
        );
        if (!exists) throw notFound(target.entityType);
      }
      const pending = await one<{ n: number }>(
        db,
        sql`select count(*)::int as n from submissions where user_id = ${user.id} and status = 'pending'`,
      );
      if (pending!.n >= 50)
        throw new ApiError(429, 'rate_limited', 'You have 50 suggestions waiting for review');
      const [row] = await rows<SubmissionRow>(
        db,
        sql`insert into submissions (user_id, kind, entity_type, entity_id, payload)
          values (${user.id}, ${kind}, ${target?.entityType === 'translation' ? null : (target?.entityType ?? null)},
            ${target?.entityId ?? null}, ${JSON.stringify({ ...payload, ...(target?.entityType === 'translation' ? { translationId: target.entityId } : {}) })}::jsonb)
          returning id, kind, entity_type, entity_id, payload, status, reviewer_note, created_at, decided_at`,
      );
      reply.code(201).header('cache-control', 'private, no-store');
      return toSubmission(row!);
    },
  );

  r.get(
    '/me/submissions',
    {
      schema: {
        tags: ['contribute'],
        operationId: 'listMySubmissions',
        summary: 'Your suggestions and their review status',
        security,
        response: { 200: z.object({ items: z.array(Submission) }), ...errors },
      },
    },
    async (req, reply) => {
      const user = requireUser(req);
      reply.header('cache-control', 'private, no-store');
      const list = await rows<SubmissionRow>(
        db,
        sql`select id, kind, entity_type, entity_id, payload, status, reviewer_note, created_at, decided_at
          from submissions where user_id = ${user.id} order by created_at desc limit 200`,
      );
      return { items: list.map(toSubmission) };
    },
  );

  // ---- Book requests and votes (spec §6: readers request books and vote) ----
  const listRequests = async (userId: string | null, status: string) =>
    (
      await rows<{
        id: string;
        title: string;
        author: string | null;
        votes: number;
        status: string;
        voted: boolean;
        created_at: string;
      }>(
        db,
        sql`select r.id, r.title, r.author, r.votes, r.status, r.created_at,
          ${userId ? sql`exists (select 1 from book_request_votes v where v.request_id = r.id and v.user_id = ${userId})` : sql`false`} as voted
          from book_requests r where r.status = ${status} order by r.votes desc, r.created_at limit 200`,
      )
    ).map((x) => ({
      id: x.id,
      title: x.title,
      author: x.author,
      votes: x.votes,
      status: x.status,
      voted: x.voted,
      createdAt: new Date(x.created_at).toISOString(),
    }));

  r.get(
    '/requests',
    {
      schema: {
        tags: ['contribute'],
        operationId: 'listBookRequests',
        summary: 'Books readers have asked for, most votes first',
        querystring: z.object({
          status: z.enum(['open', 'planned', 'added', 'declined']).default('open'),
        }),
        response: { 200: z.object({ items: z.array(BookRequest) }) },
      },
    },
    async (req, reply) => {
      reply.header('cache-control', req.user ? 'private, no-store' : 'public, max-age=60');
      return { items: await listRequests(req.user?.id ?? null, req.query.status) };
    },
  );

  r.post(
    '/requests',
    {
      schema: {
        tags: ['contribute'],
        operationId: 'createBookRequest',
        summary:
          'Ask for a book (counts as your vote); an existing request with the same title gets your vote instead',
        security,
        body: z.object({
          title: z.string().trim().min(2).max(300),
          author: z.string().trim().max(300).optional(),
        }),
        response: { 201: BookRequest, ...errors },
      },
      config: { rateLimit: { max: 20, timeWindow: '1 hour' } },
    },
    async (req, reply) => {
      const user = requireUser(req);
      const existing = await one<{ id: string }>(
        db,
        sql`select id from book_requests where lower(title) = lower(${req.body.title}) and status in ('open', 'planned')`,
      );
      let id = existing?.id;
      if (!id) {
        const [row] = await rows<{ id: string }>(
          db,
          sql`insert into book_requests (user_id, title, author, votes) values (${user.id}, ${req.body.title}, ${req.body.author ?? null}, 0) returning id`,
        );
        id = row!.id;
      }
      await vote(id, user.id, true);
      reply.code(201).header('cache-control', 'private, no-store');
      return requestById(id, user.id);
    },
  );

  async function requestById(id: string, userId: string) {
    const row = await one<{ status: string }>(
      db,
      sql`select status from book_requests where id = ${id}`,
    );
    if (!row) throw notFound('Request');
    return (await listRequests(userId, row.status)).find((x) => x.id === id)!;
  }

  async function vote(requestId: string, userId: string, on: boolean) {
    await db.transaction(async (tx) => {
      const changed = on
        ? await tx.execute(sql`insert into book_request_votes (request_id, user_id) values (${requestId}, ${userId})
            on conflict do nothing returning 1`)
        : await tx.execute(
            sql`delete from book_request_votes where request_id = ${requestId} and user_id = ${userId} returning 1`,
          );
      if ((changed as unknown as unknown[]).length)
        await tx.execute(sql`update book_requests set votes = (select count(*) from book_request_votes
          where request_id = ${requestId}) where id = ${requestId}`);
    });
  }

  for (const [method, on] of [
    ['post', true],
    ['delete', false],
  ] as const) {
    r[method](
      '/requests/:id/vote',
      {
        schema: {
          tags: ['contribute'],
          operationId: on ? 'voteBookRequest' : 'unvoteBookRequest',
          summary: on ? 'Vote for a requested book (once per reader)' : 'Withdraw your vote',
          security,
          params: z.object({ id: z.string().uuid() }),
          response: { 200: BookRequest, ...errors },
        },
      },
      async (req, reply) => {
        const user = requireUser(req);
        const row = await one<{ status: string }>(
          db,
          sql`select status from book_requests where id = ${req.params.id}`,
        );
        if (!row) throw notFound('Request');
        if (row.status !== 'open')
          throw new ApiError(409, 'conflict', `This request is ${row.status}`);
        await vote(req.params.id, user.id, on);
        reply.header('cache-control', 'private, no-store');
        return requestById(req.params.id, user.id);
      },
    );
  }

  r.patch(
    '/admin/requests/:id',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminUpdateBookRequest',
        summary: 'Set a book request status (reviewer)',
        security,
        params: z.object({ id: z.string().uuid() }),
        body: z.object({ status: z.enum(['open', 'planned', 'added', 'declined']) }),
        response: { 200: BookRequest, ...errors },
      },
    },
    async (req) => {
      const user = requireRole(req, 'reviewer');
      const [before] = await rows<{ status: string }>(
        db,
        sql`select status from book_requests where id = ${req.params.id}`,
      );
      if (!before) throw notFound('Request');
      await db.execute(
        sql`update book_requests set status = ${req.body.status} where id = ${req.params.id}`,
      );
      await db.execute(sql`insert into audit_log (actor_id, action, entity_type, entity_id, before, after)
        values (${user.id}, 'request.status', 'book_request', ${req.params.id}, ${JSON.stringify(before)}::jsonb,
          ${JSON.stringify(req.body)}::jsonb)`);
      return requestById(req.params.id, user.id);
    },
  );
};
