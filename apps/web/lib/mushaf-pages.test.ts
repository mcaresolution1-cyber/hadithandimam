import { describe, expect, it } from 'vitest';
import { PAGE_STARTS, pageOf } from './mushaf-pages';

describe('Madani mushaf pages (Tanzil metadata)', () => {
  it('has 604 pages and an end marker', () => {
    expect(PAGE_STARTS.length).toBe(605);
  });
  it('places well-known ayahs on their pages', () => {
    expect(pageOf(1, 1)).toBe(1);
    expect(pageOf(1, 7)).toBe(1);
    expect(pageOf(2, 1)).toBe(2);
    expect(pageOf(2, 255)).toBe(42);
    expect(pageOf(18, 1)).toBe(293);
    expect(pageOf(36, 1)).toBe(440);
    expect(pageOf(114, 6)).toBe(604);
  });
});
