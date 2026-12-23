import { describe, expect, it } from 'vitest';
import {
  citationMarkers,
  contentTerms,
  expandedQueries,
  extractiveAnswer,
  termVariants,
  detectLang,
  isRulingQuestion,
  validateCitations,
} from './ask.js';
import { normalizeQuery } from './normalize.js';

describe('ask helpers', () => {
  it('detects the language of a question', () => {
    expect(detectLang('What did the Imam say about knowledge?')).toBe('en');
    expect(detectLang('ما هو فضل العلم؟')).toBe('ar');
    expect(detectLang('علم کی فضیلت کے بارے میں کیا کہا گیا ہے؟')).toBe('ur');
  });

  it('spots requests for a ruling', () => {
    expect(isRulingQuestion('Is it haram to listen to music?')).toBe(true);
    expect(isRulingQuestion('کیا یہ جائز ہے؟')).toBe(true);
    expect(isRulingQuestion('What is the merit of seeking knowledge?')).toBe(false);
  });

  it('reads citation markers in all their forms', () => {
    expect(citationMarkers('One [S1]. Two [S2, S4] and [S3][S5]. Three [S6، S7]')).toEqual([
      1, 2, 4, 3, 5, 6, 7,
    ]);
  });

  it('drops citations of passages that were not retrieved', () => {
    const r = validateCitations(
      'Knowledge is a duty [S1, S9]. It is light [S7]. See [S2].',
      [1, 2, 3],
    );
    expect(r.cited).toEqual([1, 2]);
    expect(r.dropped).toEqual([9, 7]);
    expect(r.text).toBe('Knowledge is a duty [S1]. It is light. See [S2].');
  });

  it('keeps an answer with no valid citation empty of citations', () => {
    const r = validateCitations('The answer is 42 [S12].', [1, 2]);
    expect(r.cited).toEqual([]);
    expect(r.text).toBe('The answer is 42.');
  });

  it('finds the content words of a question', () => {
    expect(contentTerms('What did the Imam say about seeking knowledge?')).toEqual([
      'seeking',
      'knowledge',
    ]);
  });
});

describe('cross-language terms', () => {
  it('maps Urdu, transliteration and Arabic to one concept', () => {
    const v = termVariants('salah');
    expect(v[0]).toBe('salah');
    expect(v).toContain('prayer');
    expect(v).toContain(normalizeQuery('الصلاة'));
    expect(termVariants(normalizeQuery('نماز'))).toContain('prayer');
    expect(termVariants('zebra')).toEqual(['zebra']);
  });

  it('adds English and Arabic queries for a question in another script', () => {
    expect(expandedQueries('نماز کی اہمیت')).toEqual([
      normalizeQuery('نماز اہمیت'),
      'prayer importance',
      normalizeQuery('صلاة فضل'),
    ]);
    expect(expandedQueries('importance of salah')).toContain('importance prayer');
    // An English question with no glossary word asks once.
    expect(expandedQueries('the camel of the caravan')).toEqual(['camel caravan']);
  });
});

describe('extractive answer', () => {
  it('quotes the best-matching sentence of each passage, verbatim, with its marker', () => {
    const r = extractiveAnswer('What is the importance of salah?', [
      {
        ref: 1,
        text: 'He came to the mosque. He said: prayer is the pillar of the religion. Then he left.',
      },
      { ref: 2, text: null },
      { ref: 3, text: 'A short text about the night and the virtue of prayer at night.' },
    ]);
    expect(r.cited).toEqual([1, 3]);
    expect(r.quotes[0]).toBe('“He said: prayer is the pillar of the religion.” [S1]');
    expect(r.quotes[1]).toContain('[S3]');
  });
});
