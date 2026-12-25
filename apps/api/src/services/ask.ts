import { createHash } from 'node:crypto';
import type { Meilisearch } from 'meilisearch';
import { sql, visibleBook, type Db } from '@hl/db';
import { costUsd, type AiProvider, type Usage } from '@hl/ai';
import { search } from '@hl/search';
import {
  askCacheKey,
  contentTerms,
  expandedQueries,
  extractiveAnswer,
  termVariants,
  normalizeQuery,
  validateCitations,
  type AskLang,
} from '@hl/shared';
import { rows } from '../lib/db.js';

/*
 * Citation-locked Ask (spec §8.8): hybrid retrieval over `chunks` (keyword search through the
 * search engine, which applies the library's Arabic/Urdu normalisation, plus pgvector similarity),
 * fused and reranked; an answer written only from those passages; every citation checked against
 * what was retrieved. No relevant passage, or no valid citation, means no answer.
 */

export type AskScope = 'all' | 'hadith' | 'pdf';
type EntityType = 'hadith' | 'pdf_page';

export interface Passage {
  ref: number;
  key: string;
  entityType: EntityType;
  entityId: number;
  chunkId: number;
  citation: {
    book: string;
    bookSlug?: string;
    volume?: number;
    chapter?: string;
    page?: number;
    hadithNo?: number;
    url?: string;
    translation?: string;
    translator?: string;
  };
  arabic: string | null;
  translation: { lang: string; text: string } | null;
  similarity: number;
  coverage: number;
  score: number;
}

export interface AskSettings {
  /** Semantic similarity that counts as relevant on its own (real embeddings). */
  minSimilarity: number;
  /** Share of the question's content words a passage must contain to count on words alone. */
  minCoverage: number;
  maxPassages: number;
}

/** Citation of a hadith, as the chunks builder writes it (data/importers/ai/chunks.ts). */
const CITATION = sql`jsonb_strip_nulls(jsonb_build_object(
  'book', coalesce(b.title_en, b.title_ar), 'bookSlug', b.slug, 'volume', v.number,
  'chapter', coalesce(c.title_en, c.title_ar), 'hadithNo', h.number, 'url', '/hadith/' || h.id))`;
const HADITH_JOINS = sql`hadith h join chapters c on c.id = h.chapter_id
  join sections se on se.id = c.section_id join volumes v on v.id = se.volume_id
  join books b on b.id = v.book_id`;

const ENTITY = (k: string) => k.split(':') as [EntityType, string];

/** The chunk is in a published book from a cleared source (and a PDF that finished ingesting). */
function visibleChunk(env: Record<string, string | undefined>) {
  return sql`(
    (k.entity_type = 'hadith' and exists (select 1 from hadith h join chapters c on c.id = h.chapter_id
      join sections se on se.id = c.section_id join volumes v on v.id = se.volume_id
      join books b on b.id = v.book_id join sources s on s.id = b.source_id
      where h.id = k.entity_id and ${visibleBook(env)}))
    or (k.entity_type = 'pdf_page' and exists (select 1 from pdf_pages p join pdf_files f on f.id = p.pdf_id
      join books b on b.id = f.book_id join sources s on s.id = b.source_id
      where p.id = k.entity_id and f.ingest_status in ('indexed', 'review') and ${visibleBook(env)})))`;
}

const scopeFilter = (scope: AskScope) =>
  scope === 'hadith'
    ? sql`and k.entity_type = 'hadith'`
    : scope === 'pdf'
      ? sql`and k.entity_type = 'pdf_page'`
      : sql`and k.entity_type in ('hadith', 'pdf_page')`;

export interface RetrieveInput {
  question: string;
  lang: AskLang;
  scope: AskScope;
  /** A passage the reader asked about ("Ask about this"): always first when visible. */
  about?: { type: 'hadith'; id: number } | null;
}

export async function retrieve(
  deps: {
    db: Db;
    meili: Meilisearch | null;
    ai: AiProvider;
    env: Record<string, string | undefined>;
    prefix?: string;
    log?: (err: unknown) => void;
  },
  input: RetrieveInput,
  settings: AskSettings,
): Promise<Passage[]> {
  const { db, ai, env } = deps;
  const rank = new Map<string, { sem?: number; kw?: number; sim: number }>();
  const note = (key: string, kind: 'sem' | 'kw', r: number, sim = 0) => {
    const e = rank.get(key) ?? { sim: 0 };
    if (e[kind] === undefined || r < e[kind]!) e[kind] = r;
    e.sim = Math.max(e.sim, sim);
    rank.set(key, e);
  };

  // Semantic: nearest chunks by cosine distance, then keep the visible ones. Best effort: with no
  // embeddings built, or an AI provider that fails, the keyword half still answers.
  try {
    const [qv] = await ai.embed([input.question], 'query');
    const vec = `[${qv!.join(',')}]`;
    const near = await rows<{ entity_type: EntityType; entity_id: number; sim: number }>(
      db,
      sql`with near as (
            select k.entity_type, k.entity_id, 1 - (k.embedding <=> ${vec}::vector) as sim
            from chunks k where k.embedding is not null and k.embedding_model = ${ai.embeddingModel}
              ${scopeFilter(input.scope)}
            order by k.embedding <=> ${vec}::vector limit 120)
          select * from near k where ${visibleChunk(env)} order by sim desc limit 40`,
    );
    let i = 0;
    for (const n of near) note(`${n.entity_type}:${n.entity_id}`, 'sem', i++, Number(n.sim));
  } catch (err) {
    deps.log?.(err);
  }

  // Keyword: the library's own search (normalised Arabic/Urdu, visibility applied), once for the
  // question's own words and once for the same concepts in English and in Arabic, so an Urdu or
  // transliterated question ("نماز کی اہمیت", "salah") still finds the texts.
  const queries = expandedQueries(input.question);
  if (!queries.length) queries.push(input.question);
  for (const q of queries) await keyword(q.slice(0, 200));
  async function keyword(q: string) {
    try {
      const res = await search(
        { db, meili: deps.meili },
        {
          // Content words only: Meilisearch drops trailing words first, which in a question are the
          // ones that matter ("what did the Imam say about patience").
          q,
          scopes:
            input.scope === 'pdf'
              ? ['pages']
              : input.scope === 'hadith'
                ? ['hadith']
                : ['hadith', 'pages'],
          limit: 20,
          env,
          prefix: deps.prefix,
        },
      );
      const pdfPages: { pdf: number; page: number; r: number }[] = [];
      let r = 0;
      for (const hit of res.groups.flatMap((g) => g.hits)) {
        if (hit.target.hadith) note(`hadith:${hit.target.hadith}`, 'kw', r++);
        else if (hit.target.pdf && hit.target.page)
          pdfPages.push({ ...hit.target, r: r++ } as never);
      }
      for (const p of pdfPages) {
        const [row] = await rows<{ id: number }>(
          db,
          sql`select id from pdf_pages where pdf_id = ${p.pdf} and page_no = ${p.page}`,
        );
        if (row) note(`pdf_page:${row.id}`, 'kw', p.r);
      }
    } catch (err) {
      // Keyword search is best effort; semantic results still stand.
      deps.log?.(err);
    }
  }

  if (input.about) note(`hadith:${input.about.id}`, 'kw', -1, 1);
  if (!rank.size) return [];

  // Reciprocal-rank fusion, then load the passages.
  const fused = [...rank.entries()]
    .map(([key, e]) => ({
      key,
      sim: e.sim,
      rrf:
        (e.sem !== undefined ? 1 / (60 + e.sem) : 0) +
        (e.kw !== undefined ? 1 / (60 + Math.max(0, e.kw)) : 0),
      about: e.kw === -1,
    }))
    .sort((a, b) => b.rrf - a.rrf)
    .slice(0, 30);
  const passages = await loadPassages(
    db,
    env,
    fused.map((f) => f.key),
    input.lang,
  );

  // Rerank by how much of the question each passage contains, rare words counting for more.
  // A term counts as found when any spelling of its concept is (salah, نماز, prayer, الصلاة).
  const terms = contentTerms(input.question).slice(0, 12);
  const variants = new Map(terms.map((t) => [t, termVariants(t)]));
  const weight = await termWeights(db, terms, variants);
  const total = terms.reduce((n, t) => n + weight.get(t)!, 0);
  const devEmbeddings = ai.kind === 'dev';
  const out: Passage[] = [];
  for (const f of fused) {
    const p = passages.get(f.key);
    if (!p) continue;
    const hay = ` ${normalizeQuery(`${p.citation.chapter ?? ''} ${p.arabic ?? ''} ${p.translation?.text ?? ''}`)} `;
    // Whole words, or a word that starts with the term (plurals, suffixes); never inside a word.
    const words = new Set(hay.split(/[^\p{L}\p{N}]+/u));
    const has = (t: string) =>
      words.has(t) ||
      words.has(`ال${t}`) ||
      [...words].some((w) => w.length > t.length && w.startsWith(t) && w.length - t.length <= 3);
    const found = terms
      .filter((t) => variants.get(t)!.some(has))
      .reduce((n, t) => n + weight.get(t)!, 0);
    const coverage = total ? found / total : 0;
    const relevant =
      f.about ||
      (terms.length > 0 && coverage >= settings.minCoverage) ||
      // Hashed dev embeddings only measure shared words, so they never count on their own.
      (!devEmbeddings && f.sim >= settings.minSimilarity);
    if (!relevant) continue;
    out.push({
      ref: 0,
      ...p,
      similarity: f.sim,
      coverage,
      score: f.rrf * (0.5 + coverage) + (f.about ? 1 : 0),
    });
  }
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, settings.maxPassages).map((p, n) => ({ ...p, ref: n + 1 }));
}

let corpusSize: { n: number; at: number } | null = null;

/**
 * Inverse document frequency of each term over the chunks (exact word, via the text index). A word
 * the library never uses weighs most, so an off-topic question cannot match on common words. A
 * concept weighs as its most common spelling. With no chunks built yet, every term weighs the same.
 */
async function termWeights(db: Db, terms: string[], variants: Map<string, string[]>) {
  if (!corpusSize || Date.now() - corpusSize.at > 3600_000 || corpusSize.n === 0) {
    const [r] = await rows<{ n: number }>(db, sql`select count(*)::int as n from chunks`);
    corpusSize = { n: r?.n ?? 0, at: Date.now() };
  }
  const n = corpusSize.n;
  const out = new Map<string, number>();
  if (!n) {
    for (const t of terms) out.set(t, 1);
    return out;
  }
  await Promise.all(
    terms.map(async (t) => {
      const spellings = variants.get(t)!.slice(0, 8);
      const dfs = await Promise.all(
        spellings.map(async (w) => {
          const [r] = await rows<{ df: number }>(
            db,
            sql`select count(*)::int as df from chunks where tsv @@ plainto_tsquery('simple', ${w})`,
          );
          return r?.df ?? 0;
        }),
      );
      out.set(t, Math.log(1 + n / (1 + Math.max(...dfs))));
    }),
  );
  return out;
}

async function loadPassages(
  db: Db,
  env: Record<string, string | undefined>,
  keys: string[],
  lang: AskLang,
): Promise<Map<string, Omit<Passage, 'ref' | 'similarity' | 'coverage' | 'score'>>> {
  const ids = (type: EntityType) =>
    keys.filter((k) => k.startsWith(`${type}:`)).map((k) => Number(ENTITY(k)[1]));
  const want = [...new Set([lang, 'en', 'ur'])];
  const list = await rows<{
    id: number;
    entity_type: EntityType;
    entity_id: number;
    lang: string;
    content: string;
    citation: Passage['citation'];
  }>(
    db,
    sql`select k.id, k.entity_type, k.entity_id, k.lang, k.content, k.citation from chunks k
        where ((k.entity_type = 'hadith' and k.entity_id = any(${`{${ids('hadith').join(',')}}`}::bigint[]))
            or (k.entity_type = 'pdf_page' and k.entity_id = any(${`{${ids('pdf_page').join(',')}}`}::bigint[])))
          and ${visibleChunk(env)}`,
  );
  // Hits that have no chunk yet (chunks not built on this server, or built before the text was
  // imported): the same rows, read straight from the hadith and its approved translations.
  const chunked = new Set(list.map((c) => `${c.entity_type}:${c.entity_id}`));
  const missing = ids('hadith').filter((id) => !chunked.has(`hadith:${id}`));
  if (missing.length)
    list.push(
      ...(await rows<(typeof list)[number]>(
        db,
        sql`with hit as (
              select h.id, h.text_ar_full, ${CITATION} as citation from ${HADITH_JOINS}
              join sources s on s.id = b.source_id
              where h.id = any(${`{${missing.join(',')}}`}::bigint[]) and ${visibleBook(env)})
            select 0 as id, 'hadith'::text as entity_type, hit.id as entity_id, 'ar' as lang,
              hit.text_ar_full as content, hit.citation from hit where coalesce(hit.text_ar_full, '') <> ''
            union all
            select * from (select distinct on (hit.id, t.lang) 0 as id, 'hadith'::text, hit.id, t.lang,
              t.text, hit.citation || jsonb_strip_nulls(jsonb_build_object('translation', t.origin::text,
                'translator', nullif(t.translator, '')))
              from hit join translations t on t.entity_type = 'hadith' and t.entity_id = hit.id
                and t.review_status = 'approved' and t.lang <> 'ar'
              order by hit.id, t.lang, (t.origin = 'published') desc, t.updated_at desc) tr`,
      )),
    );
  const by = new Map<string, typeof list>();
  for (const c of list) {
    const key = `${c.entity_type}:${c.entity_id}`;
    by.set(key, [...(by.get(key) ?? []), c]);
  }
  const out = new Map<string, Omit<Passage, 'ref' | 'similarity' | 'coverage' | 'score'>>();
  for (const [key, cs] of by) {
    const ar = cs.find((c) => c.lang === 'ar');
    const tr = want.map((l) => cs.find((c) => c.lang === l && l !== 'ar')).find(Boolean) ?? null;
    const main = ar ?? cs[0]!;
    const [entityType, id] = ENTITY(key);
    out.set(key, {
      key,
      entityType,
      entityId: Number(id),
      chunkId: Number(main.id),
      citation: {
        ...main.citation,
        ...(tr ? { translation: tr.citation.translation, translator: tr.citation.translator } : {}),
      },
      arabic: ar ? ar.content.slice(0, 1800) : null,
      translation: tr ? { lang: tr.lang, text: tr.content.slice(0, 1800) } : null,
    });
  }
  return out;
}

const LANG_NAME: Record<AskLang, string> = { ar: 'Arabic', ur: 'Urdu', en: 'English' };

export function citationLine(c: Passage['citation']) {
  return [
    c.book,
    c.volume ? `vol. ${c.volume}` : null,
    c.chapter,
    c.hadithNo ? `hadith ${c.hadithNo}` : null,
    c.page ? `page ${c.page}` : null,
  ]
    .filter(Boolean)
    .join(', ');
}

export const SYSTEM = (lang: AskLang) => `You answer questions for readers of a Shia hadith library.
Use ONLY the numbered passages given. Rules:
1. Every sentence must end with the citation of the passage(s) it rests on, written [S1] or [S1][S3].
2. Nothing from outside the passages: no prior knowledge, no other hadith, verses or scholars.
3. If the passages do not answer the question, set "no_source" to true and leave "answer" empty.
4. Never give a legal ruling (fatwa). If asked for one, report only what the passages narrate and
   say that rulings come from a qualified jurist (marja').
5. When passages differ, present each view with its own citations; do not reconcile them yourself.
6. Write in ${LANG_NAME[lang]}. Quote Arabic sparingly. At most 180 words.
Reply as JSON: {"answer": string, "no_source": boolean}`;

export function promptFor(question: string, passages: Passage[], previous?: string | null) {
  const blocks = passages.map((p) => {
    const parts = [`[S${p.ref}] ${citationLine(p.citation)}`];
    if (p.arabic) parts.push(`Arabic: ${p.arabic}`);
    if (p.translation)
      parts.push(
        `${LANG_NAME[p.translation.lang as AskLang] ?? p.translation.lang} translation: ${p.translation.text}`,
      );
    return parts.join('\n');
  });
  return `${previous ? `Earlier question in this conversation: ${previous}\n\n` : ''}Question: ${question}\n\nPassages:\n\n${blocks.join('\n\n')}`;
}

/** Keyless answers: a source-grounded synthesis that quotes the passages, never a model's words. */
const SYNTHESIS_LINE: Record<AskLang, string> = {
  en: 'Source-Grounded Synthesis: the passages that best match your question, quoted exactly as they appear in the sources. No AI model wrote this.',
  ur: 'ماخذ پر مبنی خلاصہ: آپ کے سوال سے سب سے زیادہ ملتے متون، جیسے ماخذ میں ہیں ویسے ہی نقل کیے گئے۔ یہ کسی AI ماڈل کا لکھا ہوا نہیں۔',
  ar: 'خلاصة مستندة إلى المصادر: أقرب النصوص إلى سؤالك، منقولة كما هي في مصادرها. لم يكتب هذا أي نموذج ذكاء اصطناعي.',
};

export interface Answer {
  text: string;
  cited: number[];
  dropped: number[];
  noSource: boolean;
  model: string;
  usage: Usage;
  cost: number;
}

/** Writes the answer from the passages and keeps only valid citations. */
export async function answer(
  ai: AiProvider,
  question: string,
  lang: AskLang,
  passages: Passage[],
  previous?: string | null,
): Promise<Answer> {
  const zero = { inputTokens: 0, outputTokens: 0 };
  if (!passages.length)
    return {
      text: '',
      cited: [],
      dropped: [],
      noSource: true,
      model: ai.model,
      usage: zero,
      cost: 0,
    };
  if (ai.kind === 'dev') {
    // Extractive: the best-matching sentence of each top passage, in the reader's language when
    // the passage has it, else the translation, else the Arabic.
    const { quotes, cited } = extractiveAnswer(
      question,
      passages.map((p) => ({
        ref: p.ref,
        text:
          lang === 'ar'
            ? (p.arabic ?? p.translation?.text ?? null)
            : (p.translation?.text ?? p.arabic ?? null),
      })),
    );
    return {
      text: `${SYNTHESIS_LINE[lang]}\n\n${quotes.join('\n\n')}`,
      cited,
      dropped: [],
      noSource: false,
      model: ai.model,
      usage: zero,
      cost: 0,
    };
  }
  const res = await ai.generate({
    system: SYSTEM(lang),
    prompt: promptFor(question, passages, previous),
    json: true,
    temperature: 0.1,
    maxOutputTokens: 800,
  });
  let parsed: { answer?: unknown; no_source?: unknown } = {};
  try {
    parsed = JSON.parse(res.text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch {
    parsed = { answer: res.text, no_source: false };
  }
  const cost = costUsd(res.model, res.usage);
  const raw = typeof parsed.answer === 'string' ? parsed.answer : '';
  const check = validateCitations(
    raw,
    passages.map((p) => p.ref),
  );
  const noSource = parsed.no_source === true || !check.cited.length || !check.text;
  return {
    text: noSource ? '' : check.text,
    cited: noSource ? [] : check.cited,
    dropped: check.dropped,
    noSource,
    model: res.model,
    usage: res.usage,
    cost,
  };
}

export function cacheHash(
  question: string,
  lang: AskLang,
  passages: Passage[],
  model: string,
  extra = '',
) {
  return createHash('sha256')
    .update(
      `${model}|${extra}|${askCacheKey(
        question,
        lang,
        passages.map((p) => p.key),
      )}`,
    )
    .digest('hex');
}
