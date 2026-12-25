import { Queue, type Job } from 'bullmq';
import { ingestPdf } from '@hl/data';
import { createStorage } from '@hl/storage';
import { redisConnection } from '../queues.js';
import { conn } from './conn.js';

export interface OcrJobData {
  pdfId: number;
}

let reindex: Queue | null = null;

/**
 * `ocr` queue: ingests one PDF (text layer or OCR, page images, chunks), then refreshes that
 * book's search documents. Failures are recorded on the PDF for the ingestion monitor.
 */
export async function ocrProcessor(job: Job<OcrJobData>) {
  const res = await ingestPdf(conn().db, job.data.pdfId, {
    storage: createStorage(process.env),
    reviewThreshold: Number(process.env.OCR_REVIEW_THRESHOLD ?? 0.85),
    log: (m) => void job.log(m),
  });
  reindex ??= new Queue('reindex', {
    connection: redisConnection(process.env.REDIS_URL ?? 'redis://localhost:6379'),
  });
  await reindex.add('book', { scopes: ['pages'], book: res.bookSlug });
  return res;
}
