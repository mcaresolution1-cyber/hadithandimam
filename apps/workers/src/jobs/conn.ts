import { createDb } from '@hl/db';

let shared: ReturnType<typeof createDb> | null = null;
/** One small pool shared by every processor in this worker process. */
export const conn = () =>
  (shared ??= createDb(process.env.DATABASE_URL ?? 'postgres://hl:hl@localhost:5432/hl', {
    max: 2,
  }));
