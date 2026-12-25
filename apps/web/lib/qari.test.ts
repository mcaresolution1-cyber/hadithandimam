import { describe, expect, it } from 'vitest';
import { AYAH_COUNTS, QARIS, globalAyah, qariById, recitationUrls } from './qari';

describe('Qari recitation URLs', () => {
  it('counts 114 surahs and 6,236 ayahs', () => {
    expect(AYAH_COUNTS).toHaveLength(114);
    expect(AYAH_COUNTS.reduce((a, b) => a + b, 0)).toBe(6236);
  });

  it('numbers ayahs across the Quran', () => {
    expect(globalAyah(1, 1)).toBe(1);
    expect(globalAyah(2, 255)).toBe(262);
    expect(globalAyah(114, 6)).toBe(6236);
  });

  it('builds EveryAyah first, then the Islamic Network fallback', () => {
    expect(recitationUrls(qariById('parhizgar'), 2, 255)).toEqual([
      'https://everyayah.com/data/Parhizgar_48kbps/002255.mp3',
      'https://cdn.islamic.network/quran/audio/48/ar.parhizgar/262.mp3',
    ]);
    expect(qariById('nobody').id).toBe('alafasy');
    expect(new Set(QARIS.map((q) => q.id)).size).toBe(QARIS.length);
  });
});
