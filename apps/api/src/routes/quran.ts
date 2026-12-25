import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { ErrorBody, LangList } from '../schemas/common.js';
import {
  Ayah,
  DuaDetail,
  DuaSummary,
  QuranTranslationInfo,
  Surah,
  SurahDetail,
} from '../schemas/quran.js';
import * as q from '../services/quran.js';
import { publicCache } from '../lib/cache.js';
import { notFound } from '../lib/errors.js';
import type { RouteDeps } from './library.js';

const errors = { 400: ErrorBody, 404: ErrorBody };
const AyahQuery = z.object({
  translations: LangList.optional().describe('Translation languages, e.g. "ur,en"'),
  translators: z
    .string()
    .max(500)
    .transform((s) =>
      s
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
    )
    .optional()
    .describe('Translator names, comma separated (see /quran/translations)'),
  script: z.enum(['uthmani', 'indopak', 'simple']).default('uthmani'),
  words: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .default(false),
});
type AyahQ = z.infer<typeof AyahQuery>;
const opts = (x: AyahQ) => ({
  langs: x.translations ?? null,
  translators: x.translators ?? null,
  script: x.script,
  words: x.words,
});

export const quranRoutes: FastifyPluginAsync<RouteDeps> = async (app, { db }) => {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    '/quran/surahs',
    {
      schema: {
        tags: ['quran'],
        operationId: 'listSurahs',
        summary: 'All 114 surahs',
        response: { 200: z.object({ items: z.array(Surah) }).meta({ id: 'SurahList' }) },
      },
    },
    async (_req, reply) => {
      publicCache(reply, { maxAge: 3600, sMaxAge: 86400 });
      return { items: await q.listSurahs(db) };
    },
  );

  r.get(
    '/quran/translations',
    {
      schema: {
        tags: ['quran'],
        operationId: 'listQuranTranslations',
        summary: 'Available Quran translations',
        response: {
          200: z
            .object({ items: z.array(QuranTranslationInfo) })
            .meta({ id: 'QuranTranslationList' }),
        },
      },
    },
    async (_req, reply) => {
      publicCache(reply);
      return { items: await q.quranTranslations(db) };
    },
  );

  r.get(
    '/quran/surahs/:n',
    {
      schema: {
        tags: ['quran'],
        operationId: 'getSurah',
        summary: 'Surah with ayahs, optional translations and word-by-word',
        params: z.object({ n: z.coerce.number().int().min(1).max(114) }),
        querystring: AyahQuery,
        response: { 200: SurahDetail, ...errors },
      },
    },
    async (req, reply) => {
      const s = await q.getSurah(db, req.params.n, opts(req.query));
      if (!s) throw notFound('Surah');
      publicCache(reply, { maxAge: 3600, sMaxAge: 86400 });
      return s;
    },
  );

  r.get(
    '/quran/ayahs/:verseKey',
    {
      schema: {
        tags: ['quran'],
        operationId: 'getAyah',
        summary: 'One ayah by verse key, e.g. 2:255',
        params: z.object({ verseKey: z.string().regex(/^\d{1,3}:\d{1,3}$/) }),
        querystring: AyahQuery,
        response: { 200: Ayah, ...errors },
      },
    },
    async (req, reply) => {
      const a = await q.getAyah(db, req.params.verseKey, opts(req.query));
      if (!a) throw notFound('Ayah');
      publicCache(reply, { maxAge: 3600, sMaxAge: 86400 });
      return a;
    },
  );

  r.get(
    '/duas',
    {
      schema: {
        tags: ['duas'],
        operationId: 'listDuas',
        summary: 'Duas and ziyarat',
        querystring: z.object({ category: z.enum(['dua', 'ziyarat']).optional() }),
        response: {
          200: z.object({ items: z.array(DuaSummary) }).meta({ id: 'DuaList' }),
          400: ErrorBody,
        },
      },
    },
    async (req, reply) => {
      publicCache(reply);
      return { items: await q.listDuas(db, req.query.category) };
    },
  );

  r.get(
    '/duas/:slug',
    {
      schema: {
        tags: ['duas'],
        operationId: 'getDua',
        summary: 'One dua or ziyarat',
        params: z.object({ slug: z.string().regex(/^[a-z0-9-]+$/) }),
        querystring: z.object({ langs: LangList.optional() }),
        response: { 200: DuaDetail, ...errors },
      },
    },
    async (req, reply) => {
      const d = await q.getDua(db, req.params.slug, req.query.langs ?? null);
      if (!d) throw notFound('Dua');
      publicCache(reply);
      return d;
    },
  );
};
