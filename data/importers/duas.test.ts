import { describe, expect, it } from 'vitest';
import { cleanDuaTitle, englishDuaTitle, headedUnits, isDuaChapter } from './duas.js';

describe('duas from Zad al-Maad', () => {
  it('keeps prayers and leaves out commentary, remedies and instructions', () => {
    expect(isDuaChapter('[دعاء الصباح من كلام مولانا أمير المؤمنين عليه السلام]')).toBe('dua');
    expect(isDuaChapter('[الأولى: مناجاة التائبين]')).toBe('dua');
    expect(isDuaChapter('[الزيارة الجامعة الصغيرة]')).toBe('ziyarat');
    expect(isDuaChapter('[شرح دعاء أويس القرني:]')).toBeNull();
    expect(isDuaChapter('[لآلام الأسنان:]')).toBeNull();
    expect(isDuaChapter('[اذن دخول الرواق الثاني:]')).toBeNull();
  });

  it('cleans titles and names well-known duas in English', () => {
    expect(cleanDuaTitle('[الأولى: مناجاة التائبين]')).toBe('مناجاة التائبين');
    expect(cleanDuaTitle('[المناجاة السّادسة: مناجاة الشّاكرين:]')).toBe('مناجاة الشّاكرين');
    expect(englishDuaTitle('دعاء الجوشن الكبير')).toBe('Dua al-Jawshan al-Kabir');
    expect(englishDuaTitle('دُعَاءُ السِّمَاتِ')).toBe('Dua al-Simat');
    expect(englishDuaTitle('دعاء غير معروف')).toBeNull();
  });

  it('cuts at the headings inside pages, so two prayers on one page stay apart', () => {
    const units = headedUnits([
      { page_no: 3, text_ar: 'تتمة\n\n## [الأولى: مناجاة التائبين]\n\nإلهي ألبستني' },
      { page_no: 4, text_ar: 'الخطايا\n\n## [الثانية: مناجاة الشاكين:]\n\nإلهي إليك أشكو' },
    ]);
    expect(units).toEqual([
      { title: '[الأولى: مناجاة التائبين]', page: 3, paragraphs: ['إلهي ألبستني', 'الخطايا'] },
      { title: '[الثانية: مناجاة الشاكين:]', page: 4, paragraphs: ['إلهي إليك أشكو'] },
    ]);
  });
});
