import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { parseTesseractTsv, type OcrPage } from './text.js';

const run = promisify(execFile);
const MB = 1024 * 1024;

/**
 * The command-line tools the pipeline uses: poppler (pdfinfo, pdftotext, pdftoppm) and Tesseract
 * 5 with the ara, urd and fas language packs. Arguments are passed as arrays (no shell). Behind an
 * interface so tests can stub them and another OCR engine (Surya, Gemini vision) can be added.
 */
export interface PdfTools {
  pages(file: string): Promise<number>;
  /** Text layer of one page (empty for a scan). */
  text(file: string, page: number): Promise<string>;
  /** Renders one page; returns the image path. */
  render(
    file: string,
    page: number,
    out: string,
    opts: { dpi: number; format: 'jpeg' | 'png'; gray?: boolean; quality?: number },
  ): Promise<string>;
  ocr(image: string, langs: string): Promise<OcrPage>;
  /** Engine label stored with each OCR page, e.g. "tesseract 5.3.4". */
  ocrEngine(): Promise<string | null>;
  ocrLangs(): Promise<string[]>;
}

export const systemTools: PdfTools = {
  async pages(file) {
    const { stdout } = await run('pdfinfo', [file], { maxBuffer: MB });
    const m = /^Pages:\s+(\d+)/m.exec(stdout);
    if (!m) throw new Error('pdfinfo: page count not found (is this a PDF?)');
    return Number(m[1]);
  },
  async text(file, page) {
    const { stdout } = await run(
      'pdftotext',
      ['-f', String(page), '-l', String(page), '-enc', 'UTF-8', file, '-'],
      { maxBuffer: 16 * MB },
    );
    return stdout;
  },
  async render(file, page, out, { dpi, format, gray, quality }) {
    const args = ['-f', String(page), '-l', String(page), '-r', String(dpi), '-singlefile'];
    if (gray) args.push('-gray');
    if (format === 'jpeg') args.push('-jpeg', '-jpegopt', `quality=${quality ?? 80}`);
    else args.push('-png');
    await run('pdftoppm', [...args, file, out], { maxBuffer: MB });
    return `${out}.${format === 'jpeg' ? 'jpg' : 'png'}`;
  },
  async ocr(image, langs) {
    // psm 6 (one uniform block) reads justified book pages more reliably than automatic layout.
    // One thread per process: the pipeline already OCRs several pages in parallel.
    const { stdout } = await run('tesseract', [image, '-', '-l', langs, '--psm', '6', 'tsv'], {
      maxBuffer: 32 * MB,
      env: { ...process.env, OMP_THREAD_LIMIT: '1' },
    });
    return parseTesseractTsv(stdout);
  },
  async ocrEngine() {
    try {
      const { stdout, stderr } = await run('tesseract', ['--version']);
      const m = /tesseract\s+v?([\d.]+)/i.exec(stdout || stderr);
      return m ? `tesseract ${m[1]}` : 'tesseract';
    } catch {
      return null;
    }
  },
  async ocrLangs() {
    try {
      const { stdout } = await run('tesseract', ['--list-langs']);
      return stdout
        .split('\n')
        .slice(1)
        .map((l) => l.trim())
        .filter(Boolean);
    } catch {
      return [];
    }
  },
};

export const readImage = (path: string) => readFile(path);
export const tmpName = (dir: string, name: string) => join(dir, name);
