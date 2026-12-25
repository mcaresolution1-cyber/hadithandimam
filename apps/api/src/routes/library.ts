import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '@hl/db';
import { LOCALES } from '@hl/shared';
import { ErrorBody, IdParam, LangList, Page } from '../schemas/common.js';
import {
  BookCategory,
  BookDetail,
  BookKind,
  BookPage,
  BookSummary,
  ChapterDetail,
  HadithBrief,
  HadithDetail,
  NarratorDetail,
  SourceInfo,
  VolumeDetail,
} from '../schemas/library.js';
import * as lib from '../services/library.js';
import * as N from '../services/narrators.js';
import { publicCache, responseCache, type ResponseCache } from '../lib/cache.js';
import { notFound } from '../lib/errors.js';

export interface RouteDeps {
  db: Db;
  cfg: lib.ServiceConfig;
  /** Server cache for costly public reads (book detail). */
  cache?: ResponseCache;
}

const Locale = z.enum(LOCALES).default('en');
const errors = { 400: ErrorBody, 404: ErrorBody };
const boolish = z.enum(['true', 'false']).transform((v) => v === 'true');

export const libraryRoutes: FastifyPluginAsync<RouteDeps> = async (app, o) => {
  const { db, cfg } = o;
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    '/books',
    {
      schema: {
        tags: ['library'],
        operationId: 'listBooks',
        summary: 'List published books',
        querystring: z.object({
          category: BookCategory.optional(),
          kind: BookKind.optional(),
          author: z.coerce.number().int().positive().optional(),
          century: z.coerce.number().int().positive().optional(),
          lang: z
            .string()
            .regex(/^[a-z]{2}$/)
            .optional()
            .describe('Books that have text in this language'),
          has_audio: boolish.optional(),
          reviewed: boolish.optional().describe('true: no translations pending review'),
          q: z.string().min(1).max(100).optional().describe('Title search'),
          limit: z.coerce.number().int().min(1).max(200).default(50),
          offset: z.coerce.number().int().min(0).default(0),
        }),
        response: { 200: Page(BookSummary).meta({ id: 'BookList' }), 400: ErrorBody },
      },
    },
    async (req, reply) => {
      const q = req.query;
      publicCache(reply);
      return lib.listBooks(
        db,
        { ...q, hasAudio: q.has_audio, reviewed: q.reviewed, limit: q.limit, offset: q.offset },
        cfg,
      );
    },
  );

  r.get(
    '/books/:slug',
    {
      schema: {
        tags: ['library'],
        operationId: 'getBook',
        summary: 'Book with volumes, sections, counts, translators, source and licence',
        params: z.object({ slug: z.string().regex(/^[a-z0-9-]+$/) }),
        response: { 200: BookDetail, ...errors },
      },
    },
    async (req, reply) => {
      const b = await (o.cache ?? responseCache()).wrap(`book:${req.params.slug}`, 3600, () =>
        lib.getBook(db, req.params.slug, cfg),
      );
      if (!b) throw notFound('Book');
      publicCache(reply);
      return b;
    },
  );

  r.get(
    '/books/:slug/volumes/:volume/pages/:page',
    {
      schema: {
        tags: ['library'],
        operationId: 'getBookPage',
        summary: 'One page of a text book, with page-exact citation',
        params: z.object({
          slug: z.string().regex(/^[a-z0-9-]+$/),
          volume: z.coerce.number().int().positive(),
          page: z.coerce.number().int().positive(),
        }),
        querystring: z.object({ locale: Locale }),
        response: { 200: BookPage, ...errors },
      },
    },
    async (req, reply) => {
      const p = await lib.getBookPage(
        db,
        req.params.slug,
        req.params.volume,
        req.params.page,
        req.query.locale,
        cfg,
      );
      if (!p) throw notFound('Page');
      publicCache(reply);
      return p;
    },
  );

  r.get(
    '/books/:slug/volumes/:volume/sections/:section/chapters/:chapter',
    {
      schema: {
        tags: ['library'],
        operationId: 'getChapterByPath',
        summary: 'Chapter by its reading path (book, volume, section and chapter numbers)',
        params: z.object({
          slug: z.string().regex(/^[a-z0-9-]+$/),
          volume: z.coerce.number().int().positive(),
          section: z.coerce.number().int().nonnegative(),
          chapter: z.coerce.number().int().nonnegative(),
        }),
        querystring: z.object({ langs: LangList.optional() }),
        response: { 200: ChapterDetail, ...errors },
      },
    },
    async (req, reply) => {
      const p = req.params;
      const id = await lib.chapterIdByPath(db, p.slug, p.volume, p.section, p.chapter, cfg);
      const c = id
        ? await lib.getChapter(db, id, req.query.langs?.filter((l) => l !== 'ar') ?? null, cfg)
        : null;
      if (!c) throw notFound('Chapter');
      publicCache(reply);
      return c;
    },
  );

  r.get(
    '/volumes/:id',
    {
      schema: {
        tags: ['library'],
        operationId: 'getVolume',
        summary: 'Volume table of contents',
        params: IdParam,
        response: { 200: VolumeDetail, ...errors },
      },
    },
    async (req, reply) => {
      const v = await lib.getVolume(db, req.params.id, cfg);
      if (!v) throw notFound('Volume');
      publicCache(reply);
      return v;
    },
  );

  r.get(
    '/chapters/:id',
    {
      schema: {
        tags: ['library'],
        operationId: 'getChapter',
        summary: 'Chapter with its hadith and translations',
        params: IdParam,
        querystring: z.object({
          langs: LangList.optional().describe(
            'Translation languages, e.g. "ur,en". Arabic is always included.',
          ),
        }),
        response: { 200: ChapterDetail, ...errors },
      },
    },
    async (req, reply) => {
      const c = await lib.getChapter(
        db,
        req.params.id,
        req.query.langs?.filter((l) => l !== 'ar') ?? null,
        cfg,
      );
      if (!c) throw notFound('Chapter');
      publicCache(reply);
      return c;
    },
  );

  r.get(
    '/hadith/:id',
    {
      schema: {
        tags: ['library'],
        operationId: 'getHadith',
        summary:
          'Hadith with isnad, matn, labelled translations, gradings, chain, citation and prev/next',
        params: IdParam,
        querystring: z.object({ langs: LangList.optional(), locale: Locale }),
        response: { 200: HadithDetail, ...errors },
      },
    },
    async (req, reply) => {
      const h = await lib.getHadith(
        db,
        req.params.id,
        req.query.langs?.filter((l) => l !== 'ar') ?? null,
        req.query.locale,
        cfg,
      );
      if (!h) throw notFound('Hadith');
      publicCache(reply);
      return h;
    },
  );

  const TitlesZ = z.object({
    ar: z.string().nullable(),
    en: z.string().nullable(),
    ur: z.string().nullable(),
  });

  r.get(
    '/narrators',
    {
      schema: {
        tags: ['library'],
        operationId: 'listChainNames',
        summary: 'Names in the chains of transmission, most-cited first',
        description:
          'Names exactly as the books write them in chains, folded only for spelling (vowel marks, ' +
          'honorifics in brackets, hamza forms). They are not identified with narrator records: ' +
          'two spellings may be one person, and one spelling may be two.',
        querystring: z.object({
          q: z.string().trim().max(100).optional().describe('Part of a name, in Arabic'),
          offset: z.coerce.number().int().min(0).max(20000).default(0),
          limit: z.coerce.number().int().min(1).max(100).default(50),
        }),
        response: {
          200: z
            .object({
              total: z.number(),
              items: z.array(
                z.object({
                  key: z.string().describe('Folded name; pass it to /narrators/by-name'),
                  name: z.string().describe('The shortest spelling found, without honorifics'),
                  hadith: z.number().describe('Hadith whose chain has this name'),
                }),
              ),
            })
            .meta({ id: 'ChainNameList' }),
          400: ErrorBody,
        },
      },
    },
    async (req, reply) => {
      publicCache(reply);
      return N.chainNames(db, cfg.env ?? {}, req.query);
    },
  );

  r.get(
    '/narrators/by-name',
    {
      schema: {
        tags: ['library'],
        operationId: 'hadithByChainName',
        summary: 'Hadith whose chain has a name, in library order',
        querystring: z.object({
          name: z.string().trim().min(2).max(200),
          offset: z.coerce.number().int().min(0).max(100000).default(0),
          limit: z.coerce.number().int().min(1).max(50).default(20),
        }),
        response: {
          200: z
            .object({
              total: z.number(),
              items: z.array(
                z.object({
                  hadith: z.number(),
                  number: z.number().nullable(),
                  position: z.number().describe('Place of the name in the chain, from 1'),
                  book: z.object({ slug: z.string(), title: TitlesZ }),
                  volume: z.number().nullable(),
                  snippet: z.string().describe('Start of the chain'),
                }),
              ),
            })
            .meta({ id: 'ChainNameHadith' }),
          400: ErrorBody,
        },
      },
    },
    async (req, reply) => {
      publicCache(reply);
      return N.hadithByChainName(db, cfg.env ?? {}, req.query.name, req.query);
    },
  );

  r.get(
    '/narrators/:id',
    {
      schema: {
        tags: ['library'],
        operationId: 'getNarrator',
        summary: 'Narrator biography and opinions',
        params: IdParam,
        response: { 200: NarratorDetail, ...errors },
      },
    },
    async (req, reply) => {
      const n = await lib.getNarrator(db, req.params.id);
      if (!n) throw notFound('Narrator');
      publicCache(reply);
      return n;
    },
  );

  r.get(
    '/sources',
    {
      schema: {
        tags: ['library'],
        operationId: 'listSources',
        summary: 'Licence register and credits',
        response: { 200: z.object({ items: z.array(SourceInfo) }).meta({ id: 'SourceList' }) },
      },
    },
    async (_req, reply) => {
      publicCache(reply);
      return { items: await lib.listSources(db, cfg) };
    },
  );

  r.get(
    '/home',
    {
      schema: {
        tags: ['library'],
        operationId: 'getHome',
        summary: 'Home screen: hadith of the day and featured books',
        querystring: z.object({
          date: z.iso.date().optional().describe('Defaults to today (UTC)'),
          locale: Locale,
          langs: LangList.optional(),
        }),
        response: {
          200: z
            .object({
              date: z.string(),
              hadithOfTheDay: HadithDetail.nullable(),
              featured: z.array(BookSummary),
              continueReading: z
                .array(z.unknown())
                .describe('Filled for signed-in users (milestone 6)'),
            })
            .meta({ id: 'Home' }),
          400: ErrorBody,
        },
      },
    },
    async (req, reply) => {
      const date = req.query.date ?? new Date().toISOString().slice(0, 10);
      const id = await lib.hadithOfTheDayId(db, date, cfg);
      const [hadithOfTheDay, featured] = await Promise.all([
        id ? lib.getHadith(db, id, req.query.langs ?? ['en', 'ur'], req.query.locale, cfg) : null,
        lib.featuredBooks(db, cfg),
      ]);
      publicCache(reply, { maxAge: 300, sMaxAge: 900 });
      return { date, hadithOfTheDay, featured, continueReading: [] };
    },
  );

  // Offline packs are versioned by books.content_version; clients compare with the manifest.
  r.get(
    '/offline/manifest',
    {
      schema: {
        tags: ['offline'],
        operationId: 'getOfflineManifest',
        summary: 'Versions of every downloadable book',
        response: {
          200: z
            .object({
              items: z.array(
                z.object({
                  slug: z.string(),
                  version: z.number().int(),
                  kind: BookKind,
                  volumes: z.number().int(),
                  updatedAt: z.string(),
                }),
              ),
            })
            .meta({ id: 'OfflineManifest' }),
        },
      },
    },
    async (_req, reply) => {
      publicCache(reply, { maxAge: 60, sMaxAge: 300 });
      return { items: await lib.offlineManifest(db, cfg) };
    },
  );

  r.get(
    '/offline/books/:file',
    {
      schema: {
        tags: ['offline'],
        operationId: 'getOfflinePack',
        summary: 'Versioned offline pack: /offline/books/{slug}.json (optionally ?volume=n)',
        params: z.object({ file: z.string().regex(/^[a-z0-9-]+\.json$/) }),
        querystring: z.object({ volume: z.coerce.number().int().positive().optional() }),
        response: {
          200: z
            .object({
              format: z.literal(1),
              slug: z.string(),
              version: z.number().int(),
              volume: z.number().int().nullable(),
              generatedAt: z.string(),
              book: BookDetail,
              chapters: z.array(
                z.object({
                  id: z.number().int(),
                  sectionId: z.number().int(),
                  volume: z.number().int(),
                  number: z.number().int(),
                  title: z.object({
                    ar: z.string().nullable(),
                    en: z.string().nullable(),
                    ur: z.string().nullable(),
                  }),
                  hadith: z.array(HadithBrief),
                }),
              ),
              pages: z.array(
                z.object({
                  volume: z.number().int(),
                  pageNo: z.number().int(),
                  chapterId: z.number().int().nullable(),
                  textAr: z.string(),
                }),
              ),
            })
            .meta({ id: 'OfflinePack' }),
          ...errors,
        },
      },
    },
    async (req, reply) => {
      const slug = req.params.file.replace(/\.json$/, '');
      const version = await lib.bookVersion(db, slug, cfg);
      if (version === null) throw notFound('Book');
      // Content only changes when the version does, so the pack can be cached for a long time.
      const tag = `"${slug}-v${version}${req.query.volume ? `-${req.query.volume}` : ''}"`;
      reply.header('cache-control', 'public, max-age=86400, s-maxage=604800');
      reply.header('etag', tag);
      if (req.headers['if-none-match'] === tag) return reply.code(304).send(undefined as never);
      const pack = await lib.offlinePack(db, slug, req.query.volume, cfg);
      if (pack === null) throw notFound('Book');
      if (pack === undefined) throw notFound('Volume');
      return pack as never;
    },
  );
};
