import { describe, expect, it } from 'vitest';
import { isLatinQuery, normalizeTranslit, translitQueryForms, transliterate } from './translit.js';

describe('transliterate', () => {
  it.each([
    ['عِلْم', ['ilm']],
    ['كِتاب', ['kitab']],
    ['صَلاة', ['salah', 'salat']],
    ['تَوْحِيد', ['tawhid']],
    ['مُحَمَّد', ['muhammad']],
    ['حَجّ', ['hajj']],
    ['قُرْآن', ['quran']],
    ['دُعاء', ['dua']],
    ['صَوْم', ['sawm']],
    ['الكافي', ['alkafi', 'kafi']],
  ])('%s → %j', (ar, out) => expect(transliterate(ar)).toEqual(out));

  it('ignores non-Arabic input', () => expect(transliterate('abc')).toEqual([]));
});

describe('query forms', () => {
  it.each([
    ['ilm', 'ilm'],
    ['ʿilm', 'ilm'],
    ["'Ilm", 'ilm'],
    ['salaah', 'salah'],
    ['tawheed', 'tawhid'],
    ['tauhid', 'tawhid'],
    ['kitaab', 'kitab'],
    ['ṣalāt', 'salat'],
  ])('%s normalises to %s', (q, n) => expect(normalizeTranslit(q)).toBe(n));

  it('also tries the word without a case ending', () => {
    expect(translitQueryForms('ilmun')).toEqual(['ilmun', 'ilm']);
    expect(translitQueryForms('ilm')).toEqual(['ilm']);
  });

  it('tells Latin queries from Arabic ones', () => {
    expect(isLatinQuery('ʿilm')).toBe(true);
    expect(isLatinQuery('علم')).toBe(false);
  });
});
