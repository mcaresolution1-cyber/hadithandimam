/**
 * Provider-agnostic AI interface (spec §4): translation, answers and embeddings go through this,
 * so Gemini can be swapped for another provider. `kind: 'dev'` is the labelled local fallback used
 * when no key is configured; it never produces real translations or answers.
 */
export interface GenerateRequest {
  system?: string;
  prompt: string;
  /** Ask for a JSON response (the text is still returned as a string). */
  json?: boolean;
  temperature?: number;
  maxOutputTokens?: number;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export interface GenerateResult {
  text: string;
  usage: Usage;
  model: string;
}

export type EmbedTask = 'document' | 'query';

export interface BatchItem extends GenerateRequest {
  key: string;
}

export interface BatchJob {
  id: string;
  state: 'pending' | 'running' | 'succeeded' | 'failed' | 'cancelled';
  /** Present once the job has succeeded: one entry per request key. */
  results?: Map<string, GenerateResult | { error: string }>;
}

export interface AiProvider {
  kind: 'gemini' | 'dev';
  /** Model id stored with every machine translation and answer. */
  model: string;
  embeddingModel: string;
  embeddingDim: number;
  generate(req: GenerateRequest): Promise<GenerateResult>;
  embed(texts: string[], task: EmbedTask): Promise<number[][]>;
  /** Bulk, asynchronous generation (Gemini Batch API, about half the price). */
  submitBatch(items: BatchItem[], displayName: string): Promise<BatchJob>;
  getBatch(id: string): Promise<BatchJob>;
}

/** USD per million tokens, for budget checks (spec §3). Update when prices change. */
export const PRICES: Record<string, { input: number; output: number }> = {
  'gemini-3.1-flash-lite': { input: 0.1, output: 0.4 },
  'gemini-embedding-001': { input: 0.15, output: 0 },
  'dev-fallback': { input: 0, output: 0 },
};

export function costUsd(model: string, usage: Usage, batch = false) {
  const p = PRICES[model] ?? PRICES['gemini-3.1-flash-lite']!;
  const c = (usage.inputTokens * p.input + usage.outputTokens * p.output) / 1_000_000;
  return batch ? c / 2 : c;
}
