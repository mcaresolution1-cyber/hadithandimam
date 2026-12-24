import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { seedBase, sql, type Db } from '@hl/db';
import { freshDatabase } from '@hl/db/testing';
import { buildHadithChunks, embedChunks, importThaqalayn } from '@hl/data';
import { devProvider, hashEmbedding, type AiProvider, type GenerateRequest } from '@hl/ai';
import { buildApp } from './app.js';
import { loadEnv } from './env.js';

/*
 * Ask over the Thaqalayn fixture rows. The model is a TEST STUB that returns scripted JSON and
 * records what it was sent; embeddings are the hashed dev ones (shared by both apps).
 */
const calls: GenerateRequest[] = [];
let script: (req: GenerateRequest) => string = () => '{"answer":"","no_source":true}';
const stub: AiProvider = {
  kind: 'gemini',
  model: 'stub-model [TEST]',
  embeddingModel: 'dev-hash',
  embeddingDim: 768,
  async generate(req) {
    calls.push(req);
    return {
      text: script(req),
      model: 'stub-model [TEST]',
      usage: { inputTokens: 1000, outputTokens: 100 },
    };
  },
  async embed(texts) {
    return texts.map((t) => hashEmbedding(t, 768));
  },
  submitBatch: () => Promise.reject(new Error('not used')),
  getBatch: () => Promise.reject(new Error('not used')),
};

const base = {
  NODE_ENV: 'test',
  RATE_LIMIT_MAX: '10000',
  AUTH_RATE_LIMIT_MAX: '10000',
  ASK_RATE_LIMIT: '10000',
  // Hashed embeddings: only shared words make a passage relevant.
  ASK_MIN_SIMILARITY: '0.99',
};
let db: Db;
let close: () => Promise<void>;
let app: FastifyInstance;
let dev: FastifyInstance;
let off: FastifyInstance;
let broke: FastifyInstance;
type Who = { cookie: string; id: string };
let reader: Who, other: Who;
let topic: { hadithId: number; chapter: string; book: number };

async function signUp(email: string): Promise<Who> {
  const res = await app.inject({
    method: 'POST',
    url: '/v1/auth/register',
    payload: { email, password: 'correct horse battery', name: 'Reader' },
  });
  const c = res.cookies.find((x) => x.name === 'hl_session')!;
  return { cookie: `hl_session=${c.value}`, id: res.json().user.id as string };
}
const ask = (body: object, who?: Who, a = app) =>
  a.inject({
    method: 'POST',
    url: '/v1/ask',
    headers: who ? { cookie: who.cookie, 'x-hl-csrf': '1' } : {},
    payload: body,
  });
const call = (method: 'GET' | 'POST' | 'DELETE', url: string, who?: Who, payload?: object) =>
  app.inject({
    method,
    url: `/v1${url}`,
    headers: who ? { cookie: who.cookie, 'x-hl-csrf': '1' } : {},
    ...(payload ? { payload } : {}),
  });

beforeAll(async () => {
  const conn = await freshDatabase({ suffix: 'ask' });
  db = conn.db;
  close = () => conn.client.end();
  await seedBase(db);
  await importThaqalayn(db, { quiet: true });
  await buildHadithChunks(db);
  await embedChunks(db, stub);
  // A chapter with a distinctive title and an English translation: questions are built from it.
  const [t] = (await db.execute(
    sql`select h.id as "hadithId", c.title_en as chapter, v.book_id as book from hadith h
        join chapters c on c.id = h.chapter_id join sections se on se.id = c.section_id
        join volumes v on v.id = se.volume_id
        where exists (select 1 from chunks k where k.entity_type = 'hadith' and k.entity_id = h.id and k.lang = 'en')
          and length(c.title_en) between 12 and 80
        order by h.id limit 1`,
  )) as unknown as { hadithId: number; chapter: string; book: number }[];
  topic = { ...t!, hadithId: Number(t!.hadithId), book: Number(t!.book) };
  const deps = { db, logger: false as const, meili: null };
  app = await buildApp({ ...deps, env: loadEnv(base), ai: stub });
  dev = await buildApp({ ...deps, env: loadEnv(base), ai: devProvider() });
  off = await buildApp({ ...deps, env: loadEnv(base), ai: null });
  broke = await buildApp({ ...deps, env: loadEnv({ ...base, AI_DAILY_BUDGET: '0' }), ai: stub });
  reader = await signUp('reader@ask.test');
  other = await signUp('other@ask.test');
}, 300_000);

afterAll(async () => {
  for (const a of [app, dev, off, broke]) await a?.close();
  await close?.();
});

const question = () => `What is narrated about ${topic.chapter}?`;

describe('chunks', () => {
  it('are rebuilt idempotently and keep their embeddings', async () => {
    const again = await buildHadithChunks(db);
    expect(again.written).toBe(0);
    const [r] = (await db.execute(
      sql`select count(*)::int as n, count(embedding)::int as e,
          count(*) filter (where citation ? 'hadithNo' and citation ? 'url')::int as c from chunks`,
    )) as unknown as { n: number; e: number; c: number }[];
    expect(r!.n).toBeGreaterThan(0);
    expect(r!.e).toBe(r!.n);
    expect(r!.c).toBe(r!.n);
  });
});

describe('ask', () => {
  it('answers only with citations of retrieved passages', async () => {
    script = () =>
      JSON.stringify({
        answer: 'The narration says this [S1]. Something invented [S9].',
        no_source: false,
      });
    calls.length = 0;
    const res = await ask({ question: question() });
    expect(res.statusCode, res.body).toBe(200);
    const a = res.json();
    expect(a.noSource).toBe(false);
    expect(a.answer).toBe('The narration says this [S1]. Something invented.');
    expect(a.citations.map((c: { ref: number }) => c.ref)).toEqual([1]);
    expect(a.citations[0].url).toMatch(/^\/hadith\/\d+$/);
    expect(a.sources.length).toBeGreaterThan(0);
    expect(a.sources.length).toBeLessThanOrEqual(6);
    // The model saw only the passages, tagged, and the rules.
    expect(calls).toHaveLength(1);
    expect(calls[0]!.system).toMatch(/ONLY the numbered passages/);
    expect(calls[0]!.prompt).toContain('[S1]');
    expect(calls[0]!.prompt).not.toContain(`[S${a.sources.length + 1}]`);
    const [job] = (await db.execute(
      sql`select count(*)::int as n from ai_jobs where kind = 'ask' and cost_usd > 0`,
    )) as unknown as { n: number }[];
    expect(job!.n).toBe(1);
  });

  it('serves the same question from the cache', async () => {
    calls.length = 0;
    const a = (await ask({ question: question() })).json();
    expect(a.cached).toBe(true);
    expect(a.answer).toBe('The narration says this [S1]. Something invented.');
    expect(calls).toHaveLength(0);
  });

  it('says "no source" when nothing relevant is retrieved, without calling the model', async () => {
    calls.length = 0;
    const a = (
      await ask({ question: 'Who won the football world cup championship final?' })
    ).json();
    expect(a).toMatchObject({ noSource: true, answer: '', citations: [], sources: [] });
    expect(calls).toHaveLength(0);
  });

  it('says "no source" when the model finds no answer or cites nothing valid', async () => {
    script = () => JSON.stringify({ answer: '', no_source: true });
    expect((await ask({ question: `${question()} (1)` })).json().noSource).toBe(true);
    script = () => JSON.stringify({ answer: 'From memory [S40].', no_source: false });
    const a = (await ask({ question: `${question()} (2)` })).json();
    expect(a).toMatchObject({ noSource: true, answer: '', citations: [] });
  });

  it('flags questions that ask for a ruling', async () => {
    script = () => JSON.stringify({ answer: 'The passage narrates [S1].', no_source: false });
    const a = (await ask({ question: `Is it haram? ${question()}` })).json();
    expect(a.ruling).toBe(true);
  });

  it('puts the passage asked about first', async () => {
    const a = (await ask({ question: 'Explain this', about: `hadith:${topic.hadithId}` })).json();
    expect(a.sources[0]).toMatchObject({ entityType: 'hadith', entityId: topic.hadithId, ref: 1 });
  });

  it('labels the keyless answer a source-grounded synthesis, never an answer from a model', async () => {
    const a = (await ask({ question: question() }, undefined, dev)).json();
    expect(a.dev).toBe(true);
    expect(a.answer.startsWith('Source-Grounded Synthesis:')).toBe(true);
    expect(a.answer).toContain('No AI model wrote this.');
    expect(a.answer).not.toMatch(/dev|fallback/i);
    expect(a.citations.length).toBeGreaterThan(0);
  });

  it('still answers from keyword search when no chunks or embeddings were built', async () => {
    // A server where `import chunks` never ran: passages are read straight from the hadith.
    await db.execute(sql`delete from chunks`);
    try {
      const a = (await ask({ question: `${question()} unchunked` }, undefined, dev)).json();
      expect(a.noSource).toBe(false);
      expect(a.citations.length).toBeGreaterThan(0);
      expect(a.sources[0]).toMatchObject({ entityType: 'hadith', chunkId: 0 });
      expect(a.sources[0].arabic || a.sources[0].text).toBeTruthy();
    } finally {
      await buildHadithChunks(db);
      await embedChunks(db, stub);
    }
  });

  it('is off without a provider and stops at the daily budget', async () => {
    expect((await ask({ question: question() }, undefined, off)).statusCode).toBe(503);
    script = () => JSON.stringify({ answer: 'x [S1]', no_source: false });
    expect((await ask({ question: `${question()} budget` }, undefined, broke)).statusCode).toBe(
      503,
    );
  });

  it('never cites a book that is not published', async () => {
    await db.execute(sql`update books set status = 'draft' where id = ${topic.book}`);
    try {
      const a = (await ask({ question: `${question()} hidden` })).json();
      expect(a.sources.some((s: { entityId: number }) => s.entityId === topic.hadithId)).toBe(
        false,
      );
    } finally {
      await db.execute(sql`update books set status = 'published' where id = ${topic.book}`);
    }
  });
});

describe('history and feedback', () => {
  it('keeps a signed-in reader’s conversation, with follow-ups', async () => {
    script = () => JSON.stringify({ answer: 'It is narrated [S1].', no_source: false });
    const first = (await ask({ question: `${question()} history` }, reader)).json();
    expect(first.conversationId).toBeTruthy();
    const follow = await ask(
      { question: 'And more?', conversationId: first.conversationId },
      reader,
    );
    expect(follow.statusCode).toBe(200);
    expect(calls.at(-1)!.prompt).toContain('Earlier question in this conversation');
    expect(
      (await ask({ question: 'Tell me more?', conversationId: first.conversationId }, other))
        .statusCode,
    ).toBe(404);
    expect(
      (await ask({ question: 'Tell me more?', conversationId: first.conversationId })).statusCode,
    ).toBe(401);

    const hist = (await call('GET', '/ask/history', reader)).json();
    expect(hist.items).toHaveLength(1);
    expect(hist.items[0]).toMatchObject({ id: first.conversationId, questions: 2 });
    const conv = (await call('GET', `/ask/conversations/${first.conversationId}`, reader)).json();
    expect(conv.items.map((q: { question: string }) => q.question)).toEqual([
      `${question()} history`,
      'And more?',
    ]);
    expect(
      (await call('GET', `/ask/conversations/${first.conversationId}`, other)).statusCode,
    ).toBe(404);
    expect((await call('GET', '/ask/history')).statusCode).toBe(401);

    expect((await call('POST', `/ask/${first.id}/feedback`, other, { value: 1 })).statusCode).toBe(
      404,
    );
    const fb = await call('POST', `/ask/${first.id}/feedback`, reader, { value: -1 });
    expect(fb.json()).toEqual({ id: first.id, feedback: -1 });

    expect(
      (await call('DELETE', `/ask/conversations/${first.conversationId}`, reader)).statusCode,
    ).toBe(204);
    expect((await call('GET', '/ask/history', reader)).json().items).toHaveLength(0);
  });
});
