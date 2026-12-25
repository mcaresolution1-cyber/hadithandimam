import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { schema, seedBase, sql, type Db } from '@hl/db';
import { freshDatabase } from '@hl/db/testing';
import type { AiProvider, GenerateResult } from '@hl/ai';
import { glossUrdu } from './dictionary/gloss-ur.js';

/*
 * Urdu glosses with a scripted provider: what a model returns is checked before it is stored,
 * and the dev fallback never writes a gloss.
 */
let db: Db;
let close: () => Promise<void>;
beforeAll(async () => {
  const conn = await freshDatabase({ suffix: 'workers_gloss' });
  db = conn.db;
  close = () => conn.client.end();
  await seedBase(db);
  await db.insert(schema.dictionaryEntries).values([
    {
      lexicon: 'camel',
      entryKey: 'k1',
      lemma: 'عِلْم',
      lemmaNorm: 'علم',
      pos: 'noun',
      glossEn: 'knowledge',
      freq: 9,
    },
    {
      lexicon: 'camel',
      entryKey: 'k2',
      lemma: 'كِتاب',
      lemmaNorm: 'كتاب',
      pos: 'noun',
      glossEn: 'book',
      freq: 5,
    },
    {
      lexicon: 'camel',
      entryKey: 'k3',
      lemma: 'صَلاة',
      lemmaNorm: 'صلاه',
      pos: 'noun',
      glossEn: 'prayer',
      freq: 1,
    },
  ]);
});
afterAll(async () => close?.());

function provider(kind: 'gemini' | 'dev', reply: (ids: number[]) => unknown): AiProvider {
  return {
    kind,
    model: 'test-model',
    embeddingModel: 'none',
    embeddingDim: 4,
    async generate(req): Promise<GenerateResult> {
      const ids = (JSON.parse(req.prompt) as { id: number }[]).map((x) => x.id);
      return {
        text: JSON.stringify(reply(ids)),
        model: 'test-model',
        usage: { inputTokens: 100, outputTokens: 50 },
      };
    },
    embed: async () => [],
    submitBatch: async () => ({ id: 'x', state: 'failed' }),
    getBatch: async () => ({ id: 'x', state: 'failed' }),
  };
}

const glosses = async () =>
  (await db.execute(
    sql`select lemma_norm, gloss_ur, gloss_ur_model from dictionary_entries order by freq desc`,
  )) as unknown as { lemma_norm: string; gloss_ur: string | null; gloss_ur_model: string | null }[];

describe('Urdu glosses', () => {
  it('refuses the dev fallback, so no placeholder is stored', async () => {
    await expect(
      glossUrdu(
        db,
        provider('dev', () => []),
      ),
    ).rejects.toThrow(/GEMINI_API_KEY/);
    expect((await glosses()).every((g) => g.gloss_ur === null)).toBe(true);
  });

  it('stores checked Urdu glosses with the model and skips bad ones', async () => {
    const res = await glossUrdu(
      db,
      provider('gemini', (ids) => [
        { id: ids[0], ur: 'علم؛ جاننا' },
        { id: ids[1], ur: 'book' }, // not Urdu script: rejected
        // the third is missing from the reply
      ]),
      { batchSize: 10 },
    );
    expect(res).toMatchObject({ written: 1, skipped: 2 });
    const g = await glosses();
    expect(g[0]).toMatchObject({
      lemma_norm: 'علم',
      gloss_ur: 'علم؛ جاننا',
      gloss_ur_model: 'test-model',
    });
    expect(g[1]!.gloss_ur).toBeNull();
    expect(g[2]!.gloss_ur).toBeNull();
  });
});
