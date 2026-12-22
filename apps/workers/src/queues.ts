/** Every background queue in the system (spec §10: import, sync, ocr, embed, translate, tts, reindex, backup). */
export const QUEUES = [
  'import',
  'sync',
  'ocr',
  'embed',
  'translate',
  'tts',
  'reindex',
  'backup',
] as const;
export type QueueName = (typeof QUEUES)[number];

export function redisConnection(url: string) {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: Number(u.port || 6379),
    password: u.password || undefined,
    maxRetriesPerRequest: null,
  };
}
