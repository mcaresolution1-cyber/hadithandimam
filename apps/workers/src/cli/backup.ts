import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { createStorage } from '@hl/storage';
import { readManifest, runBackup } from '../jobs/backup.js';

const USAGE = `Usage:
  pnpm backup                      dump Postgres to object storage now (as the nightly job does)
  pnpm backup --list               list the dumps kept
  pnpm backup --get <key> --out <file>
                                   download a dump; restore it with
                                   pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" <file>

Needs pg_dump (PostgreSQL 16 client). Dumps go to backups/postgres/ in R2 (or STORAGE_DIR locally)
and are kept BACKUP_RETENTION_DAYS days (default 30; the newest 7 are always kept).`;

const { values } = parseArgs({
  options: {
    list: { type: 'boolean', default: false },
    get: { type: 'string' },
    out: { type: 'string' },
    help: { type: 'boolean', short: 'h', default: false },
  },
});
if (values.help) {
  console.log(USAGE);
  process.exit(0);
}
const storage = createStorage(process.env);
if (values.list) {
  for (const e of await readManifest(storage))
    console.log(`${e.at}  ${(e.bytes / 1024 / 1024).toFixed(1).padStart(8)} MB  ${e.key}`);
} else if (values.get) {
  if (!values.out) {
    console.log(USAGE);
    process.exit(1);
  }
  const buf = await storage.get(values.get);
  if (!buf) throw new Error(`No such backup: ${values.get}`);
  await writeFile(values.out, buf);
  console.log(`saved ${values.out} (${buf.length} bytes)`);
} else {
  const r = await runBackup({
    databaseUrl: process.env.DATABASE_URL ?? 'postgres://hl:hl@localhost:5432/hl',
    storage,
    retentionDays: Number(process.env.BACKUP_RETENTION_DAYS ?? 30),
    log: (m) => console.log(m),
  });
  console.log(JSON.stringify(r));
}
