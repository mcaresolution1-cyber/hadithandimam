import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { FIXTURE_SOURCE, schema, seedBase, type Db } from '@hl/db';
import { freshDatabase } from '@hl/db/testing';
import { RAW_DIR, importBooksCollection, importTanzil, importThaqalayn } from '@hl/data';
import { indexName, meiliClient, reindexAll, SCOPES, MARK_START, MARK_END } from '@hl/search';
import { buildApp } from './app.js';
import { loadEnv } from './env.js';

/*
 * Search over the importers' offline fixtures (excerpts of the real sources), indexed into a
 * throwaway index prefix. Rows inserted below are labelled "[FIXTURE]".
 */
const PREFIX = `test_${process.pid}_${Date.now() % 100000}`;
const meili = meiliClient(
  process.env.MEILI_HOST ?? 'http://localhost:7700',
  process.env.MEILI_MASTER_KEY ?? 'dev-master-key-change-me-0123456789',
);
const meiliUp = await meili.isHealthy().catch(() => false);
let db: Db;
let close: () => Promise<void>;
let app: FastifyInstance;
let fallback: FastifyInstance;

const env = loadEnv({
  NODE_ENV: 'test',
  ALLOW_NONCOMMERCIAL_SOURCES: 'false',
  RATE_LIMIT_MAX: '10000',
  MEILI_INDEX_PREFIX: PREFIX,
});
const get = (a: FastifyInstance, qs: string) =>
  a.inject({ method: 'GET', url: `/v1/search?${qs}` });
const group = (
  body: {
    groups: {
      scope: string;
      total: number;
      hits: { snippets: { text: string }[]; target: Record<string, unknown> }[];
    }[];
  },
  scope: string,
) => body.groups.find((g) => g.scope === scope);

beforeAll(async () => {
  const conn = await freshDatabase({ suffix: 'search' });
  db = conn.db;
  close = () => conn.client.end();
  await seedBase(db);
  await importThaqalayn(db, { quiet: true });
  await importTanzil(db, { quiet: true });
  await importBooksCollection(db, { quiet: true, booksDir: `${RAW_DIR}/bookscollection` });
  // [FIXTURE] an unpublished book with a distinctive word: must never be indexed.
  const [src] = await db
    .insert(schema.sources)
    .values(FIXTURE_SOURCE)
    .returning({ id: schema.sources.id });
  const [book] = await db
    .insert(schema.books)
    .values({
      slug: 'fixture-draft',
      titleEn: '[FIXTURE] Draft',
      kind: 'structured',
      category: 'hadith',
      status: 'draft',
      sourceId: src!.id,
      license: 'CC0',
    })
    .returning({ id: schema.books.id });
  const [vol] = await db.insert(schema.volumes).values({ bookId: book!.id, number: 1 }).returning();
  const [sec] = await db
    .insert(schema.sections)
    .values({ volumeId: vol!.id, number: 1 })
    .returning();
  const [ch] = await db
    .insert(schema.chapters)
    .values({ sectionId: sec!.id, number: 1, titleEn: '[FIXTURE]' })
    .returning();
  await db.insert(schema.hadith).values({
    chapterId: ch!.id,
    number: 1,
    textArFull: 'زنزفيلق',
    textArNorm: 'زنزفيلق',
    matnAr: 'زنزفيلق',
  });

  if (meiliUp)
    await reindexAll(db, meili, { prefix: PREFIX, env: { ALLOW_NONCOMMERCIAL_SOURCES: 'false' } });
  app = await buildApp({ env, db, logger: false, meili: meiliUp ? meili : null });
  fallback = await buildApp({ env, db, logger: false, meili: null });
}, 240_000);

afterAll(async () => {
  await app?.close();
  await fallback?.close();
  if (meiliUp) for (const s of SCOPES) await meili.deleteIndexIfExists(indexName(s, PREFIX));
  await close?.();
});

describe.skipIf(!meiliUp)('search with Meilisearch', () => {
  it('finds Arabic text with or without diacritics and highlights the original', async () => {
    const plain = (await get(app, `q=${encodeURIComponent('العلم')}&scope=hadith`)).json();
    const voweled = (await get(app, `q=${encodeURIComponent('الْعِلْمَ')}&scope=hadith`)).json();
    expect(plain.engine).toBe('meilisearch');
    const g = group(plain, 'hadith')!;
    expect(g.total).toBeGreaterThan(0);
    expect(group(voweled, 'hadith')!.total).toBe(g.total);
    const snip = g.hits[0]!.snippets[0]!.text;
    expect(snip).toContain(MARK_START);
    expect(snip).toContain(MARK_END);
    expect(snip).toMatch(/[\u064B-\u0652]/); // shows the vowelled original
    expect(g.hits[0]!.target.book).toBe('al-kafi');
    expect(plain.marks).toEqual({ start: MARK_START, end: MARK_END });
  });

  it('unifies alef forms and searches translations', async () => {
    const a = (await get(app, `q=${encodeURIComponent('إذا')}&scope=hadith`)).json();
    const b = (await get(app, `q=${encodeURIComponent('اذا')}&scope=hadith`)).json();
    expect(group(a, 'hadith')!.total).toBe(group(b, 'hadith')!.total);
    const en = (await get(app, 'q=knowledge&scope=hadith')).json();
    expect(group(en, 'hadith')!.total).toBeGreaterThan(0);
    expect(
      group(en, 'hadith')!.hits[0]!.snippets.some((s) =>
        s.text.toLowerCase().includes(`${MARK_START}knowledge`),
      ),
    ).toBe(true);
  });

  it('groups by scope and searches the Quran', async () => {
    const r = (await get(app, `q=${encodeURIComponent('الحمد لله رب العالمين')}`)).json();
    expect(r.groups.map((g: { scope: string }) => g.scope)).toEqual([...SCOPES]);
    expect(group(r, 'quran')!.hits[0]!.target).toMatchObject({ surah: 1, ayah: 2 });
  });

  it('exact phrase narrows the results', async () => {
    const loose = group(
      (await get(app, `q=${encodeURIComponent('قال الله')}&scope=hadith`)).json(),
      'hadith',
    )!.total;
    const exact = group(
      (await get(app, `q=${encodeURIComponent('قال الله')}&scope=hadith&phrase=true`)).json(),
      'hadith',
    )!.total;
    expect(exact).toBeLessThanOrEqual(loose);
  });

  it('filters by book and drops scopes the filter cannot apply to', async () => {
    const r = (await get(app, `q=${encodeURIComponent('الله')}&book=al-kafi`)).json();
    expect(r.groups.map((g: { scope: string }) => g.scope).sort()).toEqual([
      'books',
      'hadith',
      'pages',
    ]);
    for (const h of group(r, 'hadith')!.hits) expect(h.target.book).toBe('al-kafi');
    const none = (
      await get(app, `q=${encodeURIComponent('الله')}&book=no-such-book&scope=hadith`)
    ).json();
    expect(group(none, 'hadith')!.total).toBe(0);
  });

  it('pages through one scope', async () => {
    const p1 = (await get(app, `q=${encodeURIComponent('الله')}&scope=hadith&limit=2`)).json();
    const p2 = (
      await get(app, `q=${encodeURIComponent('الله')}&scope=hadith&limit=2&offset=2`)
    ).json();
    expect(group(p1, 'hadith')!.hits[0]!.target.hadith).not.toBe(
      group(p2, 'hadith')!.hits[0]!.target.hadith,
    );
  });

  it('never indexes unpublished books', async () => {
    const r = (await get(app, `q=${encodeURIComponent('زنزفيلق')}&scope=hadith`)).json();
    expect(group(r, 'hadith')!.total).toBe(0);
  });

  it('is cacheable for a short time', async () => {
    const res = await get(app, 'q=knowledge&scope=books');
    expect(res.headers['cache-control']).toContain('max-age=60');
  });
});

describe('search fallback (Postgres)', () => {
  it('answers when the engine is unavailable', async () => {
    const r = await get(fallback, `q=${encodeURIComponent('الْعِلْمَ')}&scope=hadith`);
    expect(r.statusCode).toBe(200);
    const body = r.json();
    expect(body.engine).toBe('postgres');
    expect(group(body, 'hadith')!.total).toBeGreaterThan(0);
    expect(r.headers['cache-control']).toBe('no-store');
  });

  it('falls back when Meilisearch is down', async () => {
    const dead = await buildApp({
      env,
      db,
      logger: false,
      meili: meiliClient('http://127.0.0.1:9', 'x'),
    });
    const body = (await get(dead, 'q=knowledge&scope=hadith')).json();
    expect(body.engine).toBe('postgres');
    expect(group(body, 'hadith')!.total).toBeGreaterThan(0);
    await dead.close();
  });

  it('applies the licence rule too', async () => {
    const body = (await get(fallback, `q=${encodeURIComponent('زنزفيلق')}&scope=hadith`)).json();
    expect(group(body, 'hadith')!.total).toBe(0);
  });
});

describe('search validation', () => {
  it('rejects empty queries, unknown scopes and offset across scopes', async () => {
    expect((await get(fallback, 'q=')).statusCode).toBe(400);
    expect((await get(fallback, 'q=x&scope=nope')).statusCode).toBe(400);
    expect((await get(fallback, 'q=x&offset=5')).statusCode).toBe(400);
    expect((await get(fallback, 'q=x&grade=great')).statusCode).toBe(400);
  });
});
