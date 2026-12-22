import { Meilisearch, type EnqueuedTask } from 'meilisearch';
import type { Db } from '@hl/db';
import { documents, type BuildOptions } from './documents.js';
import { indexName, SCOPES, SETTINGS, type Scope } from './indexes.js';

export function meiliClient(
  host = process.env.MEILI_HOST ?? 'http://localhost:7700',
  apiKey = process.env.MEILI_MASTER_KEY,
) {
  return new Meilisearch({ host, apiKey });
}

export interface ReindexResult {
  scope: Scope;
  documents: number;
  ms: number;
}

const WAIT = { timeOutMs: 600_000, intervalMs: 200 };

/** Waits for a Meilisearch task and fails loudly if it did not succeed. */
async function done(meili: Meilisearch, p: Promise<EnqueuedTask> | EnqueuedTask, what: string) {
  const t = await meili.waitForTask((await p).taskUid, WAIT);
  if (t.status !== 'succeeded') throw new Error(`${what} failed: ${t.error?.message ?? t.status}`);
  return t;
}

/**
 * Full rebuild of a scope: fill a fresh index, then swap it in atomically, so search never sees a
 * half-built index. With `book`, only that book's documents are replaced in the live index.
 */
export async function reindex(
  db: Db,
  meili: Meilisearch,
  scope: Scope,
  opts: BuildOptions & { prefix?: string; log?: (m: string) => void } = {},
): Promise<ReindexResult> {
  const t0 = Date.now();
  const live = indexName(scope, opts.prefix);
  let count = 0;

  if (opts.book) {
    if (!['hadith', 'books', 'pages'].includes(scope)) return { scope, documents: 0, ms: 0 };
    await ensureIndex(meili, live, scope);
    await done(
      meili,
      meili.index(live).deleteDocuments({ filter: `book = ${JSON.stringify(opts.book)}` }),
      'Meilisearch task',
    );
    for await (const batch of documents(db, scope, opts)) {
      await done(
        meili,
        meili.index(live).addDocuments(batch, { primaryKey: 'id' }),
        'Meilisearch task',
      );
      count += batch.length;
    }
    return { scope, documents: count, ms: Date.now() - t0 };
  }

  const next = `${live}__next`;
  await meili.deleteIndexIfExists(next);
  await ensureIndex(meili, next, scope);
  const tasks = [];
  for await (const batch of documents(db, scope, opts)) {
    tasks.push(await meili.index(next).addDocuments(batch, { primaryKey: 'id' }));
    count += batch.length;
    opts.log?.(`${scope}: ${count}`);
  }
  for (const t of tasks) await done(meili, t, `Indexing ${scope}`);
  await ensureIndex(meili, live, scope);
  await done(meili, meili.swapIndexes([{ indexes: [live, next] }]), 'Meilisearch task');
  await meili.deleteIndexIfExists(next);
  return { scope, documents: count, ms: Date.now() - t0 };
}

async function ensureIndex(meili: Meilisearch, name: string, scope: Scope) {
  const exists = await meili
    .getIndex(name)
    .then(() => true)
    .catch(() => false);
  if (!exists) await done(meili, meili.createIndex(name, { primaryKey: 'id' }), 'Meilisearch task');
  const t = await done(
    meili,
    meili.index(name).updateSettings(SETTINGS[scope]),
    'Meilisearch task',
  );
  if (t.status !== 'succeeded') throw new Error(`Settings for ${name} failed: ${t.error?.message}`);
}

export async function reindexAll(
  db: Db,
  meili: Meilisearch,
  opts: BuildOptions & { prefix?: string; scopes?: Scope[]; log?: (m: string) => void } = {},
) {
  const out: ReindexResult[] = [];
  for (const scope of opts.scopes ?? SCOPES) out.push(await reindex(db, meili, scope, opts));
  return out;
}

/** Re-applies settings to the live indexes (Meilisearch re-processes documents itself). */
export async function applySettings(
  meili: Meilisearch,
  opts: { prefix?: string; scopes?: Scope[] } = {},
) {
  for (const scope of opts.scopes ?? SCOPES)
    await ensureIndex(meili, indexName(scope, opts.prefix), scope);
}
