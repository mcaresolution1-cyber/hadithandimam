import { describe, expect, it } from 'vitest';
import { AMBIENCES, LOOP_S, RATE, ambienceSamples, wav } from './ambience';

describe('ambience', () => {
  for (const kind of AMBIENCES) {
    it(`${kind}: a seamless, unclipped stereo loop that is not silent`, () => {
      const [L, R] = ambienceSamples(kind, 'medium');
      expect(L.length).toBe(LOOP_S * RATE);
      expect(R.length).toBe(L.length);
      let peak = 0;
      let energy = 0;
      for (let i = 0; i < L.length; i++) {
        peak = Math.max(peak, Math.abs(L[i]!), Math.abs(R[i]!));
        energy += L[i]! * L[i]!;
      }
      expect(peak).toBeLessThanOrEqual(1);
      expect(Math.sqrt(energy / L.length)).toBeGreaterThan(0.02);
      // The jump from the last sample back to the first is no bigger than ordinary steps.
      let step = 0;
      for (let i = 1; i < L.length; i++) step = Math.max(step, Math.abs(L[i]! - L[i - 1]!));
      expect(Math.abs(L[0]! - L[L.length - 1]!)).toBeLessThanOrEqual(step);
    });
  }

  it('is the same every time and quieter when soft', () => {
    const a = ambienceSamples('rain', 'soft')[0];
    const b = ambienceSamples('rain', 'soft')[0];
    const loud = ambienceSamples('rain', 'loud')[0];
    expect(a[1234]).toBe(b[1234]);
    const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
    expect(rms(a)).toBeLessThan(rms(loud));
  });

  it('writes a valid WAV header', () => {
    const w = wav(new Float32Array([0, 0.5]), new Float32Array([0, -0.5]));
    const s = String.fromCharCode(...w.slice(0, 4), ...w.slice(8, 12));
    expect(s).toBe('RIFFWAVE');
    expect(w.length).toBe(44 + 8);
  });
});
