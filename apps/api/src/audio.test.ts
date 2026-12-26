import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { seedBase, sql, type Db } from '@hl/db';
import { freshDatabase } from '@hl/db/testing';
import { importThaqalayn, passageText, textSha256 } from '@hl/data';
import { speechSegments } from '@hl/shared';
import { makeWav, type TtsProvider } from '@hl/ai';
import { localStorage, type Storage } from '@hl/storage';
import { buildApp } from './app.js';
import { loadEnv } from './env.js';
import { recordingJobs } from './lib/jobs.js';

/*
 * Audio over the Thaqalayn fixture rows. The voice is a TEST STUB (1 ms of silence per
 * character, labelled "[TEST]"); MP3 encoding runs the real ffmpeg.
 */
const stubTts = (dev: boolean): TtsProvider => ({
  kind: dev ? 'espeak' : 'gemini',
  dev,
  voice: (lang) => ({ id: `stub-${lang}`, label: 'Stub voice [TEST]' }),
  synthesize: async (text) => ({
    wav: makeWav({
      sampleRate: 8000,
      channels: 1,
      bitsPerSample: 16,
      data: Buffer.alloc(16 * text.length),
    }),
    costUsd: 0.01,
  }),
});

const base = {
  NODE_ENV: 'test',
  RATE_LIMIT_MAX: '10000',
  AUTH_RATE_LIMIT_MAX: '10000',
  PDF_UPLOAD_MAX_MB: '1',
};
let db: Db;
let close: () => Promise<void>;
let storage: Storage;
let app: FastifyInstance;
let queued: FastifyInstance;
let broke: FastifyInstance;
const jobs = recordingJobs();
type Who = { cookie: string; id: string };
let reader: Who, contributor: Who, reviewer: Who, admin: Who;
let hadithId: number;

async function signUp(email: string, role = 'reader'): Promise<Who> {
  const res = await app.inject({
    method: 'POST',
    url: '/v1/auth/register',
    payload: { email, password: 'correct horse battery', name: role },
  });
  const c = res.cookies.find((x) => x.name === 'hl_session')!;
  const id = res.json().user.id as string;
  await db.execute(sql`update users set role = ${role} where id = ${id}`);
  return { cookie: `hl_session=${c.value}`, id };
}
const call = (
  method: 'GET' | 'POST',
  url: string,
  who?: Who,
  payload?: object,
  a = app,
  headers = {},
) =>
  a.inject({
    method,
    url: `/v1${url}`,
    headers: { ...(who ? { cookie: who.cookie, 'x-hl-csrf': '1' } : {}), ...headers },
    ...(payload ? { payload } : {}),
  });
function upload(who: Who, fields: Record<string, string>, file?: Buffer) {
  const b = `----hl${Math.random().toString(16).slice(2)}`;
  const parts: Buffer[] = Object.entries(fields).map(([k, v]) =>
    Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`),
  );
  if (file)
    parts.push(
      Buffer.from(
        `--${b}\r\nContent-Disposition: form-data; name="file"; filename="n.mp3"\r\nContent-Type: audio/mpeg\r\n\r\n`,
      ),
      file,
      Buffer.from('\r\n'),
    );
  parts.push(Buffer.from(`--${b}--\r\n`));
  return app.inject({
    method: 'POST',
    url: '/v1/admin/audio',
    headers: {
      'content-type': `multipart/form-data; boundary=${b}`,
      cookie: who.cookie,
      'x-hl-csrf': '1',
    },
    payload: Buffer.concat(parts),
  });
}

beforeAll(async () => {
  const conn = await freshDatabase({ suffix: 'audio' });
  db = conn.db;
  close = () => conn.client.end();
  await seedBase(db);
  await importThaqalayn(db, { quiet: true });
  storage = localStorage(await mkdtemp(join(tmpdir(), 'hl-api-audio-')));
  app = await buildApp({
    env: loadEnv(base),
    db,
    logger: false,
    storage,
    tts: stubTts(true),
    jobs,
    meili: null,
  });
  queued = await buildApp({
    env: loadEnv(base),
    db,
    logger: false,
    storage,
    tts: stubTts(false),
    jobs,
    meili: null,
  });
  broke = await buildApp({
    env: loadEnv({ ...base, AI_DAILY_BUDGET: '0' }),
    db,
    logger: false,
    storage,
    tts: stubTts(false),
    jobs: null,
    meili: null,
  });
  reader = await signUp('reader@audio.test');
  contributor = await signUp('narrator@audio.test', 'contributor');
  reviewer = await signUp('reviewer@audio.test', 'reviewer');
  admin = await signUp('admin@audio.test', 'admin');
  const [h] = (await db.execute(
    sql`select h.id from hadith h where exists (select 1 from translations t where t.entity_type = 'hadith'
        and t.entity_id = h.id and t.lang = 'en' and t.review_status = 'approved') order by h.id limit 1`,
  )) as unknown as { id: number }[];
  hadithId = Number(h!.id);
}, 240_000);

afterAll(async () => {
  for (const a of [app, queued, broke]) await a?.close();
  await close?.();
});

const matn = async () =>
  (
    (await db.execute(
      sql`select coalesce(matn_ar, text_ar_full) as t from hadith where id = ${hadithId}`,
    )) as unknown as {
      t: string;
    }[]
  )[0]!.t;

describe('synthetic speech', () => {
  it('lists no tracks yet and offers the languages that have text', async () => {
    const body = (await call('GET', `/audio/hadith/${hadithId}`)).json();
    expect(body.tracks).toEqual([]);
    expect(body.tts.available).toBe(true);
    expect(body.tts.langs.sort()).toEqual(['ar', 'en']);
  });

  it('makes a cached MP3 with timings that point into the text', async () => {
    // A guest can have it read aloud (rate-limited by address).
    const res = await call('POST', `/audio/hadith/${hadithId}/tts`, undefined, { lang: 'ar' });
    expect(res.statusCode).toBe(201);
    const { track } = res.json();
    const text = await matn();
    expect(track).toMatchObject({
      kind: 'tts',
      lang: 'ar',
      narrator: 'Stub voice [TEST]',
      mime: 'audio/mpeg',
    });
    expect(track.textHash).toBe(textSha256(text));
    expect(track.timings.length).toBeGreaterThan(0);
    for (const t of track.timings) {
      expect(t.endMs).toBeGreaterThan(t.startMs);
      expect(text.slice(t.from, t.to).trim().length).toBeGreaterThan(0);
    }
    // Cached: a signed-in reader asking next gets the same file.
    const again = (
      await call('POST', `/audio/hadith/${hadithId}/tts`, reader, { lang: 'ar' })
    ).json();
    expect(again.track.id).toBe(track.id);
    const list = (await call('GET', `/audio/hadith/${hadithId}`)).json();
    expect(list.tracks.map((t: { id: number }) => t.id)).toEqual([track.id]);
    expect(list.tts.langs).toEqual(['en']);
  });

  it('serves the file with Range support', async () => {
    const { tracks } = (await call('GET', `/audio/hadith/${hadithId}`)).json();
    const full = await call('GET', tracks[0].url.replace('/v1', ''));
    expect(full.statusCode).toBe(200);
    expect(full.headers['content-type']).toBe('audio/mpeg');
    expect(full.headers['accept-ranges']).toBe('bytes');
    expect(full.rawPayload.length).toBe(tracks[0].sizeBytes);
    const part = await call('GET', tracks[0].url.replace('/v1', ''), undefined, undefined, app, {
      range: 'bytes=0-99',
    });
    expect(part.statusCode).toBe(206);
    expect(part.rawPayload.length).toBe(100);
    expect(part.headers['content-range']).toBe(`bytes 0-99/${tracks[0].sizeBytes}`);
    const bad = await call('GET', tracks[0].url.replace('/v1', ''), undefined, undefined, app, {
      range: 'bytes=999999999-',
    });
    expect(bad.statusCode).toBe(416);
  });

  it('drops a track when its text changes', async () => {
    const before = await matn();
    await db.execute(
      sql`update hadith set matn_ar = ${before + ' (corrected)'} where id = ${hadithId}`,
    );
    try {
      const body = (await call('GET', `/audio/hadith/${hadithId}`)).json();
      expect(body.tracks).toEqual([]);
      expect(body.tts.langs).toContain('ar');
    } finally {
      await db.execute(sql`update hadith set matn_ar = ${before} where id = ${hadithId}`);
    }
  });

  it('refuses languages without approved text, queues real voices, and keeps to the budget', async () => {
    expect(
      (await call('POST', `/audio/hadith/${hadithId}/tts`, reader, { lang: 'ur' })).statusCode,
    ).toBe(409);
    const q = await call('POST', `/audio/hadith/${hadithId}/tts`, reader, { lang: 'en' }, queued);
    expect(q.statusCode).toBe(202);
    expect(jobs.added.at(-1)).toMatchObject({
      queue: 'tts',
      data: { lang: 'en', ids: [hadithId] },
    });
    await db.execute(
      sql`insert into ai_jobs (kind, model, status, cost_usd) values ('tts', 'stub', 'succeeded', 0.5)`,
    );
    // Over budget: no paid voice, and no error either; the device reads it.
    const over = await call('POST', `/audio/hadith/${hadithId}/tts`, reader, { lang: 'en' }, broke);
    expect(over.statusCode).toBe(200);
    expect(over.json()).toMatchObject({ fallback: 'browser_tts', lang: 'en-GB' });
  });

  it('never fails with 500: a failing voice falls back to the next engine, then the device', async () => {
    const fails: TtsProvider = {
      ...stubTts(false),
      kind: 'edge',
      free: true,
      voice: (l) => ({ id: `failing-${l}`, label: 'Failing voice [TEST]' }),
      synthesize: async () => {
        throw new Error('network down');
      },
    };
    const toDevice = await buildApp({
      env: loadEnv(base),
      db,
      logger: false,
      storage,
      tts: fails,
      ttsFallback: null,
      jobs: null,
      meili: null,
    });
    const toLocal = await buildApp({
      env: loadEnv(base),
      db,
      logger: false,
      storage,
      tts: fails,
      ttsFallback: {
        ...stubTts(true),
        voice: (l) => ({ id: `local-${l}`, label: 'Local voice [TEST]' }),
      },
      jobs: null,
      meili: null,
    });
    try {
      const dev = await call(
        'POST',
        `/audio/hadith/${hadithId}/tts`,
        undefined,
        { lang: 'ar' },
        toDevice,
      );
      expect(dev.statusCode).toBe(200);
      expect(dev.json()).toMatchObject({
        status: 'fallback',
        fallback: 'browser_tts',
        lang: 'ar-SA',
      });
      expect(dev.json().text).toBe(await matn());
      const loc = await call(
        'POST',
        `/audio/hadith/${hadithId}/tts`,
        undefined,
        { lang: 'en' },
        toLocal,
      );
      expect(loc.statusCode).toBe(201);
      expect(loc.json().track.narrator).toBe('Local voice [TEST]');
    } finally {
      await toDevice.close();
      await toLocal.close();
      await db.execute(sql`delete from audio_tracks where voice like 'local-%'`);
    }
  });

  it('reads with the voice asked for, offers the voice list, and reads duas', async () => {
    const voices = ['v-one', 'v-two'];
    const many: TtsProvider = {
      ...stubTts(false),
      kind: 'edge',
      free: true,
      voice: (_l, id) => ({
        id: voices.includes(id ?? '') ? id! : 'v-one',
        label: `Voice ${id ?? 'v-one'}`,
      }),
      voices: () => voices.map((id) => ({ id, label: `Voice ${id}` })),
    };
    const a = await buildApp({
      env: loadEnv(base),
      db,
      logger: false,
      storage,
      tts: many,
      ttsFallback: null,
      jobs: null,
      meili: null,
    });
    try {
      const list = (await call('GET', `/audio/hadith/${hadithId}`, undefined, undefined, a)).json();
      expect(list.tts.voices.ar.map((v: { id: string }) => v.id)).toEqual(voices);
      const two = await call(
        'POST',
        `/audio/hadith/${hadithId}/tts`,
        undefined,
        { lang: 'ar', voice: 'v-two' },
        a,
      );
      expect(two.statusCode).toBe(201);
      expect(two.json().track.voice).toBe('v-two');
      // The same request again is served from the cache.
      const again = await call(
        'POST',
        `/audio/hadith/${hadithId}/tts`,
        undefined,
        { lang: 'ar', voice: 'v-two' },
        a,
      );
      expect(again.json().track.id).toBe(two.json().track.id);
      const [d] = (await db.execute(sql`select id from duas order by id limit 1`)) as unknown as {
        id: number;
      }[];
      if (d) {
        const dua = await call('POST', `/audio/dua/${d.id}/tts`, undefined, { lang: 'ar' }, a);
        expect([201, 404]).toContain(dua.statusCode);
      }
    } finally {
      await a.close();
      await db.execute(sql`delete from audio_tracks where voice like 'v-%'`);
    }
  });

  it('reads a long passage in parts with a free voice: listed at once, each part made once', async () => {
    let calls = 0;
    const free: TtsProvider = {
      ...stubTts(false),
      kind: 'edge',
      free: true,
      voice: () => ({ id: 'v-free', label: 'Free voice [TEST]' }),
      synthesize: async (text, lang) => {
        calls++;
        return stubTts(false).synthesize(text, lang);
      },
    };
    const a = await buildApp({
      env: loadEnv(base),
      db,
      logger: false,
      storage,
      tts: free,
      ttsFallback: null,
      jobs: null,
      meili: null,
    });
    try {
      // The longest Arabic passage in the fixture: long enough to be read in parts.
      const [h] = (await db.execute(
        sql`select id from hadith order by length(coalesce(matn_ar, text_ar_full)) desc limit 1`,
      )) as unknown as { id: number }[];
      const id = Number(h!.id);
      const text = (await passageText(db, 'hadith', id, 'ar'))!;
      const segs = speechSegments(text);
      expect(segs.length).toBeGreaterThanOrEqual(8);
      const res = await call('POST', `/audio/hadith/${id}/tts`, undefined, { lang: 'ar' }, a);
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.status).toBe('parts');
      expect(body.voice.id).toBe('v-free');
      expect(body.parts).toHaveLength(segs.length);
      expect(text.slice(body.parts[0].from, body.parts[0].to)).toBe(segs[0]!.text);
      expect(calls).toBe(0); // nothing is made until a part is asked for

      const part = await call(
        'GET',
        `/audio/hadith/${id}/tts/parts/1?lang=ar`,
        undefined,
        undefined,
        a,
      );
      expect(part.statusCode).toBe(200);
      expect(part.headers['content-type']).toContain('audio/mpeg');
      expect(part.rawPayload.length).toBeGreaterThan(100);
      expect(calls).toBe(1);
      // Kept: asking again does not call the voice.
      await call('GET', `/audio/hadith/${id}/tts/parts/1?lang=ar`, undefined, undefined, a);
      expect(calls).toBe(1);
      const missing = await call(
        'GET',
        `/audio/hadith/${id}/tts/parts/${segs.length}?lang=ar`,
        undefined,
        undefined,
        a,
      );
      expect(missing.statusCode).toBe(404);
    } finally {
      await a.close();
    }
  });

  it('hides audio of a book that is not published', async () => {
    const { tracks } = (await call('GET', `/audio/hadith/${hadithId}`)).json();
    const book = (
      (await db.execute(
        sql`select v.book_id as book from hadith h join chapters c on c.id = h.chapter_id
          join sections se on se.id = c.section_id join volumes v on v.id = se.volume_id where h.id = ${hadithId}`,
      )) as unknown as { book: number }[]
    )[0]!.book;
    await db.execute(sql`update books set status = 'draft' where id = ${book}`);
    try {
      expect((await call('GET', `/audio/hadith/${hadithId}`)).statusCode).toBe(404);
      expect((await call('GET', tracks[0].url.replace('/v1', ''))).statusCode).toBe(404);
    } finally {
      await db.execute(sql`update books set status = 'published' where id = ${book}`);
    }
  });
});

describe('narrators', () => {
  it('uploads a narration that waits for review, then plays first once approved', async () => {
    const { tracks } = (await call('GET', `/audio/hadith/${hadithId}`)).json();
    const mp3 = (await call('GET', tracks[0].url.replace('/v1', ''))).rawPayload;
    const fields = {
      entityType: 'hadith',
      entityId: String(hadithId),
      lang: 'ar',
      narratorName: 'Test narrator [FIXTURE]',
      license: 'Recorded for this project; CC BY 4.0 [FIXTURE]',
      timings: JSON.stringify([{ seg: 0, startMs: 0, endMs: 500, from: 0, to: 10 }]),
    };
    expect((await upload(reader, fields, mp3)).statusCode).toBe(403);
    expect((await upload(contributor, fields, Buffer.from('not audio at all'))).statusCode).toBe(
      400,
    );
    expect((await upload(contributor, { ...fields, license: '' }, mp3)).statusCode).toBe(400);
    const up = await upload(contributor, fields, mp3);
    expect(up.statusCode).toBe(201);
    const id = up.json().id;

    expect((await call('GET', `/audio/hadith/${hadithId}`)).json().tracks).toHaveLength(1);
    const queue = (await call('GET', '/admin/audio', reviewer)).json();
    expect(queue.items.map((t: { id: number }) => t.id)).toContain(id);
    expect((await call('GET', `/admin/audio/${id}/file`, reviewer)).statusCode).toBe(200);
    expect(
      (await call('POST', `/admin/audio/${id}/decision`, contributor, { action: 'approve' }))
        .statusCode,
    ).toBe(403);
    expect(
      (await call('POST', `/admin/audio/${id}/decision`, reviewer, { action: 'approve' }))
        .statusCode,
    ).toBe(200);
    const after = (await call('GET', `/audio/hadith/${hadithId}`)).json().tracks;
    expect(after[0]).toMatchObject({ id, kind: 'human', narrator: 'Test narrator [FIXTURE]' });
    const [log] = (await db.execute(
      sql`select count(*)::int as n from audit_log where entity_type = 'audio_track' and entity_id = ${String(id)}`,
    )) as unknown as { n: number }[];
    expect(log!.n).toBe(2);
  });

  it('lets admins queue speech for a book', async () => {
    expect(
      (await call('POST', '/admin/tts', reviewer, { lang: 'ar', book: 'al-kafi' })).statusCode,
    ).toBe(403);
    const res = await call('POST', '/admin/tts', admin, { lang: 'ar', book: 'al-kafi', limit: 10 });
    expect(res.statusCode).toBe(202);
    expect(jobs.added.at(-1)).toMatchObject({
      queue: 'tts',
      data: { book: 'al-kafi', lang: 'ar' },
    });
  });
});

describe('server voice status', () => {
  it('is true when the free voice speaks, false when it cannot, and checks again later', async () => {
    let fail = false;
    let calls = 0;
    const free: TtsProvider = {
      ...stubTts(false),
      kind: 'edge',
      free: true,
      synthesize: async (text) => {
        calls++;
        if (fail) throw new Error('voice service unreachable [TEST]');
        return stubTts(false).synthesize(text, 'ar');
      },
    };
    const make = () =>
      buildApp({ env: loadEnv(base), db, logger: false, storage, tts: free, jobs, meili: null });
    const ok = await make();
    const r1 = await ok.inject({ url: '/v1/audio/tts/status' });
    expect(r1.json()).toEqual({ serverVoice: true });
    await ok.inject({ url: '/v1/audio/tts/status' });
    expect(calls).toBe(1); // cached
    await ok.close();

    fail = true;
    const down = await make();
    expect((await down.inject({ url: '/v1/audio/tts/status' })).json()).toEqual({
      serverVoice: false,
    });
    await down.close();

    const none = await buildApp({
      env: loadEnv({ ...base, TTS_PROVIDER: 'off' }),
      db,
      logger: false,
      storage,
      tts: null,
      jobs,
      meili: null,
    });
    expect((await none.inject({ url: '/v1/audio/tts/status' })).json()).toEqual({
      serverVoice: false,
    });
    await none.close();
  });
});
