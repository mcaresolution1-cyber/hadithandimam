import { describe, expect, it } from 'vitest';
import { arabicWordAt, arabicWords, cleanArabicWord, rootKey, rootLetters } from './dictionary.js';

describe('arabicWords', () => {
  it('splits on spaces and punctuation and keeps vowel marks inside words', () => {
    const text = 'قَالَ: طَلَبُ الْعِلْمِ فَرِيضَةٌ، (عَلَيْهِ السَّلَامُ) 12 abc';
    expect(arabicWords(text).map((t) => t.word)).toEqual([
      'قَالَ',
      'طَلَبُ',
      'الْعِلْمِ',
      'فَرِيضَةٌ',
      'عَلَيْهِ',
      'السَّلَامُ',
    ]);
    const [t] = arabicWords('  مَنْ');
    expect(t).toEqual({ word: 'مَنْ', start: 2, end: 6 });
  });
  it('finds the word at an offset, including at its edges', () => {
    const text = 'عَنْ أَبِي عَبْدِ اللَّهِ';
    expect(arabicWordAt(text, 6)?.word).toBe('أَبِي');
    expect(arabicWordAt(text, 0)?.word).toBe('عَنْ');
    expect(arabicWordAt(text, text.length)?.word).toBe('اللَّهِ');
    expect(arabicWordAt('abc', 1)).toBeNull();
  });
  it('cleans a tapped or typed word', () => {
    expect(cleanArabicWord(' «الْعِـلْمِ»، ')).toBe('الْعِلْمِ');
    expect(cleanArabicWord('hello')).toBe('');
  });
});

describe('roots', () => {
  it('unifies hamza forms and folds weak letters for matching', () => {
    expect(rootLetters('ق.و.ل')).toBe('قول');
    expect(rootLetters('سأل')).toBe('سءل');
    expect(rootKey('ق.#.ل')).toBe('ق#ل');
    expect(rootKey('قول')).toBe('ق#ل');
    expect(rootKey('قيل')).toBe('ق#ل');
    expect(rootKey('#.م.ن')).toBe('#من');
    expect(rootKey('أمن')).toBe('#من');
    expect(rootKey('ع.ل.م')).toBe('علم');
  });
});
