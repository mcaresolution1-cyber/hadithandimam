import { describe, expect, it } from 'vitest';
import { AMBIENCES, FADE_S, LOOP_S, RATE, ambienceSamples, wav } from './ambience';

describe('ambience', () => {
  for (const kind of AMBIENCES) {
    it(`${kind}: one pass plus a faded tail; overlapping passes keep a steady level`, () => {
      const [L, R] = ambienceSamples(kind, 'loud');
      const n = Math.round((LOOP_S + FADE_S) * RATE);
      expect(L.length).toBe(n);
      expect(R.length).toBe(n);
      let peak = 0;
      for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]!), Math.abs(R[i]!));
      expect(peak).toBeLessThanOrEqual(0.31);
      expect(Math.abs(L[0]!)).toBeLessThan(1e-3);
      expect(Math.abs(L[n - 1]!)).toBeLessThan(1e-3);
      // The next pass starts at LOOP_S: tail + head should carry the same power as the middle of
      // the pass at the same point of the slow cycles (24 s is a multiple of 8 s and 12 s).
      const fade = Math.round(FADE_S * RATE);
      const p = LOOP_S * RATE;
      const power = (f: (i: number) => number, len: number) => {
        let e = 0;
        for (let i = 0; i < len; i++) e += f(i) ** 2;
        return e / len;
      };
      const mid = power((i) => L[p / 2 + i]!, fade);
      const seam = power((i) => L[p + i]! + L[i]!, fade);
      expect(seam / mid).toBeGreaterThan(0.6);
      expect(seam / mid).toBeLessThan(1.6);
    });
  }

  it('is the same every time and quieter when soft', () => {
    const a = ambienceSamples('rain', 'soft')[0];
    const b = ambienceSamples('rain', 'soft')[0];
    const loud = ambienceSamples('rain', 'loud')[0];
    expect(a[1234]).toBe(b[1234]);
    const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
    // Soft is about a quarter of loud (some 12 dB quieter).
    expect(rms(a) / rms(loud)).toBeLessThan(0.35);
  });

  it('writes a valid WAV header', () => {
    const w = wav(new Float32Array([0, 0.5]), new Float32Array([0, -0.5]));
    const s = String.fromCharCode(...w.slice(0, 4), ...w.slice(8, 12));
    expect(s).toBe('RIFFWAVE');
    expect(w.length).toBe(44 + 8);
  });
});
