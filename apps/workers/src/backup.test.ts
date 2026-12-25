import { spawnSync } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, seedBase, sql, type Db } from '@hl/db';
import { freshDatabase } from '@hl/db/testing';
import { localStorage, type Storage } from '@hl/storage';
import { BACKUP_PREFIX, checkVersions, pgTool, readManifest, runBackup } from './jobs/backup.js';

// PG_BIN picks the client matching the server (CI installs PostgreSQL 16's next to newer ones).
const hasPgTools =
  spawnSync(pgTool('pg_dump'), ['--version']).status === 0 &&
  spawnSync(pgTool('pg_restore'), ['--version']).status === 0;

describe.skipIf(!hasPgTools)('backup', () => {
  let db: Db;
  let url: string;
  let close: () => Promise<void>;
  let storage: Storage;
  beforeAll(async () => {
    const conn = await freshDatabase({ suffix: 'workers_backup' });
    db = conn.db;
    url = conn.url;
    close = () => conn.client.end();
    await seedBase(db);
    storage = localStorage(await mkdtemp(join(tmpdir(), 'hl-backup-store-')));
  }, 120_000);
  afterAll(async () => close?.());

  it('dumps to storage, restores into another database, and keeps a manifest', async () => {
    const r = await runBackup({ databaseUrl: url, storage, now: new Date('2026-01-10T02:23:00Z') });
    expect(r.key).toBe(`${BACKUP_PREFIX}/hl-2026-01-10T022300Z.dump`);
    expect(r.bytes).toBeGreaterThan(1000);
    expect((await readManifest(storage)).map((e) => e.key)).toEqual([r.key]);

    // Restore into a second database and compare a table.
    const restored = await freshDatabase({ suffix: 'workers_restore' });
    await restored.client.end();
    const file = join(await mkdtemp(join(tmpdir(), 'hl-restore-')), 'x.dump');
    await writeFile(file, (await storage.get(r.key))!);
    const res = spawnSync(pgTool('pg_restore'), [
      '--clean',
      '--if-exists',
      '--no-owner',
      '-d',
      restored.url,
      file,
    ]);
    expect(res.status, res.stderr.toString()).toBe(0);
    const [src] = (await db.execute(sql`select count(*)::int as n from sources`)) as unknown as {
      n: number;
    }[];
    const c = createDb(restored.url, { max: 1 });
    const [dst] = (await c.db.execute(sql`select count(*)::int as n from sources`)) as unknown as {
      n: number;
    }[];
    await c.client.end();
    expect(dst!.n).toBe(src!.n);
  }, 120_000);

  it('refuses a pg_dump whose major version differs from the server', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'hl-fakebin-'));
    const fake = join(dir, 'pg_dump');
    await writeFile(fake, '#!/bin/sh\necho "pg_dump (PostgreSQL) 99.1"\n', { mode: 0o755 });
    await expect(checkVersions(url, dir)).rejects.toThrow(
      /pg_dump 99 does not match the PostgreSQL 16/,
    );
    await expect(runBackup({ databaseUrl: url, storage, pgBin: dir })).rejects.toThrow(/PG_BIN/);
    expect((await checkVersions(url)).server).toBe(16);
  });

  it('deletes dumps past the retention period but always keeps the newest', async () => {
    for (let d = 11; d <= 20; d++)
      await runBackup({
        databaseUrl: url,
        storage,
        now: new Date(`2026-01-${d}T02:23:00Z`),
        retentionDays: 3,
        keepAtLeast: 5,
      });
    const kept = await readManifest(storage);
    expect(kept).toHaveLength(5);
    expect(kept[0]!.key).toContain('2026-01-20');
    expect(await storage.get(`${BACKUP_PREFIX}/hl-2026-01-10T022300Z.dump`)).toBeNull();
    expect(await storage.get(kept[4]!.key)).not.toBeNull();
  }, 120_000);
});
