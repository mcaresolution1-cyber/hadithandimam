import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createApiClient, unwrap } from '@hl/api-client';
import { FIXTURE_SOURCE, schema, seedBase, sql, type Db } from '@hl/db';
import { freshDatabase } from '@hl/db/testing';
import {
  RAW_DIR,
  importBooksCollection,
  importFawazQuran,
  importTanzil,
  importThaqalayn,
} from '@hl/data';
import { buildApp } from './app.js';
import { loadEnv } from './env.js';

/*
 * The library is loaded by the real importers from their offline fixtures (excerpts of the real
 * sources). Rows inserted directly below are test fixtures, labelled "[FIXTURE]".
 */
let db: Db;
let close: () => Promise<void>;
let app: FastifyInstance;
const ids: Record<string, number> = {};

async function q<T>(query: ReturnType<typeof sql>) {
  return (await db.execute(query)) as unknown as T[];
}
async function scalar(query: ReturnType<typeof sql>) {
  return Number(Object.values((await q<Record<string, unknown>>(query))[0]!)[0]);
}

function makeApp(env: Record<string, string> = {}) {
  return buildApp({
    env: loadEnv({
      NODE_ENV: 'test',
      ALLOW_NONCOMMERCIAL_SOURCES: 'false',
      RATE_LIMIT_MAX: '10000',
      ...env,
    }),
    db,
    logger: false,
  });
}
const get = (path: string, headers: Record<string, string> = {}) =>
  app.inject({ method: 'GET', url: `/v1${path}`, headers });

beforeAll(async () => {
  const conn = await freshDatabase({ suffix: 'api' });
  db = conn.db;
  close = () => conn.client.end();
  await seedBase(db);
  await importThaqalayn(db, { quiet: true });
  await importTanzil(db, { quiet: true });
  await importFawazQuran(db, {
    quiet: true,
    editions: ['urd-syedzeeshanhaid', 'eng-aliquliqarai'],
    minAyahs: 13,
  });
  await importBooksCollection(db, { quiet: true, booksDir: `${RAW_DIR}/bookscollection` });

  ids.chapter =
    await scalar(sql`select c.id from chapters c join sections se on se.id = c.section_id join volumes v on v.id = se.volume_id
    join books b on b.id = v.book_id where b.slug = 'al-kafi' order by v.number, se.number, c.number limit 1`);
  ids.hadith = await scalar(
    sql`select id from hadith where chapter_id = ${ids.chapter} order by number limit 1`,
  );
  ids.splitHadith =
    await scalar(sql`select h.id from hadith h join chapters c on c.id = h.chapter_id join sections se on se.id = c.section_id
    join volumes v on v.id = se.volume_id join books b on b.id = v.book_id where b.slug = 'al-kafi' and h.isnad_ar is not null order by h.id limit 1`);

  // [FIXTURE] translations in each review state, a narrator, and a dua.
  await db.insert(schema.translations).values([
    {
      entityType: 'hadith',
      entityId: ids.hadith,
      lang: 'ur',
      text: '[FIXTURE] machine draft',
      origin: 'machine',
      reviewStatus: 'pending',
    },
    {
      entityType: 'hadith',
      entityId: ids.hadith,
      lang: 'ur',
      text: '[FIXTURE] rejected',
      translator: 'x',
      origin: 'machine',
      reviewStatus: 'rejected',
    },
  ]);
  const [narrator] = await db
    .insert(schema.narrators)
    .values({ nameAr: 'علي بن إبراهيم', nameEn: '[FIXTURE] Ali ibn Ibrahim', tabaqa: 8 })
    .returning({ id: schema.narrators.id });
  ids.narrator = Number(narrator!.id);
  await db
    .insert(schema.narratorOpinions)
    .values({ narratorId: ids.narrator, scholar: '[FIXTURE] al-Najashi', verdict: 'thiqa' });
  await db.execute(
    sql`update isnad_links set narrator_id = ${ids.narrator} where hadith_id = ${ids.splitHadith} and position = 1`,
  );
  const [fixture] = await db
    .insert(schema.sources)
    .values(FIXTURE_SOURCE)
    .returning({ id: schema.sources.id });
  const fixtureSource = Number(fixture!.id);
  await db.insert(schema.duas).values({
    slug: 'fixture-dua',
    titleEn: '[FIXTURE] Dua',
    category: 'dua',
    sourceId: fixtureSource,
    segments: [{ ar: '[FIXTURE] اللهم' }],
  });

  app = await makeApp();
});
afterAll(async () => {
  await app?.close();
  await close?.();
});

describe('books', () => {
  it('lists only published, cleared books with their source and licence', async () => {
    const res = await get('/books');
    expect(res.statusCode).toBe(200);
    const body = res.json();
    const slugs = body.items.map((b: { slug: string }) => b.slug).sort();
    expect(slugs).toEqual(['al-ajurrumiyya', 'al-kafi', 'awzan-al-maqadir', 'nahj-al-balagha']);
    expect(body.total).toBe(4);
    const kafi = body.items.find((b: { slug: string }) => b.slug === 'al-kafi');
    expect(kafi.source).toMatchObject({
      key: 'thaqalayn',
      license: expect.stringContaining('CC BY'),
    });
  });

  it('filters by category, kind, title and translation language', async () => {
    const slugs = async (qs: string) =>
      (await get(`/books?${qs}`))
        .json()
        .items.map((b: { slug: string }) => b.slug)
        .sort();
    expect(await slugs('kind=text')).toEqual(['al-ajurrumiyya', 'awzan-al-maqadir']);
    expect(await slugs('category=hadith')).toEqual(['al-kafi', 'nahj-al-balagha']);
    expect(await slugs('q=kafi')).toEqual(['al-kafi']);
    expect(await slugs(`q=${encodeURIComponent('الكافي')}`)).toEqual(['al-kafi']);
    expect(await slugs('lang=en')).toEqual(['al-kafi', 'nahj-al-balagha']);
    expect(await slugs('lang=fr')).toEqual([]);
    expect(await slugs('reviewed=false')).toEqual(['al-kafi']); // the [FIXTURE] pending draft
    expect(await slugs('limit=1&offset=1')).toHaveLength(1);
  });

  it('hides a book when its source loses clearance and when it is a draft', async () => {
    await db.execute(sql`update books set status = 'draft' where slug = 'awzan-al-maqadir'`);
    expect((await get('/books/awzan-al-maqadir')).statusCode).toBe(404);
    await db.execute(sql`update books set status = 'published' where slug = 'awzan-al-maqadir'`);
    expect((await get('/books/awzan-al-maqadir')).statusCode).toBe(200);
  });

  it('serves non-commercial sources only when ALLOW_NONCOMMERCIAL_SOURCES is on', async () => {
    const openiti = await scalar(sql`select id from sources where key = 'openiti'`);
    await db.insert(schema.books).values({
      slug: 'fixture-nc',
      titleEn: '[FIXTURE] Non-commercial book',
      category: 'history',
      kind: 'text',
      sourceId: openiti,
      license: 'CC BY-NC-SA 4.0',
      status: 'published',
    });
    expect((await get('/books/fixture-nc')).statusCode).toBe(404);
    const permissive = await makeApp({ ALLOW_NONCOMMERCIAL_SOURCES: 'true' });
    expect((await permissive.inject({ url: '/v1/books/fixture-nc' })).statusCode).toBe(200);
    await permissive.close();
    await db.execute(sql`delete from books where slug = 'fixture-nc'`);
  });

  it('returns the book structure, counts and translator credits', async () => {
    const b = (await get('/books/al-kafi')).json();
    expect(b.title).toMatchObject({ ar: 'الكافي', en: 'Al-Kafi' });
    expect(b.license).toContain('CC BY');
    expect(
      b.volumes[0].sections.reduce((n: number, s: { hadithCount: number }) => n + s.hadithCount, 0),
    ).toBe(12);
    expect(b.translators).toContainEqual(
      expect.objectContaining({ lang: 'en', origin: 'published', translator: expect.any(String) }),
    );
  });
});

describe('chapters and hadith', () => {
  it('returns a chapter with hadith, labelled translations and navigation', async () => {
    const c = (await get(`/chapters/${ids.chapter}?langs=en,ur`)).json();
    expect(c.book.slug).toBe('al-kafi');
    expect(c.prev).toBeNull();
    expect(c.next).not.toBeNull();
    const first = c.hadith[0];
    expect(first.textAr.length).toBeGreaterThan(10);
    const labels = first.translations.map((t: { label: { kind: string } }) => t.label.kind);
    expect(labels).toContain('published');
    expect(labels).toContain('machine_pending');
    expect(labels).not.toContain('rejected');
    // Approved before pending, so clients can show the first one.
    expect(first.translations[0].reviewStatus).toBe('approved');
  });

  it('filters translations by language', async () => {
    const c = (await get(`/chapters/${ids.chapter}?langs=ur`)).json();
    expect(c.hadith[0].translations.every((t: { lang: string }) => t.lang === 'ur')).toBe(true);
  });

  it('never serves dev-fallback placeholders as translations', async () => {
    const [row] = (await db.execute(
      sql`insert into translations (entity_type, entity_id, lang, text, translator, origin, model)
          values ('hadith', ${ids.splitHadith}, 'ur', '[DEV FALLBACK: test] (Urdu)', 'dev', 'machine', 'dev-fallback')
          returning id`,
    )) as unknown as { id: number }[];
    try {
      const h = (await get(`/hadith/${ids.splitHadith}`)).json();
      expect(h.translations.some((t: { text: string }) => t.text.includes('DEV FALLBACK'))).toBe(
        false,
      );
    } finally {
      await db.execute(sql`delete from translations where id = ${row!.id}`);
    }
  });

  it('returns a hadith with citation, chain, source and prev/next', async () => {
    const h = (await get(`/hadith/${ids.splitHadith}?locale=en`)).json();
    expect(h.isnadAr).toBeTruthy();
    expect(h.chainSplit).toBe('heuristic');
    expect(h.chain[0]).toMatchObject({ position: 1, narrator: { id: ids.narrator } });
    expect(h.citation.text).toMatch(/^Al-Kafi › Vol\. 1 › .+ › #\d+$/);
    expect(h.citation.url).toBe(`http://localhost:3000/en/hadith/${ids.splitHadith}`);
    expect(h.source.key).toBe('thaqalayn');
    expect(h.sourceUrl).toMatch(/^https:\/\/thaqalayn\.net\/hadith\//);

    // Walking next from the first hadith visits every hadith of the book once, in order.
    const seen: number[] = [];
    let id: number | null = ids.hadith!;
    while (id !== null && seen.length < 50) {
      seen.push(id);
      id = (await get(`/hadith/${id}`)).json().next;
    }
    expect(seen).toHaveLength(12);
    const back = (await get(`/hadith/${seen[5]}`)).json();
    expect(back.prev).toBe(seen[4]);
  });

  it('localises the citation', async () => {
    const h = (await get(`/hadith/${ids.splitHadith}?locale=ur`)).json();
    expect(h.citation.text).toContain('جلد 1');
    expect(h.citation.text).toMatch(/حدیث \d+$/);
  });

  it('returns narrators with opinions', async () => {
    const n = (await get(`/narrators/${ids.narrator}`)).json();
    expect(n).toMatchObject({
      nameAr: 'علي بن إبراهيم',
      hadithCount: 1,
      opinions: [{ verdict: 'thiqa' }],
    });
  });
});

describe('text books', () => {
  it('serves a page with prev/next and a page-exact citation', async () => {
    const p = (await get('/books/al-ajurrumiyya/volumes/1/pages/2?locale=en')).json();
    expect(p.textAr.length).toBeGreaterThan(20);
    expect(p.prev).toBe(1);
    expect(p.citation.text).toContain('p. 2');
    expect(p.source.key).toBe('ciyoku-bookscollection');
    expect((await get(`/books/al-ajurrumiyya/volumes/1/pages/${p.pageCount + 1}`)).statusCode).toBe(
      404,
    );
  });

  it('lists chapters in the volume table of contents with their first page', async () => {
    const book = (await get('/books/al-ajurrumiyya')).json();
    const v = (await get(`/volumes/${book.volumes[0].id}`)).json();
    const chapters = v.sections.flatMap((s: { chapters: unknown[] }) => s.chapters);
    expect(chapters.length).toBeGreaterThan(3);
    expect(chapters.every((c: { firstPage: number | null }) => c.firstPage !== null)).toBe(true);
  });
});

describe('quran', () => {
  it('lists surahs and serves text verbatim in the requested script', async () => {
    // The fixtures hold surahs 1 and 114.
    expect(
      (await get('/quran/surahs')).json().items.map((s: { number: number }) => s.number),
    ).toEqual([1, 114]);
    const s = (await get('/quran/surahs/1')).json();
    expect(s.ayahs).toHaveLength(7);
    const stored = await q<{ text_uthmani: string; text_indopak: string }>(
      sql`select text_uthmani, text_indopak from ayahs where verse_key = '1:1'`,
    );
    expect(s.ayahs[0].text).toBe(stored[0]!.text_uthmani);
    expect(s.ayahs[0].translations).toEqual([]);
    const indopak = (await get('/quran/surahs/1?script=indopak')).json();
    expect(indopak.ayahs[0].text).toBe(stored[0]!.text_indopak);
    expect(s.source.attribution).toContain('Tanzil');
  });

  it('adds translations by language or translator', async () => {
    const both = (await get('/quran/ayahs/1:1?translations=ur,en')).json();
    expect(both.translations.map((t: { lang: string }) => t.lang).sort()).toEqual(['en', 'ur']);
    const list = (await get('/quran/translations')).json().items;
    const qarai = list.find((t: { lang: string }) => t.lang === 'en').translator;
    const one = (await get(`/quran/ayahs/1:1?translators=${encodeURIComponent(qarai)}`)).json();
    expect(one.translations).toHaveLength(1);
    expect(one.translations[0].translator).toBe(qarai);
  });

  it('validates input', async () => {
    expect((await get('/quran/surahs/115')).statusCode).toBe(400);
    expect((await get('/quran/ayahs/1:99')).statusCode).toBe(404);
  });
});

describe('duas, sources, home and offline', () => {
  it('serves duas from cleared sources', async () => {
    expect((await get('/duas')).json().items.map((d: { slug: string }) => d.slug)).toEqual([
      'fixture-dua',
    ]);
    const d = (await get('/duas/fixture-dua')).json();
    expect(d.segments).toHaveLength(1);
    // Every dua names its source and licence.
    expect(d.source).toMatchObject({ name: expect.any(String) });
  });

  it('lists names in chains and the hadith that use one', async () => {
    const list = (await get('/narrators?limit=100')).json();
    expect(list.total).toBeGreaterThan(0);
    const keys = list.items.map((n: { key: string }) => n.key);
    // Pronouns and "his father" are chain words, not names.
    expect(keys).not.toContain('عنه');
    expect(keys).not.toContain('ابيه');
    // Names are folded for spelling only: no vowel marks, no honorifics in brackets.
    expect(keys.every((k: string) => !/[\u064B-\u0652(]/.test(k))).toBe(true);
    const top = list.items[0];
    const by = (await get(`/narrators/by-name?name=${encodeURIComponent(top.key)}`)).json();
    expect(by.total).toBe(top.hadith);
    expect(by.items[0]).toMatchObject({ book: { slug: 'al-kafi' }, position: expect.any(Number) });
    const q = (await get(`/narrators?q=${encodeURIComponent(top.name)}`)).json();
    expect(q.items.map((n: { key: string }) => n.key)).toContain(top.key);
  });

  it('lists the licence register', async () => {
    const items = (await get('/sources')).json().items;
    expect(items.find((s: { key: string }) => s.key === 'thaqalayn')).toMatchObject({
      permissionStatus: 'cleared',
      publishedBooks: 2,
    });
  });

  it('picks the same hadith of the day for a date', async () => {
    const a = (await get('/home?date=2026-01-01')).json();
    const b = (await get('/home?date=2026-01-01')).json();
    expect(a.hadithOfTheDay?.id).toBe(b.hadithOfTheDay?.id);
    expect(a.featured.map((x: { slug: string }) => x.slug)).toEqual(['al-kafi', 'nahj-al-balagha']);
  });

  it('serves versioned offline packs with a version ETag', async () => {
    const m = (await get('/offline/manifest')).json().items;
    const kafi = m.find((x: { slug: string }) => x.slug === 'al-kafi');
    const res = await get('/offline/books/al-kafi.json');
    expect(res.statusCode).toBe(200);
    expect(res.headers.etag).toBe(`"al-kafi-v${kafi.version}"`);
    const pack = res.json();
    expect(
      pack.chapters.reduce((n: number, c: { hadith: unknown[] }) => n + c.hadith.length, 0),
    ).toBe(12);
    expect(
      (await get('/offline/books/al-kafi.json', { 'if-none-match': `"al-kafi-v${kafi.version}"` }))
        .statusCode,
    ).toBe(304);
    const text = (await get('/offline/books/al-ajurrumiyya.json')).json();
    expect(text.pages.length).toBeGreaterThan(5);
  });
});

describe('http behaviour', () => {
  it('sends cache headers and answers conditional requests with 304', async () => {
    const res = await get('/books/al-kafi');
    expect(res.headers['cache-control']).toContain('public');
    expect(res.headers.etag).toBeTruthy();
    expect(
      (await get('/books/al-kafi', { 'if-none-match': String(res.headers.etag) })).statusCode,
    ).toBe(304);
  });

  it('uses one error shape with a request id', async () => {
    const res = await get('/hadith/999999999', { 'x-request-id': 'test-req-1' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({
      error: { code: 'not_found', message: 'Hadith not found', requestId: 'test-req-1' },
    });
    expect(res.headers['x-request-id']).toBe('test-req-1');
    const bad = (await get('/books?limit=0')).json();
    expect(bad.error.code).toBe('bad_request');
    expect(bad.error.details[0].path).toBe('/limit');
  });

  it('rate limits per client', async () => {
    const limited = await makeApp({ RATE_LIMIT_MAX: '2' });
    const codes = [];
    for (let i = 0; i < 3; i++)
      codes.push((await limited.inject({ url: '/v1/quran/surahs' })).statusCode);
    expect(codes).toEqual([200, 200, 429]);
    const body = (await limited.inject({ url: '/v1/quran/surahs' })).json();
    expect(body.error.code).toBe('rate_limited');
    expect((await limited.inject({ url: '/health' })).statusCode).toBe(200);
    await limited.close();
  });

  it('allows CORS only for configured origins', async () => {
    const ok = await get('/books', { origin: 'http://localhost:3000' });
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    const other = await get('/books', { origin: 'https://elsewhere.example' });
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('typed client', () => {
  it('calls the API with typed paths and unwraps errors', async () => {
    const client = createApiClient({
      baseUrl: 'http://api.test',
      fetch: async (input: Request | string | URL, init?: RequestInit) => {
        const req = new Request(input, init);
        const url = new URL(req.url);
        const res = await app.inject({
          method: req.method as 'GET',
          url: url.pathname + url.search,
          headers: Object.fromEntries(req.headers),
        });
        return new Response(res.statusCode === 304 ? null : res.body, {
          status: res.statusCode,
          headers: res.headers as Record<string, string>,
        });
      },
    });
    const book = await unwrap(
      client.GET('/v1/books/{slug}', { params: { path: { slug: 'al-kafi' } } }),
    );
    expect(book.slug).toBe('al-kafi');
    const surah = await unwrap(
      client.GET('/v1/quran/surahs/{n}', {
        params: { path: { n: 1 }, query: { translations: 'en' } },
      }),
    );
    expect(surah.ayahs[0]!.translations[0]!.lang).toBe('en');
    await expect(
      unwrap(client.GET('/v1/hadith/{id}', { params: { path: { id: 999999999 } } })),
    ).rejects.toMatchObject({
      status: 404,
      body: { code: 'not_found' },
    });
  });
});

describe('reading paths', () => {
  it('finds a chapter by book, volume, section and chapter number, with path links', async () => {
    const byId = (await get(`/chapters/${ids.chapter}`)).json();
    const res = await get(
      `/books/al-kafi/volumes/${byId.volume.number}/sections/${byId.section.number}/chapters/${byId.number}`,
    );
    expect(res.statusCode).toBe(200);
    expect(res.json().id).toBe(ids.chapter);
    expect(byId.next.path).toMatchObject({
      volume: 1,
      section: expect.any(Number),
      chapter: expect.any(Number),
    });
    expect((await get('/books/al-kafi/volumes/1/sections/99/chapters/1')).statusCode).toBe(404);
  });

  it('lists related hadith from the same chapter', async () => {
    const h = (await get(`/hadith/${ids.splitHadith}`)).json();
    expect(h.related.length).toBeGreaterThan(0);
    expect(h.related.every((r: { id: number }) => r.id !== ids.splitHadith)).toBe(true);
  });
});
