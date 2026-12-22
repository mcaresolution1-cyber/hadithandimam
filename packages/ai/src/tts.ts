import { spawn } from 'node:child_process';

/** PCM audio in a WAV container. */
export interface Wav {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  data: Buffer;
}

/** Reads a PCM WAV file (the formats eSpeak NG and our Gemini wrapper write). */
export function parseWav(buf: Buffer): Wav {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE')
    throw new Error('Not a WAV file');
  let fmt: Omit<Wav, 'data'> | null = null;
  let off = 12;
  while (off + 8 <= buf.length) {
    const id = buf.toString('ascii', off, off + 4);
    let size = buf.readUInt32LE(off + 4);
    const body = off + 8;
    if (id === 'fmt ') {
      fmt = {
        channels: buf.readUInt16LE(body + 2),
        sampleRate: buf.readUInt32LE(body + 4),
        bitsPerSample: buf.readUInt16LE(body + 14),
      };
    } else if (id === 'data') {
      if (!fmt) throw new Error('WAV data before format');
      // Streamed WAVs (eSpeak on stdout) leave the size at 0 or 0xFFFFFFFF.
      if (size === 0 || size === 0xffffffff || body + size > buf.length) size = buf.length - body;
      return { ...fmt, data: buf.subarray(body, body + size) };
    }
    off = body + size + (size % 2);
  }
  throw new Error('WAV has no data');
}

export function makeWav(w: Wav): Buffer {
  const h = Buffer.alloc(44);
  const blockAlign = (w.channels * w.bitsPerSample) / 8;
  h.write('RIFF', 0, 'ascii');
  h.writeUInt32LE(36 + w.data.length, 4);
  h.write('WAVEfmt ', 8, 'ascii');
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(w.channels, 22);
  h.writeUInt32LE(w.sampleRate, 24);
  h.writeUInt32LE(w.sampleRate * blockAlign, 28);
  h.writeUInt16LE(blockAlign, 32);
  h.writeUInt16LE(w.bitsPerSample, 34);
  h.write('data', 36, 'ascii');
  h.writeUInt32LE(w.data.length, 40);
  return Buffer.concat([h, w.data]);
}

export const wavMs = (w: Wav) =>
  Math.round((w.data.length / ((w.channels * w.bitsPerSample) / 8) / w.sampleRate) * 1000);

export type TtsLang = 'ar' | 'ur' | 'en';

export interface TtsVoice {
  id: string;
  /** Shown to readers as the narrator, e.g. "Gemini voice Kore" or "Dev voice (eSpeak NG)". */
  label: string;
}

export interface TtsProvider {
  kind: 'gemini' | 'espeak';
  /** True for voices that are only for development and must be labelled as such. */
  dev: boolean;
  voice(lang: TtsLang): TtsVoice;
  /** Speech for one segment, as PCM WAV, with its cost in USD (0 when free). */
  synthesize(text: string, lang: TtsLang): Promise<{ wav: Buffer; costUsd: number }>;
}

/** eSpeak NG on this machine: free, offline, robotic. For development and tests only. */
export function espeakProvider(opts: { bin?: string } = {}): TtsProvider {
  const bin = opts.bin ?? 'espeak-ng';
  const VOICES: Record<TtsLang, string> = { ar: 'ar', ur: 'ur', en: 'en-gb' };
  return {
    kind: 'espeak',
    dev: true,
    voice: (lang) => ({ id: `espeak-${VOICES[lang]}`, label: 'Dev voice (eSpeak NG)' }),
    synthesize: (text, lang) =>
      new Promise((resolve, reject) => {
        const child = spawn(bin, ['-v', VOICES[lang], '-s', '150', '--stdout', '--', text]);
        const out: Buffer[] = [];
        let err = '';
        child.stdout.on('data', (d: Buffer) => out.push(d));
        child.stderr.on('data', (d: Buffer) => (err += d.toString()));
        child.on('error', reject);
        child.on('close', (code) =>
          code === 0
            ? resolve({ wav: Buffer.concat(out), costUsd: 0 })
            : reject(new Error(`espeak-ng exited ${code}: ${err.slice(0, 200)}`)),
        );
      }),
  };
}

/** True when the eSpeak NG binary runs. */
export async function hasEspeak(bin = 'espeak-ng') {
  return new Promise<boolean>((resolve) => {
    const c = spawn(bin, ['--version']);
    c.on('error', () => resolve(false));
    c.on('close', (code) => resolve(code === 0));
  });
}

export interface GeminiTtsOptions {
  apiKey: string;
  model: string;
  /** Prebuilt voice names per language. */
  voices?: Partial<Record<TtsLang, string>>;
  /** USD per million output (audio) tokens, for the daily budget. */
  usdPerMillionOutput?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Gemini speech generation over REST. Returns 24 kHz 16-bit mono PCM, wrapped here in WAV. The
 * key stays on the server; cost is estimated from the reported token usage.
 */
export function geminiTtsProvider(o: GeminiTtsOptions): TtsProvider {
  const f = o.fetchImpl ?? fetch;
  const voices: Record<TtsLang, string> = { ar: 'Charon', ur: 'Kore', en: 'Kore', ...o.voices };
  const rate = o.usdPerMillionOutput ?? 10;
  return {
    kind: 'gemini',
    dev: false,
    voice: (lang) => ({ id: `gemini-${voices[lang]}`, label: `Gemini voice ${voices[lang]}` }),
    async synthesize(text, lang) {
      const res = await f(
        `https://generativelanguage.googleapis.com/v1beta/models/${o.model}:generateContent`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': o.apiKey },
          body: JSON.stringify({
            contents: [{ parts: [{ text }] }],
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voices[lang] } } },
            },
          }),
          signal: AbortSignal.timeout(120_000),
        },
      );
      const body = await res.text();
      if (!res.ok) throw new Error(`Gemini TTS: HTTP ${res.status} ${body.slice(0, 300)}`);
      const r = JSON.parse(body) as {
        candidates?: {
          content?: { parts?: { inlineData?: { mimeType?: string; data?: string } }[] };
        }[];
        usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
      };
      const part = r.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
      if (!part?.data) throw new Error('Gemini TTS returned no audio');
      const sampleRate = Number(/rate=(\d+)/.exec(part.mimeType ?? '')?.[1] ?? 24000);
      const wav = makeWav({
        sampleRate,
        channels: 1,
        bitsPerSample: 16,
        data: Buffer.from(part.data, 'base64'),
      });
      const tokens = r.usageMetadata?.candidatesTokenCount ?? 0;
      return { wav, costUsd: (tokens / 1e6) * rate };
    },
  };
}

export interface TtsEnv {
  NODE_ENV?: string;
  TTS_PROVIDER?: string;
  TTS_API_KEY?: string;
  GEMINI_API_KEY?: string;
  TTS_MODEL?: string;
}

/**
 * `TTS_PROVIDER=gemini` (key from TTS_API_KEY or GEMINI_API_KEY), `espeak`, or `dev` (the
 * default): eSpeak NG outside production, nothing in production. Null means TTS is off.
 */
export function createTtsProvider(env: TtsEnv, opts: { fetchImpl?: typeof fetch } = {}) {
  const kind = env.TTS_PROVIDER || 'dev';
  if (kind === 'gemini') {
    const apiKey = env.TTS_API_KEY || env.GEMINI_API_KEY;
    if (!apiKey) return null;
    return geminiTtsProvider({
      apiKey,
      model: env.TTS_MODEL || 'gemini-2.5-flash-preview-tts',
      fetchImpl: opts.fetchImpl,
    });
  }
  if (kind === 'espeak') return espeakProvider();
  if (kind === 'dev' && env.NODE_ENV !== 'production') return espeakProvider();
  return null;
}
