import { describe, expect, it } from 'vitest';
import { speechSegments } from './speech.js';

describe('speechSegments', () => {
  it('splits Arabic, Urdu and English sentences and keeps exact offsets', () => {
    const text = 'قَالَ: الْعِلْمُ نُورٌ. وَالْجَهْلُ ظُلْمَةٌ؟ علم روشنی ہے۔ Knowledge is light!';
    const segs = speechSegments(text);
    expect(segs.map((s) => s.text)).toEqual([
      'قَالَ: الْعِلْمُ نُورٌ.',
      'وَالْجَهْلُ ظُلْمَةٌ؟',
      'علم روشنی ہے۔',
      'Knowledge is light!',
    ]);
    for (const s of segs) expect(text.slice(s.from, s.to)).toBe(s.text);
  });

  it('breaks long sentences at clause marks, then at spaces', () => {
    const long = Array.from({ length: 30 }, (_, i) => `كلمة${i}`).join(' ');
    const text = `${long}، ${long}`;
    const segs = speechSegments(text, 120);
    expect(segs.length).toBeGreaterThan(2);
    expect(Math.max(...segs.map((s) => s.text.length))).toBeLessThanOrEqual(120);
    for (const s of segs) expect(text.slice(s.from, s.to)).toBe(s.text);
    expect(
      segs
        .map((s) => s.text)
        .join(' ')
        .replace(/\s+/g, ' '),
    ).toBe(text.replace(/\s+/g, ' '));
  });

  it('drops segments without letters', () => {
    expect(speechSegments(' ... \n\n')).toEqual([]);
  });
});
