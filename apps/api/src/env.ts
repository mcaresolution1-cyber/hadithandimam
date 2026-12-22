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
  /** Comma-separated extra origins allowed by CORS (WEB_URL is always allowed). */
  CORS_ORIGINS: z.string().default(''),
  /** Requests per minute per IP for public reads. */
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  /** Same default as @hl/shared: non-commercial sources stay hidden unless switched on. */
  ALLOW_NONCOMMERCIAL_SOURCES: z.string().default('false'),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Invalid environment: ${parsed.error.message}`);
  }
  return parsed.data;
}
