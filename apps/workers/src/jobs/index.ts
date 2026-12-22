import type { Job } from 'bullmq';
import type { QueueName } from '../queues.js';
import { importProcessor } from './import.js';
import { reindexProcessor } from './reindex.js';
import { translateProcessor } from './translate.js';
import { syncProcessor } from './sync.js';
import { ocrProcessor } from './ocr.js';
import { ttsProcessor } from './tts.js';
import { embedProcessor } from './embed.js';

export type Processor = (job: Job) => Promise<unknown>;

/**
 * Job processors per queue. Each milestone replaces its placeholder with the real
 * implementation; until then the job fails loudly instead of silently succeeding.
 */
const notImplemented =
  (queue: QueueName): Processor =>
  async (job) => {
    throw new Error(`Queue "${queue}" job "${job.name}" is not implemented yet`);
  };

export const processors: Record<QueueName, Processor> = {
  import: importProcessor as Processor,
  sync: syncProcessor as Processor,
  ocr: ocrProcessor as Processor,
  translate: translateProcessor as Processor,
  tts: ttsProcessor as Processor,
  embed: embedProcessor as Processor,
  reindex: reindexProcessor as Processor,
  backup: notImplemented('backup'),
};
