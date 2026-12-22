import type {
  AiProvider,
  BatchItem,
  BatchJob,
  EmbedTask,
  GenerateRequest,
  GenerateResult,
} from './provider.js';

const BASE = 'https://generativelanguage.googleapis.com/v1beta';

export interface GeminiOptions {
  apiKey: string;
  model: string;
  embeddingModel: string;
  embeddingDim: number;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  promptFeedback?: { blockReason?: string };
}

function body(req: GenerateRequest) {
  return {
    ...(req.system ? { systemInstruction: { parts: [{ text: req.system }] } } : {}),
    contents: [{ role: 'user', parts: [{ text: req.prompt }] }],
    generationConfig: {
      temperature: req.temperature ?? 0.2,
      ...(req.maxOutputTokens ? { maxOutputTokens: req.maxOutputTokens } : {}),
      ...(req.json ? { responseMimeType: 'application/json' } : {}),
    },
  };
}

function toResult(model: string, r: GeminiResponse): GenerateResult {
  if (r.promptFeedback?.blockReason)
    throw new Error(`Gemini blocked: ${r.promptFeedback.blockReason}`);
  const c = r.candidates?.[0];
  const text = (c?.content?.parts ?? []).map((p) => p.text ?? '').join('');
  if (!text) throw new Error(`Gemini returned no text (finishReason ${c?.finishReason ?? 'none'})`);
  return {
    text,
    model,
    usage: {
      inputTokens: r.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: r.usageMetadata?.candidatesTokenCount ?? 0,
    },
  };
}

const STATE: Record<string, BatchJob['state']> = {
  BATCH_STATE_PENDING: 'pending',
  BATCH_STATE_RUNNING: 'running',
  BATCH_STATE_SUCCEEDED: 'succeeded',
  BATCH_STATE_FAILED: 'failed',
  BATCH_STATE_CANCELLED: 'cancelled',
  BATCH_STATE_EXPIRED: 'failed',
};

/** Gemini over REST (no SDK, so the key stays on the server and the bundle stays small). */
export function geminiProvider(o: GeminiOptions): AiProvider {
  const f = o.fetchImpl ?? fetch;
  async function call<T>(path: string, init: { method?: string; json?: unknown } = {}) {
    const res = await f(`${BASE}/${path}`, {
      method: init.method ?? (init.json ? 'POST' : 'GET'),
      headers: { 'content-type': 'application/json', 'x-goog-api-key': o.apiKey },
      body: init.json ? JSON.stringify(init.json) : undefined,
      signal: AbortSignal.timeout(o.timeoutMs ?? 60_000),
    });
    const text = await res.text();
    if (!res.ok)
      throw new Error(`Gemini ${path.split('?')[0]}: HTTP ${res.status} ${text.slice(0, 300)}`);
    return JSON.parse(text) as T;
  }

  function parseBatch(op: Record<string, unknown>): BatchJob {
    const meta = (op.metadata ?? {}) as Record<string, unknown>;
    const id = String(op.name ?? meta.name ?? '');
    const state = STATE[String(meta.state ?? '')] ?? (op.done ? 'succeeded' : 'pending');
    const job: BatchJob = { id, state };
    // The finished job carries inline responses in `response` (or `metadata.output`).
    const holder = (op.response ?? meta.output ?? {}) as Record<string, unknown>;
    const inl = (holder.inlinedResponses ?? {}) as { inlinedResponses?: unknown[] };
    const list = (Array.isArray(inl) ? inl : inl.inlinedResponses) as
      | { metadata?: { key?: string }; response?: GeminiResponse; error?: { message?: string } }[]
      | undefined;
    if (list) {
      job.results = new Map();
      for (const item of list) {
        const key = item.metadata?.key ?? '';
        if (item.error || !item.response) {
          job.results.set(key, { error: item.error?.message ?? 'no response' });
          continue;
        }
        try {
          job.results.set(key, toResult(o.model, item.response));
        } catch (err) {
          job.results.set(key, { error: (err as Error).message });
        }
      }
    }
    return job;
  }

  return {
    kind: 'gemini',
    model: o.model,
    embeddingModel: o.embeddingModel,
    embeddingDim: o.embeddingDim,
    async generate(req) {
      return toResult(
        o.model,
        await call<GeminiResponse>(`models/${o.model}:generateContent`, { json: body(req) }),
      );
    },
    async embed(texts: string[], task: EmbedTask) {
      const out: number[][] = [];
      for (let i = 0; i < texts.length; i += 100) {
        const chunk = texts.slice(i, i + 100);
        const r = await call<{ embeddings: { values: number[] }[] }>(
          `models/${o.embeddingModel}:batchEmbedContents`,
          {
            json: {
              requests: chunk.map((text) => ({
                model: `models/${o.embeddingModel}`,
                content: { parts: [{ text }] },
                taskType: task === 'query' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT',
                outputDimensionality: o.embeddingDim,
              })),
            },
          },
        );
        out.push(...r.embeddings.map((e) => normalise(e.values)));
      }
      return out;
    },
    async submitBatch(items: BatchItem[], displayName: string) {
      const op = await call<Record<string, unknown>>(`models/${o.model}:batchGenerateContent`, {
        json: {
          batch: {
            display_name: displayName,
            input_config: {
              requests: {
                requests: items.map((it) => ({ request: body(it), metadata: { key: it.key } })),
              },
            },
          },
        },
      });
      return parseBatch(op);
    },
    async getBatch(id: string) {
      return parseBatch(await call<Record<string, unknown>>(id));
    },
  };
}

/** Truncated Gemini embeddings must be re-normalised before cosine search. */
export function normalise(v: number[]) {
  const n = Math.hypot(...v) || 1;
  return v.map((x) => x / n);
}
