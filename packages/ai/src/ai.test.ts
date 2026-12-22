import { describe, expect, it } from 'vitest';
import {
  buildTranslationRequest,
  createAiProvider,
  DEV_LABEL,
  devTranslation,
  geminiProvider,
  glossaryVersion,
  hashEmbedding,
  parseTranslation,
  relevantTerms,
} from './index.js';

// Test-only glossary rows (fixtures, not the project glossary).
const terms = [
  { termAr: 'عليه السلام', preferredUr: 'علیہ السلام', preferredEn: '(a.s.)', notes: null },
  { termAr: 'أبي عبد الله', preferredUr: 'ابو عبد اللہ', preferredEn: 'Abu Abdillah', notes: null },
  { termAr: 'الزكاة', preferredUr: 'زکات', preferredEn: null, notes: null },
];

describe('glossary', () => {
  it('version is stable and order independent', () => {
    expect(glossaryVersion(terms)).toBe(glossaryVersion([...terms].reverse()));
    expect(glossaryVersion(terms)).toMatch(/^g-[0-9a-f]{12}$/);
    expect(glossaryVersion(terms.slice(1))).not.toBe(glossaryVersion(terms));
  });
  it('picks only terms present in the text and with a rendering in the language', () => {
    const ar = 'عن أبي عبد اللّه عليه السّلام قال';
    expect(relevantTerms(ar, terms, 'ur').map((t) => t.termAr)).toEqual([
      'أبي عبد الله',
      'عليه السلام',
    ]);
    expect(relevantTerms('في الزكاة', terms, 'en')).toEqual([]);
  });
  it('puts the relevant glossary in the prompt', () => {
    const req = buildTranslationRequest({
      key: 'h1',
      arabic: 'عن أبي عبد الله عليه السلام',
      lang: 'ur',
      glossary: terms,
    });
    expect(req.prompt).toContain('عليه السلام → علیہ السلام');
    expect(req.prompt).not.toContain('الزكاة');
    expect(req.system).toContain('not through English');
    expect(req.json).toBe(true);
  });
});

describe('parseTranslation', () => {
  it('accepts JSON in the right script and rejects the rest', () => {
    expect(parseTranslation('{"text":" امام نے فرمایا "}', 'ur')).toBe('امام نے فرمایا');
    expect(() => parseTranslation('not json', 'ur')).toThrow('JSON');
    expect(() => parseTranslation('{"text":""}', 'ur')).toThrow('no text');
    expect(() => parseTranslation('{"text":"The Imam said"}', 'ur')).toThrow('Urdu');
  });
});

describe('providers', () => {
  it('dev fallback is labelled and off in production', async () => {
    const dev = createAiProvider({})!;
    expect(dev.kind).toBe('dev');
    expect((await dev.generate({ prompt: 'x' })).text.startsWith(DEV_LABEL)).toBe(true);
    expect(devTranslation('ur')).toContain(DEV_LABEL);
    expect(createAiProvider({ NODE_ENV: 'production' })).toBeNull();
  });
  it('dev embeddings are deterministic, normalised and lexical', () => {
    const a = hashEmbedding('العلم نور', 64);
    expect(hashEmbedding('العلم نور', 64)).toEqual(a);
    expect(Math.hypot(...a)).toBeCloseTo(1);
    const dot = (x: number[], y: number[]) => x.reduce((s, v, i) => s + v * y[i]!, 0);
    expect(dot(a, hashEmbedding('نور العلم', 64))).toBeGreaterThan(
      dot(a, hashEmbedding('الصلاة', 64)),
    );
  });
  it('gemini calls generateContent with the key in a header and parses usage', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"text":"ok"}' }] } }],
          usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 3 },
        }),
      );
    }) as unknown as typeof fetch;
    const g = geminiProvider({
      apiKey: 'k',
      model: 'm',
      embeddingModel: 'e',
      embeddingDim: 4,
      fetchImpl,
    });
    const r = await g.generate({ system: 's', prompt: 'p', json: true });
    expect(r).toEqual({
      text: '{"text":"ok"}',
      model: 'm',
      usage: { inputTokens: 12, outputTokens: 3 },
    });
    expect(calls[0]!.url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/m:generateContent',
    );
    expect(calls[0]!.url).not.toContain('key=');
    expect((calls[0]!.init.headers as Record<string, string>)['x-goog-api-key']).toBe('k');
    const sent = JSON.parse(String(calls[0]!.init.body));
    expect(sent.generationConfig.responseMimeType).toBe('application/json');
    expect(sent.systemInstruction.parts[0].text).toBe('s');
  });
  it('gemini batch results are matched by key', async () => {
    const fetchImpl = (async () =>
      new Response(
        JSON.stringify({
          name: 'batches/1',
          metadata: { state: 'BATCH_STATE_SUCCEEDED' },
          done: true,
          response: {
            inlinedResponses: {
              inlinedResponses: [
                {
                  metadata: { key: 'b' },
                  response: { candidates: [{ content: { parts: [{ text: 'B' }] } }] },
                },
                { metadata: { key: 'a' }, error: { message: 'quota' } },
              ],
            },
          },
        }),
      )) as unknown as typeof fetch;
    const g = geminiProvider({
      apiKey: 'k',
      model: 'm',
      embeddingModel: 'e',
      embeddingDim: 4,
      fetchImpl,
    });
    const job = await g.getBatch('batches/1');
    expect(job.state).toBe('succeeded');
    expect(job.results!.get('b')).toMatchObject({ text: 'B' });
    expect(job.results!.get('a')).toEqual({ error: 'quota' });
  });
});
