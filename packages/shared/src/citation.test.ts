import { describe, expect, it } from 'vitest';
import { formatCitation, withCitation, citationSchema } from './citation.js';
import { appName, isRtl } from './config.js';

const c = {
  book: 'Al-Kafi',
  volume: 2,
  section: 'Kitab al-Iman',
  chapter: 'Chapter 1',
  hadithNo: 3,
};

describe('formatCitation', () => {
  it('formats in English', () => {
    expect(formatCitation(c)).toBe('Al-Kafi › Vol. 2 › Kitab al-Iman › Chapter 1 › #3');
  });
  it('formats in Urdu and Arabic', () => {
    expect(formatCitation({ book: 'الکافی', volume: 2, hadithNo: 3 }, 'ur')).toBe(
      'الکافی ‹ جلد 2 ‹ حدیث 3',
    );
    expect(formatCitation({ book: 'الكافي', page: 14 }, 'ar')).toBe('الكافي ‹ ص 14');
  });
  it('appends the URL when copying', () => {
    expect(withCitation('text', { book: 'B', url: 'https://x/h/1' })).toBe(
      'text\n\n— B\nhttps://x/h/1',
    );
  });
  it('validates citations', () => {
    expect(citationSchema.safeParse({ book: '' }).success).toBe(false);
    expect(citationSchema.safeParse(c).success).toBe(true);
  });
});

describe('config', () => {
  it('reads APP_NAME with a default', () => {
    expect(appName({})).toBe('Hadith Library');
    expect(appName({ APP_NAME: 'Noor' })).toBe('Noor');
  });
  it('knows RTL locales', () => {
    expect(isRtl('ur')).toBe(true);
    expect(isRtl('en')).toBe(false);
  });
});
