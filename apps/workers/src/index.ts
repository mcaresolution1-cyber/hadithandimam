import { createServer } from 'node:http';
import { Queue, Worker } from 'bullmq';
import { QUEUES, redisConnection } from './queues.js';
import { processors } from './jobs/index.js';

const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
const connection = redisConnection(redisUrl);

const workers = QUEUES.map(
  (name) => new Worker(name, processors[name], { connection, concurrency: 2 }),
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
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
