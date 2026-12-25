import createClient, { type Middleware } from 'openapi-fetch';
import type { components, operations, paths } from './schema.js';

export type { components, operations, paths };
export type Schemas = components['schemas'];

/** Response body of an operation, e.g. `ApiResponse<'getHadith'>`. */
export type ApiResponse<Op extends keyof operations> = operations[Op] extends {
  responses: { 200: { content: { 'application/json': infer T } } };
}
  ? T
  : never;

export interface ApiClientOptions {
  /** e.g. https://api.example.org (no /v1). */
  baseUrl: string;
  /** Bearer token for signed-in routes. */
  token?: () => string | undefined | Promise<string | undefined>;
  fetch?: typeof globalThis.fetch;
  headers?: Record<string, string>;
}

/** The error body every API error uses. */
export type ApiError = Schemas['Error']['error'];

export class ApiRequestError extends Error {
  constructor(
    public status: number,
    public body: ApiError | undefined,
  ) {
    super(body?.message ?? `Request failed with status ${status}`);
  }
}

/** Typed client for the public API. Paths and payloads are checked at compile time. */
export function createApiClient(opts: ApiClientOptions) {
  const client = createClient<paths>({
    baseUrl: opts.baseUrl.replace(/\/$/, ''),
    fetch: opts.fetch,
    headers: opts.headers,
  });
  if (opts.token) {
    const auth: Middleware = {
      async onRequest({ request }) {
        const t = await opts.token!();
        if (t) request.headers.set('authorization', `Bearer ${t}`);
        return request;
      },
    };
    client.use(auth);
  }
  return client;
}

/** Unwraps an openapi-fetch result, throwing ApiRequestError on any error status. */
export async function unwrap<T>(
  p: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  const { data, error, response } = await p;
  if (error !== undefined || data === undefined)
    throw new ApiRequestError(response.status, (error as { error?: ApiError } | undefined)?.error);
  return data;
}

export type ApiClient = ReturnType<typeof createApiClient>;
