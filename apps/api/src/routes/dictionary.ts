import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Meilisearch } from 'meilisearch';
import { z } from 'zod';
import type { Db } from '@hl/db';
import { MARK_END, MARK_START, search } from '@hl/search';
import { normalizeArabic, rootKey } from '@hl/shared';
import { publicCache } from '../lib/cache.js';
import { notFound } from '../lib/errors.js';
import { ErrorBody } from '../schemas/common.js';
import * as D from '../services/dictionary.js';
import { SearchHit } from './search.js';

const errors = { 400: ErrorBody, 404: ErrorBody };

const Analysis = z
  .object({
    lemmaId: z.number(),
    lemma: z.string(),
    root: z.string().nullable().describe('CAMeL root letters; "#" is a weak letter or hamza'),
    pos: z.string().nullable(),
    pattern: z
      .string()
      .nullable()
      .describe(
        'CAMeL pattern of the looked-up form (digits are root letters); only for an exact form',
      ),
    glossEn: z.string().nullable(),
    glossUr: z.string().nullable(),
    number: z.string().nullable().describe('s, d or p; only for an exact form'),
    gender: z.string().nullable().describe('m or f; only for an exact form'),
    freq: z.number().describe('Uses in the indexed library'),
  })
  .meta({ id: 'WordAnalysis' });

const LexiconEntry = z
  .object({
    id: z.number(),
    lexicon: z.string(),
    headword: z.string(),
    root: z.string().nullable(),
    text: z.string().describe('Arabic runs sit between U+E002 and U+E003'),
    truncated: z.boolean(),
    match: z.boolean().describe('The headword is the analysed lemma'),
  })
  .meta({ id: 'LexiconEntry' });

const Occurrence = z
  .object({
    hadith: z.number(),
    number: z.union([z.number(), z.string()]).nullable(),
    book: z.object({
      slug: z.string(),
      title: z.object({ ar: z.string().nullable(), en: z.string().nullable() }),
    }),
    volume: z.number().nullable(),
    snippet: z.string().describe('The word sits between U+E000 and U+E001'),
  })
  .meta({ id: 'WordOccurrence' });

const Source = z.object({
  key: z.string(),
  name: z.string(),
  license: z.string().nullable(),
  attribution: z.string().nullable(),
  url: z.string().nullable(),
});

const Lookup = z
  .object({
    word: z.string(),
    form: z.string().describe('The word as looked up (one Arabic word, tatweel removed)'),
    via: z.enum(['form', 'norm', 'clitics', 'none']).describe('How the analysis was found'),
    analyses: z.array(Analysis).describe('Most likely first'),
    lexicon: z.array(z.object({ root: z.string(), entries: z.array(LexiconEntry) })),
    related: z.array(Analysis),
    occurrences: z.object({ total: z.number(), items: z.array(Occurrence) }),
    sources: z.array(Source),
    marks: z.object({ start: z.string(), end: z.string(), arStart: z.string(), arEnd: z.string() }),
  })
  .meta({ id: 'DictionaryLookup' });

const MARKS = { start: MARK_START, end: MARK_END, arStart: '\uE002', arEnd: '\uE003' };
const SOURCE_KEYS = ['camel-calima-msa', 'lane-lexicon'];

export interface DictionaryDeps {
  db: Db;
  meili: Meilisearch | null;
  indexPrefix: string;
  env: Record<string, string | undefined>;
}

export const dictionaryRoutes: FastifyPluginAsync<DictionaryDeps> = async (
  base,
  { db, meili, indexPrefix, env },
) => {
  const app = base.withTypeProvider<ZodTypeProvider>();

  app.get(
    '/dictionary/lookup',
    {
      schema: {
        tags: ['dictionary'],
        operationId: 'dictionaryLookup',
        summary:
          'Look up an Arabic word: lemma, root, morphology, glosses, lexicon articles, related words and occurrences',
        description:
          'The word is matched by its exact vowelled form, then without vowels, then with clitics stripped. Analyses come from CAMeL Tools (calima-msa-r13); articles from public-domain lexicons.',
        querystring: z.object({ word: z.string().trim().min(1).max(100) }),
        response: { 200: Lookup, ...errors },
      },
    },
    async (req, reply) => {
      const { form, analyses, via } = await D.analyse(db, env, req.query.word);
      const top = analyses[0];
      const key = top?.root ? rootKey(top.root) : null;
      const [lex, related, occ, sources] = await Promise.all([
        key
          ? D.lexiconEntries(db, env, key, top ? normalizeArabic(top.lemma) : null, top?.lemma)
          : { roots: [] },
        key && top ? D.relatedWords(db, env, key, top.lemmaId) : [],
        top ? D.occurrences(db, env, top.lemmaId, 0, 3) : { total: 0, items: [] },
        D.dictionarySources(db, SOURCE_KEYS),
      ]);
      publicCache(reply, { maxAge: 3600, sMaxAge: 86400 });
      return {
        word: req.query.word,
        form,
        via,
        analyses,
        lexicon: lex.roots,
        related,
        occurrences: occ,
        sources,
        marks: MARKS,
      };
    },
  );

  app.get(
    '/dictionary/search',
    {
      schema: {
        tags: ['dictionary'],
        operationId: 'dictionarySearch',
        summary:
          'Search dictionary words by Arabic (with or without vowels), root or English/Urdu meaning',
        querystring: z.object({
          q: z.string().trim().min(1).max(100),
          limit: z.coerce.number().int().min(1).max(50).default(20),
          offset: z.coerce.number().int().min(0).max(1000).default(0),
        }),
        response: {
          200: z.object({
            engine: z.enum(['meilisearch', 'postgres']),
            total: z.number(),
            hits: z.array(SearchHit),
            marks: z.object({ start: z.string(), end: z.string() }),
          }),
          ...errors,
        },
      },
    },
    async (req, reply) => {
      const res = await search(
        { db, meili },
        {
          q: req.query.q,
          scopes: ['dictionary'],
          limit: req.query.limit,
          offset: req.query.offset,
          prefix: indexPrefix,
          env,
        },
        (e) => req.log.warn({ err: e }, 'search engine unavailable; using the Postgres fallback'),
      );
      const g = res.groups[0];
      if (res.engine === 'meilisearch') publicCache(reply, { maxAge: 60, sMaxAge: 600 });
      else reply.header('cache-control', 'no-store');
      return {
        engine: res.engine,
        total: g?.total ?? 0,
        hits: g?.hits ?? [],
        marks: { start: MARK_START, end: MARK_END },
      };
    },
  );

  app.get(
    '/dictionary/occurrences',
    {
      schema: {
        tags: ['dictionary'],
        operationId: 'dictionaryOccurrences',
        summary: 'Hadith that use a lemma, in library order, with the word marked',
        querystring: z.object({
          lemma: z.coerce.number().int().positive(),
          offset: z.coerce.number().int().min(0).default(0),
          limit: z.coerce.number().int().min(1).max(50).default(20),
        }),
        response: {
          200: z.object({
            total: z.number(),
            items: z.array(Occurrence),
            marks: z.object({ start: z.string(), end: z.string() }),
          }),
          ...errors,
        },
      },
    },
    async (req, reply) => {
      const { lemma, offset, limit } = req.query;
      const entry = await D.entryById(db, env, lemma);
      if (!entry || entry.lexicon !== 'camel') throw notFound('Lemma');
      const res = await D.occurrences(db, env, lemma, offset, limit);
      publicCache(reply, { maxAge: 3600, sMaxAge: 86400 });
      return { ...res, marks: { start: MARK_START, end: MARK_END } };
    },
  );

  app.get(
    '/dictionary/entries/:id',
    {
      schema: {
        tags: ['dictionary'],
        operationId: 'dictionaryEntry',
        summary: 'One lexicon article or lemma in full, with its source',
        params: z.object({ id: z.coerce.number().int().positive() }),
        response: {
          200: LexiconEntry.extend({
            lemma: z.string(),
            pos: z.string().nullable(),
            glossEn: z.string().nullable(),
            glossUr: z.string().nullable(),
            source: Source.omit({ key: true }),
          }).meta({ id: 'DictionaryEntry' }),
          ...errors,
        },
      },
    },
    async (req, reply) => {
      const r = await D.entryById(db, env, req.params.id);
      if (!r) throw notFound('Entry');
      publicCache(reply, { maxAge: 3600, sMaxAge: 86400 });
      return {
        id: Number(r.id),
        lexicon: r.lexicon as string,
        headword: r.lemma as string,
        lemma: r.lemma as string,
        root: (r.root as string) ?? null,
        text: String(r.definition_en ?? r.definition_ar ?? ''),
        truncated: false,
        match: false,
        pos: (r.pos as string) ?? null,
        glossEn: (r.gloss_en as string) ?? null,
        glossUr: (r.gloss_ur as string) ?? null,
        source: {
          name: r.source_name as string,
          license: (r.source_license as string) ?? null,
          attribution: (r.attribution_text as string) ?? null,
          url: (r.source_url as string) ?? null,
        },
      };
    },
  );
};
