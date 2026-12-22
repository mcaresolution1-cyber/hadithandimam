import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Meilisearch } from 'meilisearch';
import { z } from 'zod';
import type { Db } from '@hl/db';
import { MARK_END, MARK_START, SCOPES, search, type Scope } from '@hl/search';
import { ErrorBody } from '../schemas/common.js';
import { publicCache } from '../lib/cache.js';
import { badRequest } from '../lib/errors.js';

const ScopeE = z.enum(SCOPES);
const Lang = z.enum(['ar', 'en', 'ur']);
const I18n = z.object({
  ar: z.string().nullable(),
  en: z.string().nullable(),
  ur: z.string().nullable(),
});

const SearchTarget = z
  .object({
    book: z.string().optional(),
    volume: z.number().int().optional(),
    section: z.number().int().optional(),
    chapter: z.number().int().optional(),
    page: z.number().int().optional(),
    /** PDF id when the hit is a PDF page. */
    pdf: z.number().int().optional(),
    hadith: z.number().int().optional(),
    surah: z.number().int().optional(),
    ayah: z.number().int().optional(),
    dua: z.string().optional(),
    narrator: z.number().int().optional(),
    /** Dictionary word (open /dictionary/{word}). */
    word: z.string().optional(),
  })
  .meta({
    id: 'SearchTarget',
    description: 'Where the hit opens; the same shape on every platform',
  });

export const SearchHit = z
  .object({
    id: z.string(),
    scope: ScopeE,
    kind: z.string(),
    title: I18n,
    snippets: z
      .array(z.object({ lang: Lang, text: z.string() }))
      .describe(`Excerpts; matches sit between U+E000 and U+E001`),
    book: z
      .object({
        slug: z.string(),
        title: z.object({ ar: z.string().nullable(), en: z.string().nullable() }),
      })
      .nullable(),
    grade: z.array(z.string()),
    number: z.union([z.number(), z.string()]).nullable(),
    target: SearchTarget,
  })
  .meta({ id: 'SearchHit' });

export const SearchResponse = z
  .object({
    engine: z
      .enum(['meilisearch', 'postgres'])
      .describe('postgres = fallback while the search engine is unavailable'),
    query: z.string().describe('The normalised query'),
    marks: z.object({ start: z.string(), end: z.string() }),
    groups: z.array(z.object({ scope: ScopeE, total: z.number().int(), hits: z.array(SearchHit) })),
    ms: z.number(),
  })
  .meta({ id: 'SearchResponse' });

const CsvScopes = z
  .string()
  .max(200)
  .transform((s, ctx) => {
    const list = s
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);
    for (const x of list)
      if (!(SCOPES as readonly string[]).includes(x)) {
        ctx.addIssue({ code: 'custom', message: `Unknown scope "${x}"` });
        return z.NEVER;
      }
    return list as Scope[];
  });

const SearchQuery = z.object({
  q: z.string().trim().min(1).max(200),
  scope: CsvScopes.optional().describe(`Comma separated: ${SCOPES.join(', ')}. Default: all`),
  book: z
    .string()
    .regex(/^[a-z0-9-]+$/)
    .max(100)
    .optional(),
  author: z.coerce.number().int().positive().optional(),
  grade: z.enum(['sahih', 'muwaththaq', 'hasan', 'daif', 'majhul', 'mursal']).optional(),
  lang: Lang.optional().describe('Only items that have this language (translations)'),
  phrase: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .default(false),
  limit: z.coerce.number().int().min(1).max(50).default(5).describe('Results per group'),
  offset: z.coerce.number().int().min(0).max(1000).default(0).describe('With a single scope only'),
});

export interface SearchDeps {
  db: Db;
  meili: Meilisearch | null;
  indexPrefix: string;
  env: Record<string, string | undefined>;
}

export const searchRoutes: FastifyPluginAsync<SearchDeps> = async (
  app,
  { db, meili, indexPrefix, env },
) => {
  app.withTypeProvider<ZodTypeProvider>().get(
    '/search',
    {
      schema: {
        tags: ['search'],
        operationId: 'search',
        summary: 'Search hadith, books and chapters, text pages, the Quran, duas and narrators',
        description:
          'Arabic and Urdu are normalised (diacritics, alef forms, ya, ta marbuta, Urdu letter variants) before matching, so vowelled and plain spellings find the same text. Results come grouped by scope.',
        querystring: SearchQuery,
        response: { 200: SearchResponse, 400: ErrorBody },
      },
    },
    async (req, reply) => {
      const p = req.query;
      if (p.offset && (p.scope?.length ?? 0) !== 1)
        throw badRequest('offset needs exactly one scope');
      const res = await search(
        { db, meili },
        {
          q: p.q,
          scopes: p.scope,
          book: p.book,
          author: p.author,
          grade: p.grade,
          lang: p.lang,
          phrase: p.phrase,
          limit: p.limit,
          offset: p.offset,
          prefix: indexPrefix,
          env,
        },
        (e) => req.log.warn({ err: e }, 'search engine unavailable; using the Postgres fallback'),
      );
      // Short cache: results change only on reindex. The fallback is not cached at the edge.
      if (res.engine === 'meilisearch') publicCache(reply, { maxAge: 60, sMaxAge: 600 });
      else reply.header('cache-control', 'no-store');
      return { ...res, marks: { start: MARK_START, end: MARK_END } };
    },
  );
};
