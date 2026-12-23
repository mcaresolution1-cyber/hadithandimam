import { describe, expect, it } from 'vitest';
import { formatHijri, hijriMonthDays, toHijri } from './hijri.js';
import { OCCASIONS, occasionsOn, upcomingOccasions } from './occasions.js';

describe('hijri', () => {
  it('converts a known date (Umm al-Qura)', () => {
    // 1 Ramadan 1446 AH = 1 March 2025.
    expect(toHijri(new Date(2025, 2, 1))).toEqual({ year: 1446, month: 9, day: 1 });
    // 10 Muharram 1447 AH (Ashura) = 5 July 2025 by Umm al-Qura (6 July where sighted a day later).
    expect(toHijri(new Date(2025, 6, 5))).toEqual({ year: 1447, month: 1, day: 10 });
    expect(toHijri(new Date(2025, 6, 6), -1)).toEqual({ year: 1447, month: 1, day: 10 });
  });
  it('shifts for local moon sighting', () => {
    expect(toHijri(new Date(2025, 2, 1), -1)).toEqual({ year: 1446, month: 8, day: 29 });
  });
  it('lists the days of a month', () => {
    const days = hijriMonthDays(1446, 9);
    expect(days.length).toBeGreaterThanOrEqual(29);
    expect(days.length).toBeLessThanOrEqual(30);
    expect(toHijri(days[0]!)).toEqual({ year: 1446, month: 9, day: 1 });
    expect(toHijri(days.at(-1)!).day).toBe(days.length);
  });
  it('formats in three languages', () => {
    const h = { year: 1446, month: 9, day: 15 };
    expect(formatHijri(h, 'en')).toBe('15 Ramadan 1446 AH');
    expect(formatHijri(h, 'ur')).toBe('۱۵ رمضان ۱۴۴۶ ہجری');
    expect(formatHijri(h, 'ar')).toBe('١٥ رمضان ١٤٤٦ هـ');
  });
});

describe('occasions', () => {
  it('has unique ids and valid dates', () => {
    expect(new Set(OCCASIONS.map((o) => o.id)).size).toBe(OCCASIONS.length);
    for (const o of OCCASIONS) {
      expect(o.month).toBeGreaterThanOrEqual(1);
      expect(o.month).toBeLessThanOrEqual(12);
      if (o.day !== 'last') expect(o.day).toBeLessThanOrEqual(30);
    }
  });
  it('finds Ashura and resolves the last day of a month', () => {
    expect(occasionsOn({ year: 1447, month: 1, day: 10 }, 30).map((o) => o.id)).toEqual(['ashura']);
    expect(occasionsOn({ year: 1447, month: 2, day: 29 }, 29).map((o) => o.id)).toEqual([
      'rida-shahadat',
    ]);
    expect(occasionsOn({ year: 1447, month: 2, day: 29 }, 30)).toEqual([]);
  });
  it('lists upcoming occasions in date order', () => {
    const up = upcomingOccasions(new Date(2025, 6, 1), 0, 3, toHijri);
    expect(up[0]!.occasion.id).toBe('ashura');
    expect(up.map((u) => u.date.getTime())).toEqual(
      [...up.map((u) => u.date.getTime())].sort((a, b) => a - b),
    );
  });
});
