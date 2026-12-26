import { describe, expect, it } from 'vitest';
import { duaKind, matchesName } from './dua-kind';

describe('dua kinds', () => {
  it('reads the kind from the category and title', () => {
    expect(duaKind({ category: 'dua', title: { en: 'Taʿqibat after the Fajr prayer' } })).toBe(
      'taqib',
    );
    expect(duaKind({ category: 'dua', title: { en: 'Munajat al-Taʾibin (the Repenters)' } })).toBe(
      'munajat',
    );
    expect(duaKind({ category: 'ziyarat', title: { en: 'Ziyarat of Imam al-Rida' } })).toBe(
      'ziyarat',
    );
    expect(duaKind({ category: 'dua', title: { en: 'Dua al-Mujir' } })).toBe('dua');
    expect(duaKind({ category: 'dua', title: {} })).toBe('dua');
  });

  it('finds a name without diacritics, in any language', () => {
    expect(matchesName({ en: 'Dua al-ʿAdila (long)' }, 'adila')).toBe(true);
    expect(matchesName({ ar: 'دُعَاءُ المُجِير' }, 'دعاء')).toBe(true);
    expect(matchesName({ en: 'Dua al-Mujir' }, 'kumayl')).toBe(false);
    expect(matchesName({ en: 'x' }, '  ')).toBe(true);
  });
});
