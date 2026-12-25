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
  kind: 'gemini' | 'espeak' | 'edge' | 'piper';
  /** True for voices that are only for development and must be labelled as such. */
  dev: boolean;
  /** Free and quick: the API makes speech at once instead of queueing a paid job. */
  free?: boolean;
  /** The voice to use: the one asked for when the provider has it, else the language default. */
  voice(lang: TtsLang, id?: string): TtsVoice;
  /** Every voice offered for a language (for the voice picker). */
  voices?(lang: TtsLang): TtsVoice[];
  /** Speech for one segment, as PCM WAV, with its cost in USD (0 when free). */
  synthesize(
    text: string,
    lang: TtsLang,
    voiceId?: string,
  ): Promise<{ wav: Buffer; costUsd: number }>;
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

/**
 * Microsoft Edge "Read aloud" neural voices: free, no key. The service is the one the Edge browser
 * uses; it has no published terms for server use, so it is opt-in by TTS_PROVIDER and every
 * failure falls back (see the API's TTS route). The first voice per language is the default.
 */
export const EDGE_VOICES: Record<TtsLang, { id: string; label: string }[]> = {
  ar: [
    { id: 'ar-SA-HamedNeural', label: 'Hamed (Saudi Arabic, male)' },
    { id: 'ar-EG-ShakirNeural', label: 'Shakir (Egyptian Arabic, male)' },
    { id: 'ar-IQ-BasselNeural', label: 'Bassel (Iraqi Arabic, male)' },
    { id: 'ar-SA-ZariyahNeural', label: 'Zariyah (Saudi Arabic, female)' },
  ],
  ur: [
    { id: 'ur-PK-AsadNeural', label: 'Asad (Urdu, male)' },
    { id: 'ur-PK-UzmaNeural', label: 'Uzma (Urdu, female)' },
  ],
  en: [
    { id: 'en-GB-RyanNeural', label: 'Ryan (British English, male)' },
    { id: 'en-US-GuyNeural', label: 'Guy (US English, male)' },
    { id: 'en-GB-SoniaNeural', label: 'Sonia (British English, female)' },
    { id: 'en-US-AriaNeural', label: 'Aria (US English, female)' },
  ],
};

const xmlEscape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** MP3 (or any audio) to 24 kHz mono 16-bit WAV with ffmpeg. */
export function decodeToWav(audio: Buffer, bin = 'ffmpeg'): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, [
      '-v',
      'error',
      '-i',
      'pipe:0',
      '-ac',
      '1',
      '-ar',
      '24000',
      '-f',
      'wav',
      'pipe:1',
    ]);
    const out: Buffer[] = [];
    let err = '';
    child.stdout.on('data', (d: Buffer) => out.push(d));
    child.stderr.on('data', (d: Buffer) => (err += d.toString()));
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0
        ? resolve(Buffer.concat(out))
        : reject(new Error(`ffmpeg exited ${code}: ${err.slice(0, 200)}`)),
    );
    child.stdin.on('error', () => {});
    child.stdin.end(audio);
  });
}

export interface EdgeTtsOptions {
  /** An outbound proxy (HTTPS_PROXY), when the server reaches the internet through one. */
  proxy?: string;
  timeoutMs?: number;
  /** Replaces the network call in tests: returns MP3 bytes. */
  fetchMp3?: (ssmlText: string, voice: string) => Promise<Buffer>;
}

/** Edge neural voices; each segment is fetched as MP3 and decoded to WAV for the pipeline. */
export function edgeTtsProvider(o: EdgeTtsOptions = {}): TtsProvider {
  const pick = (lang: TtsLang, id?: string) => {
    const bare = id?.replace(/^edge-/, '');
    return EDGE_VOICES[lang].find((v) => v.id === bare) ?? EDGE_VOICES[lang][0]!;
  };
  const fetchMp3 =
    o.fetchMp3 ??
    (async (text: string, voice: string) => {
      const { MsEdgeTTS, OUTPUT_FORMAT } = await import('msedge-tts');
      let agent: import('node:http').Agent | undefined;
      if (o.proxy) {
        const { HttpsProxyAgent } = await import('https-proxy-agent');
        agent = new HttpsProxyAgent(o.proxy);
      }
      const tts = new MsEdgeTTS(agent ? { agent } : {});
      const timeout = o.timeoutMs ?? 30_000;
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        return await Promise.race([
          (async () => {
            await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
            const { audioStream } = tts.toStream(text);
            const chunks: Buffer[] = [];
            for await (const c of audioStream) chunks.push(c as Buffer);
            return Buffer.concat(chunks);
          })(),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error('Edge TTS timed out')), timeout);
          }),
        ]);
      } finally {
        clearTimeout(timer);
        tts.close();
      }
    });
  return {
    kind: 'edge',
    dev: false,
    free: true,
    voice: (lang, id) => {
      const v = pick(lang, id);
      return { id: `edge-${v.id}`, label: `${v.label} · Microsoft neural voice` };
    },
    voices: (lang) =>
      EDGE_VOICES[lang].map((v) => ({
        id: `edge-${v.id}`,
        label: `${v.label} · Microsoft neural voice`,
      })),
    async synthesize(text, lang, voiceId) {
      const v = pick(lang, voiceId);
      // The service now and then closes a stream early: try a segment up to three times.
      let last: unknown;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const mp3 = await fetchMp3(xmlEscape(text), v.id);
          if (mp3.length < 200) throw new Error('Edge TTS returned no audio');
          return { wav: await decodeToWav(mp3), costUsd: 0 };
        } catch (e) {
          last = e;
          await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
        }
      }
      throw last;
    },
  };
}

/**
 * Piper (offline neural TTS, MIT) when installed on the server: PIPER_BIN and a voice model per
 * language (PIPER_VOICE_AR, PIPER_VOICE_UR, PIPER_VOICE_EN). Languages without a model are not
 * offered.
 */
export function piperProvider(o: {
  bin: string;
  models: Partial<Record<TtsLang, string>>;
}): TtsProvider {
  return {
    kind: 'piper',
    dev: false,
    free: true,
    voice: (lang) => ({ id: `piper-${lang}`, label: 'Piper voice (offline)' }),
    synthesize: (text, lang) =>
      new Promise((resolve, reject) => {
        const model = o.models[lang];
        if (!model) return reject(new Error(`No Piper voice for ${lang}`));
        const child = spawn(o.bin, ['--model', model, '--output_file', '-']);
        const out: Buffer[] = [];
        let err = '';
        child.stdout.on('data', (d: Buffer) => out.push(d));
        child.stderr.on('data', (d: Buffer) => (err += d.toString()));
        child.on('error', reject);
        child.on('close', (code) =>
          code === 0
            ? resolve({ wav: Buffer.concat(out), costUsd: 0 })
            : reject(new Error(`piper exited ${code}: ${err.slice(0, 200)}`)),
        );
        child.stdin.end(text);
      }),
  };
}

export interface TtsEnv {
  NODE_ENV?: string;
  TTS_PROVIDER?: string;
  TTS_API_KEY?: string;
  GEMINI_API_KEY?: string;
  TTS_MODEL?: string;
  HTTPS_PROXY?: string;
  PIPER_BIN?: string;
  PIPER_VOICE_AR?: string;
  PIPER_VOICE_UR?: string;
  PIPER_VOICE_EN?: string;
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
  if (kind === 'edge') return edgeTtsProvider({ proxy: env.HTTPS_PROXY });
  if (kind === 'espeak') return espeakProvider();
  if (kind === 'dev' && env.NODE_ENV !== 'production') return espeakProvider();
  return null;
}

/**
 * The local engine tried when the main voice fails: Piper when configured, else eSpeak NG outside
 * production. Null when there is none (the browser's own voice is the last resort).
 */
export function createFallbackTts(env: TtsEnv): TtsProvider | null {
  if (env.PIPER_BIN && (env.PIPER_VOICE_AR || env.PIPER_VOICE_UR || env.PIPER_VOICE_EN))
    return piperProvider({
      bin: env.PIPER_BIN,
      models: { ar: env.PIPER_VOICE_AR, ur: env.PIPER_VOICE_UR, en: env.PIPER_VOICE_EN },
    });
  if (env.NODE_ENV !== 'production' && (env.TTS_PROVIDER ?? 'dev') !== 'espeak')
    return espeakProvider();
  return null;
}
