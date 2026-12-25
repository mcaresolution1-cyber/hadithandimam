import type { Job } from 'bullmq';
import { createDb } from '@hl/db';
import { IMPORT_KINDS, runImport, type ImportArgs, type ImportKind } from '@hl/data';

export interface ImportJobData {
  kind: ImportKind;
  args?: ImportArgs;
}

let shared: ReturnType<typeof createDb> | null = null;
const conn = () =>
  (shared ??= createDb(process.env.DATABASE_URL ?? 'postgres://hl:hl@localhost:5432/hl', {
    max: 4,
  }));

/** `import` queue: runs the same importers as `pnpm run import`. Progress is in import_jobs. */
export async function importProcessor(job: Job<ImportJobData>) {
  const { kind, args } = job.data;
  if (!(IMPORT_KINDS as readonly string[]).includes(kind))
    throw new Error(`Unknown import kind "${kind}"`);
  return runImport(conn().db, kind, { ...args, quiet: true });
}
