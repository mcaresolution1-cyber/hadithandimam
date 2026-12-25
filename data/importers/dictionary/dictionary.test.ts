import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedBase, sql, type Db } from '@hl/db';
import { freshDatabase } from '@hl/db/testing';
import { arabicWords, normalizeArabic } from '@hl/shared';
import { importThaqalayn } from '../thaqalayn.js';
import { RAW_DIR } from '../lib/raw.js';
import { importLane, laneToArabic, parseLaneFile } from './lane.js';
import { buildWordIndex, camelAnalyser, camelRoot, cleanGloss, type Analyser } from './camel.js';

let db: Db;
let close: () => Promise<void>;
const LANE = join(RAW_DIR, 'lane');

beforeAll(async () => {
  const conn = await freshDatabase({ suffix: 'dict' });
  db = conn.db;
  close = () => conn.client.end();
  await seedBase(db);
});
afterAll(async () => close?.());

const q = async <T>(query: ReturnType<typeof sql>) => (await db.execute(query)) as unknown as T[];
const n = async (table: string) =>
  (await q<{ n: number }>(sql.raw(`select count(*)::int as n from ${table}`)))[0]!.n;

describe('Lane parser', () => {
  it('converts Lane Buckwalter to Arabic, hamza seats and madda included', () => {
    expect(laneToArabic('Elm')).toBe('علم');
    expect(laneToArabic('qwl')).toBe('قول');
    expect(laneToArabic('saOala')).toBe('سَأَلَ');
  });

  it('reads root articles with their headwords in order', () => {
    const entries = parseLaneFile(readFileSync(join(LANE, '_E0.xml'), 'utf8'));
    expect(entries.length).toBeGreaterThan(20);
    expect(new Set(entries.map((e) => e.root))).toEqual(new Set(['علم']));
    expect(entries[0]).toMatchObject({ root: 'علم', headword: 'عَلِمَهُ', position: 0 });
    expect(entries.map((e) => e.position)).toEqual(entries.map((_, i) => i));
    // Arabic runs are marked for the reader, and no markup survives.
    expect(entries[0]!.text).toContain('\uE002');
    expect(entries.some((e) => /<[a-z]/i.test(e.text))).toBe(false);
  });
});

describe('Lane import', () => {
  it('is idempotent and keeps the source on every row', async () => {
    await importLane(db, { dir: LANE, quiet: true });
    const first = await n('dictionary_entries');
    await importLane(db, { dir: LANE, quiet: true });
    expect(await n('dictionary_entries')).toBe(first);
    const rows = await q<{ roots: string[]; sources: string[]; keys: number }>(
      sql`select array_agg(distinct d.root) as roots, array_agg(distinct s.key) as sources,
                 count(distinct d.root_key)::int as keys
          from dictionary_entries d join sources s on s.id = d.source_id where d.lexicon = 'lane'`,
    );
    expect(rows[0]!.roots.sort()).toEqual(['علم', 'قول']);
    expect(rows[0]!.sources).toEqual(['lane-lexicon']);
  });
});

describe('CAMeL helpers', () => {
  it('reads roots and glosses', () => {
    expect(camelRoot('ع.ل.م')).toBe('علم');
    expect(camelRoot('ق.#.ل')).toBe('ق#ل');
    expect(camelRoot('NTWS')).toBeNull();
    expect(camelRoot('FOREIGN')).toBeNull();
    expect(cleanGloss('know;find_out')).toBe('know; find out');
    expect(cleanGloss(null)).toBeNull();
  });
});

/**
 * TEST STUB, not data: an analyser that calls every word its own lemma (article removed), so the
 * index can be checked without Python. Real analyses come from CAMeL Tools.
 */
function stubAnalyser(calls: number[]): Analyser {
  return async (forms) => {
    calls.push(forms.length);
    return forms.map((form) => {
      const lex = normalizeArabic(form).replace(/^ال/, '');
      return { form, lex, root: null, pos: 'noun', gloss: null, alts: [] };
    });
  };
}

describe('word index', () => {
  it('lemmatises every token once and rebuilds incrementally', async () => {
    await importThaqalayn(db, { quiet: true });
    const calls: number[] = [];
    await buildWordIndex(db, { analyser: stubAnalyser(calls), quiet: true });
    const forms = await n('word_forms');
    const tokens = await n('word_index');
    expect(forms).toBeGreaterThan(100);
    expect(calls).toEqual([forms]);
    // Every hadith token has a row (the stub analyses every word).
    const texts = await q<{ t: string }>(sql`select text_ar_full as t from hadith`);
    expect(tokens).toBe(texts.reduce((a, r) => a + arabicWords(r.t).length, 0));

    // Second run: nothing new to analyse, same index.
    await buildWordIndex(db, { analyser: stubAnalyser(calls), quiet: true });
    expect(calls).toEqual([forms]);
    expect(await n('word_index')).toBe(tokens);

    const orphan = (
      await q<{ orphan: number }>(
        sql`select count(*)::int as orphan from word_index w left join dictionary_entries d on d.id = w.lemma_id where d.id is null`,
      )
    )[0]!.orphan;
    expect(orphan).toBe(0);
    const freq = (
      await q<{ freq: number }>(
        sql`select coalesce(sum(freq), 0)::int as freq from dictionary_entries where lexicon = 'camel'`,
      )
    )[0]!.freq;
    expect(freq).toBeGreaterThanOrEqual(tokens);
  });
});

const camelReady = (() => {
  try {
    camelAnalyser();
    return true;
  } catch {
    return false;
  }
})();

describe.skipIf(!camelReady || !existsSync(join(__dirname, '../../python/camel_analyse.py')))(
  'CAMeL Tools (needs data/python/setup.sh)',
  () => {
    it('finds lemma and root of vowelled and cliticised words', async () => {
      const [a, b] = await camelAnalyser()(['الْعِلْمِ', 'وبالعلم']);
      expect(a).toMatchObject({ lex: 'عِلْم', root: 'ع.ل.م' });
      expect(b?.lex).toBe('عِلْم');
    });
  },
);
