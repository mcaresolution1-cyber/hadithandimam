import { sql, visibleBook, type Db } from '@hl/db';
import {
  buildTranslationRequest,
  costUsd,
  devTranslation,
  glossaryVersion,
  parseTranslation,
  type AiProvider,
  type GlossaryTerm,
  type TranslationLang,
} from '@hl/ai';

export interface TranslateOptions {
  lang: TranslationLang;
  /** Book slug; default: every visible book, most-read first. */
  book?: string;
  limit?: number;
  /** Stop a direct run once its cost reaches this (USD). */
  maxUsd?: number;
  concurrency?: number;
  createdBy?: string | null;
  log?: (msg: string) => void;
}

interface Candidate {
  id: number;
  text_ar_full: string;
}

export async function loadGlossary(db: Db) {
  const terms = (await db.execute(
    sql`select term_ar as "termAr", preferred_ur as "preferredUr", preferred_en as "preferredEn", notes
        from glossary_terms`,
  )) as unknown as GlossaryTerm[];
  return { terms, version: glossaryVersion(terms) };
}

export const machineTranslator = (model: string) => `Machine translation (${model})`;

/**
 * Hadith that still need a translation in `lang`, in reading order, most-read books first. Skipped:
 * anything with a published, approved or pending translation in that language (never re-translate
 * approved text, never queue twice), and rejected machine drafts made with the same model and
 * glossary (they would come back the same).
 */
export async function candidates(
  db: Db,
  o: { lang: string; book?: string; limit: number; model: string; glossary: string },
) {
  return (await db.execute(sql`
    with reads as (
      select v.book_id, count(*) as n from reading_history rh
      join hadith h on rh.entity_type = 'hadith' and h.id = rh.entity_id
      join chapters c on c.id = h.chapter_id join sections se on se.id = c.section_id
      join volumes v on v.id = se.volume_id group by v.book_id)
    select h.id, h.text_ar_full from hadith h
    join chapters c on c.id = h.chapter_id join sections se on se.id = c.section_id
    join volumes v on v.id = se.volume_id join books b on b.id = v.book_id
    join sources s on s.id = b.source_id
    left join reads r on r.book_id = b.id
    where ${visibleBook()}
      ${o.book ? sql`and b.slug = ${o.book}` : sql``}
      and not exists (select 1 from translations t where t.entity_type = 'hadith'
        and t.entity_id = h.id and t.lang = ${o.lang}
        and (t.review_status <> 'rejected'
          or (t.origin = 'machine' and t.model = ${o.model} and t.glossary_version = ${o.glossary})))
    order by coalesce(r.n, 0) desc, b.id, v.number, se.number, c.number, h.number
    limit ${o.limit}`)) as unknown as Candidate[];
}

/** Stores a machine draft as pending. Approved and published rows are never touched. */
export async function saveDraft(
  db: Db,
  d: { hadithId: number; lang: string; text: string; model: string; glossary: string },
) {
  await db.execute(sql`
    insert into translations (entity_type, entity_id, lang, text, translator, origin, model,
      glossary_version, review_status)
    values ('hadith', ${d.hadithId}, ${d.lang}, ${d.text}, ${machineTranslator(d.model)}, 'machine',
      ${d.model}, ${d.glossary}, 'pending')
    on conflict (entity_type, entity_id, lang, translator, origin) do update
      set text = excluded.text, model = excluded.model, glossary_version = excluded.glossary_version,
          review_status = 'pending', reviewed_by = null, reviewed_at = null
      where translations.review_status = 'rejected'`);
}

async function createJob(
  db: Db,
  kind: string,
  model: string,
  params: object,
  createdBy?: string | null,
) {
  const [row] = (await db.execute(sql`
    insert into ai_jobs (kind, model, params, status, created_by)
    values (${kind}, ${model}, ${JSON.stringify(params)}::jsonb, 'running', ${createdBy ?? null})
    returning id`)) as unknown as { id: number }[];
  return Number(row!.id);
}

async function finishJob(
  db: Db,
  id: number,
  r: {
    status: 'succeeded' | 'failed';
    stats: Record<string, number>;
    input: number;
    output: number;
    cost: number;
    error?: string;
  },
) {
  await db.execute(sql`update ai_jobs set status = ${r.status}, stats = ${JSON.stringify(r.stats)}::jsonb,
    item_count = ${r.stats.candidates ?? 0}, input_tokens = ${r.input}, output_tokens = ${r.output},
    cost_usd = ${r.cost}, error = ${r.error ?? null}, finished_at = now() where id = ${id}`);
}

/** Translates now, a few requests at a time. For small runs and the dev fallback. */
export async function translateDirect(db: Db, ai: AiProvider, o: TranslateOptions) {
  const log = o.log ?? (() => {});
  const glossary = await loadGlossary(db);
  const list = await candidates(db, {
    lang: o.lang,
    book: o.book,
    limit: o.limit ?? 20,
    model: ai.model,
    glossary: glossary.version,
  });
  const jobId = await createJob(
    db,
    'translate',
    ai.model,
    { ...o, log: undefined, mode: 'direct' },
    o.createdBy,
  );
  const stats = { candidates: list.length, translated: 0, failed: 0, stopped_budget: 0 };
  let input = 0;
  let output = 0;
  let cost = 0;
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      if (o.maxUsd !== undefined && cost >= o.maxUsd) {
        stats.stopped_budget = list.length - next;
        next = list.length;
        return;
      }
      const h = list[next++]!;
      try {
        let text: string;
        if (ai.kind === 'dev') text = devTranslation(o.lang);
        else {
          const req = buildTranslationRequest({
            key: String(h.id),
            arabic: h.text_ar_full,
            lang: o.lang,
            glossary: glossary.terms,
          });
          const res = await ai.generate(req);
          input += res.usage.inputTokens;
          output += res.usage.outputTokens;
          cost += costUsd(ai.model, res.usage);
          text = parseTranslation(res.text, o.lang);
        }
        await saveDraft(db, {
          hadithId: h.id,
          lang: o.lang,
          text,
          model: ai.model,
          glossary: glossary.version,
        });
        stats.translated++;
      } catch (err) {
        stats.failed++;
        log(`hadith ${h.id}: ${(err as Error).message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, o.concurrency ?? 4) }, worker));
  await finishJob(db, jobId, { status: 'succeeded', stats, input, output, cost });
  log(`job ${jobId}: ${JSON.stringify(stats)} cost $${cost.toFixed(4)}`);
  return { jobId, stats, cost };
}

/** Submits a Gemini Batch API job (about half the price); `collectBatches` stores the results. */
export async function submitTranslationBatch(db: Db, ai: AiProvider, o: TranslateOptions) {
  const glossary = await loadGlossary(db);
  const list = await candidates(db, {
    lang: o.lang,
    book: o.book,
    limit: o.limit ?? 1000,
    model: ai.model,
    glossary: glossary.version,
  });
  if (!list.length) return { jobId: null, items: 0 };
  const items = list.map((h) =>
    buildTranslationRequest({
      key: String(h.id),
      arabic: h.text_ar_full,
      lang: o.lang,
      glossary: glossary.terms,
    }),
  );
  const batch = await ai.submitBatch(items, `translate-${o.lang}-${o.book ?? 'all'}-${Date.now()}`);
  const jobId = await createJob(
    db,
    'translate-batch',
    ai.model,
    { lang: o.lang, book: o.book ?? null, glossary: glossary.version, mode: 'batch' },
    o.createdBy,
  );
  await db.execute(
    sql`update ai_jobs set provider_job = ${batch.id}, item_count = ${list.length} where id = ${jobId}`,
  );
  return { jobId, items: list.length, providerJob: batch.id };
}

/** Polls running batch jobs and stores finished results as pending drafts. */
export async function collectBatches(db: Db, ai: AiProvider, log: (m: string) => void = () => {}) {
  const running = (await db.execute(sql`select id, provider_job, params, model from ai_jobs
    where kind = 'translate-batch' and status = 'running' and provider_job is not null`)) as unknown as {
    id: number;
    provider_job: string;
    params: { lang: TranslationLang; glossary: string };
    model: string;
  }[];
  const done: number[] = [];
  for (const j of running) {
    const job = await ai.getBatch(j.provider_job);
    if (job.state === 'pending' || job.state === 'running') continue;
    const stats = { candidates: job.results?.size ?? 0, translated: 0, failed: 0 };
    let input = 0;
    let output = 0;
    if (job.state === 'succeeded' && job.results) {
      for (const [key, r] of job.results) {
        try {
          if ('error' in r) throw new Error(r.error);
          input += r.usage.inputTokens;
          output += r.usage.outputTokens;
          const text =
            ai.kind === 'dev'
              ? devTranslation(j.params.lang)
              : parseTranslation(r.text, j.params.lang);
          await saveDraft(db, {
            hadithId: Number(key),
            lang: j.params.lang,
            text,
            model: j.model,
            glossary: j.params.glossary,
          });
          stats.translated++;
        } catch (err) {
          stats.failed++;
          log(`batch ${j.id} hadith ${key}: ${(err as Error).message}`);
        }
      }
    }
    await finishJob(db, Number(j.id), {
      status: job.state === 'succeeded' ? 'succeeded' : 'failed',
      stats,
      input,
      output,
      cost: costUsd(j.model, { inputTokens: input, outputTokens: output }, true),
      error: job.state === 'succeeded' ? undefined : `provider state ${job.state}`,
    });
    done.push(Number(j.id));
  }
  return done;
}
