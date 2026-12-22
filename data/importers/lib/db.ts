import type { Db, SQL } from '@hl/db';

/** Runs raw SQL and returns its rows. */
export async function rows<T>(db: Db, query: SQL): Promise<T[]> {
  return (await db.execute(query)) as unknown as T[];
}
