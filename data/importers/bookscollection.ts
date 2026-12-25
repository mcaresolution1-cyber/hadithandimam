import { execFile } from 'node:child_process';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { and, eq, gt, schema, sql, type Db } from '@hl/db';
import { normalizeArabic } from '@hl/shared';
import { bump, runJob, type ImportContext } from './lib/job.js';
import { RAW_DIR, combinedChecksum, sha256 } from './lib/raw.js';
import { inChunks, slugify } from './lib/text.js';
import { BOOKSCOLLECTION_BOOKS } from './bookscollection-meta.js';

const run = promisify(execFile);
const SOURCE = 'ciyoku-bookscollection';
export const BC_REPO =
  process.env.BOOKSCOLLECTION_REPO ?? 'https://github.com/Ciyoku/BooksCollection';
export const BC_DIR = join(RAW_DIR, 'bookscollection');

export interface ParsedPage {
  pageNo: number;
  text: string;
  /** Index into `chapters` for the chapter this page belongs to, or null before the first heading. */
  chapter: number | null;
}
export interface ParsedVolume {
  header: string;
  author: string | null;
  chapters: string[];
  /** Page on which each chapter heading appears (same order as `chapters`). */
  chapterPages: number[];
  pages: ParsedPage[];
}

/**
 * Parses one BooksCollection TXT file: `##` lines start chapters and PAGE_SEPARATOR splits pages.
 * Page numbers are the page's position in the file (1-based), since the files carry no
 * consistent printed page numbers.
 */
export function parseVolumeText(raw: string): ParsedVolume {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const parts = text.split('PAGE_SEPARATOR');
  const chapters: string[] = [];
  const chapterPages: number[] = [];
  const pages: ParsedPage[] = [];
  let current: number | null = null;
  parts.forEach((part, i) => {
    const body = part.trim();
    let pageChapter = current;
    let seenText = false;
    for (const line of body.split('\n')) {
      const h = /^##\s+(.+?)\s*$/.exec(line);
      if (h) {
        chapters.push(h[1]!);
        chapterPages.push(i + 1);
        current = chapters.length - 1;
        if (!seenText) pageChapter = current;
      } else if (line.trim()) {
        seenText = true;
      }
    }
    if (body) pages.push({ pageNo: i + 1, text: body, chapter: pageChapter });
  });
  const headerLines = (parts[0] ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  let author: string | null = null;
  const t = headerLines.findIndex((l) => /^(تأليف|لمؤلفه)\s*:?\s*$/.test(l));
  if (t >= 0 && headerLines[t + 1] && headerLines[t + 1]!.length < 120)
    author = headerLines[t + 1]!.replace(/[\u200B-\u200F\u202A-\u202E]/g, '')
      .replace(/^[:\s]+/, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  return { header: headerLines.slice(0, 6).join('\n'), author, chapters, chapterPages, pages };
}

/** book.txt → 1, book2.txt → 2, other names after those, in name order. */
export function volumeOrder(files: string[]): { file: string; volume: number }[] {
  const numbered = files
    .map((f) => ({ f, m: /^book(\d*)\.txt$/.exec(f) }))
    .filter((x) => x.m)
    .map((x) => ({ file: x.f, volume: x.m![1] ? Number(x.m![1]) : 1 }));
  const max = numbered.reduce((a, b) => Math.max(a, b.volume), 0);
  const others = files.filter((f) => f.endsWith('.txt') && !/^book\d*\.txt$/.test(f)).sort();
  return [
    ...numbered.sort((a, b) => a.volume - b.volume),
    ...others.map((file, i) => ({ file, volume: max + i + 1 })),
  ];
}

/** Clone (or refresh) the repository into data/raw. Returns the commit hash. */
export async function syncRepo(opts: { refresh?: boolean } = {}): Promise<string> {
  const exists = await stat(join(BC_DIR, '.git')).then(
    () => true,
    () => false,
  );
  if (!exists) {
    await run('git', ['clone', '--depth', '1', BC_REPO, BC_DIR], {
      env: { ...process.env, GIT_LFS_SKIP_SMUDGE: '1' },
    });
  } else if (opts.refresh) {
    await run('git', ['-C', BC_DIR, 'pull', '--ff-only', '--depth', '1']);
  }
  return (await run('git', ['-C', BC_DIR, 'rev-parse', 'HEAD'])).stdout.trim();
}

async function upsertAuthor(db: Db, nameAr: string | null): Promise<number | null> {
  if (!nameAr) return null;
  const [found] = await db
    .select({ id: schema.authors.id })
    .from(schema.authors)
    .where(eq(schema.authors.nameAr, nameAr));
  if (found) return found.id;
  const [row] = await db
    .insert(schema.authors)
    .values({ nameAr })
    .returning({ id: schema.authors.id });
  return row!.id;
}

export interface BcBookInput {
  folder: string;
  volumes: { volume: number; file: string; parsed: ParsedVolume }[];
  commit: string;
}

export async function importBcBook(ctx: ImportContext, input: BcBookInput, sourceId: number) {
  const { db, stats } = ctx;
  const meta = BOOKSCOLLECTION_BOOKS[input.folder];
  const slug = meta?.slug ?? `bc-${slugify(input.folder) || sha256(input.folder).slice(0, 10)}`;

  const [existing] = await db
    .select({ sourceId: schema.books.sourceId })
    .from(schema.books)
    .where(eq(schema.books.slug, slug));
  if (existing && existing.sourceId !== sourceId)
    throw new Error(`Slug "${slug}" already belongs to another source`);

  const authorId = await upsertAuthor(db, input.volumes[0]?.parsed.author ?? null);
  const [book] = await db
    .insert(schema.books)
    .values({
      slug,
      titleAr: input.folder.replace(/-/g, ' '),
      titleEn: meta?.titleEn ?? null,
      authorId,
      category: meta?.category ?? 'hadith',
      kind: 'text',
      sourceId,
      license: 'MIT',
      status: meta ? 'published' : 'draft',
      externalIds: { bookscollection: input.folder, commit: input.commit },
    })
    .onConflictDoUpdate({
      target: schema.books.slug,
      set: {
        titleAr: sql`excluded.title_ar`,
        authorId,
        externalIds: { bookscollection: input.folder, commit: input.commit },
      },
    })
    .returning({ id: schema.books.id });
  const bookId = book!.id;

  for (const v of input.volumes) {
    const [vol] = await db
      .insert(schema.volumes)
      .values({ bookId, number: v.volume, externalIds: { file: v.file } })
      .onConflictDoUpdate({
        target: [schema.volumes.bookId, schema.volumes.number],
        set: { externalIds: { file: v.file } },
      })
      .returning({ id: schema.volumes.id });
    const volumeId = vol!.id;

    const [sec] = await db
      .insert(schema.sections)
      .values({ volumeId, number: 1 })
      .onConflictDoNothing()
      .returning({ id: schema.sections.id });
    const sectionId =
      sec?.id ??
      (
        await db
          .select({ id: schema.sections.id })
          .from(schema.sections)
          .where(and(eq(schema.sections.volumeId, volumeId), eq(schema.sections.number, 1)))
      )[0]!.id;

    const chapterIds: number[] = [];
    await inChunks(
      v.parsed.chapters.map((title, i) => ({
        sectionId,
        number: i + 1,
        titleAr: title,
        externalIds: { startPage: v.parsed.chapterPages[i]! },
      })),
      500,
      async (chunk) => {
        const rows = await db
          .insert(schema.chapters)
          .values(chunk)
          .onConflictDoUpdate({
            target: [schema.chapters.sectionId, schema.chapters.number],
            set: { titleAr: sql`excluded.title_ar`, externalIds: sql`excluded.external_ids` },
          })
          .returning({ id: schema.chapters.id, number: schema.chapters.number });
        for (const r of rows) chapterIds[r.number - 1] = r.id;
      },
    );
    bump(stats, 'chapters', v.parsed.chapters.length);

    await inChunks(v.parsed.pages, 200, async (chunk) => {
      await db
        .insert(schema.bookPages)
        .values(
          chunk.map((p) => ({
            bookId,
            volumeId,
            chapterId: p.chapter === null ? null : chapterIds[p.chapter]!,
            pageNo: p.pageNo,
            textAr: p.text,
            textArNorm: normalizeArabic(p.text),
          })),
        )
        .onConflictDoUpdate({
          target: [schema.bookPages.bookId, schema.bookPages.volumeId, schema.bookPages.pageNo],
          set: {
            chapterId: sql`excluded.chapter_id`,
            textAr: sql`excluded.text_ar`,
            textArNorm: sql`excluded.text_ar_norm`,
          },
        });
    });
    bump(stats, 'pages', v.parsed.pages.length);

    // If the source shrank, remove pages and chapters that no longer exist.
    const lastPage = v.parsed.pages.at(-1)?.pageNo ?? 0;
    await db
      .delete(schema.bookPages)
      .where(and(eq(schema.bookPages.volumeId, volumeId), gt(schema.bookPages.pageNo, lastPage)));
    await db
      .delete(schema.chapters)
      .where(
        and(
          eq(schema.chapters.sectionId, sectionId),
          gt(schema.chapters.number, v.parsed.chapters.length),
        ),
      );
  }
  bump(stats, 'books');
  bump(stats, 'volumes', input.volumes.length);
}

export async function readBcBook(
  dir: string,
  folder: string,
  commit: string,
): Promise<{ input: BcBookInput; sums: string[] }> {
  const files = await readdir(join(dir, folder));
  const sums: string[] = [];
  const volumes = [];
  for (const { file, volume } of volumeOrder(files)) {
    const raw = await readFile(join(dir, folder, file));
    sums.push(sha256(raw));
    volumes.push({ volume, file, parsed: parseVolumeText(raw.toString('utf8')) });
  }
  return { input: { folder, volumes, commit }, sums };
}

export interface BooksCollectionOptions {
  /** Our slug or the repository folder name. */
  book?: string;
  refresh?: boolean;
  /** Read books from this folder instead of the cloned repo (tests). */
  booksDir?: string;
  limit?: number;
  quiet?: boolean;
}

export async function importBooksCollection(db: Db, opts: BooksCollectionOptions = {}) {
  return runJob(
    db,
    {
      sourceKey: SOURCE,
      kind: 'bookscollection',
      params: { book: opts.book, limit: opts.limit },
      quiet: opts.quiet,
    },
    async (ctx) => {
      const [source] = await db.select().from(schema.sources).where(eq(schema.sources.key, SOURCE));
      const commit = opts.booksDir ? 'local' : await syncRepo(opts);
      const dir = opts.booksDir ?? join(BC_DIR, 'books');
      let folders = (await readdir(dir)).sort();
      if (opts.book)
        folders = folders.filter(
          (f) => f === opts.book || BOOKSCOLLECTION_BOOKS[f]?.slug === opts.book,
        );
      if (opts.limit) folders = folders.slice(0, opts.limit);
      if (!folders.length) throw new Error(`No BooksCollection book matches "${opts.book}"`);
      const sums: string[] = [commit];
      for (const folder of folders) {
        const { input, sums: s } = await readBcBook(dir, folder, commit);
        sums.push(...s);
        ctx.log(`importing ${folder} (${input.volumes.length} vol.)`);
        await importBcBook(ctx, input, source!.id);
      }
      ctx.log(`done: ${JSON.stringify(ctx.stats)}`);
      return { checksum: combinedChecksum(sums) };
    },
  );
}
