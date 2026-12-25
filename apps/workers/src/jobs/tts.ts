import type { Job } from 'bullmq';
import { createTtsProvider, type TtsLang } from '@hl/ai';
import { speakMany } from '@hl/data';
import { createStorage } from '@hl/storage';
import { conn } from './conn.js';

export interface TtsJobData {
  lang: TtsLang;
  /** Hadith ids, or a book slug (with `limit`). */
  ids?: number[];
  book?: string;
  limit?: number;
}

/** `tts` queue: synthesises and caches audio for hadith (see data/importers/audio/tts.ts). */
export async function ttsProcessor(job: Job<TtsJobData>) {
  const tts = createTtsProvider(process.env);
  if (!tts) throw new Error('Text-to-speech is off: set TTS_PROVIDER (and a key for gemini)');
  return speakMany(conn().db, createStorage(process.env), tts, {
    ...job.data,
    log: (m) => void job.log(m),
  });
}
