import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Job } from 'bullmq';
import { createDb, sql } from '@hl/db';
import { createStorage, type Storage } from '@hl/storage';

/*
 * Nightly Postgres backup (spec §5: pg_dump to R2). A custom-format dump is streamed to object
 * storage under backups/postgres/, listed in backups/postgres/index.json, and dumps older than
 * the retention period are deleted (the newest few are always kept). Restore with pg_restore;
 * see docs/deployment.md.
 */

export const BACKUP_PREFIX = 'backups/postgres';
const MANIFEST = `${BACKUP_PREFIX}/index.json`;

export interface BackupEntry {
  key: string;
  at: string;
  bytes: number;
}

export interface BackupResult {
  key: string;
  bytes: number;
  kept: number;
  pruned: string[];
}

/** pg_dump/pg_restore from PG_BIN (a PostgreSQL bin directory) or the PATH. */
export const pgTool = (name: 'pg_dump' | 'pg_restore', bin = process.env.PG_BIN) =>
  bin ? join(bin, name) : name;

const major = (v: string) => Number(/(\d+)/.exec(v)?.[1] ?? NaN);

/**
 * A dump is only kept if the client's major version matches the server's. A newer pg_dump
 * writes settings an older server rejects on restore (PostgreSQL 17+ emits
 * `SET transaction_timeout`), and an older one refuses to dump a newer server.
 */
export async function checkVersions(databaseUrl: string, bin?: string) {
  const out = await promisify(execFile)(pgTool('pg_dump', bin), ['--version']).catch((e: Error) => {
    throw new Error(`pg_dump could not start (${e.message}); set PG_BIN or install it`);
  });
  const client = major(out.stdout.replace(/^[^\d]*/, ''));
  const conn = createDb(databaseUrl, { max: 1 });
  try {
    const [row] = (await conn.db.execute(sql`show server_version_num`)) as unknown as {
      server_version_num: string;
    }[];
    const server = Math.floor(Number(row!.server_version_num) / 10000);
    if (client !== server)
      throw new Error(
        `pg_dump ${client} does not match the PostgreSQL ${server} server: set PG_BIN to PostgreSQL ${server}'s bin directory`,
      );
    return { client, server };
  } finally {
    await conn.client.end();
  }
}

function run(cmd: string, args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const c = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    c.stderr.on('data', (d: Buffer) => (err += d.toString()));
    c.on('error', (e) => reject(new Error(`${cmd} could not start: ${e.message}`)));
    c.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`${cmd} exited with ${code}: ${err.trim()}`)),
    );
  });
}

export async function readManifest(storage: Storage): Promise<BackupEntry[]> {
  const buf = await storage.get(MANIFEST);
  if (!buf) return [];
  try {
    return (JSON.parse(buf.toString()) as { items: BackupEntry[] }).items ?? [];
  } catch {
    return [];
  }
}

export async function runBackup(opts: {
  databaseUrl: string;
  storage: Storage;
  retentionDays?: number;
  /** Always keep at least this many of the newest dumps. */
  keepAtLeast?: number;
  /** PostgreSQL bin directory holding pg_dump (default PG_BIN, then the PATH). */
  pgBin?: string;
  now?: Date;
  log?: (m: string) => void;
}): Promise<BackupResult> {
  const now = opts.now ?? new Date();
  const retention = opts.retentionDays ?? 30;
  const keepAtLeast = opts.keepAtLeast ?? 7;
  const stamp = now
    .toISOString()
    .replace(/[:.]/g, '')
    .replace(/\d{3}Z$/, 'Z');
  const dir = await mkdtemp(join(tmpdir(), 'hl-backup-'));
  const file = join(dir, `hl-${stamp}.dump`);
  try {
    await checkVersions(opts.databaseUrl, opts.pgBin);
    await run(pgTool('pg_dump', opts.pgBin), [
      '--format=custom',
      '--no-owner',
      '--no-privileges',
      `--dbname=${opts.databaseUrl}`,
      `--file=${file}`,
    ]);
    const { size } = await stat(file);
    const key = `${BACKUP_PREFIX}/hl-${stamp}.dump`;
    await opts.storage.putFile(key, file, 'application/octet-stream');
    opts.log?.(`uploaded ${key} (${(size / 1024 / 1024).toFixed(1)} MB)`);

    const items = [
      ...(await readManifest(opts.storage)).filter((e) => e.key !== key),
      {
        key,
        at: now.toISOString(),
        bytes: size,
      },
    ].sort((a, b) => b.at.localeCompare(a.at));
    const cutoff = now.getTime() - retention * 86_400_000;
    const keep = items.filter((e, i) => i < keepAtLeast || Date.parse(e.at) >= cutoff);
    const pruned = items.filter((e) => !keep.includes(e)).map((e) => e.key);
    for (const k of pruned) await opts.storage.delete(k);
    await opts.storage.put(
      MANIFEST,
      Buffer.from(JSON.stringify({ items: keep }, null, 2)),
      'application/json',
    );
    if (pruned.length) opts.log?.(`deleted ${pruned.length} dump(s) older than ${retention} days`);
    return { key, bytes: size, kept: keep.length, pruned };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** `backup` queue: scheduled nightly by the worker process. */
export async function backupProcessor(job: Job) {
  return runBackup({
    databaseUrl: process.env.DATABASE_URL ?? 'postgres://hl:hl@localhost:5432/hl',
    storage: createStorage(process.env),
    retentionDays: Number(process.env.BACKUP_RETENTION_DAYS ?? 30),
    log: (m) => void job.log(m),
  });
}
