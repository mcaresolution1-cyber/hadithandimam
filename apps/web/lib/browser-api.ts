'use client';

import { ApiRequestError, createApiClient } from '@hl/api-client';

export { ApiRequestError };

let client: ReturnType<typeof createApiClient> | null = null;

/**
 * Typed API client for the browser. It goes through the web origin's /api proxy, sends the
 * session cookie, and marks writes with the CSRF header the API expects for cookie sessions.
 */
export function browserApi() {
  client ??= createApiClient({ baseUrl: `${location.origin}/api`, headers: { 'x-hl-csrf': '1' } });
  return client;
}

/** Error message from an API error body, or a generic fallback. */
export function errorOf(e: unknown): { status: number; message: string; reason?: string } {
  if (e instanceof ApiRequestError) {
    const details = e.body?.details as { reason?: string } | undefined;
    return { status: e.status, message: e.body?.message ?? e.message, reason: details?.reason };
  }
  return { status: 0, message: (e as Error)?.message ?? 'Error' };
}

/**
 * Multipart upload through the same /api proxy, cookie and CSRF header as the typed client
 * (which only speaks JSON). Empty fields are dropped and files go last, so the API can read every
 * field before it streams the file. Throws ApiRequestError like the typed client.
 */
export async function postMultipart<T>(
  path: string,
  fd: FormData,
  method: 'POST' | 'PUT' = 'POST',
): Promise<T> {
  const out = new FormData();
  const files: [string, File][] = [];
  for (const [k, v] of fd.entries()) {
    if (typeof v === 'string') {
      if (v.trim() !== '') out.append(k, v);
    } else if (v.size) files.push([k, v]);
  }
  for (const [k, v] of files) out.append(k, v);
  const res = await fetch(`${location.origin}/api${path}`, {
    method,
    body: out,
    headers: { 'x-hl-csrf': '1' },
    credentials: 'same-origin',
  });
  const body = (await res.json().catch(() => null)) as unknown;
  if (!res.ok) {
    const err = (body as { error?: ConstructorParameters<typeof ApiRequestError>[1] } | null)
      ?.error;
    throw new ApiRequestError(res.status, err);
  }
  return body as T;
}
