import { createServer } from 'node:http';
import { Queue, Worker } from 'bullmq';
import { QUEUES, redisConnection } from './queues.js';
import { processors } from './jobs/index.js';

const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
const connection = redisConnection(redisUrl);

const workers = QUEUES.map(
  (name) => new Worker(name, processors[name], { connection, concurrency: name === 'ocr' ? 1 : 2 }),
);
// After an import, rebuild the search indexes. A waiting rebuild absorbs later requests.
const reindexQueue = new Queue('reindex', { connection });
const importWorker = workers.find((w) => w.name === 'import')!;
importWorker.on('completed', () => {
  void reindexQueue.add(
    'after-import',
    {},
    { jobId: 'reindex-after-import', removeOnComplete: true, removeOnFail: 50 },
  );
});

// Pick up finished Gemini batch translations every 10 minutes.
const translateQueue = new Queue('translate', { connection });
void translateQueue.upsertJobScheduler(
  'collect-batches',
  { every: 10 * 60_000 },
  { name: 'collect' },
);

// Monthly Thaqalayn sync (03:17 UTC on the 1st): differences wait for an admin's approval.
const syncQueue = new Queue('sync', { connection });
void syncQueue.upsertJobScheduler(
  'monthly-thaqalayn',
  { pattern: '17 3 1 * *' },
  { name: 'thaqalayn' },
);

// Nightly Postgres backup to object storage (02:23 UTC), kept BACKUP_RETENTION_DAYS days.
const backupQueue = new Queue('backup', { connection });
void backupQueue.upsertJobScheduler(
  'nightly-postgres',
  { pattern: '23 2 * * *' },
  { name: 'postgres' },
);

for (const w of workers) {
  w.on('failed', (job, err) =>
    console.error(JSON.stringify({ queue: w.name, job: job?.id, err: err.message })),
  );
  w.on('completed', (job) =>
    console.log(JSON.stringify({ queue: w.name, job: job.id, status: 'completed' })),
  );
}

// Minimal /health endpoint for Docker and the reverse proxy.
const port = Number(process.env.WORKERS_HEALTH_PORT ?? 4100);
const server = createServer((req, res) => {
  if (req.url === '/health') {
    const running = workers.every((w) => w.isRunning());
    res.writeHead(running ? 200 : 503, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ status: running ? 'ok' : 'degraded', queues: QUEUES }));
    return;
  }
  res.writeHead(404).end();
});
server.listen(port, () =>
  console.log(JSON.stringify({ msg: 'workers ready', queues: QUEUES, port })),
);

const shutdown = async () => {
  server.close();
  await Promise.all(workers.map((w) => w.close()));
  await reindexQueue.close();
  await translateQueue.close();
  await syncQueue.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
