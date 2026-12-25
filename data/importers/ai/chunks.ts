import { sql, type Db } from '@hl/db';
import { costUsd, type AiProvider } from '@hl/ai';
import { rows } from '../lib/db.js';

/*
 * Retrieval units for Ask (spec §7 step 8): one chunk per hadith in Arabic, one per language for
 * its approved translation, and one per PDF page (written by the PDF pipeline). Each carries
 * citation metadata so an answer can point at book › volume › chapter › hadith number. Visibility
 * (published book, cleared source) is checked when a question is asked, so a licence change
 * needs no rebuild.
 */

export interface ChunkStats {
  written: number;
  removed: number;
}

const citation = sql`jsonb_strip_nulls(jsonb_build_object(
  'book', coalesce(b.title_en, b.title_ar), 'bookSlug', b.slug, 'volume', v.number,
  'chapter', coalesce(c.title_en, c.title_ar), 'hadithNo', h.number, 'url', '/hadith/' || h.id))`;

const joins = sql`hadith h join chapters c on c.id = h.chapter_id
  join sections se on se.id = c.section_id join volumes v on v.id = se.volume_id
  join books b on b.id = v.book_id`;

/** Unchanged text keeps its embedding; changed text loses it, so `embed` redoes only that chunk. */
const upsert = sql`on conflict (entity_type, entity_id, lang) do update set
    embedding = case when chunks.content = excluded.content then chunks.embedding end,
    embedding_model = case when chunks.content = excluded.content then chunks.embedding_model end,
    content = excluded.content, citation = excluded.citation, updated_at = now()
  where chunks.content is distinct from excluded.content
     or chunks.citation is distinct from excluded.citation`;

/** Builds or refreshes hadith chunks (all books, or one). Idempotent. */
export async function buildHadithChunks(
  db: Db,
  opts: { book?: string; log?: (m: string) => void } = {},
): Promise<ChunkStats> {
  const log = opts.log ?? (() => {});
  const inBook = opts.book ? sql`and b.slug = ${opts.book}` : sql``;
  const ar = await rows(
    db,
    sql`insert into chunks (entity_type, entity_id, lang, content, citation)
        select 'hadith', h.id, 'ar', h.text_ar_full, ${citation} from ${joins}
        where true ${inBook}
        ${upsert} returning 1`,
  );
  // One translation per language: a published translation first, then the most recent.
  const tr = await rows(
    db,
    sql`insert into chunks (entity_type, entity_id, lang, content, citation)
        select distinct on (h.id, t.lang) 'hadith', h.id, t.lang, t.text,
          ${citation} || jsonb_strip_nulls(jsonb_build_object('translation', t.origin::text,
            'translator', nullif(t.translator, '')))
        from ${joins} join translations t on t.entity_type = 'hadith' and t.entity_id = h.id
          and t.review_status = 'approved' and t.lang <> 'ar'
        where true ${inBook}
        order by h.id, t.lang, (t.origin = 'published') desc, t.updated_at desc
        ${upsert} returning 1`,
  );
  // Translations withdrawn since the last run.
  const gone = await rows(
    db,
    sql`delete from chunks k where k.entity_type = 'hadith' and k.lang <> 'ar'
        and not exists (select 1 from translations t where t.entity_type = 'hadith'
          and t.entity_id = k.entity_id and t.lang = k.lang and t.review_status = 'approved')
        returning 1`,
  );
  log(
    `hadith chunks: ${ar.length} Arabic and ${tr.length} translation chunks written, ${gone.length} removed`,
  );
  return { written: ar.length + tr.length, removed: gone.length };
}

export interface EmbedStats {
  embedded: number;
  remaining: number;
  costUsd: number;
}

/** Text sent for embedding: the citation's book and chapter help short hadith match topics. */
export function embeddingText(content: string, c: { book?: string; chapter?: string }) {
  const head = [c.book, c.chapter].filter(Boolean).join(' › ');
  return `${head ? `${head}\n` : ''}${content}`.slice(0, 6000);
}

/**
 * Embeds chunks that have no embedding, or one from another model. Resumable: each batch is
 * committed, so a stopped run carries on where it left off. Real providers log cost to `ai_jobs`.
 */
export async function embedChunks(
  db: Db,
  ai: AiProvider,
  opts: { limit?: number; batch?: number; log?: (m: string) => void; createdBy?: string } = {},
): Promise<EmbedStats> {
  const log = opts.log ?? (() => {});
  const batch = opts.batch ?? (ai.kind === 'dev' ? 500 : 100);
  const limit = opts.limit ?? Infinity;
  let embedded = 0;
  let chars = 0;
  for (;;) {
    const take = Math.min(batch, limit - embedded);
    if (take <= 0) break;
    const todo = await rows<{
      id: number;
      content: string;
      citation: { book?: string; chapter?: string };
    }>(
      db,
      sql`select id, content, citation from chunks
          where embedding is null or embedding_model is distinct from ${ai.embeddingModel}
          order by id limit ${take}`,
    );
    if (!todo.length) break;
    const texts = todo.map((r) => embeddingText(r.content, r.citation));
    const vectors = await ai.embed(texts, 'document');
    chars += texts.reduce((n, t) => n + t.length, 0);
    const values = todo.map(
      (r, i) => sql`(${Number(r.id)}::bigint, ${`[${vectors[i]!.join(',')}]`}::vector)`,
    );
    await db.execute(sql`update chunks k set embedding = v.e, embedding_model = ${ai.embeddingModel}
      from (values ${sql.join(values, sql`, `)}) as v(id, e) where k.id = v.id`);
    embedded += todo.length;
    if (embedded % 5000 < batch) log(`embedded ${embedded}`);
  }
  // Roughly four characters a token; embeddings are billed on input only.
  const cost =
    ai.kind === 'dev'
      ? 0
      : costUsd(ai.embeddingModel, { inputTokens: Math.ceil(chars / 4), outputTokens: 0 });
  if (embedded && ai.kind !== 'dev')
    await db.execute(sql`insert into ai_jobs (kind, model, status, item_count, cost_usd, created_by, finished_at)
      values ('embed', ${ai.embeddingModel}, 'succeeded', ${embedded}, ${cost}, ${opts.createdBy ?? null}, now())`);
  const [left] = await rows<{ n: number }>(
    db,
    sql`select count(*)::int as n from chunks where embedding is null or embedding_model is distinct from ${ai.embeddingModel}`,
  );
  log(`embedded ${embedded} chunks with ${ai.embeddingModel}; ${left!.n} left`);
  return { embedded, remaining: left!.n, costUsd: cost };
}
