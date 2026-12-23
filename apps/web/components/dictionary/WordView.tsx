import Link from 'next/link';
import type { ApiResponse } from '@hl/api-client';
import { translator, type Locale } from '@hl/shared';
import { Highlight } from '@/components/search/Highlight';
import { links } from '@/lib/links';
import { ExpandEntry } from './ExpandEntry';

export type Lookup = ApiResponse<'dictionaryLookup'>;
type Analysis = Lookup['analyses'][number];
type T = ReturnType<typeof translator>;

const POS = new Set([
  'noun',
  'noun_prop',
  'noun_num',
  'noun_quant',
  'adj',
  'adj_comp',
  'verb',
  'verb_pseudo',
  'prep',
  'conj',
  'conj_sub',
  'pron',
  'pron_rel',
  'pron_dem',
  'adv',
  'adv_interrog',
  'adv_rel',
  'part',
  'part_neg',
  'part_interrog',
  'part_voc',
  'part_verb',
  'interj',
]);

/** Part of speech in the reader's language; unknown tags fall back to CAMeL's own. */
export function posLabel(t: T, pos: string | null) {
  if (!pos) return null;
  return POS.has(pos) ? t(`dict.pos.${pos}` as 'dict.pos.noun') : pos.replace(/_/g, ' ');
}

/** Root letters for display: CAMeL writes "#" for a weak letter or hamza. */
export function rootLabel(root: string | null, lexiconRoot?: string | null) {
  const r = lexiconRoot || root;
  return r ? [...r.replace(/#/g, 'ء')].join(' ') : null;
}

/** CAMeL patterns number the root letters ("الِ12ْ3"); show them as the traditional فعل. */
export function patternLabel(pattern: string | null) {
  if (!pattern || !/[1-4]/.test(pattern)) return null;
  return pattern.replace(/[1-4]/g, (d) => 'فعلل'[Number(d) - 1]!);
}

/** Lexicon text with its Arabic runs (U+E002…U+E003) set as Arabic. */
export function LexiconText({ text, marks }: { text: string; marks: Lookup['marks'] }) {
  const out: React.ReactNode[] = [];
  let k = 0;
  for (const para of text.split('\n')) {
    const parts: React.ReactNode[] = [];
    let rest = para;
    while (rest) {
      const i = rest.indexOf(marks.arStart);
      if (i < 0) {
        parts.push(rest);
        break;
      }
      if (i > 0) parts.push(rest.slice(0, i));
      const j = rest.indexOf(marks.arEnd, i);
      const stop = j < 0 ? rest.length : j;
      parts.push(
        <bdi key={k++} lang="ar" className="dict-ar-run">
          {rest.slice(i + 1, stop)}
        </bdi>,
      );
      rest = j < 0 ? '' : rest.slice(j + 1);
    }
    out.push(
      <p key={k++} className="dict-lex__p" lang="en" dir="ltr">
        {parts}
      </p>,
    );
  }
  return <>{out}</>;
}

function Morph({ a, t }: { a: Analysis; t: T }) {
  const bits = [
    posLabel(t, a.pos),
    a.number ? t(`dict.num.${a.number}` as 'dict.num.s') : null,
    a.gender ? t(`dict.gen.${a.gender}` as 'dict.gen.m') : null,
  ].filter((x) => x && !x.startsWith('dict.'));
  return bits.length ? <span className="dict-morph">{bits.join(' · ')}</span> : null;
}

/**
 * A word's analysis, lexicon article, related words and uses. `compact` is the popover: shorter
 * article and links to the full entry.
 */
export function WordView({
  data,
  locale,
  compact = false,
  occurrences,
}: {
  data: Lookup;
  locale: Locale;
  compact?: boolean;
  /** Replaces the sample occurrences (the full page pages through them itself). */
  occurrences?: React.ReactNode;
}) {
  const t = translator(locale);
  const L = links(locale);
  const [top, ...others] = data.analyses;
  if (!top)
    return (
      <div className="dict-view hl-stack">
        <p className="dict-form" lang="ar" dir="rtl">
          {data.form || data.word}
        </p>
        <p className="hl-muted">{t('dict.notFound')}</p>
      </div>
    );
  const lexRoot = data.lexicon[0]?.root ?? null;
  const lane = data.lexicon.flatMap((r) => r.entries);
  const matched = lane.find((e) => e.match) ?? null;
  // The popover shows the matching article; the full page shows it first, then the rest in order.
  const showLane = compact
    ? matched
      ? [matched]
      : lane.slice(0, 1)
    : matched
      ? [matched, ...lane.filter((e) => e !== matched)]
      : lane;
  return (
    <div className="dict-view hl-stack">
      <header className="dict-head">
        <p className="dict-form" lang="ar" dir="rtl">
          {data.form}
        </p>
        <dl className="dict-facts">
          <div>
            <dt>{t('dict.lemma')}</dt>
            <dd className="dict-lemma">
              <bdi lang="ar">
                {compact ? <Link href={L.dictionary(top.lemma)}>{top.lemma}</Link> : top.lemma}
              </bdi>
            </dd>
          </div>
          {top.root ? (
            <div>
              <dt>{t('dict.root')}</dt>
              <dd className="dict-root">
                <bdi lang="ar">{rootLabel(top.root, lexRoot)}</bdi>
              </dd>
            </div>
          ) : null}
          {!compact && patternLabel(top.pattern) ? (
            <div>
              <dt>{t('dict.pattern')}</dt>
              <dd>
                <bdi lang="ar">{patternLabel(top.pattern)}</bdi>
              </dd>
            </div>
          ) : null}
        </dl>
        <Morph a={top} t={t} />
      </header>

      {top.glossEn || top.glossUr ? (
        <section className="dict-meaning" aria-label={t('dict.meaning')}>
          {top.glossEn ? (
            <p lang="en" dir="ltr">
              {top.glossEn}
            </p>
          ) : null}
          {top.glossUr ? (
            <p lang="ur" dir="rtl" className="dict-ur">
              {top.glossUr}
              {top.glossUrModel ? (
                <span className="hl-tag" style={{ marginInlineStart: 8 }}>
                  {t('dict.urMachine')}
                </span>
              ) : null}
            </p>
          ) : locale === 'ur' ? (
            <p className="hl-tag hl-urdu-soon">{t('dict.urSoon')}</p>
          ) : null}
          <p className="dict-note">
            {data.via === 'clitics' ? `${t('dict.viaClitics')} ` : ''}
            {t('dict.machine')}
          </p>
        </section>
      ) : null}

      {others.length ? (
        <section>
          <h3 className="dict-h">{t('dict.alsoPossible')}</h3>
          <ul className="dict-alts">
            {others.map((a) => (
              <li key={a.lemmaId}>
                <Link href={L.dictionary(a.lemma)} lang="ar" dir="rtl">
                  {a.lemma}
                </Link>{' '}
                <Morph a={a} t={t} />
                {a.glossEn ? <span className="dict-alt-gloss"> {a.glossEn}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {showLane.length ? (
        <section className="dict-lex">
          <h3 className="dict-h">{t('dict.lane')}</h3>
          {showLane.map((e) => (
            <article key={e.id} className="dict-lex__entry" id={`lex-${e.id}`}>
              <h4 lang="ar" dir="rtl" className="dict-lex__head">
                {e.headword}
              </h4>
              {!compact && e.truncated ? (
                <ExpandEntry
                  id={e.id}
                  text={e.text}
                  marks={data.marks}
                  label={t('dict.showArticle')}
                  errorLabel={t('dict.error')}
                />
              ) : (
                <LexiconText
                  text={compact && e.text.length > 600 ? `${e.text.slice(0, 600)}…` : e.text}
                  marks={data.marks}
                />
              )}
              {compact ? (
                <Link href={`${L.dictionary(top.lemma)}#lex-${e.id}`} className="dict-more">
                  {t('dict.readFull')}
                </Link>
              ) : null}
            </article>
          ))}
        </section>
      ) : null}

      {data.related.length ? (
        <section>
          <h3 className="dict-h">{t('dict.related')}</h3>
          <ul className="dict-chips" lang="ar" dir="rtl">
            {data.related.slice(0, compact ? 8 : 24).map((r) => (
              <li key={r.lemmaId}>
                <Link href={L.dictionary(r.lemma)} title={r.glossEn ?? undefined}>
                  {r.lemma}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {occurrences ??
        (data.occurrences.total ? (
          <section>
            <h3 className="dict-h">{t('dict.occurrences')}</h3>
            <p className="hl-muted" style={{ margin: 0 }}>
              {t('dict.usedIn', { n: data.occurrences.total.toLocaleString(locale) })}
            </p>
            <ul className="dict-occ">
              {data.occurrences.items.map((o) => (
                <li key={o.hadith}>
                  <Link href={L.hadith(o.hadith)} lang="ar" dir="rtl">
                    <Highlight text={o.snippet} start={data.marks.start} end={data.marks.end} />
                  </Link>
                </li>
              ))}
            </ul>
            <Link href={`${L.dictionary(top.lemma)}#occurrences`} className="dict-more">
              {t('dict.allOccurrences')}
            </Link>
          </section>
        ) : null)}

      <footer className="dict-sources">
        <h3 className="dict-h">{t('dict.sources')}</h3>
        {data.sources.map((s) => (
          <p key={s.key}>
            {s.attribution ?? s.name}
            {s.license ? ` (${s.license})` : ''}
          </p>
        ))}
      </footer>
    </div>
  );
}
