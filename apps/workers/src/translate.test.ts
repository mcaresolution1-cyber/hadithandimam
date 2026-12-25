import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedBase, sql, type Db } from '@hl/db';
import { freshDatabase } from '@hl/db/testing';
import { importGlossary, importThaqalayn } from '@hl/data';
import type { AiProvider, BatchItem, BatchJob, GenerateResult } from '@hl/ai';
import {
  candidates,
  collectBatches,
  loadGlossary,
  submitTranslationBatch,
  translateDirect,
} from './translate/pipeline.js';

/*
 * The translation pipeline over the importers' offline fixtures, with a scripted provider that
 * returns "[FIXTURE]" text instead of calling Gemini.
 */
let db: Db;
let close: () => Promise<void>;
beforeAll(async () => {
  const conn = await freshDatabase({ suffix: 'workers_tr' });
  db = conn.db;
  close = () => conn.client.end();
  await seedBase(db);
  await importThaqalayn(db, { quiet: true });
  await importGlossary(db);
});
afterAll(async () => close?.());

function scripted(
  model: string,
  reply: (prompt: string) => string,
): AiProvider & { prompts: string[] } {
  const prompts: string[] = [];
  const gen = async (req: { prompt: string }): Promise<GenerateResult> => {
    prompts.push(req.prompt);
    return { text: reply(req.prompt), model, usage: { inputTokens: 1000, outputTokens: 500 } };
  };
  const batches = new Map<string, BatchJob>();
  return {
    kind: 'gemini',
    model,
    embeddingModel: 'none',
    embeddingDim: 4,
    prompts,
    generate: gen,
    embed: async () => [],
    async submitBatch(items: BatchItem[]) {
      const results = new Map<string, GenerateResult>();
      for (const it of items) results.set(it.key, await gen(it));
      batches.set('batches/t1', { id: 'batches/t1', state: 'running' });
      batches.set('done', { id: 'batches/t1', state: 'succeeded', results });
      return batches.get('batches/t1')!;
    },
    async getBatch() {
      return batches.get('done')!;
    },
  };
}
const urdu = () => '{"text":"[FIXTURE] ترجمہ"}';
const machine = async (lang: string) =>
  (await db.execute(sql`select entity_id, text, model, glossary_version, review_status from translations
    where origin = 'machine' and lang = ${lang} order by entity_id`)) as unknown as {
    entity_id: number;
    text: string;
    model: string;
    glossary_version: string;
    review_status: string;
  }[];

describe('machine translation pipeline', () => {
  it('drafts the gaps as pending, with model and glossary version, and never twice', async () => {
    const ai = scripted('m1', urdu);
    const { stats, cost } = await translateDirect(db, ai, { lang: 'ur', limit: 5 });
    expect(stats).toMatchObject({ candidates: 5, translated: 5, failed: 0 });
    expect(cost).toBeCloseTo((5 * (1000 * 0.1 + 500 * 0.4)) / 1e6);
    const rows = await machine('ur');
    expect(rows).toHaveLength(5);
    const g = await loadGlossary(db);
    expect(
      rows.every(
        (r) =>
          r.review_status === 'pending' && r.model === 'm1' && r.glossary_version === g.version,
      ),
    ).toBe(true);
    // The glossary goes into prompts that contain its terms.
    expect(ai.prompts.some((p) => p.includes('عليه السلام → علیہ السلام'))).toBe(true);
    const before = new Set(rows.map((r) => r.entity_id));
    await translateDirect(db, ai, { lang: 'ur', limit: 5 });
    const after = await machine('ur');
    expect(after).toHaveLength(10);
    expect(after.filter((r) => before.has(r.entity_id))).toHaveLength(5);
  });

  it('never touches approved text; retries rejected drafts only with a new model', async () => {
    const [a, r] = await machine('ur');
    await db.execute(sql`update translations set review_status = 'approved', text = 'approved [FIXTURE]'
      where origin = 'machine' and entity_id = ${a!.entity_id} and lang = 'ur'`);
    await db.execute(sql`update translations set review_status = 'rejected'
      where origin = 'machine' and entity_id = ${r!.entity_id} and lang = 'ur'`);
    const g = await loadGlossary(db);
    const same = await candidates(db, {
      lang: 'ur',
      limit: 10000,
      model: 'm1',
      glossary: g.version,
    });
    expect(same.map((c) => Number(c.id))).not.toContain(Number(r!.entity_id));
    const next = await candidates(db, {
      lang: 'ur',
      limit: 10000,
      model: 'm2',
      glossary: g.version,
    });
    expect(next.map((c) => Number(c.id))).toContain(Number(r!.entity_id));
    expect(next.map((c) => Number(c.id))).not.toContain(Number(a!.entity_id));
    // Saving a draft over the approved row's key changes nothing.
    const { saveDraft } = await import('./translate/pipeline.js');
    await saveDraft(db, {
      hadithId: Number(a!.entity_id),
      lang: 'ur',
      text: 'x',
      model: 'm1',
      glossary: g.version,
    });
    const kept = (await machine('ur')).find((x) => x.entity_id === a!.entity_id)!;
    expect(kept).toMatchObject({ text: 'approved [FIXTURE]', review_status: 'approved' });
  });

  it('skips hadith that already have a published translation', async () => {
    const g = await loadGlossary(db);
    const en = await candidates(db, {
      lang: 'en',
      limit: 100000,
      model: 'm1',
      glossary: g.version,
    });
    const published =
      (await db.execute(sql`select count(distinct entity_id)::int as n from translations
      where entity_type = 'hadith' and lang = 'en' and origin = 'published'`)) as unknown as {
        n: number;
      }[];
    const total = (await db.execute(sql`select count(*)::int as n from hadith`)) as unknown as {
      n: number;
    }[];
    expect(published[0]!.n).toBeGreaterThan(0);
    expect(en.length).toBe(total[0]!.n - published[0]!.n);
  });

  it('rejects replies in the wrong script and stops at the budget', async () => {
    const wrong = await translateDirect(
      db,
      scripted('m3', () => '{"text":"The Imam said"}'),
      {
        lang: 'ur',
        limit: 2,
      },
    );
    expect(wrong.stats).toMatchObject({ translated: 0, failed: 2 });
    const capped = await translateDirect(db, scripted('m3', urdu), {
      lang: 'ur',
      limit: 6,
      maxUsd: 0.0005,
      concurrency: 1,
    });
    expect(capped.stats.translated).toBe(2);
    expect(capped.stats.stopped_budget).toBe(4);
  });

  it('batch jobs are collected into pending drafts at half price', async () => {
    const ai = scripted('m4', urdu);
    const before = (await machine('ur')).length;
    const sub = await submitTranslationBatch(db, ai, { lang: 'ur', limit: 3 });
    expect(sub).toMatchObject({ items: 3, providerJob: 'batches/t1' });
    expect((await machine('ur')).length).toBe(before);
    expect(await collectBatches(db, ai)).toEqual([sub.jobId]);
    expect((await machine('ur')).length).toBe(before + 3);
    const [job] = (await db.execute(
      sql`select status, cost_usd, stats from ai_jobs where id = ${sub.jobId}`,
    )) as unknown as {
      status: string;
      cost_usd: number;
      stats: { translated: number };
    }[];
    expect(job).toMatchObject({ status: 'succeeded', stats: { translated: 3 } });
    expect(job!.cost_usd).toBeCloseTo((3 * (1000 * 0.1 + 500 * 0.4)) / 1e6 / 2, 6);
    expect(await collectBatches(db, ai)).toEqual([]);
  });
});
