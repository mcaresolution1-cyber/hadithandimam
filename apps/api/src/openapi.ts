import type { Db } from '@hl/db';
import { buildApp } from './app.js';
import { loadEnv } from './env.js';

/**
 * The OpenAPI document as the code defines it. Routes are registered with a database that is
 * never queried, so this needs no running services.
 */
export async function openApiDocument() {
  const app = await buildApp({ env: loadEnv({ NODE_ENV: 'test' }), db: {} as Db, logger: false });
  await app.ready();
  const doc = app.swagger();
  await app.close();
  return doc;
}

/** Stable JSON so the committed file only changes when the API does. */
export const serialize = (doc: unknown) => `${JSON.stringify(doc, null, 2)}\n`;
