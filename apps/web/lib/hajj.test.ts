import { describe, expect, it } from 'vitest';
import { STEPS, sayLap, toggleStep } from './hajj';

describe('Hajj and Umrah steps (Hajj Rituals)', () => {
  it('Umrat al-Tamattuʿ has the five acts of Rule 148', () => {
    expect(STEPS['umrah-tamattu'].steps.map((s) => s.key)).toEqual([
      'ihram-meqat',
      'tawaf',
      'tawaf-prayer',
      'say',
      'taqseer',
    ]);
  });
  it('Hajj al-Tamattuʿ has the thirteen acts of Rule 149', () => {
    expect(STEPS['hajj-tamattu'].steps).toHaveLength(13);
    expect(STEPS['hajj-tamattu'].steps[1]).toMatchObject({ key: 'arafat', day: '9' });
  });
  it('Umrat al-Mufradah adds Tawaf al-Nisaʾ and its prayer (Rule 139)', () => {
    const keys = STEPS['umrah-mufradah'].steps.map((s) => s.key);
    expect(keys.slice(-2)).toEqual(['tawaf-nisa', 'tawaf-nisa-prayer']);
  });
  it('saʿy starts at Safa and the seventh lap ends at Marwah (Rule 335)', () => {
    expect(sayLap(1)).toEqual({ from: 'safa', to: 'marwah' });
    expect(sayLap(2)).toEqual({ from: 'marwah', to: 'safa' });
    expect(sayLap(7).to).toBe('marwah');
  });
  it('ticks and unticks a step', () => {
    const empty = { done: { 'umrah-tamattu': [], 'hajj-tamattu': [], 'umrah-mufradah': [] } };
    const p = toggleStep(empty, 'umrah-tamattu', 'tawaf');
    expect(p.done['umrah-tamattu']).toEqual(['tawaf']);
    expect(toggleStep(p, 'umrah-tamattu', 'tawaf').done['umrah-tamattu']).toEqual([]);
  });
});
