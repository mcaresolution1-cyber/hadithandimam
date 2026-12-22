import type { Job } from 'bullmq';
import type { QueueName } from '../queues.js';
import { importProcessor } from './import.js';
import { reindexProcessor } from './reindex.js';
import { translateProcessor } from './translate.js';
import { syncProcessor } from './sync.js';
import { ocrProcessor } from './ocr.js';
import { ttsProcessor } from './tts.js';
import { embedProcessor } from './embed.js';
import { backupProcessor } from './backup.js';

export type Processor = (job: Job) => Promise<unknown>;

/** Job processors, one per queue. */
export const processors: Record<QueueName, Processor> = {
  import: importProcessor as Processor,
  sync: syncProcessor as Processor,
  ocr: ocrProcessor as Processor,
  translate: translateProcessor as Processor,
  tts: ttsProcessor as Processor,
  embed: embedProcessor as Processor,
  reindex: reindexProcessor as Processor,
  backup: backupProcessor as Processor,
};
