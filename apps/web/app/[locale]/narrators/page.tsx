import Form from 'next/form';
import Link from 'next/link';
import { EmptyState, HeaderBand, ListRow, SearchBar } from '@hl/ui';
import { api, load } from '@/lib/api';
import { i18n, localeFrom, pickTitle } from '@/lib/i18n';
import { links } from '@/lib/links';

type SP = Promise<{ q?: string; name?: string; offset?: string }>;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { title: i18n(await localeFrom(params)).t('narrators.title') };
}

const PAGE = 50;

/**
 * Names in the chains of transmission. With ?name=, the hadith whose chain has that name.
 * Names are as the books write them; the page says they are not identified with persons.
 */
export default async function NarratorsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: SP;
}) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const L = links(locale);
  const sp = await searchParams;
  const q = sp.q?.trim().slice(0, 100) ?? '';
  const name = sp.name?.trim().slice(0, 200) ?? '';
  const offset = Math.max(0, Math.min(20000, Number(sp.offset) || 0));
  const here = (extra: Record<string, string | number>) =>
    `${L.narrators()}?${new URLSearchParams(
      Object.entries({ ...(q ? { q } : {}), ...(name ? { name } : {}), ...extra }).map(([k, v]) => [
        k,
        String(v),
      ]),
    )}`;

  if (name) {
    const res = await load(
      api.GET('/v1/narrators/by-name', { params: { query: { name, offset, limit: 20 } } }),
    );
    return (
      <div className="hl-column hl-column--wide">
        <HeaderBand />
        <header className="page-head">
          <p style={{ margin: 0 }}>
            <Link href={L.narrators()}>{t('narrators.title')}</Link>
          </p>
          <h1 lang="ar" dir="rtl">
            {name}
          </h1>
          <p className="hl-muted" style={{ margin: 0 }}>
            {t('narrators.inChains', { n: res.total.toLocaleString(locale) })}
          </p>
        </header>
        {res.items.length === 0 ? (
          <EmptyState title={t('narrators.none')} />
        ) : (
          <ul className="hl-list">
            {res.items.map((h) => {
              const book = pickTitle(h.book.title, locale);
              return (
                <ListRow
                  key={h.hadith}
                  href={L.hadith(h.hadith)}
                  title={
                    <span lang="ar" dir="rtl">
                      {h.snippet}…
                    </span>
                  }
                  subtitle={
                    <>
                      <span lang={book.lang}>{book.text}</span>
                      {h.volume != null ? ` · ${t('pdfs.volume', { n: h.volume })}` : ''}
                      {h.number != null ? ` · #${h.number}` : ''}
                    </>
                  }
                  meta={t('narrators.position', { n: h.position })}
                />
              );
            })}
          </ul>
        )}
        <Pager
          prev={offset > 0 ? here({ offset: Math.max(0, offset - 20) }) : null}
          next={offset + 20 < res.total ? here({ offset: offset + 20 }) : null}
          labels={[t('common.prev'), t('common.next')]}
        />
      </div>
    );
  }

  const res = await load(
    api.GET('/v1/narrators', { params: { query: { q: q || undefined, offset, limit: PAGE } } }),
  );
  return (
    <div className="hl-column hl-column--wide">
      <HeaderBand />
      <header className="page-head">
        <h1>{t('narrators.title')}</h1>
        <p className="hl-muted" style={{ margin: 0 }}>
          {t('narrators.intro')}
        </p>
      </header>
      <Form action={L.narrators()} className="search-form">
        <SearchBar
          name="q"
          defaultValue={q}
          label={t('narrators.search')}
          placeholder={t('narrators.search')}
          dir="auto"
        />
      </Form>
      {res.items.length === 0 ? (
        <EmptyState title={t('narrators.none')} />
      ) : (
        <ul className="hl-list">
          {res.items.map((n) => (
            <ListRow
              key={n.key}
              href={`${L.narrators()}?name=${encodeURIComponent(n.key)}`}
              title={n.name}
              lang="ar"
              dir="rtl"
              meta={t('narrators.hadithCount', { n: n.hadith.toLocaleString(locale) })}
            />
          ))}
        </ul>
      )}
      <Pager
        prev={offset > 0 ? here({ offset: Math.max(0, offset - PAGE) }) : null}
        next={offset + PAGE < res.total ? here({ offset: offset + PAGE }) : null}
        labels={[t('common.prev'), t('common.next')]}
      />
    </div>
  );
}

function Pager({
  prev,
  next,
  labels,
}: {
  prev: string | null;
  next: string | null;
  labels: [string, string];
}) {
  if (!prev && !next) return null;
  return (
    <nav className="hl-cluster" style={{ marginTop: 16 }}>
      {prev ? (
        <Link className="hl-btn hl-btn--secondary" href={prev}>
          {labels[0]}
        </Link>
      ) : null}
      {next ? (
        <Link className="hl-btn hl-btn--secondary" href={next}>
          {labels[1]}
        </Link>
      ) : null}
    </nav>
  );
}
