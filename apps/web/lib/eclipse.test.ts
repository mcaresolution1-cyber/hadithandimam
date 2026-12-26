import { describe, expect, it } from 'vitest';
import { upcomingEclipses } from './eclipse';

describe('eclipses seen from a place', () => {
  it('finds the partial solar eclipse of 2 August 2027 over Rawalpindi', () => {
    const [first] = upcomingEclipses(33.6, 73.05, new Date('2026-12-26T00:00:00Z'), 3);
    expect(first!.kind).toBe('solar');
    expect(first!.type).toBe('partial');
    expect(first!.peak.toISOString().slice(0, 13)).toBe('2027-08-02T10');
    expect(first!.covered).toBeGreaterThan(0.04);
    expect(first!.covered).toBeLessThan(0.09);
    expect(first!.begin < first!.peak && first!.peak < first!.end).toBe(true);
  });

  it('lists eclipses soonest first and never a penumbral one', () => {
    const list = upcomingEclipses(51.5, -0.12, new Date('2026-01-01T00:00:00Z'), 4);
    expect(list.length).toBeGreaterThan(0);
    for (let i = 1; i < list.length; i++)
      expect(list[i]!.begin.getTime()).toBeGreaterThanOrEqual(list[i - 1]!.begin.getTime());
    expect(list.every((e) => e.type !== 'penumbral')).toBe(true);
  });
});
