import { describe, expect, it } from 'vitest';
import { splitIsnad } from './isnad.js';
import { gradeCode, parseGrading } from './grading.js';
import { stripLeadingNumber, slugify } from './text.js';

// Real text from Thaqalayn, Al-Kafi vol. 1 (CC BY 4.0).
const KAFI =
  'مُحَمَّدُ بْنُ يَحْيَى عَنْ مُحَمَّدِ بْنِ الْحُسَيْنِ عَنْ مُحَمَّدِ بْنِ عَبْدِ الله عَنْ عِيسَى بْنِ عَبْدِ الله الْعُمَرِيِّ عَنْ أَبِي عَبْدِ الله (عَلَيْهِ السَّلام) قَالَ الْعِلْمُ أَصْلُ كُلِّ خَيْرٍ';

describe('splitIsnad', () => {
  it('splits at the first honorific after a chain', () => {
    const r = splitIsnad(KAFI);
    expect(r.isnad).toMatch(/\(عَلَيْهِ السَّلام\)$/);
    expect(r.matn.startsWith('قَالَ')).toBe(true);
    expect(r.narrators).toHaveLength(5);
    expect(r.narrators[0]).toBe('مُحَمَّدُ بْنُ يَحْيَى');
    expect(r.narrators[4]).toBe('أَبِي عَبْدِ الله (عَلَيْهِ السَّلام)');
  });

  it('leaves text without a chain as matn only', () => {
    const r = splitIsnad('قَالَ أَمِيرُ الْمُؤْمِنِينَ (عَلَيْهِ السَّلام) الْعِلْمُ وِرَاثَةٌ كَرِيمَةٌ');
    expect(r.isnad).toBeNull();
    expect(r.narrators).toEqual([]);
  });
});

describe('gradings', () => {
  it('parses Thaqalayn grading strings', () => {
    expect(
      parseGrading(
        'Allamah Baqir al-Majlisi: مجهول - Mir‘at al ‘Uqul Fi Sharh Akhbar Al al Rasul (98/ 1)',
      ),
    ).toEqual({
      grader: 'Allamah Baqir al-Majlisi',
      gradeAr: 'مجهول',
      gradeCode: 'majhul',
      work: 'Mir‘at al ‘Uqul Fi Sharh Akhbar Al al Rasul',
      reference: '98/1',
    });
    expect(parseGrading('Shaykh Baqir al-Behbudi: لم يخرجه - Sahih al-Kafi')).toMatchObject({
      gradeCode: null,
      work: 'Sahih al-Kafi',
      reference: null,
    });
  });
  it('maps only unambiguous grades', () => {
    expect(gradeCode('صَحِيحٌ')).toBe('sahih');
    expect(gradeCode('موثق كالصحيح')).toBe('muwaththaq');
    expect(gradeCode('كالصحيح')).toBeNull();
    expect(gradeCode('معتبر')).toBeNull();
  });
});

describe('text helpers', () => {
  it('strips source numbering', () => {
    expect(stripLeadingNumber(' 1ـ مُحَمَّدُ')).toBe('مُحَمَّدُ');
    expect(stripLeadingNumber('12. Muhammad')).toBe('Muhammad');
  });
  it('slugifies', () => {
    expect(slugify('Uyun akhbar al-Rida')).toBe('uyun-akhbar-al-rida');
    expect(slugify('Mir‘at al-‘Uqul')).toBe('mirat-al-uqul');
  });
});
