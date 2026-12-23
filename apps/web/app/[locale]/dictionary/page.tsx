import Form from 'next/form';
import Link from 'next/link';
import { EmptyState, HeaderBand, SearchBar } from '@hl/ui';
import { api, load } from '@/lib/api';
import { i18n, localeFrom } from '@/lib/i18n';
import { links } from '@/lib/links';
import { Highlight } from '@/components/search/Highlight';

type Params = Promise<{ locale: string }>;
type SP = Promise<{ q?: string; offset?: string }>;

export async function generateMetadata({ params }: { params: Params }) {
  const { t } = i18n(await localeFrom(params));
  return { title: t('dict.title') };
}

const PAGE = 30;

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
      <HeaderBand />
      <header className="page-head">
        <h1>{t('dict.title')}</h1>
        <p className="hl-muted" style={{ margin: 0 }}>
          {t('dict.intro')}
        </p>
      </header>
      <Form action={L.dictionary()} className="search-form">
        <SearchBar
          name="q"
          defaultValue={q}
          label={t('dict.searchLabel')}
          placeholder={t('dict.searchLabel')}
          dir="auto"
          autoFocus={!q}
        />
      </Form>
      {res ? (
        res.hits.length ? (
          <>
            <ul className="dict-results" aria-label={t('dict.title')}>
              {res.hits.map((h) => (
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
