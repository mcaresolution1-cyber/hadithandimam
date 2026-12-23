import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { seedBase, sql, type Db } from '@hl/db';
import { freshDatabase } from '@hl/db/testing';
import {
  RAW_DIR,
  buildWordIndex,
  fillTranslit,
  importLane,
  importThaqalayn,
  type Analyser,
} from '@hl/data';
import { MARK_START } from '@hl/search';
import { normalizeArabic } from '@hl/shared';
import { buildApp } from './app.js';
import { loadEnv } from './env.js';
import { cliticVariants, vowelKey } from './services/dictionary.js';

/*
 * Dictionary over the importers' offline fixtures: Al-Kafi rows (Thaqalayn) and the Lane
 * articles for the roots علم and قول. The analyser below is a TEST STUB, not data: it knows two
 * lemmas (glosses marked [FIXTURE]) and calls every other word its own lemma, so the API can be
 * tested without Python. Real analyses come from CAMeL Tools.
 */
const stub: Analyser = async (forms) =>
  forms.map((form) => {
    const plain = normalizeArabic(form).replace(/^(و|ف)?(ب|ل)?ال/, '');
    if (plain === 'علم')
      return {
        form,
        lex: 'عِلْم',
        root: 'ع.ل.م',
        pos: 'noun',
        gloss: '[FIXTURE] knowledge',
        num: 's',
        gen: 'm',
      };
    if (plain === 'قال')
      return { form, lex: 'قال', root: 'ق.#.ل', pos: 'verb', gloss: '[FIXTURE] said' };
    return { form, lex: plain, root: null, pos: 'noun', gloss: null };
  });

let db: Db;
let close: () => Promise<void>;
let app: FastifyInstance;
const env = loadEnv({
  NODE_ENV: 'test',
  RATE_LIMIT_MAX: '10000',
  ALLOW_NONCOMMERCIAL_SOURCES: 'false',
});
const get = (url: string) => app.inject({ method: 'GET', url });
const lookup = (word: string) => get(`/v1/dictionary/lookup?word=${encodeURIComponent(word)}`);

beforeAll(async () => {
  const conn = await freshDatabase({ suffix: 'dictionary' });
  db = conn.db;
  close = () => conn.client.end();
  await seedBase(db);
  await importThaqalayn(db, { quiet: true });
  await importLane(db, { dir: `${RAW_DIR}/lane`, quiet: true });
  await buildWordIndex(db, { analyser: stub, quiet: true });
  await fillTranslit(db);
  app = await buildApp({ env, db, logger: false, meili: null });
}, 240_000);

afterAll(async () => {
  await app?.close();
  await close?.();
});

describe('dictionary lookup', () => {
  it('finds the lemma, root, Lane article and uses of a vowelled word', async () => {
    const res = await lookup('الْعِلْمِ');
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.analyses[0]).toMatchObject({ lemma: 'عِلْم', root: 'علم', pos: 'noun', number: 's' });
    const lane = body.lexicon.flatMap((r: { entries: unknown[] }) => r.entries);
    expect(body.lexicon.map((r: { root: string }) => r.root)).toEqual(['علم']);
    // The article that treats the noun is marked, and comes back in full.
    const match = lane.filter((e: { match: boolean }) => e.match);
    expect(match).toHaveLength(1);
    expect(vowelKey(match[0].headword)).toBe('عِلْم');
    expect(match[0].truncated).toBe(false);
    expect(body.occurrences.total).toBeGreaterThan(0);
    expect(body.occurrences.items[0].snippet).toContain(MARK_START);
    expect(body.sources.map((s: { key: string }) => s.key)).toEqual([
      'camel-calima-msa',
      'lane-lexicon',
    ]);
    expect(body.sources.every((s: { license: string | null }) => s.license)).toBe(true);
    expect(res.headers['cache-control']).toContain('public');
  });

  it('strips clitics from words it has never seen', async () => {
    const body = (await lookup('وبعلمكم')).json();
    expect(body.via).toBe('clitics');
    expect(body.analyses[0].lemma).toBe('عِلْم');
    expect(cliticVariants('وبالعلم')).toContain('علم');
    expect(cliticVariants('رحمتها')).toContain('رحمه');
  });

  it('matches weak roots to their Lane article (قال → قول)', async () => {
    const body = (await lookup('قَالَ')).json();
    expect(body.analyses[0].root).toBe('ق#ل');
    expect(body.lexicon.map((r: { root: string }) => r.root)).toContain('قول');
  });

  it('answers unknown words with an empty entry and rejects empty input', async () => {
    const body = (await lookup('xyz')).json();
    expect(body).toMatchObject({ analyses: [], lexicon: [], via: 'none' });
    expect((await get('/v1/dictionary/lookup?word=')).statusCode).toBe(400);
  });

  it('hides lexicons whose licence is not cleared', async () => {
    await db.execute(
      sql`update sources set permission_status = 'pending' where key = 'lane-lexicon'`,
    );
    try {
      const body = (await lookup('الْعِلْمِ')).json();
      expect(body.analyses[0].lemma).toBe('عِلْم');
      expect(body.lexicon).toEqual([]);
      const [lane] = (await db.execute(
        sql`select id from dictionary_entries where lexicon = 'lane' limit 1`,
      )) as unknown as { id: number }[];
      expect((await get(`/v1/dictionary/entries/${lane!.id}`)).statusCode).toBe(404);
    } finally {
      await db.execute(
        sql`update sources set permission_status = 'cleared' where key = 'lane-lexicon'`,
      );
    }
  });
});

describe('dictionary search, occurrences and entries', () => {
  it('searches lemmas by Arabic and by meaning (Postgres fallback)', async () => {
    const ar = (await get(`/v1/dictionary/search?q=${encodeURIComponent('علم')}`)).json();
    expect(ar.engine).toBe('postgres');
    expect(ar.hits[0]).toMatchObject({ scope: 'dictionary', target: { word: 'عِلْم' } });
    const en = (await get('/v1/dictionary/search?q=knowledge')).json();
    expect(en.hits.map((h: { target: { word: string } }) => h.target.word)).toContain('عِلْم');
  });

  it('finds words by transliteration, exact matches first', async () => {
    for (const q of ['ilm', 'ʿilm', "'ilm", 'ilmun', 'ILM']) {
      const r = (await get(`/v1/dictionary/search?q=${encodeURIComponent(q)}`)).json();
      expect(r.hits[0], q).toMatchObject({ target: { word: 'عِلْم' } });
      expect(r.hits[0].root).toBeTruthy();
    }
    const l = (await lookup('ilm')).json();
    expect(l.via).toBe('translit');
    expect(l.analyses[0].lemma).toBe('عِلْم');
    // A gloss must match from a word start: "ilm" is not "film".
    const words = (await get('/v1/dictionary/search?q=ilm'))
      .json()
      .hits.map((h: { snippets: { text: string }[] }) => h.snippets[0]?.text ?? '');
    expect(words.some((w: string) => /film/i.test(w))).toBe(false);
  });

  it('pages through every hadith that uses a lemma', async () => {
    const lemma = (await lookup('الْعِلْمِ')).json().analyses[0].lemmaId;
    const all = (await get(`/v1/dictionary/occurrences?lemma=${lemma}&limit=50`)).json();
    expect(all.items.length).toBe(all.total);
    const second = (await get(`/v1/dictionary/occurrences?lemma=${lemma}&limit=1&offset=1`)).json();
    if (all.total > 1) expect(second.items[0].hadith).toBe(all.items[1].hadith);
    expect((await get('/v1/dictionary/occurrences?lemma=999999999')).statusCode).toBe(404);
  });

  it('returns a full lexicon article with its source', async () => {
    const lane = (await lookup('الْعِلْمِ')).json().lexicon[0].entries;
    const cut = lane.find((e: { truncated: boolean }) => e.truncated);
    const res = (await get(`/v1/dictionary/entries/${cut.id}`)).json();
    expect(res.text.length).toBeGreaterThan(cut.text.length - 1);
    expect(res.source.attribution).toContain('Lane');
  });
});
