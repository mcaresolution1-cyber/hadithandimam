import { describe, expect, it } from 'vitest';
import { hasArabicScript, normalizeArabic, normalizeQuery } from './normalize.js';

describe('normalizeArabic', () => {
  it('strips harakat so vowelled and bare text match', () => {
    expect(normalizeArabic('الْعِلْمُ')).toBe(normalizeArabic('العلم'));
    expect(normalizeArabic('الْعِلْمُ')).toBe('العلم');
  });

  it('removes tatweel', () => {
    expect(normalizeArabic('العـــلم')).toBe('العلم');
  });

  it('unifies alef forms', () => {
    expect(normalizeArabic('أإآٱا')).toBe('ااااا');
  });

  it('maps alef maqsura and teh marbuta', () => {
    expect(normalizeArabic('موسى')).toBe('موسي');
    expect(normalizeArabic('صلاة')).toBe('صلاه');
  });

  it('unifies Urdu variants with Arabic letters', () => {
    // ے → ي, ی → ي, ک → ك, ہ → ه
    expect(normalizeArabic('کتابے')).toBe('كتابي');
    expect(normalizeArabic('اللہ')).toBe(normalizeArabic('الله'));
    expect(normalizeArabic('علی')).toBe(normalizeArabic('علي'));
  });

  it('removes zero-width and bidi control characters', () => {
    expect(normalizeArabic('ال\u200Cعلم\u200F')).toBe('العلم');
  });

  it('folds Arabic-Indic and Persian digits', () => {
    expect(normalizeArabic('حديث ١٢٣ و ۴۵')).toBe('حديث 123 و 45');
  });

  it('folds presentation forms', () => {
    expect(normalizeArabic('ﻻ')).toBe('لا');
  });

  it('collapses whitespace and handles empty input', () => {
    expect(normalizeArabic('  قال   الامام  ')).toBe('قال الامام');
    expect(normalizeArabic('')).toBe('');
  });
});

describe('normalizeQuery', () => {
  it('lower-cases Latin text', () => {
    expect(normalizeQuery('Knowledge')).toBe('knowledge');
  });
});

describe('hasArabicScript', () => {
  it('detects Arabic and Urdu', () => {
    expect(hasArabicScript('علم')).toBe(true);
    expect(hasArabicScript('knowledge')).toBe(false);
  });
});
