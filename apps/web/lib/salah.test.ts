import { describe, expect, it } from 'vitest';
import {
  changeQadha,
  emptyStore,
  estimateQadha,
  lastDays,
  parseStore,
  togglePrayed,
  totalQadha,
} from './salah';

describe('prayer record', () => {
  it('marks and unmarks a prayer, keeping the order of the day', () => {
    let s = togglePrayed(emptyStore(), '2026-12-26', 'asr');
    s = togglePrayed(s, '2026-12-26', 'fajr');
    expect(s.days['2026-12-26']).toEqual(['fajr', 'asr']);
    s = togglePrayed(s, '2026-12-26', 'asr');
    expect(s.days['2026-12-26']).toEqual(['fajr']);
  });

  it('reads back only what it understands', () => {
    const s = parseStore(
      JSON.stringify({
        days: { '2026-12-26': ['fajr', 'nope'], bad: ['fajr'] },
        qadha: { fajr: '12', isha: -4, ayat: 2.7 },
        travel: 'qasr',
      }),
    );
    expect(s.days).toEqual({ '2026-12-26': ['fajr'] });
    expect(s.qadha).toMatchObject({ fajr: 12, isha: 0, ayat: 2, dhuhr: 0 });
    expect(s.travel).toBe('qasr');
    expect(parseStore('not json')).toEqual(emptyStore());
  });

  it('counts made-up prayers only when one is prayed, never below zero', () => {
    let s = changeQadha(emptyStore(), 'fajr', 3);
    s = changeQadha(s, 'fajr', -1, { made: true, today: '2026-12-26' });
    s = changeQadha(s, 'fajr', -1); // a correction
    expect(s.qadha.fajr).toBe(1);
    expect(s.madeUp).toEqual({ '2026-12-26': 1 });
    s = changeQadha(s, 'fajr', -5, { made: true, today: '2026-12-26' });
    expect(s.qadha.fajr).toBe(0);
    expect(s.madeUp['2026-12-26']).toBe(2);
    expect(totalQadha(s.qadha)).toBe(0);
  });

  it('estimates missed days between two dates, both included', () => {
    expect(estimateQadha('2026-01-01', '2026-01-01')).toBe(1);
    expect(estimateQadha('2025-01-01', '2025-12-31')).toBe(365);
    expect(estimateQadha('2025-01-01', '2025-12-31', 65)).toBe(300);
    expect(estimateQadha('2026-02-01', '2026-01-01')).toBe(0);
  });

  it('lists the last days oldest first', () => {
    const s = togglePrayed(emptyStore(), '2026-12-26', 'isha');
    const d = lastDays(s, 3, new Date(2026, 11, 26, 9));
    expect(d.map((x) => x.day)).toEqual(['2026-12-24', '2026-12-25', '2026-12-26']);
    expect(d[2]!.done).toEqual(['isha']);
  });
});
