import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql, type Db } from '@hl/db';
import { arabicWords, normalizeArabic, rootKey } from '@hl/shared';
import { rows } from '../lib/db.js';
import { bump, runJob, sourceByKey } from '../lib/job.js';
import { RAW_DIR } from '../lib/raw.js';

const SOURCE = 'camel-calima-msa';
const here = dirname(fileURLToPath(import.meta.url));
// Works from both the source tree and dist/.
const DATA_ROOT = resolve(here, here.includes('/dist/') ? '../../..' : '../..');

/** One analysis from CAMeL Tools (see data/python/camel_analyse.py). */
export interface Analysis {
  form: string;
  lex: string | null;
  root?: string | null;
  pos?: string | null;
  pattern?: string | null;
  gloss?: string | null;
  num?: string | null;
  gen?: string | null;
  score?: number;
  alts?: {
    lex: string;
    root: string | null;
    pos: string | null;
    gloss: string | null;
    score: number;
  }[];
}

/** Analyses word forms; returns one result per form, in order. */
export type Analyser = (forms: string[]) => Promise<Analysis[]>;

/**
 * CAMeL Tools through the Python helper. Needs `data/python/setup.sh` (or CAMEL_PYTHON pointing
 * at a Python with camel-tools, and CAMELTOOLS_DATA at the calima-msa-r13 data).
 */
export function camelAnalyser(env: NodeJS.ProcessEnv = process.env): Analyser {
  const python = env.CAMEL_PYTHON ?? join(DATA_ROOT, '.venv/bin/python');
  const data =
    env.CAMELTOOLS_DATA ??
    [join(RAW_DIR, 'camel'), join(DATA_ROOT, 'raw/camel')].find((d) => existsSync(d)) ??
    join(RAW_DIR, 'camel');
  if (!existsSync(python) || !existsSync(join(data, 'data/disambig_mle/calima-msa-r13')))
    throw new Error(
      'CAMeL Tools is not set up: run `bash data/python/setup.sh` (or set CAMEL_PYTHON and CAMELTOOLS_DATA).',
    );
  return (forms) =>
    new Promise((resolveP, reject) => {
      const child = spawn(python, [join(DATA_ROOT, 'python/camel_analyse.py')], {
        env: { ...env, CAMELTOOLS_DATA: data, PYTHONWARNINGS: 'ignore', PYTHONIOENCODING: 'utf-8' },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      const out: Analysis[] = [];
      let err = '';
      child.stderr.on('data', (d: Buffer) => (err += d.toString()));
      createInterface({ input: child.stdout }).on('line', (l) => out.push(JSON.parse(l)));
      child.on('error', reject);
      child.on('close', (code) => {
        if (code !== 0)
          return reject(new Error(`camel_analyse.py exited ${code}: ${err.slice(-500)}`));
        if (out.length !== forms.length)
          return reject(new Error(`camel_analyse.py returned ${out.length} of ${forms.length}`));
        resolveP(out);
      });
      // Write in pieces so a large batch does not sit in memory twice.
      let i = 0;
      const write = () => {
        let ok = true;
        while (i < forms.length && ok) ok = child.stdin.write(JSON.stringify(forms[i++]) + '\n');
        if (i < forms.length) child.stdin.once('drain', write);
        else child.stdin.end();
      };
      write();
    });
}

const NOT_ROOTS = new Set(['NTWS', 'FOREIGN', 'PUNC', 'DIGIT', 'NOAN', 'na', '']);

/** CAMeL root ("ق.#.ل") → letters with "#" kept for weak letters/hamza, or null. */
export function camelRoot(root: string | null | undefined): string | null {
  if (!root || NOT_ROOTS.has(root)) return null;
  const letters = root.replace(/\./g, '');
  return /^[\u0621-\u064A#]{2,5}$/.test(letters) ? letters : null;
}

/** CAMeL's "the+science;study_of+[def.gen.]" style glosses → "science; study of". */
export function cleanGloss(g: string | null | undefined): string | null {
  if (!g) return null;
  const s = g
    .split(';')
    .map((x) =>
      x
        .replace(/_/g, ' ')
        .replace(/<[^>]*>/g, '')
        .trim(),
    )
    .filter(Boolean)
    .join('; ');
  return s || null;
}

export interface WordIndexOptions {
  /** Only rebuild the word index of this book (slug). New forms are still analysed. */
  book?: string;
  analyser?: Analyser;
  quiet?: boolean;
  /** Forms per call to the analyser. */
  batch?: number;
}

/**
 * Lemmatises the library: every distinct Arabic word form in hadith (and Quran ayahs, so taps
 * there resolve) is analysed once, stored in word_forms with its CAMeL lemma, and word_index is
 * rebuilt so each hadith token points at its lemma. Idempotent and incremental: forms already
 * analysed are not sent again.
 */
export async function buildWordIndex(db: Db, opts: WordIndexOptions = {}) {
  return runJob(
    db,
    { sourceKey: SOURCE, kind: 'word-index', params: { book: opts.book }, quiet: opts.quiet },
    async (ctx) => {
      const source = await sourceByKey(db, SOURCE);
      const analyse = opts.analyser ?? camelAnalyser();
      const bookFilter = opts.book
        ? sql`and h.book_id = (select id from books where slug = ${opts.book})`
        : sql``;

      // Pass 1: count forms.
      const freq = new Map<string, number>();
      const count = (text: string | null) => {
        if (!text) return;
        for (const t of arabicWords(text)) {
          const f = t.word.replace(/\u0640/g, '');
          freq.set(f, (freq.get(f) ?? 0) + 1);
        }
      };
      let last = 0;
      for (;;) {
        const batch = await rows<{ id: number; text: string }>(
          db,
          sql`select h.id, h.text_ar_full as text from hadith h where h.id > ${last} ${bookFilter} order by h.id limit 2000`,
        );
        if (!batch.length) break;
        for (const h of batch) count(h.text);
        last = Number(batch.at(-1)!.id);
      }
      if (!opts.book)
        for (const a of await rows<{ text: string }>(
          db,
          sql`select text_uthmani as text from ayahs`,
        ))
          count(a.text);
      ctx.log(`${freq.size} distinct forms`);

      // Analyse forms not seen before.
      const known = new Set(
        (await rows<{ form: string }>(db, sql`select form from word_forms`)).map((r) => r.form),
      );
      const fresh = [...freq.keys()].filter((f) => !known.has(f));
      ctx.log(`${fresh.length} new forms to analyse`);
      const glossUr = new Map(
        (
          await rows<{ norm: string; ur: string }>(
            db,
            sql`select term_ar as norm, preferred_ur as ur from glossary_terms where preferred_ur is not null`,
          )
        ).map((r) => [normalizeArabic(r.norm), r.ur]),
      );
      const size = opts.batch ?? 20000;
      for (let i = 0; i < fresh.length; i += size) {
        const forms = fresh.slice(i, i + size);
        const res = await analyse(forms);
        // Lemmas first (one row per lemma + part of speech), then the forms that point at them.
        const lemmas = new Map<string, Record<string, unknown>>();
        for (const a of res) {
          if (!a.lex || a.pos === 'punc' || a.pos === 'digit' || a.pos === 'foreign') continue;
          const key = `${a.lex}|${a.pos ?? ''}`;
          if (lemmas.has(key)) continue;
          const root = camelRoot(a.root);
          const lemmaNorm = normalizeArabic(a.lex);
          lemmas.set(key, {
            entryKey: key,
            lemma: a.lex,
            lemmaNorm,
            root,
            rootKey: root ? rootKey(root) : null,
            pos: a.pos ?? null,
            pattern: a.pattern && !NOT_ROOTS.has(a.pattern) ? a.pattern : null,
            glossEn: cleanGloss(a.gloss),
            glossUr: glossUr.get(lemmaNorm) ?? null,
          });
        }
        const payload = JSON.stringify([...lemmas.values()]);
        await db.execute(sql`
          insert into dictionary_entries (lexicon, entry_key, lemma, lemma_norm, root, root_key, pos, pattern, gloss_en, gloss_ur, source_id)
          select 'camel', v."entryKey", v.lemma, v."lemmaNorm", v.root, v."rootKey", v.pos, v.pattern, v."glossEn", v."glossUr", ${source.id}
          from jsonb_to_recordset(${payload}::jsonb) as v("entryKey" text, lemma text, "lemmaNorm" text, root text, "rootKey" text, pos text, pattern text, "glossEn" text, "glossUr" text)
          on conflict (lexicon, entry_key) do update set gloss_en = excluded.gloss_en,
            gloss_ur = coalesce(dictionary_entries.gloss_ur, excluded.gloss_ur), updated_at = now()`);
        bump(ctx.stats, 'lemmasSeen', lemmas.size);
        const formRows = res.map((a, j) => ({
          form: forms[j]!,
          norm: normalizeArabic(forms[j]!),
          key: a.lex ? `${a.lex}|${a.pos ?? ''}` : null,
          analysis: a.lex
            ? {
                root: a.root,
                pos: a.pos,
                pattern: a.pattern,
                gloss: a.gloss,
                num: a.num,
                gen: a.gen,
                score: a.score,
                alts: a.alts ?? [],
              }
            : null,
        }));
        await db.execute(sql`
          insert into word_forms (form, norm, lemma_id, analysis)
          select v.form, v.norm, d.id, v.analysis
          from jsonb_to_recordset(${JSON.stringify(formRows)}::jsonb) as v(form text, norm text, key text, analysis jsonb)
          left join dictionary_entries d on d.lexicon = 'camel' and d.entry_key = v.key
          on conflict (form) do update set lemma_id = excluded.lemma_id, analysis = excluded.analysis`);
        bump(ctx.stats, 'formsAnalysed', forms.length);
        ctx.log(`analysed ${Math.min(i + size, fresh.length)}/${fresh.length}`);
      }

      // Pass 2: rebuild word_index, a batch of hadith at a time.
      const lemmaOf = new Map(
        (
          await rows<{ form: string; lemma_id: number }>(
            db,
            sql`select form, lemma_id from word_forms where lemma_id is not null`,
          )
        ).map((r) => [r.form, Number(r.lemma_id)]),
      );
      last = 0;
      for (;;) {
        const batch = await rows<{ id: number; text: string }>(
          db,
          sql`select h.id, h.text_ar_full as text from hadith h where h.id > ${last} ${bookFilter} order by h.id limit 1000`,
        );
        if (!batch.length) break;
        const out: [number, number, number][] = [];
        for (const h of batch)
          arabicWords(h.text).forEach((t, pos) => {
            const id = lemmaOf.get(t.word.replace(/\u0640/g, ''));
            if (id) out.push([id, Number(h.id), pos]);
          });
        const ids = batch.map((h) => Number(h.id));
        await db.transaction(async (tx) => {
          await tx.execute(
            sql`delete from word_index where hadith_id in (select jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb)::bigint)`,
          );
          if (out.length)
            await tx.execute(sql`
              insert into word_index (lemma_id, hadith_id, token_pos)
              select (v->>0)::bigint, (v->>1)::bigint, (v->>2)::int from jsonb_array_elements(${JSON.stringify(out)}::jsonb) v`);
        });
        bump(ctx.stats, 'hadith', batch.length);
        bump(ctx.stats, 'tokensIndexed', out.length);
        last = Number(batch.at(-1)!.id);
      }

      // Frequencies, for ordering related words and search results.
      const formFreq = JSON.stringify([...freq].map(([form, n]) => [form, n]));
      await db.execute(sql`
        update word_forms w set freq = (v->>1)::int
        from jsonb_array_elements(${formFreq}::jsonb) v where w.form = v->>0`);
      await db.execute(sql`
        update dictionary_entries d set freq = coalesce(s.n, 0)
        from (select d2.id, (select sum(w.freq) from word_forms w where w.lemma_id = d2.id) as n
              from dictionary_entries d2 where d2.lexicon = 'camel') s
        where d.id = s.id`);
      ctx.log(`done: ${JSON.stringify(ctx.stats)}`);
      return {};
    },
  );
}
