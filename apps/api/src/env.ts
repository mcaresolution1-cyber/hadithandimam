import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_NAME: z.string().default('Hadith Library'),
  PORT: z.coerce.number().int().default(4000),
  HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: z.string().url().default('postgres://hl:hl@localhost:5432/hl'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  WEB_URL: z.string().default('http://localhost:3000'),
  R2_PUBLIC_URL: z.string().optional(),
  /** Empty MEILI_HOST = search uses the Postgres fallback. */
  MEILI_HOST: z.string().optional(),
  /** Search-only key for the API. The master key is accepted in dev only. */
  MEILI_SEARCH_KEY: z.string().optional(),
  MEILI_MASTER_KEY: z.string().optional(),
  MEILI_INDEX_PREFIX: z
    .string()
    .regex(/^[a-z0-9_]+$/)
    .default('hl'),
  /** Comma-separated extra origins allowed by CORS (WEB_URL is always allowed). */
  CORS_ORIGINS: z.string().default(''),
  /** Requests per minute per IP for public reads. */
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  /** Requests per minute per IP on sign-in, register, reset and code checks. */
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  /** Same default as @hl/shared: non-commercial sources stay hidden unless switched on. */
  ALLOW_NONCOMMERCIAL_SOURCES: z.string().default('false'),
  /** Signs access tokens and OTP hashes. Must be long and random in production. */
  AUTH_SECRET: z.string().min(32).default('dev-only-secret-change-me-at-least-32-chars'),
  /** Public URL of the API, used for the Google OAuth callback. */
  API_URL: z.string().default('http://localhost:4000'),
  GOOGLE_CLIENT_ID: z.string().default(''),
  GOOGLE_CLIENT_SECRET: z.string().default(''),
  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().int().default(587),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  MAIL_FROM: z.string().default('Hadith Library <no-reply@localhost>'),
  /** Web push (VAPID). Empty = push off in production; a labelled dev sender logs instead in dev. */
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default('mailto:admin@localhost'),
  /** File storage: Cloudflare R2 (any S3 endpoint). Empty = local STORAGE_DIR outside production. */
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default('auto'),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  STORAGE_DIR: z.string().optional(),
  /** AI (empty key = labelled dev fallback outside production; off in production). */
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().optional(),
  EMBEDDING_MODEL: z.string().optional(),
  EMBEDDING_DIM: z.coerce.number().int().default(768),
  /**
   * Text-to-speech: edge (free Microsoft neural voices, no key), gemini (TTS_API_KEY or
   * GEMINI_API_KEY), espeak, or dev (eSpeak outside production). The Docker stack uses edge.
   */
  TTS_PROVIDER: z.enum(['edge', 'gemini', 'espeak', 'dev', 'off']).default('dev'),
  /** Offline fallback voice: the piper binary and a voice model (.onnx) per language. */
  PIPER_BIN: z.string().optional(),
  PIPER_VOICE_AR: z.string().optional(),
  PIPER_VOICE_UR: z.string().optional(),
  PIPER_VOICE_EN: z.string().optional(),
  /** Outbound proxy, if the server reaches the internet through one (used by Edge voices). */
  HTTPS_PROXY: z.string().optional(),
  TTS_API_KEY: z.string().optional(),
  TTS_MODEL: z.string().optional(),
  /** USD per day across reader-triggered AI calls (page translation, speech, Ask). */
  AI_DAILY_BUDGET: z.coerce.number().nonnegative().default(1),
  /** Ask: questions per hour per reader (or per IP for guests). */
  ASK_RATE_LIMIT: z.coerce.number().int().positive().default(20),
  /** Ask: embedding similarity at which a passage counts as relevant without shared words. */
  ASK_MIN_SIMILARITY: z.coerce.number().min(0).max(1).default(0.68),
  /** Ask: share of the question's content words (weighted by rarity) a passage needs to count on words alone. */
  ASK_MIN_COVERAGE: z.coerce.number().min(0).max(1).default(0.5),
  /** Largest PDF accepted from an upload, in MB. */
  PDF_UPLOAD_MAX_MB: z.coerce.number().int().positive().default(100),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Invalid environment: ${parsed.error.message}`);
  }
  const env = parsed.data;
  if (env.NODE_ENV === 'production' && env.AUTH_SECRET.startsWith('dev-only')) {
    throw new Error('AUTH_SECRET must be set in production');
  }
  return env;
}
