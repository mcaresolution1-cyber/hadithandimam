import { createDb, eq, schema, type Db } from '@hl/db';

export type Stats = Record<string, number>;

export interface ImportContext {
  db: Db;
  log: (msg: string) => void;
  stats: Stats;
}

export function bump(stats: Stats, key: string, by = 1) {
  stats[key] = (stats[key] ?? 0) + by;
}

/** Looks up a source from the licence register; importers never create sources themselves. */
export async function sourceByKey(db: Db, key: string) {
  const [row] = await db.select().from(schema.sources).where(eq(schema.sources.key, key));
  if (!row)
    throw new Error(`Source "${key}" is not in the licence register. Run \`pnpm db:seed\` first.`);
  return row;
}

/**
 * Runs an importer inside an import_jobs record: status, stats and log are saved whether it
 * succeeds or fails, and the source's imported_at / checksum are updated on success.
 */
export async function runJob(
  db: Db,
  opts: { sourceKey: string; kind: string; params?: Record<string, unknown>; quiet?: boolean },
  fn: (ctx: ImportContext) => Promise<{ checksum?: string }>,
): Promise<Stats> {
  const source = await sourceByKey(db, opts.sourceKey);
  const lines: string[] = [];
  const log = (msg: string) => {
    lines.push(`${new Date().toISOString()} ${msg}`);
    if (!opts.quiet) console.log(`[${opts.kind}] ${msg}`);
  };
  const [job] = await db
    .insert(schema.importJobs)
    .values({
      sourceId: source.id,
      kind: opts.kind,
      params: opts.params ?? {},
      status: 'running',
      startedAt: new Date(),
    })
    .returning({ id: schema.importJobs.id });
  const stats: Stats = {};
  try {
    const { checksum } = await fn({ db, log, stats });
    await db
      .update(schema.sources)
      .set({ importedAt: new Date(), ...(checksum ? { checksum } : {}) })
      .where(eq(schema.sources.id, source.id));
    await db
      .update(schema.importJobs)
      .set({ status: 'succeeded', stats, log: lines.join('\n'), finishedAt: new Date() })
      .where(eq(schema.importJobs.id, job!.id));
    return stats;
  } catch (err) {
    log(`FAILED: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
    await db
      .update(schema.importJobs)
      .set({ status: 'failed', stats, log: lines.join('\n'), finishedAt: new Date() })
      .where(eq(schema.importJobs.id, job!.id));
    throw err;
  }
}

export function dbFromEnv() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  return createDb(url, { max: 4 });
}
