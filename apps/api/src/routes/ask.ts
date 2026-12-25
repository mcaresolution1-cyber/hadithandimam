import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Meilisearch } from 'meilisearch';
import { z } from 'zod';
import { sql, type Db } from '@hl/db';
import type { AiProvider } from '@hl/ai';
import { detectLang, isRulingQuestion, type AskLang } from '@hl/shared';
import { requireUser } from '../auth/plugin.js';
import { one, rows } from '../lib/db.js';
import { ApiError, notFound } from '../lib/errors.js';
import { ErrorBody } from '../schemas/common.js';
import { aiSpentToday } from './pdf.js';
import {
  answer,
  cacheHash,
  retrieve,
  type AskScope,
  type AskSettings,
  type Passage,
} from '../services/ask.js';

const errors = {
  400: ErrorBody,
  401: ErrorBody,
  403: ErrorBody,
  404: ErrorBody,
  429: ErrorBody,
  503: ErrorBody,
};
const security: { [k: string]: string[] }[] = [{ bearerAuth: [] }, { cookieAuth: [] }];
const LANGS = ['ar', 'ur', 'en'] as const;

const Citation = z
  .object({
    ref: z.number().describe('The n of [Sn] in the answer'),
    chunkId: z.number(),
    entityType: z.enum(['hadith', 'pdf_page']),
    entityId: z.number(),
    book: z.string(),
    bookSlug: z.string().nullable(),
    volume: z.number().nullable(),
    chapter: z.string().nullable(),
    hadithNo: z.number().nullable(),
    page: z.number().nullable(),
    url: z.string().describe('Path of the source, without the locale (e.g. /hadith/12)'),
    translation: z.string().nullable().describe('Origin of the translation shown with the passage'),
  })
  .meta({ id: 'AskCitation' });

const Source = Citation.extend({
  arabic: z.string().nullable(),
  text: z.string().nullable().describe('Translation shown with the passage'),
  textLang: z.string().nullable(),
}).meta({ id: 'AskSource' });

const AskAnswer = z
  .object({
    id: z.string(),
    conversationId: z.string().nullable(),
    question: z.string(),
    lang: z.enum(LANGS),
    answer: z.string().describe('Text with [Sn] markers; empty when there is no source'),
    citations: z.array(Citation).describe('The passages the answer cites, in order of first use'),
    sources: z.array(Source).describe('Every passage retrieved and given to the model'),
    noSource: z.boolean(),
    ruling: z.boolean().describe('The question asks for a ruling: show the no-fatwa notice'),
    dev: z
      .boolean()
      .describe('A source-grounded synthesis: passages quoted verbatim, no AI model (no AI key)'),
    model: z.string().nullable(),
    cached: z.boolean(),
    feedback: z.number().nullable(),
    createdAt: z.string(),
  })
  .meta({ id: 'AskAnswer' });
type AskAnswer = z.infer<typeof AskAnswer>;

const toCitation = (p: Passage) => ({
  ref: p.ref,
  chunkId: p.chunkId,
  entityType: p.entityType,
  entityId: p.entityId,
  book: p.citation.book,
  bookSlug: p.citation.bookSlug ?? null,
  volume: p.citation.volume ?? null,
  chapter: p.citation.chapter ?? null,
  hadithNo: p.citation.hadithNo ?? null,
  page: p.citation.page ?? null,
  url: p.citation.url ?? (p.entityType === 'hadith' ? `/hadith/${p.entityId}` : '/'),
  translation: p.citation.translation ?? null,
});
const toSource = (p: Passage) => ({
  ...toCitation(p),
  arabic: p.arabic,
  text: p.translation?.text ?? null,
  textLang: p.translation?.lang ?? null,
});
type Stored = {
  citations: ReturnType<typeof toCitation>[];
  sources: ReturnType<typeof toSource>[];
  ruling: boolean;
  dev: boolean;
};

type QueryRow = {
  id: string;
  conversation_id: string | null;
  user_id: string | null;
  question: string;
  lang: AskLang;
  answer: string | null;
  citations: Stored | ReturnType<typeof toCitation>[];
  no_source: boolean;
  model: string | null;
  feedback: number | null;
  created_at: string;
};

/** ai_queries.citations holds the citations, the sources and flags (one JSON document). */
const unpack = (c: QueryRow['citations']): Stored =>
  Array.isArray(c) ? { citations: c, sources: c as never, ruling: false, dev: false } : c;

const toAnswer = (r: QueryRow, cached = false): AskAnswer => {
  const s = unpack(r.citations);
  return {
    id: r.id,
    conversationId: r.conversation_id,
    question: r.question,
    lang: r.lang,
    answer: r.answer ?? '',
    citations: s.citations,
    sources: s.sources,
    noSource: r.no_source,
    ruling: s.ruling,
    dev: s.dev,
    model: r.model,
    cached,
    feedback: r.feedback,
    createdAt: new Date(r.created_at).toISOString(),
  };
};

export interface AskRouteOptions {
  db: Db;
  meili: Meilisearch | null;
  indexPrefix?: string;
  ai: AiProvider | null;
  env: Record<string, string | undefined>;
  aiDailyBudget: number;
  rateLimit: number;
  settings: AskSettings;
}

export const askRoutes: FastifyPluginAsync<AskRouteOptions> = async (app, o) => {
  const { db } = o;
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.post(
    '/ask',
    {
      config: { rateLimit: { max: o.rateLimit, timeWindow: '1 hour' } },
      schema: {
        tags: ['ask'],
        operationId: 'ask',
        summary: 'Ask the library: an answer only from retrieved passages, with citations',
        description:
          'Hybrid retrieval (keyword + semantic) over hadith and PDF pages, then an answer written only from those passages. Citations the model makes to passages it was not given are removed; with no relevant passage, or no valid citation, `noSource` is true and there is no answer. Without an AI key (`dev: true`, a Source-Grounded Synthesis) the answer quotes the best-matching sentence of each top passage verbatim instead. Questions asking for a ruling get sources and the no-fatwa notice. Guests may ask (rate-limited per IP); signed-in readers keep history.',
        body: z.object({
          question: z.string().trim().min(3).max(500),
          conversationId: z.uuid().optional(),
          scope: z.enum(['all', 'hadith', 'pdf']).default('all'),
          about: z
            .string()
            .regex(/^hadith:\d+$/)
            .optional()
            .describe('A passage the question is about, e.g. hadith:123'),
        }),
        response: { 200: AskAnswer, ...errors },
      },
    },
    async (req) => {
      if (!o.ai) throw new ApiError(503, 'unavailable', 'Ask is not available');
      const user = req.user;
      const { question, scope } = req.body;
      const lang = detectLang(question);
      const ruling = isRulingQuestion(question);
      const about = req.body.about
        ? { type: 'hadith' as const, id: Number(req.body.about.split(':')[1]) }
        : null;

      // A conversation belongs to one reader; a short follow-up is retrieved with the question before it.
      let conversationId: string | null = null;
      let previous: string | null = null;
      if (req.body.conversationId) {
        const me = requireUser(req);
        const c = await one<{ id: string }>(
          db,
          sql`select id from ai_conversations where id = ${req.body.conversationId} and user_id = ${me.id}`,
        );
        if (!c) throw notFound('Conversation');
        conversationId = c.id;
        const [last] = await rows<{ question: string }>(
          db,
          sql`select question from ai_queries where conversation_id = ${c.id} order by created_at desc limit 1`,
        );
        previous = last?.question ?? null;
      }
      const retrievalText =
        previous && question.split(/\s+/).length < 7 ? `${previous} ${question}` : question;

      const passages = await retrieve(
        {
          db,
          meili: o.meili,
          ai: o.ai,
          env: o.env,
          prefix: o.indexPrefix,
          log: (err) => req.log.warn({ err }, 'ask: retrieval step failed'),
        },
        { question: retrievalText, lang, scope: scope as AskScope, about },
        o.settings,
      );
      const hash = cacheHash(question, lang, passages, o.ai.model, `${scope}|${previous ?? ''}`);
      // Keyless (extractive) answers are free to recompute, so only model answers are reused.
      const hit =
        passages.length && o.ai.kind !== 'dev'
          ? await one<QueryRow>(
              db,
              sql`select * from ai_queries where question_hash = ${hash} and model = ${o.ai.model}
                and answer is not null and created_at > now() - interval '30 days'
                order by created_at desc limit 1`,
            )
          : null;

      let text = '';
      let cited: number[] = [];
      let noSource = true;
      let model: string | null = o.ai.model;
      let cached = false;
      if (hit) {
        const s = unpack(hit.citations);
        text = hit.answer ?? '';
        cited = s.citations.map((c) => c.ref);
        noSource = hit.no_source;
        model = hit.model;
        cached = true;
      } else if (passages.length) {
        if (o.ai.kind !== 'dev' && (await aiSpentToday(db)) >= o.aiDailyBudget)
          throw new ApiError(
            503,
            'unavailable',
            'Today’s AI budget is used up; try again tomorrow',
          );
        const a = await answer(o.ai, question, lang, passages, previous);
        text = a.text;
        cited = a.cited;
        noSource = a.noSource;
        model = a.model;
        if (o.ai.kind !== 'dev')
          await db.execute(sql`insert into ai_jobs (kind, model, status, item_count, input_tokens, output_tokens, cost_usd, created_by, finished_at, stats)
            values ('ask', ${a.model}, 'succeeded', 1, ${a.usage.inputTokens}, ${a.usage.outputTokens}, ${a.cost},
              ${user?.id ?? null}, now(), ${JSON.stringify({ dropped: a.dropped.length })}::jsonb)`);
        if (a.dropped.length)
          req.log.warn(
            { dropped: a.dropped, question },
            'ask: removed citations of passages that were not retrieved',
          );
      }

      const byRef = new Map(passages.map((p) => [p.ref, p]));
      const stored: Stored = {
        citations: cited.map((n) => toCitation(byRef.get(n)!)).filter(Boolean),
        sources: passages.map(toSource),
        ruling,
        dev: o.ai.kind === 'dev',
      };
      if (user && !conversationId) {
        const c = await one<{ id: string }>(
          db,
          sql`insert into ai_conversations (user_id, title) values (${user.id}, ${question.slice(0, 120)}) returning id`,
        );
        conversationId = c!.id;
      }
      const row = await one<QueryRow>(
        db,
        sql`insert into ai_queries (conversation_id, user_id, question, question_hash, lang, answer, citations, no_source, model)
            values (${conversationId}, ${user?.id ?? null}, ${question}, ${hash}, ${lang}, ${noSource ? null : text},
              ${JSON.stringify(stored)}::jsonb, ${noSource}, ${model}) returning *`,
      );
      return toAnswer(row!, cached);
    },
  );

  r.get(
    '/ask/history',
    {
      schema: {
        tags: ['ask'],
        operationId: 'askHistory',
        summary: 'Your conversations with Ask, newest first',
        security,
        querystring: z.object({
          limit: z.coerce.number().int().min(1).max(50).default(20),
          offset: z.coerce.number().int().min(0).default(0),
        }),
        response: {
          200: z.object({
            items: z.array(
              z.object({
                id: z.string(),
                title: z.string().nullable(),
                questions: z.number(),
                lastAskedAt: z.string(),
              }),
            ),
            total: z.number(),
          }),
          ...errors,
        },
      },
    },
    async (req) => {
      const user = requireUser(req);
      const items = await rows<{
        id: string;
        title: string | null;
        n: number;
        last: string;
        total: number;
      }>(
        db,
        sql`select c.id, c.title, count(q.id)::int as n, max(q.created_at) as last, count(*) over ()::int as total
            from ai_conversations c join ai_queries q on q.conversation_id = c.id
            where c.user_id = ${user.id} group by c.id order by max(q.created_at) desc
            limit ${req.query.limit} offset ${req.query.offset}`,
      );
      return {
        items: items.map((c) => ({
          id: c.id,
          title: c.title,
          questions: c.n,
          lastAskedAt: new Date(c.last).toISOString(),
        })),
        total: items[0]?.total ?? 0,
      };
    },
  );

  r.get(
    '/ask/conversations/:id',
    {
      schema: {
        tags: ['ask'],
        operationId: 'askConversation',
        summary: 'One conversation with every question and answer',
        security,
        params: z.object({ id: z.uuid() }),
        response: {
          200: z.object({
            id: z.string(),
            title: z.string().nullable(),
            items: z.array(AskAnswer),
          }),
          ...errors,
        },
      },
    },
    async (req) => {
      const user = requireUser(req);
      const c = await one<{ id: string; title: string | null }>(
        db,
        sql`select id, title from ai_conversations where id = ${req.params.id} and user_id = ${user.id}`,
      );
      if (!c) throw notFound('Conversation');
      const items = await rows<QueryRow>(
        db,
        sql`select * from ai_queries where conversation_id = ${c.id} order by created_at`,
      );
      return { id: c.id, title: c.title, items: items.map((q) => toAnswer(q)) };
    },
  );

  r.delete(
    '/ask/conversations/:id',
    {
      schema: {
        tags: ['ask'],
        operationId: 'deleteAskConversation',
        summary: 'Delete a conversation',
        security,
        params: z.object({ id: z.uuid() }),
        response: { 204: z.null(), ...errors },
      },
    },
    async (req, reply) => {
      const user = requireUser(req);
      const gone = await rows(
        db,
        sql`delete from ai_conversations where id = ${req.params.id} and user_id = ${user.id} returning 1`,
      );
      if (!gone.length) throw notFound('Conversation');
      return reply.code(204).send(null);
    },
  );

  r.post(
    '/ask/:id/feedback',
    {
      config: { rateLimit: { max: 60, timeWindow: '1 hour' } },
      schema: {
        tags: ['ask'],
        operationId: 'askFeedback',
        summary: 'Rate an answer (1 helpful, -1 not helpful, 0 to clear)',
        description:
          'Answers asked while signed in can be rated only by their reader; guest answers by anyone holding the id.',
        params: z.object({ id: z.uuid() }),
        body: z.object({ value: z.union([z.literal(1), z.literal(-1), z.literal(0)]) }),
        response: { 200: z.object({ id: z.string(), feedback: z.number().nullable() }), ...errors },
      },
    },
    async (req) => {
      const q = await one<{ user_id: string | null }>(
        db,
        sql`select user_id from ai_queries where id = ${req.params.id}`,
      );
      if (!q) throw notFound('Answer');
      if (q.user_id && q.user_id !== req.user?.id) throw notFound('Answer');
      const value = req.body.value === 0 ? null : req.body.value;
      await db.execute(sql`update ai_queries set feedback = ${value} where id = ${req.params.id}`);
      return { id: req.params.id, feedback: value };
    },
  );
};
