export * from './provider.js';
export * from './gemini.js';
export * from './dev.js';
export * from './translate.js';
import { devProvider } from './dev.js';
import { geminiProvider } from './gemini.js';
import type { AiProvider } from './provider.js';

export interface AiEnv {
  NODE_ENV?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  EMBEDDING_MODEL?: string;
  EMBEDDING_DIM?: number | string;
}

/**
 * Gemini when GEMINI_API_KEY is set; otherwise the labelled dev fallback, except in production,
 * where AI features are off (null) rather than serving placeholders.
 */
export function createAiProvider(
  env: AiEnv,
  opts: { fetchImpl?: typeof fetch } = {},
): AiProvider | null {
  const dim = Number(env.EMBEDDING_DIM ?? 768);
  if (env.GEMINI_API_KEY)
    return geminiProvider({
      apiKey: env.GEMINI_API_KEY,
      model: env.GEMINI_MODEL || 'gemini-3.1-flash-lite',
      embeddingModel: env.EMBEDDING_MODEL || 'gemini-embedding-001',
      embeddingDim: dim,
      fetchImpl: opts.fetchImpl,
    });
  if (env.NODE_ENV === 'production') return null;
  return devProvider(dim);
}
export * from './tts.js';
