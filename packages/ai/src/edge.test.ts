import { describe, expect, it } from 'vitest';
import { EDGE_VOICES, edgeTtsProvider } from './tts.js';

describe('Edge neural voices', () => {
  const seen: { text: string; voice: string }[] = [];
  const tts = edgeTtsProvider({
    fetchMp3: async (text, voice) => {
      seen.push({ text, voice });
      return Buffer.alloc(0);
    },
  });

  it('offers the listed voices, defaulting to the first per language', () => {
    expect(tts.free).toBe(true);
    expect(tts.voices!('ur').map((v) => v.id)).toEqual([
      'edge-ur-PK-AsadNeural',
      'edge-ur-PK-UzmaNeural',
    ]);
    expect(tts.voice('ar').id).toBe('edge-ar-SA-HamedNeural');
    expect(tts.voice('en', 'edge-en-US-AriaNeural').id).toBe('edge-en-US-AriaNeural');
    expect(tts.voice('en', 'en-GB-SoniaNeural').id).toBe('edge-en-GB-SoniaNeural');
    // A voice of another language, or an unknown one, falls back to the default.
    expect(tts.voice('en', 'edge-ar-SA-HamedNeural').id).toBe('edge-en-GB-RyanNeural');
    expect(Object.values(EDGE_VOICES).flat()).toHaveLength(10);
  });

  it('escapes the text for SSML and rejects empty audio', async () => {
    await expect(tts.synthesize('a < b & "c"', 'en', 'edge-en-US-GuyNeural')).rejects.toThrow(
      'no audio',
    );
    expect(seen.at(-1)).toEqual({ text: 'a &lt; b &amp; &quot;c&quot;', voice: 'en-US-GuyNeural' });
  });
});
