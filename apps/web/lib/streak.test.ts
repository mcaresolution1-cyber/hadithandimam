import { describe, expect, it } from 'vitest';
import { dayKey, streakOf } from './streak';

const days = (...ds: string[]) => Object.fromEntries(ds.map((d) => [d, ['/x']]));

describe('reading streak', () => {
  const now = new Date(2026, 11, 23, 10);
  it('counts consecutive days ending today', () => {
    expect(streakOf(days('2026-12-21', '2026-12-22', '2026-12-23'), now)).toBe(3);
  });
  it('still counts when today has no reading yet', () => {
    expect(streakOf(days('2026-12-21', '2026-12-22'), now)).toBe(2);
  });
  it('breaks on a missed day', () => {
    expect(streakOf(days('2026-12-19', '2026-12-21'), now)).toBe(0);
    expect(streakOf(days('2026-12-19', '2026-12-22', '2026-12-23'), now)).toBe(2);
  });
  it('crosses month and year ends', () => {
    expect(streakOf(days('2026-12-31', '2027-01-01'), new Date(2027, 0, 1))).toBe(2);
  });
  it('formats local dates', () => {
    expect(dayKey(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});
