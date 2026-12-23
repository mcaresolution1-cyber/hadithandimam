import { sql, visibleBook, visibleSource, type Db } from '@hl/db';
import { MARK_END, MARK_START } from '@hl/search';
import {
  arabicWords,
  cleanArabicWord,
  isLatinQuery,
  normalizeArabic,
  normalizeQuery,
  termVariants,
  translitQueryForms,
} from '@hl/shared';
import { rows } from '../lib/db.js';

type Env = Record<string, string | undefined>;

export interface WordAnalysis {
  lemmaId: number;
  lemma: string;
  /** Root letters as CAMeL gives them; "#" stands for a weak letter or hamza. */
  root: string | null;
  pos: string | null;
  pattern: string | null;
  glossEn: string | null;
  glossUr: string | null;
  /** Model that machine-translated glossUr, or null. */
  glossUrModel: string | null;
  number: string | null;
  gender: string | null;
  freq: number;
}

const POS_SKIP = new Set(['punc', 'digit', 'foreign']);
// Conjunction, then preposition or future marker, then the article: و + ب + ال + كتاب.
const CONJ = ['و', 'ف'];
const PREP = ['ب', 'ك', 'ل', 'س'];
const ARTICLE = ['ال', 'ل'];
const ENCLITICS = ['هما', 'كما', 'هم', 'هن', 'كم', 'كن', 'نا', 'ني', 'ها', 'ه', 'ك', 'ي'];

/** Unvowelled forms to try when a word was never seen: clitics stripped, the plain word first. */
export function cliticVariants(norm: string): string[] {
  const strip = (words: string[], set: string[]) => {
    const out = [...words];
    for (const w of words)
      for (const p of set)
        if (w.startsWith(p) && w.length - p.length >= 2) out.push(w.slice(p.length));
    return out;
  };
  const stems = strip(strip(strip([norm], CONJ), PREP), ARTICLE);
  const out = new Set<string>(stems);
  for (const w of stems)
    for (const e of ENCLITICS)
      if (w.endsWith(e) && w.length - e.length >= 2) {
        const stem = w.slice(0, -e.length);
        out.add(stem);
        // A suffix after teh marbuta turns it into teh: رحمتها → رحمه
        if (stem.endsWith('ت')) out.add(`${stem.slice(0, -1)}ه`);
      }
  out.delete(norm);
  return [norm, ...out];
}

const CAMEL_FIELDS = sql`d.id, d.lemma, d.lemma_norm, d.root, d.root_key, d.pos, d.pattern, d.gloss_en, d.gloss_ur, d.gloss_ur_model, d.freq`;

/**
 * A lemma row as an analysis. Pattern, number and gender describe one written form, so they are
 * given only with `a`, the analysis of the exact form that was looked up.
 */
function toAnalysis(r: Record<string, unknown>, a?: Record<string, unknown> | null): WordAnalysis {
  const pattern = a?.pattern && /[1-4]/.test(String(a.pattern)) ? String(a.pattern) : null;
  return {
    lemmaId: Number(r.id),
    lemma: r.lemma as string,
    root: (r.root as string) ?? null,
    pos: (r.pos as string) ?? null,
    pattern,
    glossEn: (r.gloss_en as string) ?? null,
    glossUr: (r.gloss_ur as string) ?? null,
    glossUrModel: (r.gloss_ur_model as string) ?? null,
    number: a?.num && a.num !== 'na' ? String(a.num) : null,
    gender: a?.gen && a.gen !== 'na' ? String(a.gen) : null,
    freq: Number(r.freq ?? 0),
  };
}

/**
 * Lemmas a Latin query names exactly: by transliteration ("ilm", "kitaab", "tawheed", "ilmun")
 * or, through the cross-language glossary, by an Arabic word ("namaz" → صلاة). Common words first.
 */
export async function byTransliteration(
  db: Db,
  env: Env,
  q: string,
  limit = 10,
): Promise<WordAnalysis[]> {
  if (!isLatinQuery(q)) return [];
  const forms = translitQueryForms(q).filter((f) => /^[a-z ]+$/.test(f));
  if (!forms.length) return [];
  const pattern = `(^| )(${forms.join('|')})( |$)`;
  // Arabic spellings of the same concept from the glossary, unvowelled like lemma_norm.
  const arabic = [
    ...new Set(
      termVariants(normalizeQuery(q))
        .filter((w) => /[\u0600-\u06FF]/.test(w))
        .flatMap((w) => [normalizeArabic(w), normalizeArabic(w.replace(/^ال/, ''))]),
    ),
  ];
  const r = await rows<Record<string, unknown>>(
    db,
    sql`select ${CAMEL_FIELDS} from dictionary_entries d join sources s on s.id = d.source_id
        where d.lexicon = 'camel' and ${visibleSource(env)} and d.pos not in ('noun_prop', 'punc', 'digit')
          and (d.translit ~ ${pattern}
               ${arabic.length ? sql`or d.lemma_norm in ${arabic}` : sql``})
        order by (d.translit ~ ${`(^| )${forms[0]}( |$)`}) desc,
          (lower(coalesce(d.gloss_en, '')) ~ ${`(^|[^a-z])${forms[0]}`}) desc, d.freq desc limit ${limit}`,
  );
  return r.map((x) => toAnalysis(x)).filter((a) => !POS_SKIP.has(a.pos ?? ''));
}

/** Possible analyses of a word, most likely first (at most four). */
export async function analyse(
  db: Db,
  env: Env,
  word: string,
): Promise<{
  form: string;
  analyses: WordAnalysis[];
  via: 'form' | 'norm' | 'clitics' | 'translit' | 'none';
}> {
  // A Latin word (a transliteration) is looked up by its transliteration.
  if (isLatinQuery(word)) {
    const t = await byTransliteration(db, env, word, 4);
    return { form: word.trim(), analyses: t, via: t.length ? 'translit' : 'none' };
  }
  const form = cleanArabicWord(word);
  const vis = visibleSource(env);
  if (!form) return { form, analyses: [], via: 'none' };
  const norm = normalizeArabic(form);
  const out: WordAnalysis[] = [];
  const seen = new Set<number>();
  const push = (a: WordAnalysis) => {
    if (seen.has(a.lemmaId) || POS_SKIP.has(a.pos ?? '')) return;
    seen.add(a.lemmaId);
    out.push(a);
  };
  const byForms = async (where: ReturnType<typeof sql>) =>
    rows<Record<string, unknown>>(
      db,
      sql`select ${CAMEL_FIELDS}, w.analysis, w.freq as form_freq from word_forms w
          join dictionary_entries d on d.id = w.lemma_id join sources s on s.id = d.source_id
          where ${where} and ${vis} order by (w.form = ${form}) desc, w.freq desc limit 12`,
    );
  // Alternatives CAMeL listed for the exact form, resolved to our lemma rows.
  const alts = async (a: Record<string, unknown> | null) => {
    const list = ((a?.alts as { lex: string; pos: string }[]) ?? []).map(
      (x) => `${x.lex}|${x.pos ?? ''}`,
    );
    if (!list.length) return;
    for (const r of await rows<Record<string, unknown>>(
      db,
      sql`select ${CAMEL_FIELDS} from dictionary_entries d join sources s on s.id = d.source_id
          where d.lexicon = 'camel' and ${vis} and d.entry_key in (select jsonb_array_elements_text(${JSON.stringify(list)}::jsonb))`,
    ))
      push(toAnalysis(r));
  };

  // A dictionary form (the links between entries use them) names its lemma exactly.
  const asLemma = await rows<Record<string, unknown>>(
    db,
    sql`select ${CAMEL_FIELDS} from dictionary_entries d join sources s on s.id = d.source_id
        where d.lexicon = 'camel' and d.lemma = ${form} and ${vis} order by d.freq desc limit 2`,
  );
  for (const r of asLemma) push(toAnalysis(r));
  const exact = await byForms(sql`w.form = ${form}`);
  if (exact.length) {
    push(toAnalysis(exact[0]!, exact[0]!.analysis as Record<string, unknown>));
    // Keep the form's number and gender on a lemma matched above.
    const a = exact[0]!.analysis as Record<string, unknown>;
    if (out[0] && out[0].lemmaId === Number(exact[0]!.id))
      Object.assign(out[0], toAnalysis(exact[0]!, a));
    await alts(exact[0]!.analysis as Record<string, unknown>);
  }
  const plain = await byForms(sql`w.norm = ${norm}`);
  for (const r of plain) push(toAnalysis(r));
  if (out.length)
    return {
      form,
      analyses: out.slice(0, 4),
      via: exact.length || asLemma.length ? 'form' : 'norm',
    };

  // Never seen: strip clitics and try forms, then lemmas, with each variant.
  const variants = cliticVariants(norm).slice(1);
  if (variants.length) {
    const json = JSON.stringify(variants);
    for (const r of await byForms(
      sql`w.norm in (select jsonb_array_elements_text(${json}::jsonb))`,
    ))
      push(toAnalysis(r));
    for (const r of await rows<Record<string, unknown>>(
      db,
      sql`select ${CAMEL_FIELDS} from dictionary_entries d join sources s on s.id = d.source_id
          where d.lexicon = 'camel' and ${vis} and d.lemma_norm in (select jsonb_array_elements_text(${json}::jsonb))
          order by d.freq desc limit 4`,
    ))
      push(toAnalysis(r));
  }
  return { form, analyses: out.slice(0, 4), via: out.length ? 'clitics' : 'none' };
}

export interface LexiconEntry {
  id: number;
  lexicon: string;
  headword: string;
  root: string | null;
  /** Full text, or an excerpt when `truncated`. Arabic runs sit between U+E002 and U+E003. */
  text: string;
  truncated: boolean;
  /** This entry's headword is the analysed lemma. */
  match: boolean;
}

/** Lexicon articles for a root key, in article order. The matching entry comes back in full. */
export async function lexiconEntries(
  db: Db,
  env: Env,
  rootKey: string,
  lemmaNorm: string | null,
  lemmaVowelled: string | null = null,
  excerpt = 280,
): Promise<{ roots: { root: string; entries: LexiconEntry[] }[] }> {
  const list = await rows<Record<string, unknown>>(
    db,
    sql`select d.id, d.lexicon, d.lemma, d.lemma_norm, d.root, d.definition_en, d.definition_ar
        from dictionary_entries d join sources s on s.id = d.source_id
        where d.root_key = ${rootKey} and d.lexicon <> 'camel' and ${visibleSource(env)}
        order by d.root, d.lexicon, d.position limit 400`,
  );
  // Several headwords can share an unvowelled form (عَلَم, عِلْم, عَلِمَ): prefer the one whose
  // vowels match the lemma (ignoring case endings), then the longest article.
  const target = lemmaVowelled ? vowelKey(lemmaVowelled) : null;
  const candidates = list.filter((r) => lemmaNorm && r.lemma_norm === lemmaNorm);
  // Lane often treats a noun inside its verb's article (عِلْمٌ under عَلِمَ): look for it there.
  const mentions = (r: Record<string, unknown>) =>
    !!target &&
    [...String(r.definition_en ?? '').matchAll(/\uE002([^\uE003]*)\uE003/g)].some((m) =>
      m[1]!.split(/\s+/).some((w) => vowelKey(w) === target),
    );
  const best =
    candidates.find((r) => target && vowelKey(String(r.lemma)) === target) ??
    list.find(mentions) ??
    [...candidates].sort(
      (a, b) => String(b.definition_en ?? '').length - String(a.definition_en ?? '').length,
    )[0];
  const roots = new Map<string, LexiconEntry[]>();
  for (const r of list) {
    const full = String(r.definition_en ?? r.definition_ar ?? '');
    const match = r === best;
    const cut = !match && full.length > excerpt;
    const e: LexiconEntry = {
      id: Number(r.id),
      lexicon: r.lexicon as string,
      headword: r.lemma as string,
      root: (r.root as string) ?? null,
      text: cut ? `${full.slice(0, excerpt).replace(/\s+\S*$/, '')}…` : full,
      truncated: cut,
      match,
    };
    const key = String(r.root ?? '');
    roots.set(key, [...(roots.get(key) ?? []), e]);
  }
  return { roots: [...roots].map(([root, entries]) => ({ root, entries })) };
}

/** A vowelled word without its case ending, tanween, alef wasla or tatweel, for comparing headwords. */
export function vowelKey(w: string): string {
  return w
    .normalize('NFC')
    .replace(/\u0640/g, '')
    .replace(/\u0671/g, '\u0627')
    .replace(/[\u064B-\u0650\u0652]+$/u, '')
    .replace(/[\u064B-\u064D]/g, '')
    .trim();
}

/** Other lemmas from the same root, most frequent first. */
export async function relatedWords(
  db: Db,
  env: Env,
  rootKey: string,
  exceptId: number,
  limit = 12,
) {
  const found = await rows<Record<string, unknown>>(
    db,
    sql`select ${CAMEL_FIELDS} from dictionary_entries d join sources s on s.id = d.source_id
        where d.lexicon = 'camel' and d.root_key = ${rootKey} and d.id <> ${exceptId} and d.pos <> 'noun_prop' and ${visibleSource(env)}
        order by d.freq desc, d.id limit ${limit * 3}`,
  );
  // One row per lemma (a lemma can be both noun and adjective).
  const seen = new Set<string>();
  return found
    .filter((r) => !seen.has(r.lemma as string) && seen.add(r.lemma as string))
    .slice(0, limit)
    .map((r) => toAnalysis(r));
}

/** Words around a token, with the token marked. */
export function tokenWindow(text: string, pos: number, span = 7): string {
  const toks = arabicWords(text);
  const t = toks[pos];
  if (!t) return '';
  const a = toks[Math.max(0, pos - span)]!;
  const b = toks[Math.min(toks.length - 1, pos + span)]!;
  return `${a.start > 0 ? '…' : ''}${text.slice(a.start, t.start)}${MARK_START}${t.word}${MARK_END}${text.slice(t.end, b.end)}${b.end < text.length ? '…' : ''}`;
}

/** Hadith that use a lemma (each hadith once, at its first use), in library order. */
export async function occurrences(db: Db, env: Env, lemmaId: number, offset = 0, limit = 10) {
  const vis = visibleBook(env);
  const found = await rows<Record<string, unknown>>(
    db,
    sql`with o as (select hadith_id, min(token_pos) as pos from word_index where lemma_id = ${lemmaId} group by hadith_id)
        select h.id, h.number, h.text_ar_full, o.pos, b.slug, b.title_ar, b.title_en, v.number as v_no, count(*) over() as total
        from o join hadith h on h.id = o.hadith_id join chapters c on c.id = h.chapter_id join sections se on se.id = c.section_id
        join volumes v on v.id = se.volume_id join books b on b.id = v.book_id join sources s on s.id = b.source_id
        where ${vis} order by h.id limit ${limit} offset ${offset}`,
  );
  return {
    total: Number(found[0]?.total ?? (offset ? await countOccurrences(db, env, lemmaId) : 0)),
    items: found.map((r) => ({
      hadith: Number(r.id),
      number: (r.number as number) ?? null,
      book: {
        slug: r.slug as string,
        title: { ar: (r.title_ar as string) ?? null, en: (r.title_en as string) ?? null },
      },
      volume: (r.v_no as number) ?? null,
      snippet: tokenWindow(String(r.text_ar_full), Number(r.pos)),
    })),
  };
}

async function countOccurrences(db: Db, env: Env, lemmaId: number) {
  const [r] = await rows<{ n: number }>(
    db,
    sql`select count(distinct w.hadith_id)::int as n from word_index w join hadith h on h.id = w.hadith_id
        join chapters c on c.id = h.chapter_id join sections se on se.id = c.section_id join volumes v on v.id = se.volume_id
        join books b on b.id = v.book_id join sources s on s.id = b.source_id where w.lemma_id = ${lemmaId} and ${visibleBook(env)}`,
  );
  return Number(r?.n ?? 0);
}

/** One dictionary entry in full (Lane article or CAMeL lemma), if its source is visible. */
export async function entryById(db: Db, env: Env, id: number) {
  const [r] = await rows<Record<string, unknown>>(
    db,
    sql`select d.*, s.name as source_name, s.attribution_text, s.license as source_license, s.url as source_url
        from dictionary_entries d join sources s on s.id = d.source_id where d.id = ${id} and ${visibleSource(env)}`,
  );
  return r ?? null;
}

/** Attribution for the lexicons behind a lookup. */
export async function dictionarySources(db: Db, keys: string[]) {
  return rows<{
    key: string;
    name: string;
    license: string | null;
    attribution: string | null;
    url: string | null;
  }>(
    db,
    sql`select key, name, license, attribution_text as attribution, url from sources
        where key in (select jsonb_array_elements_text(${JSON.stringify(keys)}::jsonb)) order by key`,
  );
}

/** Root letters of dictionary search hits (ids "d<id>"), for grouping results by root. */
export async function rootsOf(db: Db, hitIds: string[]): Promise<Map<string, string | null>> {
  const ids = hitIds.map((h) => Number(h.slice(1))).filter((n) => Number.isFinite(n) && n > 0);
  if (!ids.length) return new Map();
  // Lane's root letters where Lane has the root (صل# → "صلو / صلي"); otherwise CAMeL's, with
  // "#" (a weak letter or hamza) shown as ء, as on the word page.
  const r = await rows<{ id: number; root: string | null; lane: string[] | null }>(
    db,
    sql`select d.id, d.root,
          (select array_agg(distinct l.root) from dictionary_entries l
            where l.lexicon = 'lane' and l.root_key = d.root_key and l.root is not null) as lane
        from dictionary_entries d where d.id in ${ids}`,
  );
  return new Map(
    r.map((x) => [
      `d${x.id}`,
      x.lane?.length ? x.lane.sort().join(' / ') : x.root ? x.root.replace(/#/g, 'ء') : null,
    ]),
  );
}
