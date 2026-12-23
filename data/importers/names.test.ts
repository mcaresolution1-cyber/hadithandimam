import { describe, expect, it } from 'vitest';
import { AUTHOR_NAMES, authorNameFor, urduSpelling } from './names.js';

describe('names', () => {
  it('writes Arabic titles in Urdu spelling without changing the words', () => {
    expect(urduSpelling('من لا يحضره الفقيه')).toBe('من لا یحضرہ الفقیہ');
    expect(urduSpelling('كمال الدين وتمام النعمة')).toBe('کمال الدین وتمام النعمۃ');
    expect(urduSpelling('الكافي')).toBe('الکافی');
  });

  it('finds the standard name from what each source stored', () => {
    expect(authorNameFor({ ar: null, en: 'Shaykh Muhammad b. Ali al-Saduq' })?.ar).toContain(
      'الصدوق',
    );
    expect(
      authorNameFor({ ar: 'ثقة الإسلام أبي جعفر محمد بن يعقوب الكليني الرازي', en: null })?.en,
    ).toBe('Shaykh Muhammad b. Yaqub al-Kulayni');
    // Ali b. Babawayh is the father, not al-Saduq.
    expect(authorNameFor({ ar: null, en: 'Ali b. Babawayh al-Qummi' })?.ar).toBe(
      'علي بن الحسين بن بابويه القمي',
    );
    // al-Sharif al-Radi is not Imam al-Rida.
    expect(authorNameFor({ ar: 'الشريف الرضي', en: null })?.en).toBe('al-Sharif al-Radi');
    expect(authorNameFor({ ar: null, en: 'Someone Unknown' })).toBeNull();
  });

  it('has one entry per person', () => {
    expect(new Set(AUTHOR_NAMES.map((a) => a.en)).size).toBe(AUTHOR_NAMES.length);
  });
});
