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
