import { describe, expect, it } from 'vitest';
import { MESSAGES, formatNumber, negotiateLocale, t } from './i18n/index.js';

describe('i18n', () => {
  it('defines every key in every locale, none empty', () => {
    const keys = Object.keys(MESSAGES.en).sort();
    for (const [locale, m] of Object.entries(MESSAGES)) {
      expect(Object.keys(m).sort(), locale).toEqual(keys);
      for (const [k, v] of Object.entries(m)) expect(v.trim(), `${locale}:${k}`).not.toBe('');
    }
  });

  it('keeps nav labels to at most two words', () => {
    for (const m of Object.values(MESSAGES))
      for (const [k, v] of Object.entries(m))
        if (k.startsWith('nav.') && k !== 'nav.skip')
          expect(v.split(/\s+/).length, k).toBeLessThanOrEqual(2);
  });

  it('translates with fallbacks and localised numbers', () => {
    expect(t('ur', 'nav.home')).toBe('ہوم');
    expect(formatNumber('en', 1234)).toBe('1,234');
    expect(formatNumber('ar', 12)).toBe('١٢');
    expect(formatNumber('ur', 12)).toBe('۱۲');
  });

  it('negotiates a locale from Accept-Language', () => {
    expect(negotiateLocale('ur-PK,ur;q=0.9,en;q=0.8')).toBe('ur');
    expect(negotiateLocale('fr-FR,ar;q=0.5')).toBe('ar');
    expect(negotiateLocale(undefined)).toBe('en');
  });
});
