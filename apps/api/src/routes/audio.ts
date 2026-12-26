import { spawn } from 'node:child_process';
import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { sql, visibleBook, visibleSource, type Db } from '@hl/db';
import type { TtsLang, TtsProvider } from '@hl/ai';
import { encodeMp3, passageText, speakPassage, textSha256 } from '@hl/data';
import { speechSegments } from '@hl/shared';
import type { Storage } from '@hl/storage';
import { requireRole } from '../auth/plugin.js';
import { one, rows } from '../lib/db.js';
import { ApiError, badRequest, notFound } from '../lib/errors.js';
import type { JobQueue } from '../lib/jobs.js';
import { readUpload } from '../lib/upload.js';
import { ErrorBody } from '../schemas/common.js';
import { audit } from './admin.js';
import { aiSpentToday } from './pdf.js';

const errors = {
  400: ErrorBody,
  401: ErrorBody,
  403: ErrorBody,
  404: ErrorBody,
  409: ErrorBody,
  413: ErrorBody,
  503: ErrorBody,
};
const security: { [k: string]: string[] }[] = [{ bearerAuth: [] }, { cookieAuth: [] }];

/** What audio can be attached to. TTS reads hadith only; recitation and narration are human. */
export const AUDIO_ENTITIES = ['hadith', 'dua', 'ayah', 'book_page'] as const;
type AudioEntity = (typeof AUDIO_ENTITIES)[number];
const LANGS = ['ar', 'ur', 'en'] as const;

const Timing = z.object({
  seg: z.number().int().min(0),
  startMs: z.number().int().min(0),
  endMs: z.number().int().min(0),
  from: z.number().int().min(0).optional(),
  to: z.number().int().min(0).optional(),
});

const Track = z
  .object({
    id: z.number(),
    lang: z.string(),
    kind: z.enum(['human', 'tts']),
    narrator: z.string().nullable(),
    voice: z.string().nullable(),
    dev: z.boolean().describe('A development voice (eSpeak NG); label it as such'),
    durationS: z.number().nullable(),
    mime: z.string(),
    sizeBytes: z.number().nullable(),
    url: z.string().describe('API path of the audio file (supports Range requests)'),
    timings: z
      .array(Timing)
      .describe('Segments: milliseconds, and character offsets in the passage'),
    textHash: z
      .string()
      .nullable()
      .describe('SHA-256 of the passage read; the client finds the paragraph with this text'),
    license: z.string().nullable(),
  })
  .meta({ id: 'AudioTrack' });

type TrackRow = {
  id: number;
  lang: string;
  kind: 'human' | 'tts';
  narrator_name: string | null;
  voice: string | null;
  duration_s: number | null;
  mime: string;
  size_bytes: number | null;
  timings: z.infer<typeof Timing>[];
  text_hash: string | null;
  license: string | null;
  r2_key: string;
  entity_type: AudioEntity;
  entity_id: number;
  review_status: string;
};

const toTrack = (r: TrackRow) => ({
  id: Number(r.id),
  lang: r.lang,
  kind: r.kind,
  narrator: r.narrator_name,
  voice: r.voice,
  dev: !!r.voice?.startsWith('espeak'),
  durationS: r.duration_s,
  mime: r.mime,
  sizeBytes: r.size_bytes,
  url: `/v1/audio/tracks/${r.id}/file`,
  timings: r.timings ?? [],
  textHash: r.text_hash,
  license: r.license,
});

/** Audio formats by their first bytes. */
export function sniffAudio(b: Buffer): string | null {
  if (b.length < 12) return null;
  if (b.toString('latin1', 0, 3) === 'ID3' || (b[0] === 0xff && (b[1]! & 0xe0) === 0xe0))
    return 'audio/mpeg';
  if (b.toString('latin1', 0, 4) === 'OggS') return 'audio/ogg';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WAVE')
    return 'audio/wav';
  if (b.toString('latin1', 4, 8) === 'ftyp') return 'audio/mp4';
  if (b.toString('latin1', 0, 4) === 'fLaC') return 'audio/flac';
  return null;
}

/** Duration in seconds with ffprobe, or null when it is not installed or cannot tell. */
function probeSeconds(buf: Buffer): Promise<number | null> {
  return new Promise((resolve) => {
    const c = spawn('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'csv=p=0',
      '-i',
      'pipe:0',
    ]);
    let out = '';
    c.stdout.on('data', (d: Buffer) => (out += d.toString()));
    c.on('error', () => resolve(null));
    c.stdin.on('error', () => {});
    c.on('close', () => {
      const n = Number.parseFloat(out);
      resolve(Number.isFinite(n) ? Math.ceil(n) : null);
    });
    c.stdin.end(buf);
  });
}

export interface AudioRouteOptions {
  db: Db;
  storage: Storage;
  tts: TtsProvider | null;
  /** A local engine (Piper, or eSpeak in development) tried when the main voice fails. */
  ttsFallback?: TtsProvider | null;
  jobs: JobQueue | null;
  env: Record<string, string | undefined>;
  aiDailyBudget: number;
  maxUploadBytes: number;
}

export const audioRoutes: FastifyPluginAsync<AudioRouteOptions> = async (app, o) => {
  const { db, storage, env } = o;
  const r = app.withTypeProvider<ZodTypeProvider>();
  const Entity = z.object({
    entityType: z.enum(AUDIO_ENTITIES),
    id: z.coerce.number().int().positive(),
  });

  /** Whether the passage is public (the same rule as its text). */
  const visible = async (type: AudioEntity, id: number) => {
    const q =
      type === 'hadith'
        ? sql`select 1 from hadith h join chapters c on c.id = h.chapter_id join sections se on se.id = c.section_id
              join volumes v on v.id = se.volume_id join books b on b.id = v.book_id join sources s on s.id = b.source_id
              where h.id = ${id} and ${visibleBook(env)}`
        : type === 'book_page'
          ? sql`select 1 from book_pages p join books b on b.id = p.book_id join sources s on s.id = b.source_id
                where p.id = ${id} and ${visibleBook(env)}`
          : type === 'dua'
            ? sql`select 1 from duas d join sources s on s.id = d.source_id where d.id = ${id} and ${visibleSource(env)}`
            : sql`select 1 from ayahs where id = ${id}`;
    return !!(await one(db, q));
  };

  const currentHashes = async (type: AudioEntity, id: number) => {
    const out = new Map<string, string>();
    if (type !== 'hadith' && type !== 'dua') return out;
    for (const lang of LANGS) {
      const t = await passageText(db, type, id, lang);
      if (t) out.set(lang, textSha256(t));
    }
    return out;
  };

  r.get(
    '/audio/:entityType/:id',
    {
      schema: {
        tags: ['audio'],
        operationId: 'listAudio',
        summary: 'Audio for a passage: human narrations and synthetic speech, with timings',
        description:
          'Approved tracks only. Synthetic tracks are returned only while they still match the text (a corrected passage gets new audio). `tts` says which languages can be generated on request.',
        params: Entity,
        querystring: z.object({ lang: z.enum(LANGS).optional() }),
        response: {
          200: z.object({
            tracks: z.array(Track),
            tts: z.object({
              available: z.boolean(),
              langs: z
                .array(z.enum(LANGS))
                .describe('Languages with text and no current synthetic track'),
              voice: z.string().nullable(),
              voices: z
                .record(z.enum(LANGS), z.array(z.object({ id: z.string(), label: z.string() })))
                .optional()
                .describe('Voices that can be asked for, per language (the first is the default)'),
            }),
          }),
          ...errors,
        },
      },
    },
    async (req, reply) => {
      const { entityType, id } = req.params;
      if (!(await visible(entityType, id))) throw notFound('Passage');
      const all = await rows<TrackRow>(
        db,
        sql`select * from audio_tracks where entity_type = ${entityType} and entity_id = ${id}
            and review_status = 'approved' ${req.query.lang ? sql`and lang = ${req.query.lang}` : sql``}
            order by (kind = 'human') desc, created_at desc`,
      );
      const hashes = await currentHashes(entityType, id);
      const voice = o.tts ? o.tts.voice('ar').label : null;
      const tracks = all.filter(
        (t) => t.kind === 'human' || (t.text_hash && hashes.get(t.lang) === t.text_hash),
      );
      const langs = [...hashes.keys()].filter(
        (l) =>
          (!req.query.lang || l === req.query.lang) &&
          !tracks.some(
            (t) => t.kind === 'tts' && t.lang === l && t.voice === o.tts?.voice(l as TtsLang).id,
          ),
      ) as TtsLang[];
      reply.header('cache-control', 'no-cache');
      return {
        tracks: tracks.map(toTrack),
        tts: {
          available: !!o.tts && (entityType === 'hadith' || entityType === 'dua'),
          langs: o.tts ? langs : [],
          voice,
          voices: o.tts?.voices
            ? (Object.fromEntries(LANGS.map((l) => [l, o.tts!.voices!(l)])) as Record<
                TtsLang,
                { id: string; label: string }[]
              >)
            : undefined,
        },
      };
    },
  );

  r.get(
    '/audio/tracks/:id/file',
    {
      schema: {
        tags: ['audio'],
        operationId: 'getAudioFile',
        summary: 'The audio file. Supports Range requests for seeking.',
        params: z.object({ id: z.coerce.number().int().positive() }),
        response: { 404: ErrorBody, 416: ErrorBody },
      },
    },
    async (req, reply) => {
      const t = await one<TrackRow>(
        db,
        sql`select * from audio_tracks where id = ${req.params.id} and review_status = 'approved'`,
      );
      if (!t || !(await visible(t.entity_type, Number(t.entity_id)))) throw notFound('Audio');
      const buf = await storage.get(t.r2_key);
      if (!buf) throw notFound('Audio');
      // The key carries a hash of the content, so the file never changes.
      reply.header('cache-control', 'public, max-age=31536000, immutable');
      reply.header('accept-ranges', 'bytes');
      reply.type(t.mime);
      const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
      if (range) {
        let start = range[1] ? Number(range[1]) : buf.length - Number(range[2]);
        let end = range[1] && range[2] ? Number(range[2]) : buf.length - 1;
        start = Math.max(0, start);
        end = Math.min(end, buf.length - 1);
        if (start > end || start >= buf.length) {
          reply.header('content-range', `bytes */${buf.length}`);
          throw new ApiError(416 as never, 'bad_request', 'Range not satisfiable');
        }
        reply.code(206 as never).header('content-range', `bytes ${start}-${end}/${buf.length}`);
        return reply.send(buf.subarray(start, end + 1) as never);
      }
      return reply.send(buf as never);
    },
  );

  /**
   * Long passages are read in parts with free voices: the reader's device fetches one part at a
   * time while the previous plays, so sound starts within seconds and the voice service is never
   * asked for a whole dua at once (it refuses long bursts of requests).
   */
  const PARTS_MIN = 8;
  const freeEngines = () => [o.tts, o.ttsFallback].filter((e): e is TtsProvider => !!e?.free);
  const Part = z.object({ from: z.number(), to: z.number() });

  /** BCP-47 tags the browser's own voices use, for the last-resort fallback. */
  const BROWSER_LANG = { ar: 'ar-SA', ur: 'ur-PK', en: 'en-GB' } as const;

  /**
   * Whether the server can really speak right now. A free voice is tried with a short phrase,
   * at most every few minutes; the web shows Listen on duas, hadith and books only when this is
   * true, so a server that cannot reach its voice service shows no Listen button that would play
   * nothing. (The Quran is recited from recordings and does not depend on it.)
   */
  let voiceCheck: { ok: boolean; at: number; pending?: Promise<boolean> } = { ok: false, at: 0 };
  const VOICE_OK_TTL = 10 * 60_000;
  const VOICE_FAIL_TTL = 2 * 60_000;
  const serverVoice = async (): Promise<boolean> => {
    if (!o.tts) return false;
    if (!o.tts.free) return true; // a paid voice is queued for the workers; it does not fail fast
    const age = Date.now() - voiceCheck.at;
    if (voiceCheck.at && age < (voiceCheck.ok ? VOICE_OK_TTL : VOICE_FAIL_TTL))
      return voiceCheck.ok;
    voiceCheck.pending ??= (async () => {
      let ok = false;
      for (const engine of freeEngines()) {
        try {
          const timeout = new Promise<never>((_, no) =>
            setTimeout(() => no(new Error('timeout')), 10_000),
          );
          const { wav } = await Promise.race([engine.synthesize('بسم الله', 'ar'), timeout]);
          if (wav.length > 44) {
            // more than a bare WAV header: some sound came back
            ok = true;
            break;
          }
        } catch (e) {
          app.log.warn({ err: e, engine: engine.kind }, 'server voice check failed');
        }
      }
      voiceCheck = { ok, at: Date.now() };
      return ok;
    })();
    return voiceCheck.pending;
  };

  r.get(
    '/audio/tts/status',
    {
      schema: {
        tags: ['audio'],
        operationId: 'getTtsStatus',
        summary: 'Whether the server voice works right now (checked at most every few minutes)',
        response: { 200: z.object({ serverVoice: z.boolean() }) },
      },
    },
    async (_req, reply) => {
      const ok = await serverVoice();
      reply.header('cache-control', 'public, max-age=60');
      return { serverVoice: ok };
    },
  );

  r.post(
    '/audio/:entityType/:id/tts',
    {
      // Guests (keyed by address) may generate too. Generated audio is cached per passage,
      // language, voice and text hash, so a repeat request makes nothing new.
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
      schema: {
        tags: ['audio'],
        operationId: 'requestTts',
        summary: 'Synthetic speech for a hadith or dua (guests too, rate-limited)',
        description:
          'Returns the track when it exists or can be made at once (201), or queues it for the workers (202, paid voices). A long passage with a free voice answers 200 with `status: "parts"`: fetch each part from `/audio/{entityType}/{id}/tts/parts/{n}` in turn. When no server voice can read it, answers 200 with `fallback: "browser_tts"` and the text, so the reader’s device can read it instead; it never fails with 500. 30 requests a minute per address.',
        security,
        params: Entity,
        body: z.object({
          lang: z.enum(LANGS),
          voice: z.string().max(60).optional().describe('A voice id from `tts.voices`'),
        }),
        response: {
          200: z.union([
            z.object({
              status: z.literal('fallback'),
              fallback: z.literal('browser_tts'),
              lang: z.string(),
              text: z.string(),
            }),
            z.object({
              status: z.literal('parts'),
              lang: z.enum(LANGS),
              voice: z.object({ id: z.string(), label: z.string() }),
              parts: z.array(Part).describe('Offsets into the passage text, read in order'),
            }),
          ]),
          201: z.object({ status: z.literal('ready'), track: Track }),
          202: z.object({ status: z.literal('queued') }),
          ...errors,
        },
      },
    },
    async (req, reply) => {
      const user = req.user;
      const { entityType, id } = req.params;
      const { lang, voice } = req.body;
      if (entityType !== 'hadith' && entityType !== 'dua')
        throw badRequest('Synthetic speech is offered for hadith and duas only');
      if (!(await visible(entityType, id))) throw notFound('Passage');
      const text = await passageText(db, entityType, id, lang);
      if (!text)
        throw new ApiError(409, 'conflict', 'There is no approved text in that language to read');
      const browser = () =>
        reply.code(200).send({
          status: 'fallback' as const,
          fallback: 'browser_tts' as const,
          lang: BROWSER_LANG[lang],
          text,
        });
      const paid = o.tts && !o.tts.free && !o.tts.dev;
      if (paid && (await aiSpentToday(db)) >= o.aiDailyBudget) return browser();
      // Paid voices go to the workers when they run; free ones are quick and made here.
      if (paid && o.jobs && entityType === 'hadith') {
        await o.jobs.add(
          'tts',
          'passage',
          { lang, ids: [id] },
          { jobId: `tts-hadith-${id}-${lang}` },
        );
        return reply.code(202).send({ status: 'queued' as const });
      }
      const free = freeEngines()[0];
      const segs = speechSegments(text);
      if (free && segs.length >= PARTS_MIN) {
        const v = free.voice(lang, voice);
        const made = await one<TrackRow>(
          db,
          sql`select * from audio_tracks where kind = 'tts' and entity_type = ${entityType}
              and entity_id = ${id} and lang = ${lang} and voice = ${v.id}
              and text_hash = ${textSha256(text)} and review_status = 'approved'`,
        );
        if (made) return reply.code(201).send({ status: 'ready' as const, track: toTrack(made) });
        return reply.code(200).send({
          status: 'parts' as const,
          lang,
          voice: v,
          parts: segs.map((x) => ({ from: x.from, to: x.to })),
        });
      }
      for (const engine of [o.tts, o.ttsFallback]) {
        if (!engine) continue;
        try {
          const res = await speakPassage(db, storage, engine, {
            entity: entityType,
            id,
            lang,
            voice,
            createdBy: user?.id ?? null,
          });
          if (!res) break;
          const t = await one<TrackRow>(
            db,
            sql`select * from audio_tracks where id = ${res.trackId}`,
          );
          return reply.code(201).send({ status: 'ready' as const, track: toTrack(t!) });
        } catch (err) {
          req.log.warn(
            { err, engine: engine.kind },
            'speech synthesis failed; trying the next engine',
          );
        }
      }
      return browser();
    },
  );

  r.get(
    '/audio/:entityType/:id/tts/parts/:n',
    {
      config: { rateLimit: { max: 240, timeWindow: '1 minute' } },
      schema: {
        tags: ['audio'],
        operationId: 'getTtsPart',
        summary: 'One part of a long passage read by a free voice (MP3)',
        description:
          'Made on first request and kept, so later readers get it at once. The parts are the ones `requestTts` listed. 240 requests a minute per address.',
        params: Entity.extend({ n: z.coerce.number().int().min(0) }),
        querystring: z.object({ lang: z.enum(LANGS), voice: z.string().max(60).optional() }),
        response: { 404: ErrorBody, 409: ErrorBody, 503: ErrorBody },
      },
    },
    async (req, reply) => {
      const { entityType, id, n } = req.params;
      const { lang, voice } = req.query;
      if (entityType !== 'hadith' && entityType !== 'dua') throw notFound('Part');
      if (!(await visible(entityType, id))) throw notFound('Passage');
      const text = await passageText(db, entityType, id, lang);
      const seg = text ? speechSegments(text)[n] : undefined;
      if (!seg) throw notFound('Part');
      for (const engine of freeEngines()) {
        const v = engine.voice(lang, voice);
        const key = `audio/tts/parts/${entityType}/${id}/${lang}-${v.id}-${textSha256(seg.text).slice(0, 16)}.mp3`;
        let mp3 = await storage.get(key);
        if (!mp3) {
          try {
            const out = await engine.synthesize(seg.text, lang, v.id);
            mp3 = await encodeMp3(out.wav);
            await storage.put(key, mp3, 'audio/mpeg');
          } catch (err) {
            req.log.warn({ err, engine: engine.kind }, 'part synthesis failed; trying the next');
            continue;
          }
        }
        // The text of a part is part of the key, so a changed passage gets new files.
        reply.header('cache-control', 'public, max-age=86400');
        reply.header('x-voice', v.id);
        reply.type('audio/mpeg');
        return reply.send(mp3 as never);
      }
      throw new ApiError(503, 'unavailable', 'No voice could read this part');
    },
  );

  // ------------------------------------------------------------------ narrators and review

  const AdminTrack = Track.extend({
    entityType: z.enum(AUDIO_ENTITIES),
    entityId: z.number(),
    reviewStatus: z.enum(['pending', 'approved', 'rejected']),
    uploadedBy: z.string().nullable(),
    createdAt: z.string(),
  }).meta({ id: 'AdminAudioTrack' });

  r.get(
    '/admin/audio',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminListAudio',
        summary: 'Narrations to review (reviewer)',
        security,
        querystring: z.object({
          status: z.enum(['pending', 'approved', 'rejected']).default('pending'),
          kind: z.enum(['human', 'tts']).optional(),
          limit: z.coerce.number().int().min(1).max(100).default(50),
        }),
        response: { 200: z.object({ items: z.array(AdminTrack) }), ...errors },
      },
    },
    async (req) => {
      requireRole(req, 'reviewer');
      const q = req.query;
      const items = await rows<TrackRow & { uploader: string | null; created_at: string }>(
        db,
        sql`select a.*, u.name as uploader from audio_tracks a left join users u on u.id = a.uploaded_by
            where a.review_status = ${q.status} ${q.kind ? sql`and a.kind = ${q.kind}` : sql``}
            order by a.created_at desc limit ${q.limit}`,
      );
      return {
        items: items.map((t) => ({
          ...toTrack(t),
          url: `/v1/admin/audio/${t.id}/file`,
          entityType: t.entity_type,
          entityId: Number(t.entity_id),
          reviewStatus: t.review_status as 'pending',
          uploadedBy: t.uploader,
          createdAt: new Date(t.created_at).toISOString(),
        })),
      };
    },
  );

  r.get(
    '/admin/audio/:id/file',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminAudioFile',
        summary: 'Any track’s audio, for review (reviewer)',
        security,
        params: z.object({ id: z.coerce.number().int().positive() }),
        response: { 401: ErrorBody, 403: ErrorBody, 404: ErrorBody },
      },
    },
    async (req, reply) => {
      requireRole(req, 'reviewer');
      const t = await one<TrackRow>(
        db,
        sql`select * from audio_tracks where id = ${req.params.id}`,
      );
      const buf = t && (await storage.get(t.r2_key));
      if (!t || !buf) throw notFound('Audio');
      reply.header('cache-control', 'private, no-store');
      return reply.type(t.mime).send(buf as never);
    },
  );

  r.post(
    '/admin/audio',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminUploadAudio',
        summary: 'Upload a human narration (contributor); it waits for a reviewer',
        description:
          'multipart/form-data: `file` (MP3, M4A, Ogg, WAV or FLAC), `entityType`, `entityId`, `lang`, `narratorName`, `license` (required: the narrator’s permission), optional `timings` (JSON array of {seg, startMs, endMs, from?, to?}) and `durationS`.',
        security,
        consumes: ['multipart/form-data'],
        response: {
          201: z.object({ id: z.number(), durationS: z.number().nullable() }),
          ...errors,
        },
      },
    },
    async (req, reply) => {
      const user = requireRole(req, 'contributor');
      const up = await readUpload(req, o.maxUploadBytes);
      if (!up.file) throw badRequest('Attach an audio file');
      const mime = sniffAudio(up.file.buffer);
      if (!mime) throw badRequest('The file is not MP3, M4A, Ogg, WAV or FLAC audio');
      const f = z
        .object({
          entityType: z.enum(AUDIO_ENTITIES),
          entityId: z.coerce.number().int().positive(),
          lang: z.enum(LANGS),
          narratorName: z.string().trim().min(1).max(200),
          license: z.string().trim().min(3).max(500),
          durationS: z.coerce.number().int().positive().max(36000).optional(),
          timings: z.string().optional(),
        })
        .safeParse(Object.fromEntries(Object.entries(up.fields).filter(([, v]) => v !== '')));
      if (!f.success) throw badRequest('Invalid fields', f.error.issues);
      const d = f.data;
      let timings: z.infer<typeof Timing>[] = [];
      if (d.timings) {
        const parsed = z
          .array(Timing)
          .max(5000)
          .safeParse(JSON.parse(d.timings || '[]'));
        if (!parsed.success) throw badRequest('Invalid timings', parsed.error.issues);
        timings = parsed.data;
      }
      if (!(await visible(d.entityType, d.entityId))) throw notFound('Passage');
      const durationS = (await probeSeconds(up.file.buffer)) ?? d.durationS ?? null;
      const ext = {
        'audio/mpeg': 'mp3',
        'audio/ogg': 'ogg',
        'audio/wav': 'wav',
        'audio/mp4': 'm4a',
        'audio/flac': 'flac',
      }[mime];
      const key = `audio/human/${d.entityType}/${d.entityId}/${textSha256(up.file.buffer.toString('base64')).slice(0, 16)}.${ext}`;
      await storage.put(key, up.file.buffer, mime);
      const t = await one<{ id: number }>(
        db,
        sql`insert into audio_tracks (entity_type, entity_id, lang, narrator_name, kind, r2_key, duration_s, timings,
              mime, size_bytes, license, review_status, uploaded_by)
            values (${d.entityType}, ${d.entityId}, ${d.lang}, ${d.narratorName}, 'human', ${key}, ${durationS},
              ${JSON.stringify(timings)}::jsonb, ${mime}, ${up.file.buffer.length}, ${d.license}, 'pending', ${user.id})
            returning id`,
      );
      await audit(db, user.id, 'audio.uploaded', 'audio_track', t!.id, null, {
        entity: `${d.entityType}:${d.entityId}`,
        lang: d.lang,
        narrator: d.narratorName,
        bytes: up.file.buffer.length,
      });
      return reply.code(201).send({ id: Number(t!.id), durationS });
    },
  );

  r.post(
    '/admin/audio/:id/decision',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminDecideAudio',
        summary: 'Approve or reject a narration (reviewer)',
        security,
        params: z.object({ id: z.coerce.number().int().positive() }),
        body: z.object({ action: z.enum(['approve', 'reject']) }),
        response: { 200: z.object({ id: z.number(), reviewStatus: z.string() }), ...errors },
      },
    },
    async (req) => {
      const user = requireRole(req, 'reviewer');
      const before = await one<TrackRow>(
        db,
        sql`select * from audio_tracks where id = ${req.params.id}`,
      );
      if (!before) throw notFound('Track');
      const status = req.body.action === 'approve' ? 'approved' : 'rejected';
      await db.execute(
        sql`update audio_tracks set review_status = ${status}, updated_at = now() where id = ${req.params.id}`,
      );
      await audit(
        db,
        user.id,
        `audio.${req.body.action}d`,
        'audio_track',
        req.params.id,
        { reviewStatus: before.review_status },
        { reviewStatus: status },
      );
      return { id: req.params.id, reviewStatus: status };
    },
  );

  r.post(
    '/admin/tts',
    {
      schema: {
        tags: ['admin'],
        operationId: 'adminEnqueueTts',
        summary: 'Queue synthetic speech for a book or a list of hadith (admin)',
        security,
        body: z
          .object({
            lang: z.enum(LANGS),
            book: z.string().trim().min(1).max(100).optional(),
            ids: z.array(z.number().int().positive()).max(1000).optional(),
            limit: z.number().int().min(1).max(5000).default(100),
          })
          .refine((b) => b.book || b.ids?.length, 'Give a book or ids'),
        response: { 202: z.object({ jobId: z.string().nullable() }), ...errors },
      },
    },
    async (req, reply) => {
      const user = requireRole(req, 'admin');
      if (!o.tts) throw new ApiError(503, 'unavailable', 'Text-to-speech is not configured');
      if (!o.jobs) throw new ApiError(503, 'unavailable', 'Background workers are not configured');
      const jobId = await o.jobs.add('tts', 'batch', req.body);
      await audit(db, user.id, 'tts.queued', 'tts', req.body.book ?? 'ids', null, req.body);
      return reply.code(202).send({ jobId });
    },
  );
};
