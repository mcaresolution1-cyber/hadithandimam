import { execFile } from 'node:child_process';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { schema, sql, type Db } from '@hl/db';
import { normalizeArabic, rootKey, rootLetters } from '@hl/shared';
import { bump, runJob, sourceByKey } from '../lib/job.js';
import { combinedChecksum, RAW_DIR, sha256 } from '../lib/raw.js';
import { inChunks } from '../lib/text.js';

const run = promisify(execFile);
export const LANE_REPO = 'https://github.com/laneslexicon/xml.git';
export const LANE_DIR = join(RAW_DIR, 'lane');
const SOURCE = 'lane-lexicon';

/** Arabic runs inside English definitions are wrapped in these, so readers can mark them up. */
export const AR_START = '\uE002';
export const AR_END = '\uE003';

// Lane's transliteration is Buckwalter with a few additions. Table from the Lane's Lexicon
// project's own converter (laneslexicon/parser, lane.pl).
const TR: Record<string, string> = {};
const pairs: [string, string][] = [
  ["'|OWI}A", '\u0621\u0622\u0623\u0624\u0625\u0626\u0627'],
  ['bptvjHx', '\u0628\u0629\u062a\u062b\u062c\u062d\u062e'],
  ['d*rzs$S', '\u062f\u0630\u0631\u0632\u0633\u0634\u0635'],
  ['DTZEg-f', '\u0636\u0637\u0638\u0639\u063a\u0640\u0641'],
  ['qklmnhw', '\u0642\u0643\u0644\u0645\u0646\u0647\u0648'],
  ['YyFNKau', '\u0649\u064a\u064b\u064c\u064d\u064e\u064f'],
  ['i~o`{', '\u0650\u0651\u0652\u0670\u0671'],
  ['PJVG', '\u067e\u0686\u06a4\u06af'],
  ['^=_', '\u0654\u0653\u0655'],
];
for (const [from, to] of pairs) [...from].forEach((c, i) => (TR[c] = to[i]!));

/** Lane's Buckwalter variant → Arabic script. Digits, spaces and punctuation pass through. */
export function laneToArabic(bw: string): string {
  const t = bw
    .replace(/A@/g, '{') // alef wasla
    .replace(/A_/g, 'I') // alef with hamza below
    .replace(/A\^/g, 'O') // alef with hamza above
    .replace(/y\^/g, '}') // yeh with hamza
    .replace(/w\^/g, 'W'); // waw with hamza
  let out = '';
  for (const c of t) out += TR[c] ?? c;
  return out.normalize('NFC');
}

function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/**
 * An entry's XML → plain text: Arabic (<foreign lang="ar">, <orth lang="ar">) converted and
 * wrapped in AR_START/AR_END; sense breaks ("-b2-", "―") become new lines; other tags dropped.
 */
export function laneEntryText(xml: string): string {
  let s = xml
    .replace(/<form>[\s\S]*?<\/form>/, '')
    .replace(/<pb\b[^>]*\/>/g, '')
    .replace(/<(foreign|orth)\b[^>]*\blang="ar"[^>]*>([\s\S]*?)<\/\1>/g, (_, _t, inner: string) => {
      const text = decodeEntities(inner.replace(/<[^>]+>/g, '')).trim();
      return text ? `${AR_START}${laneToArabic(text)}${AR_END}` : '';
    })
    .replace(/<[^>]+>/g, '');
  s = decodeEntities(s)
    .replace(/\s+/g, ' ') // the XML's own line breaks are layout only
    .replace(/\s*―\s*/g, '\n')
    .replace(/\s*-[a-z]\d+-\s*/gi, '\n')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .replace(/ ([,.;:)])/g, '$1');
  return s.replace(/^[\s,;:.]+/, '').trim();
}

export interface LaneEntry {
  id: string;
  root: string;
  rootBw: string;
  headword: string;
  type: string | null;
  position: number;
  text: string;
}

/** Entries of one Lane XML file, in order, each with the root article it belongs to. */
export function parseLaneFile(xml: string): LaneEntry[] {
  const out: LaneEntry[] = [];
  const parts = xml.split(/(?=<div2\b)/);
  for (const part of parts) {
    const head = /^<div2\b([^>]*)>/.exec(part);
    if (!head || !/type="root"/.test(head[1]!)) continue;
    const rootBw = /\bn="([^"]*)"/.exec(head[1]!)?.[1];
    if (!rootBw) continue;
    const root = rootLetters(laneToArabic(decodeEntities(rootBw)));
    let position = 0;
    for (const m of part.matchAll(/<entryFree\b([^>]*)>([\s\S]*?)<\/entryFree>/g)) {
      const attrs = m[1]!;
      const id = /\bid="([^"]+)"/.exec(attrs)?.[1];
      const key = /\bkey="([^"]*)"/.exec(attrs)?.[1];
      if (!id || key == null) continue;
      const text = laneEntryText(m[2]!);
      if (!text) continue;
      out.push({
        id,
        root,
        rootBw,
        headword: /^\d+$/.test(key) ? root : laneToArabic(decodeEntities(key)),
        type: /\btype="([^"]*)"/.exec(attrs)?.[1] ?? null,
        position: position++,
        text,
      });
    }
  }
  return out;
}

async function syncRepo(refresh?: boolean): Promise<string> {
  const exists = await stat(join(LANE_DIR, '.git')).then(
    () => true,
    () => false,
  );
  if (!exists) await run('git', ['clone', '--depth', '1', LANE_REPO, LANE_DIR]);
  else if (refresh) await run('git', ['-C', LANE_DIR, 'pull', '--ff-only', '--depth', '1']);
  return (await run('git', ['-C', LANE_DIR, 'rev-parse', 'HEAD'])).stdout.trim();
}

export interface LaneOptions {
  refresh?: boolean;
  /** Read XML files from this folder instead of the cloned repo (tests). */
  dir?: string;
  quiet?: boolean;
}

/** Imports Lane's Lexicon: one dictionary entry per Lane entry, grouped by root. Idempotent. */
export async function importLane(db: Db, opts: LaneOptions = {}) {
  return runJob(db, { sourceKey: SOURCE, kind: 'lane', quiet: opts.quiet }, async (ctx) => {
    const source = await sourceByKey(db, SOURCE);
    const commit = opts.dir ? 'local' : await syncRepo(opts.refresh);
    const dir = opts.dir ?? LANE_DIR;
    const files = (await readdir(dir)).filter((f) => f.endsWith('.xml')).sort();
    const sums = [commit];
    const seen = new Set<string>();
    for (const f of files) {
      const raw = await readFile(join(dir, f), 'utf8');
      sums.push(sha256(raw));
      const entries = parseLaneFile(raw).filter((e) => !seen.has(e.id) && seen.add(e.id));
      await inChunks(entries, 500, async (chunk) => {
        await db
          .insert(schema.dictionaryEntries)
          .values(
            chunk.map((e) => ({
              lexicon: 'lane',
              entryKey: e.id,
              root: e.root,
              rootKey: rootKey(e.root),
              lemma: e.headword,
              lemmaNorm: normalizeArabic(e.headword),
              position: e.position,
              definitionEn: e.text,
              sourceId: source.id,
            })),
          )
          .onConflictDoUpdate({
            target: [schema.dictionaryEntries.lexicon, schema.dictionaryEntries.entryKey],
            set: {
              root: sql`excluded.root`,
              rootKey: sql`excluded.root_key`,
              lemma: sql`excluded.lemma`,
              lemmaNorm: sql`excluded.lemma_norm`,
              position: sql`excluded.position`,
              definitionEn: sql`excluded.definition_en`,
              sourceId: sql`excluded.source_id`,
              updatedAt: sql`now()`,
            },
          });
      });
      bump(ctx.stats, 'entries', entries.length);
      bump(ctx.stats, 'files');
    }
    ctx.log(`done: ${JSON.stringify(ctx.stats)} (commit ${commit})`);
    return { checksum: combinedChecksum(sums) };
  });
}
