import { Queue } from 'bullmq';

/** Hands work to the workers (BullMQ). Tests use `recordingJobs`. */
export interface JobQueue {
  add(
    queue: string,
    name: string,
    data: Record<string, unknown>,
    opts?: { jobId?: string },
  ): Promise<string | null>;
  close(): Promise<void>;
}

export function bullJobs(redisUrl: string): JobQueue {
  const u = new URL(redisUrl);
  const connection = {
    host: u.hostname,
    port: Number(u.port || 6379),
    password: u.password || undefined,
    maxRetriesPerRequest: null,
  };
  const queues = new Map<string, Queue>();
  return {
    async add(queue, name, data, opts) {
      let q = queues.get(queue);
      if (!q) queues.set(queue, (q = new Queue(queue, { connection })));
      const job = await q.add(name, data, { removeOnComplete: 100, removeOnFail: 100, ...opts });
      return job.id ?? null;
    },
    async close() {
      await Promise.all([...queues.values()].map((q) => q.close()));
    },
  };
}

export function recordingJobs() {
  const added: { queue: string; name: string; data: Record<string, unknown> }[] = [];
  const jobs: JobQueue & { added: typeof added } = {
    added,
    async add(queue, name, data) {
      added.push({ queue, name, data });
      return String(added.length);
    },
    async close() {},
  };
  return jobs;
}
