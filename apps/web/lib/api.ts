import 'server-only';
import { notFound } from 'next/navigation';
import { ApiRequestError, createApiClient, unwrap, type ApiResponse } from '@hl/api-client';

export type { ApiResponse };
export type Hadith = ApiResponse<'getHadith'>;
export type Chapter = ApiResponse<'getChapter'>;
export type Book = ApiResponse<'getBook'>;
export type BookSummary = ApiResponse<'listBooks'>['items'][number];

const API_URL = process.env.API_URL ?? 'http://localhost:4000';

/** Server-side API client. Content responses are cached by Next for five minutes. */
export const api = createApiClient({
  baseUrl: API_URL,
  fetch: (input, init) => fetch(input, { ...init, next: { revalidate: 300 } } as RequestInit),
});

/** Unwrap, turning an API 404 into the page's not-found. */
export async function load<T>(
  p: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  try {
    return await unwrap(p);
  } catch (e) {
    if (e instanceof ApiRequestError && e.status === 404) notFound();
    throw e;
  }
}

/** Translation languages to request: everything the reader may toggle on without a round trip. */
export const READER_LANGS = 'ur,en';
