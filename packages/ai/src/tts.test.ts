import { describe, expect, it } from 'vitest';
import {
  createTtsProvider,
  espeakProvider,
  geminiTtsProvider,
  hasEspeak,
  makeWav,
  parseWav,
  wavMs,
} from './tts.js';

const espeak = await hasEspeak();

describe('WAV helpers', () => {
  it('round-trips PCM and measures duration', () => {
    const data = Buffer.alloc(24000 * 2); // 1 s of 24 kHz 16-bit mono silence
    const w = parseWav(makeWav({ sampleRate: 24000, channels: 1, bitsPerSample: 16, data }));
    expect(w).toMatchObject({ sampleRate: 24000, channels: 1, bitsPerSample: 16 });
    expect(wavMs(w)).toBe(1000);
    expect(() => parseWav(Buffer.from('nope'))).toThrow();
  });
});

describe('Gemini TTS', () => {
  it('sends the voice, wraps PCM in WAV and estimates cost', async () => {
    let sent: { url: string; body: unknown; key: string | null } | null = null;
    const fetchImpl = (async (url: string, init: RequestInit) => {
      sent = {
        url,
        body: JSON.parse(String(init.body)),
        key: new Headers(init.headers).get('x-goog-api-key'),
      };
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    inlineData: {
                      mimeType: 'audio/L16;codec=pcm;rate=24000',
                      data: Buffer.alloc(4800).toString('base64'),
                    },
                  },
                ],
              },
            },
          ],
          usageMetadata: { candidatesTokenCount: 1000 },
        }),
      );
    }) as unknown as typeof fetch;
    const p = geminiTtsProvider({ apiKey: 'test-key', model: 'tts-model', fetchImpl });
    const { wav, costUsd } = await p.synthesize('سلام', 'ar');
    expect(sent!.url).toContain('/models/tts-model:generateContent');
    expect(sent!.key).toBe('test-key');
    expect(JSON.stringify(sent!.body)).toContain('"voiceName":"Charon"');
    expect(wavMs(parseWav(wav))).toBe(100);
    expect(costUsd).toBeCloseTo(0.01);
    expect(p.voice('ur').label).toBe('Gemini voice Kore');
  });

  it('is chosen only with a key; the dev voice never runs in production', () => {
    expect(createTtsProvider({ TTS_PROVIDER: 'gemini' })).toBeNull();
    expect(createTtsProvider({ TTS_PROVIDER: 'gemini', GEMINI_API_KEY: 'k' })?.kind).toBe('gemini');
    expect(createTtsProvider({ NODE_ENV: 'production' })).toBeNull();
    expect(createTtsProvider({ NODE_ENV: 'development' })?.dev).toBe(true);
  });
});

describe.skipIf(!espeak)('eSpeak NG (dev voice)', () => {
  it('speaks Arabic and Urdu', async () => {
    const p = espeakProvider();
    for (const [text, lang] of [
      ['الْعِلْمُ نُورٌ', 'ar'],
      ['علم روشنی ہے', 'ur'],
    ] as const) {
      const w = parseWav((await p.synthesize(text, lang)).wav);
      expect(wavMs(w)).toBeGreaterThan(300);
    }
    expect(p.voice('ar').label).toContain('Dev voice');
  });
});
