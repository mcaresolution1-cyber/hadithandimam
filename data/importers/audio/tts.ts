import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { schema, sql, type Db } from '@hl/db';
import { makeWav, parseWav, wavMs, type TtsLang, type TtsProvider, type Wav } from '@hl/ai';
import { speechSegments } from '@hl/shared';
import type { Storage } from '@hl/storage';
import { rows } from '../lib/db.js';

/** Entities text-to-speech may read. The Quran is never synthesised: recitation is human only. */
export const TTS_ENTITIES = ['hadith', 'dua'] as const;
export type TtsEntity = (typeof TTS_ENTITIES)[number];

const GAP_MS = 350;
export const textSha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

/**
 * The passage exactly as the reader shows it: the hadith's matn (or full text) in Arabic, or its
 * first approved translation (published before machine) in Urdu or English. Pending machine
 * translations are never voiced.
 */
export async function passageText(
  db: Db,
  entity: TtsEntity,
  id: number,
  lang: TtsLang,
): Promise<string | null> {
  if (entity === 'dua') {
    if (lang === 'ar') {
      const [d] = await rows<{ t: string | null }>(
        db,
        sql`select string_agg(seg->>'ar', ' ' order by ord) as t
            from duas, jsonb_array_elements(segments) with ordinality as x(seg, ord) where id = ${id}`,
      );
      return d?.t?.trim() || null;
    }
    const [t] = await rows<{ text: string }>(
      db,
      sql`select text from translations where entity_type = 'dua' and entity_id = ${id} and lang = ${lang}
          and review_status = 'approved' order by (origin = 'published') desc, translator limit 1`,
    );
    return t?.text?.trim() || null;
  }
  if (entity !== 'hadith') return null;
  if (lang === 'ar') {
    const [h] = await rows<{ t: string | null }>(
      db,
      sql`select coalesce(matn_ar, text_ar_full) as t from hadith where id = ${id}`,
    );
    return h?.t?.trim() || null;
  }
  const [t] = await rows<{ text: string }>(
    db,
    sql`select text from translations where entity_type = 'hadith' and entity_id = ${id} and lang = ${lang}
        and review_status = 'approved' order by (origin = 'published') desc, translator limit 1`,
  );
  return t?.text?.trim() || null;
}

/** PCM WAV → MP3 (mono, 64 kb/s) with ffmpeg. */
export function encodeMp3(wav: Buffer, bin = 'ffmpeg'): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, [
      '-v',
      'error',
      '-f',
      'wav',
      '-i',
      'pipe:0',
      '-ac',
      '1',
      '-b:a',
      '64k',
      '-f',
      'mp3',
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
        : reject(new Error(`ffmpeg exited ${code}: ${err.slice(0, 300)}`)),
    );
    child.stdin.on('error', () => {});
    child.stdin.end(wav);
  });
}

export interface SpeakResult {
  trackId: number;
  cached: boolean;
  durationMs: number;
  segments: number;
  costUsd: number;
}

const SPEECH_CONCURRENCY = 4;

/** Runs `f` over `items` with at most `limit` at once, keeping the order of the results. */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  f: (item: T, i: number) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await f(items[i]!, i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/**
 * Reads one passage aloud with `tts`, segment by segment, and stores an MP3 with segment timings
 * (milliseconds and character offsets into the passage). Cached: the same text, language and
 * voice return the existing track. TTS tracks are published at once and always labelled as
 * synthetic speech; they read text that is already published or approved.
 */
export async function speakPassage(
  db: Db,
  storage: Storage,
  tts: TtsProvider,
  p: {
    entity: TtsEntity;
    id: number;
    lang: TtsLang;
    createdBy?: string | null;
    /** A voice the provider offers; its default for the language otherwise. */
    voice?: string;
  },
): Promise<SpeakResult | null> {
  const text = await passageText(db, p.entity, p.id, p.lang);
  if (!text) return null;
  const voice = tts.voice(p.lang, p.voice);
  const textHash = textSha256(text);
  const [hit] = await rows<{ id: number; duration_s: number; timings: unknown[] }>(
    db,
    sql`select id, duration_s, timings from audio_tracks where kind = 'tts' and entity_type = ${p.entity}
        and entity_id = ${p.id} and lang = ${p.lang} and voice = ${voice.id} and text_hash = ${textHash}`,
  );
  if (hit)
    return {
      trackId: Number(hit.id),
      cached: true,
      durationMs: Number(hit.duration_s) * 1000,
      segments: hit.timings.length,
      costUsd: 0,
    };

  const segs = speechSegments(text);
  let fmt: Wav | null = null;
  const pcm: Buffer[] = [];
  const timings: schema.AudioTiming[] = [];
  let ms = 0;
  let costUsd = 0;
  // Free voices are fetched a few segments at a time (each request has its own start-up time, so
  // a long dua read one segment after another took most of a minute); paid ones one by one.
  const outs = await mapLimit(segs, tts.free ? SPEECH_CONCURRENCY : 1, (s) =>
    tts.synthesize(s.text, p.lang, voice.id),
  );
  for (const [i, s] of segs.entries()) {
    const out = outs[i]!;
    costUsd += out.costUsd;
    const w = parseWav(out.wav);
    fmt ??= w;
    if (
      w.sampleRate !== fmt.sampleRate ||
      w.channels !== fmt.channels ||
      w.bitsPerSample !== fmt.bitsPerSample
    )
      throw new Error('TTS returned segments in different audio formats');
    const len = wavMs(w);
    timings.push({ seg: i, startMs: ms, endMs: ms + len, from: s.from, to: s.to });
    pcm.push(w.data);
    const gapBytes =
      Math.round((fmt.sampleRate * GAP_MS) / 1000) * fmt.channels * (fmt.bitsPerSample / 8);
    pcm.push(Buffer.alloc(gapBytes));
    ms += len + GAP_MS;
  }
  if (!fmt) return null;
  const mp3 = await encodeMp3(makeWav({ ...fmt, data: Buffer.concat(pcm) }));
  const key = `audio/tts/${p.entity}/${p.id}/${p.lang}-${voice.id}-${textHash.slice(0, 12)}.mp3`;
  await storage.put(key, mp3, 'audio/mpeg');
  const [row] = await db
    .insert(schema.audioTracks)
    .values({
      entityType: p.entity,
      entityId: p.id,
      lang: p.lang,
      narratorName: voice.label,
      kind: 'tts',
      r2Key: key,
      durationS: Math.ceil(ms / 1000),
      timings,
      voice: voice.id,
      textHash,
      mime: 'audio/mpeg',
      sizeBytes: mp3.length,
      license: 'Synthetic speech of the text shown; same licence as the text',
      reviewStatus: 'approved',
      uploadedBy: p.createdBy ?? null,
    })
    .onConflictDoNothing()
    .returning({ id: schema.audioTracks.id });
  if (!tts.free && tts.kind !== 'espeak')
    await db.insert(schema.aiJobs).values({
      kind: 'tts',
      model: voice.id,
      status: 'succeeded',
      itemCount: segs.length,
      costUsd,
      params: { entity: p.entity, id: p.id, lang: p.lang },
      createdBy: p.createdBy ?? null,
      finishedAt: new Date(),
    });
  if (!row) {
    // Another worker finished the same passage first.
    const again = await speakPassage(db, storage, tts, p);
    return again && { ...again, cached: true };
  }
  return { trackId: Number(row.id), cached: false, durationMs: ms, segments: segs.length, costUsd };
}

/** Voices every hadith of a book (or a list of ids) that has no current track yet. */
export async function speakMany(
  db: Db,
  storage: Storage,
  tts: TtsProvider,
  o: { lang: TtsLang; book?: string; ids?: number[]; limit?: number; log?: (m: string) => void },
) {
  const ids = o.ids?.length
    ? o.ids
    : (
        await rows<{ id: number }>(
          db,
          sql`select h.id from hadith h join chapters c on c.id = h.chapter_id join sections se on se.id = c.section_id
              join volumes v on v.id = se.volume_id join books b on b.id = v.book_id
              where ${o.book ? sql`b.slug = ${o.book}` : sql`true`}
              order by h.id limit ${o.limit ?? 100}`,
        )
      ).map((r) => Number(r.id));
  const stats = { made: 0, cached: 0, skipped: 0, costUsd: 0 };
  for (const id of ids) {
    const r = await speakPassage(db, storage, tts, { entity: 'hadith', id, lang: o.lang });
    if (!r) stats.skipped++;
    else if (r.cached) stats.cached++;
    else {
      stats.made++;
      stats.costUsd += r.costUsd;
    }
    o.log?.(`hadith ${id}: ${r ? (r.cached ? 'cached' : `${r.segments} segments`) : 'no text'}`);
  }
  return stats;
}
