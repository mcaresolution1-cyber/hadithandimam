import { Redis } from 'ioredis';
import { createDb, sql } from '@hl/db';
import { buildApp } from './app.js';
import { loadEnv } from './env.js';
import { bullJobs } from './lib/jobs.js';

const env = loadEnv();
const { db, client } = createDb(env.DATABASE_URL);
const redis = new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1 });

const jobs = bullJobs(env.REDIS_URL);
const app = await buildApp({
  env,
  db,
  redis,
  jobs,
  checks: {
    db: async () => {
      await db.execute(sql`select 1`);
    },
    redis: async () => {
      if (redis.status === 'wait') await redis.connect();
      await redis.ping();
    },
  },
});

const shutdown = async () => {
  await app.close();
  await jobs.close();
  await client.end();
  redis.disconnect();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

await app.listen({ port: env.PORT, host: env.HOST });
