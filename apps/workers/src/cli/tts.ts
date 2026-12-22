import { parseArgs } from 'node:util';
import { createTtsProvider, type TtsLang } from '@hl/ai';
import { speakMany } from '@hl/data';
import { createDb } from '@hl/db';
import { createStorage } from '@hl/storage';

const USAGE = `Usage: pnpm tts --lang <ar|ur|en> (--book <slug> [--limit <n>] | --ids 1,2,3)

Reads hadith aloud with the configured TTS voice and stores MP3s with segment timings. Hadith
that already have audio for the current text and voice are skipped. Urdu and English read the
approved translation only.

TTS_PROVIDER=gemini (TTS_API_KEY or GEMINI_API_KEY) for the real voices; the default "dev" uses
eSpeak NG locally and labels every track "Dev voice (eSpeak NG)". Needs ffmpeg.`;

const { values } = parseArgs({
  options: {
    lang: { type: 'string' },
    book: { type: 'string' },
    ids: { type: 'string' },
    limit: { type: 'string' },
    help: { type: 'boolean', short: 'h', default: false },
  },
});
const lang = values.lang as TtsLang | undefined;
if (values.help || !lang || !['ar', 'ur', 'en'].includes(lang) || (!values.book && !values.ids)) {
  console.log(USAGE);
  process.exit(values.help ? 0 : 1);
}
const tts = createTtsProvider(process.env);
if (!tts) {
  console.error('Text-to-speech is off: set TTS_PROVIDER (and a key for gemini)');
  process.exit(1);
}
if (tts.dev) console.warn('[DEV VOICE] eSpeak NG: tracks are labelled "Dev voice (eSpeak NG)".');
const { db, client } = createDb(process.env.DATABASE_URL ?? 'postgres://hl:hl@localhost:5432/hl', {
  max: 2,
});
try {
  const stats = await speakMany(db, createStorage(process.env), tts, {
    lang,
    book: values.book,
    ids: values.ids?.split(',').map(Number).filter(Boolean),
    limit: values.limit ? Number(values.limit) : undefined,
    log: (m) => console.log(m),
  });
  console.log(JSON.stringify(stats));
} finally {
  await client.end();
}
