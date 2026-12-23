import Form from 'next/form';
import Link from 'next/link';
import { EmptyState, HeaderBand } from '@hl/ui';
import { api, load } from '@/lib/api';
import { i18n, localeFrom } from '@/lib/i18n';
import { links } from '@/lib/links';
import { Highlight } from '@/components/search/Highlight';
import { DictionarySuggest } from '@/components/dictionary/DictionarySuggest';
import { SectionTabs } from '@/components/nav/SectionTabs';

type Params = Promise<{ locale: string }>;
type SP = Promise<{ q?: string; offset?: string }>;

export async function generateMetadata({ params }: { params: Params }) {
  const { t } = i18n(await localeFrom(params));
  return { title: t('dict.title') };
}

const PAGE = 30;

type Hit = { id: string; root?: string | null };
/**
 * Groups results by root, keeping the ranking: a group sits where its best word ranked, so an
 * exact match ("ilm" → عِلْم) stays on top with the other words of its root under it.
 */
function groupByRoot<H extends Hit>(hits: H[]) {
  const groups = new Map<string, { key: string; root: string | null; hits: H[] }>();
  for (const h of hits) {
    const key = h.root || `none`;
    if (!groups.has(key)) groups.set(key, { key, root: h.root || null, hits: [] });
    groups.get(key)!.hits.push(h);
  }
  return [...groups.values()];
}

export default async function DictionaryPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SP;
}) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const L = links(locale);
  const sp = await searchParams;
  const q = sp.q?.trim().slice(0, 100) || '';
  const offset = Math.max(0, Math.min(1000, Number(sp.offset) || 0));
  const res = q
    ? await load(
        api.GET('/v1/dictionary/search', { params: { query: { q, limit: PAGE, offset } } }),
      )
    : null;
  return (
    <div className="hl-column hl-column--wide">
      <SectionTabs locale={locale} group="search" />
      <HeaderBand />
      <header className="page-head">
        <h1>{t('dict.title')}</h1>
        <p className="hl-muted" style={{ margin: 0 }}>
          {t('dict.intro')}
        </p>
      </header>
      <Form action={L.dictionary()} className="search-form">
        <DictionarySuggest
          defaultValue={q}
          label={t('dict.searchLabel')}
          wordHref={L.dictionary()}
          autoFocus={!q}
        />
      </Form>
      {res ? (
        res.hits.length ? (
          <>
            {groupByRoot(res.hits).map((g) => (
              <section key={g.key} className="dict-group">
                <h2>
                  {g.root ? (
                    <>
                      {t('dict.root')}{' '}
                      <span lang="ar" dir="rtl">
                        {g.root
                          .split(' / ')
                          .map((r) => [...r].join(' '))
                          .join(' / ')}
                      </span>
                    </>
                  ) : (
                    t('dict.otherWords')
                  )}
                </h2>
                <ul className="dict-results" aria-label={g.root ?? t('dict.otherWords')}>
                  {g.hits.map((h) => (
                    <li key={h.id}>
                      <Link href={L.dictionary(h.target.word ?? '')} className="dict-result">
                        <span className="dict-result__word" lang="ar" dir="rtl">
                          <Highlight
                            text={h.title.ar ?? ''}
                            start={res.marks.start}
                            end={res.marks.end}
                          />
                        </span>
                        {h.snippets.map((s, i) => (
                          <span
                            key={i}
                            className="dict-result__gloss"
                            lang={s.lang}
                            dir={s.lang === 'en' ? 'ltr' : 'rtl'}
                          >
                            <Highlight text={s.text} start={res.marks.start} end={res.marks.end} />
                          </span>
                        ))}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <nav className="hl-cluster" aria-label={t('dict.title')}>
              {offset > 0 ? (
                <Link
                  className="hl-btn hl-btn--secondary"
                  href={`${L.dictionary()}?q=${encodeURIComponent(q)}&offset=${Math.max(0, offset - PAGE)}`}
                >
                  {t('common.prev')}
                </Link>
              ) : null}
              {offset + PAGE < res.total ? (
                <Link
                  className="hl-btn hl-btn--secondary"
                  href={`${L.dictionary()}?q=${encodeURIComponent(q)}&offset=${offset + PAGE}`}
                >
                  {t('common.next')}
                </Link>
              ) : null}
            </nav>
          </>
        ) : (
          <EmptyState title={t('dict.noResults')} />
        )
      ) : null}
    </div>
  );
}
