import postgres from 'postgres';
import { createDb } from './client.js';
import { runMigrations } from './migrate.js';

export const TEST_URL = process.env.TEST_DATABASE_URL ?? 'postgres://hl:hl@localhost:5432/hl_test';

/**
 * Create the test database if needed, wipe it, and apply all migrations.
 * Each package passes its own `suffix` so suites running in parallel never share a database.
 */
export async function freshDatabase(opts: { suffix?: string } = {}) {
  const url = new URL(TEST_URL);
  if (opts.suffix) url.pathname = `${url.pathname}_${opts.suffix}`;
  const testUrl = url.toString();
  const dbName = url.pathname.slice(1);
  if (!/^[a-z0-9_]+$/.test(dbName) || !dbName.includes('test')) {
    throw new Error(`Refusing to reset "${dbName}": test database names must contain "test"`);
  }
  const admin = new URL(testUrl);
  admin.pathname = '/postgres';
  const maint = postgres(admin.toString(), { max: 1, onnotice: () => {} });
  const exists = await maint`select 1 from pg_database where datname = ${dbName}`;
  if (exists.length === 0) await maint.unsafe(`create database ${dbName}`);
  await maint.end();

  const c = postgres(testUrl, { max: 1, onnotice: () => {} });
  await c.unsafe(
    'drop schema if exists drizzle cascade; drop schema public cascade; create schema public;',
  );
  await c.end();

  await runMigrations(testUrl);
  return { ...createDb(testUrl, { max: 2 }), url: testUrl };
}
