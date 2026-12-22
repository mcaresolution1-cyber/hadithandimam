import { describe, expect, it } from 'vitest';
import {
  citationMarkers,
  contentTerms,
  detectLang,
  isRulingQuestion,
  validateCitations,
} from './ask.js';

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
