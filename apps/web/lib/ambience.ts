/**
 * Ambient sounds for Sleep mode, synthesised on the device: no recordings, so nothing to license
 * and nothing to download. Each sound is a seamless stereo loop (the tail is cross-faded into the
 * head) encoded as a 16-bit WAV, which an <audio loop> element plays with the screen off.
 * There is no music in any of them: filtered noise, droplets, gusts, swells and distant thunder.
 */

export const AMBIENCES = ['rain', 'storm', 'wind', 'waves'] as const;
export type Ambience = (typeof AMBIENCES)[number];

export const LEVELS = ['soft', 'medium', 'loud'] as const;
export type Level = (typeof LEVELS)[number];
/** Peak level of each setting. Soft is meant to sit far under the recitation; loud is a clear bed. */
const GAIN: Record<Level, number> = { soft: 0.04, medium: 0.11, loud: 0.25 };

export const RATE = 22_050;
/** One pass: a multiple of every slow cycle below (8 s and 12 s), so passes line up. */
export const LOOP_S = 48;
/**
 * Each file is one pass plus this much, faded in at the start and out at the end. Two players
 * overlap the end of one pass with the start of the next (see AmbienceLoop), so there is never a
 * restart to hear, and no player's volume has to change (phones ignore it).
 */
export const FADE_S = 3;

/** Small seeded generator (mulberry32): the same sound every time, and testable. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pink noise (Paul Kellet's filter) and brown noise generators over a white source. */
function noises(rand: () => number) {
  let b0 = 0,
    b1 = 0,
    b2 = 0,
    b3 = 0,
    b4 = 0,
    b5 = 0,
    b6 = 0,
    br = 0;
  return {
    white: () => rand() * 2 - 1,
    pink() {
      const w = rand() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      const p = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
      b6 = w * 0.115926;
      return p * 0.11;
    },
    brown() {
      br = (br + 0.02 * (rand() * 2 - 1)) / 1.02;
      return br * 3.5;
    },
  };
}

/** One-pole filters: `lp` smooths, `hp` removes rumble. */
const onePole = (hz: number) => 1 - Math.exp((-2 * Math.PI * hz) / RATE);

/** A short event (droplet, thunder) added into both channels with a pan. */
function addEvent(
  L: Float32Array,
  R: Float32Array,
  at: number,
  body: (i: number) => number,
  len: number,
  pan: number,
) {
  const n = L.length;
  const gl = Math.cos(((pan + 1) * Math.PI) / 4);
  const gr = Math.sin(((pan + 1) * Math.PI) / 4);
  for (let i = 0; i < len; i++) {
    const v = body(i);
    const k = (at + i) % n; // wraps, so events near the end continue at the start
    L[k]! += v * gl;
    R[k]! += v * gr;
  }
}

function render(kind: Ambience, seed: number): [Float32Array, Float32Array] {
  const n = Math.round((LOOP_S + FADE_S) * RATE);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const rand = rng(seed);
  const nl = noises(rng(seed + 1));
  const nr = noises(rng(seed + 2));
  const T = (i: number) => i / RATE;
  const cycle = (i: number, period: number) => Math.sin((2 * Math.PI * T(i)) / period);

  if (kind === 'rain' || kind === 'storm') {
    // A bed of hiss: pink noise with the rumble taken out, a little brighter for heavy rain.
    const hp = onePole(kind === 'storm' ? 250 : 400);
    const lp = onePole(kind === 'storm' ? 5000 : 6500);
    let hl = 0,
      hr = 0,
      ll = 0,
      lr = 0;
    const bed = kind === 'storm' ? 0.55 : 0.4;
    for (let i = 0; i < n; i++) {
      const a = nl.pink();
      const b = nr.pink();
      hl += hp * (a - hl);
      hr += hp * (b - hr);
      ll += lp * (a - hl - ll);
      lr += lp * (b - hr - lr);
      const swell = 1 + 0.12 * cycle(i, 12);
      L[i] = ll * bed * swell;
      R[i] = lr * bed * swell;
    }
    // Droplets: tiny decaying ticks of bright noise, scattered across the stereo field.
    const perSecond = kind === 'storm' ? 140 : 70;
    const count = Math.round(perSecond * LOOP_S);
    const dn = noises(rng(seed + 3));
    for (let d = 0; d < count; d++) {
      const at = Math.floor(rand() * LOOP_S * RATE);
      const amp = 0.04 + rand() * rand() * 0.22;
      const tau = (0.0015 + rand() * 0.004) * RATE;
      const len = Math.floor(tau * 6);
      let prev = 0;
      addEvent(
        L,
        R,
        at,
        (i) => {
          const w = dn.white();
          const v = w - prev; // a first difference: brighter, like water on leaves
          prev = w;
          return v * amp * Math.exp(-i / tau);
        },
        len,
        rand() * 1.6 - 0.8,
      );
    }
    if (kind === 'storm') {
      // Distant thunder: low brown-noise rolls with a slow attack and long tail.
      const rolls = [3.2, 14.5];
      const tn = noises(rng(seed + 4));
      const lpT = onePole(160);
      for (const s of rolls) {
        const len = Math.floor((5 + rand() * 2) * RATE);
        const attack = 0.4 * RATE;
        let y = 0;
        addEvent(
          L,
          R,
          Math.floor(s * RATE),
          (i) => {
            y += lpT * (tn.brown() - y);
            const env = i < attack ? i / attack : Math.exp(-(i - attack) / (1.6 * RATE));
            const flicker = 0.75 + 0.25 * Math.sin(i / (0.09 * RATE));
            return y * 1.6 * env * flicker;
          },
          len,
          rand() * 0.8 - 0.4,
        );
      }
    }
  } else if (kind === 'wind') {
    // Brown noise through a slowly sweeping band-pass, with gusts.
    const state = [
      { lo: 0, bp: 0 },
      { lo: 0, bp: 0 },
    ];
    for (let i = 0; i < n; i++) {
      const gust = 0.55 + 0.3 * cycle(i, 8) + 0.15 * cycle(i, 3);
      const hz = 350 + 250 * (0.5 + 0.5 * cycle(i, 12)) + 120 * cycle(i, 4.8);
      const f = 2 * Math.sin((Math.PI * hz) / RATE);
      const q = 0.35;
      const out = [nl.brown(), nr.brown()].map((x, c) => {
        const s = state[c]!;
        const hi = x - s.lo - q * s.bp;
        s.bp += f * hi;
        s.lo += f * s.bp;
        return s.bp;
      });
      L[i] = out[0]! * 0.9 * gust;
      R[i] = out[1]! * 0.9 * (0.55 + 0.3 * cycle(i + RATE, 8) + 0.15 * cycle(i, 3));
    }
  } else {
    // Waves: noise that swells, breaks and drains back, about every 8 seconds.
    let ll = 0,
      lr = 0;
    for (let i = 0; i < n; i++) {
      const phase = (T(i) % 8) / 8;
      const env =
        phase < 0.45 ? Math.pow(phase / 0.45, 2) : Math.exp(-(phase - 0.45) * 4.5) * 0.95 + 0.05;
      const k = onePole(400 + 2600 * env);
      ll += k * (nl.pink() + 0.5 * nl.brown() - ll);
      lr += k * (nr.pink() + 0.5 * nr.brown() - lr);
      L[i] = ll * (0.15 + 0.9 * env);
      R[i] = lr * (0.15 + 0.9 * env);
    }
  }
  return [L, R];
}

/**
 * Fades the head in and the tail out with equal-power curves. When the next pass starts as this
 * one enters its tail, the two add up to a steady level.
 */
function fadeEnds(ch: Float32Array): Float32Array {
  const fade = Math.round(FADE_S * RATE);
  const n = ch.length;
  for (let i = 0; i < fade; i++) {
    const g = Math.sin(((i / fade) * Math.PI) / 2);
    ch[i] = ch[i]! * g;
    ch[n - 1 - i] = ch[n - 1 - i]! * g;
  }
  return ch;
}

/** Scales to the level's peak, with a soft limit so nothing clips. */
function normalise(L: Float32Array, R: Float32Array, level: Level) {
  let peak = 1e-9;
  for (let i = 0; i < L.length; i++) peak = Math.max(peak, Math.abs(L[i]!), Math.abs(R[i]!));
  const g = GAIN[level] / peak;
  for (const c of [L, R])
    for (let i = 0; i < c.length; i++) c[i] = Math.tanh(c[i]! * g * 1.1) / 1.1;
}

/** One pass and its tail (LOOP_S + FADE_S seconds), stereo in [-1, 1], ends faded. */
export function ambienceSamples(
  kind: Ambience,
  level: Level = 'medium',
): [Float32Array, Float32Array] {
  const seed = 7 + AMBIENCES.indexOf(kind) * 101;
  const [l, r] = render(kind, seed);
  normalise(l, r, level);
  return [fadeEnds(l), fadeEnds(r)];
}

/** A 16-bit stereo PCM WAV file. */
export function wav(L: Float32Array, R: Float32Array, rate = RATE): Uint8Array<ArrayBuffer> {
  const n = L.length;
  const data = n * 4;
  const buf = new ArrayBuffer(44 + data);
  const v = new DataView(buf);
  const str = (o: number, s: string) =>
    [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + data, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 2, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 4, true);
  v.setUint16(32, 4, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, data, true);
  for (let i = 0, o = 44; i < n; i++, o += 4) {
    v.setInt16(o, Math.round(Math.max(-1, Math.min(1, L[i]!)) * 32767), true);
    v.setInt16(o + 2, Math.round(Math.max(-1, Math.min(1, R[i]!)) * 32767), true);
  }
  return new Uint8Array(buf);
}

const urls = new Map<string, string>();
/** An object URL for the loop, made once per sound and level. Browser only. */
export function ambienceUrl(kind: Ambience, level: Level): string {
  const key = `${kind}:${level}`;
  let u = urls.get(key);
  if (!u) {
    const [L, R] = ambienceSamples(kind, level);
    u = URL.createObjectURL(new Blob([wav(L, R)], { type: 'audio/wav' }));
    urls.set(key, u);
  }
  return u;
}

/**
 * Plays an ambience file without ever restarting audibly: two players take turns, and the next
 * pass starts when the current one reaches its faded tail. If the page could not run in time
 * (a locked phone), the next pass starts when the current one ends: a dip, not silence.
 */
export class AmbienceLoop {
  private cur = 0;
  private url: string | null = null;
  private on = false;
  private primed = false;

  constructor(
    private readonly els: [HTMLAudioElement, HTMLAudioElement],
    private readonly passS = LOOP_S,
  ) {
    els.forEach((el, i) => {
      el.loop = false;
      el.addEventListener('timeupdate', () => {
        if (this.on && i === this.cur && el.currentTime >= this.passS) this.next();
      });
      el.addEventListener('ended', () => {
        if (this.on && i === this.cur) this.next();
      });
    });
  }

  get playing() {
    return this.on;
  }

  /** Starts (or switches) the sound. Call it from a tap the first time, so phones allow both players. */
  play(url: string): Promise<void> {
    const [a, b] = this.els;
    const fresh = this.url !== url || !this.on;
    this.url = url;
    this.on = true;
    if (!fresh) return Promise.resolve();
    for (const el of this.els) {
      el.pause();
      if (el.src !== url) el.src = url;
      el.currentTime = 0;
    }
    this.cur = 0;
    if (!this.primed) {
      // Unlock the second player within the same tap, silently.
      this.primed = true;
      b.muted = true;
      void b
        .play()
        .then(() => {
          b.pause();
          b.currentTime = 0;
        })
        .catch(() => {})
        .finally(() => {
          b.muted = false;
        });
    }
    return a.play();
  }

  stop() {
    this.on = false;
    for (const el of this.els) el.pause();
  }

  /** Volume where the browser allows it (fades on desktop and Android). */
  setVolume(v: number) {
    for (const el of this.els) el.volume = v;
  }

  private next() {
    const el = this.els[1 - this.cur]!;
    this.cur = 1 - this.cur;
    el.currentTime = 0;
    void el.play().catch(() => {});
  }
}
