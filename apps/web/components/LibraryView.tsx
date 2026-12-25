import Link from 'next/link';
import { BookCard, ChipLink, EmptyState, ListRow } from '@hl/ui';
import { translator, type Locale } from '@hl/shared';
import { api, load } from '@/lib/api';
import { pickTitle } from '@/lib/i18n';
import { links } from '@/lib/links';
import { coverSrc } from '@/lib/cover';

export const CATEGORIES = [
  'hadith',
  'akhlaq',
  'aqaid',
  'fiqh',
  'history',
  'quran_tafsir',
  'duas',
  'rijal',
  'usul',
  'language',
] as const;
type Category = (typeof CATEGORIES)[number];

/** Library grid/list with category chips and kind/language filters, all as links (no JS needed). */
export async function LibraryView({
  locale,
  category,
  search,
}: {
  locale: Locale;
  category?: Category;
  search: { view?: string; kind?: string; lang?: string; q?: string; author?: string };
}) {
  const t = translator(locale);
  const L = links(locale);
  const kind =
    search.kind === 'structured' || search.kind === 'text' || search.kind === 'pdf'
      ? search.kind
      : undefined;
  const lang = search.lang === 'ur' || search.lang === 'en' ? search.lang : undefined;
  const author = search.author && /^\d+$/.test(search.author) ? Number(search.author) : undefined;
  const data = await load(
    api.GET('/v1/books', {
      params: { query: { category, kind, lang, author, q: search.q || undefined, limit: 200 } },
    }),
  );
  const list = search.view === 'list';
  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams(
      Object.entries({ ...search, ...patch }).filter(([, v]) => v) as [string, string][],
    );
    const s = p.toString();
    return s ? `?${s}` : '';
  };
  return (
    <div className="hl-wide">
      <header className="page-head">
        <h1>{category ? t(`cat.${category}`) : t('library.title')}</h1>
      </header>
      <nav
        className="hl-cluster"
        aria-label={t('library.filters')}
        style={{ overflowX: 'auto', flexWrap: 'nowrap', paddingBottom: 4 }}
      >
        <ChipLink href={`${L.library()}${qs({})}`} pressed={!category}>
          {t('library.all')}
        </ChipLink>
        {CATEGORIES.map((c) => (
          <ChipLink key={c} href={`${L.library(c)}${qs({})}`} pressed={category === c}>
            {t(`cat.${c}`)}
          </ChipLink>
        ))}
      </nav>
      <div className="toolbar" style={{ margin: '16px 0 24px' }}>
        <ChipLink href={qs({ kind: undefined })} pressed={!kind}>
          {t('common.all')}
        </ChipLink>
        <ChipLink href={qs({ kind: 'structured' })} pressed={kind === 'structured'}>
          {t('kind.structured')}
        </ChipLink>
        <ChipLink href={qs({ kind: 'text' })} pressed={kind === 'text'}>
          {t('kind.text')}
        </ChipLink>
        <span style={{ width: 12 }} />
        <ChipLink href={qs({ lang: lang === 'ur' ? undefined : 'ur' })} pressed={lang === 'ur'}>
          {t('lang.ur')}
        </ChipLink>
        <ChipLink href={qs({ lang: lang === 'en' ? undefined : 'en' })} pressed={lang === 'en'}>
          {t('lang.en')}
        </ChipLink>
        <span style={{ flex: 1 }} />
        <ChipLink href={qs({ view: undefined })} pressed={!list}>
          {t('common.grid')}
        </ChipLink>
        <ChipLink href={qs({ view: 'list' })} pressed={list}>
          {t('common.list')}
        </ChipLink>
      </div>
      {data.items.length === 0 ? (
        lang ? (
          // A language filter with no books: say why, and what readers get meanwhile.
          <EmptyState
            title={t('library.noLangBooks')}
            action={<ChipLink href={qs({ lang: undefined })}>{t('library.allBooks')}</ChipLink>}
          >
            {lang === 'ur' ? t('library.urduProgress') : null}
          </EmptyState>
        ) : (
          <EmptyState title={t('library.empty')} />
        )
      ) : list ? (
        <ul className="hl-list">
          {data.items.map((b) => {
            const title = pickTitle(b.title, locale);
            return (
              <ListRow
                key={b.slug}
                href={L.book(b.slug)}
                title={title.text}
                lang={title.lang}
                subtitle={[
                  b.author ? pickTitle(b.author.name, locale).text : null,
                  t(`cat.${b.category}`),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                meta={b.volumeCount > 1 ? `${b.volumeCount} ${t('book.volumes')}` : undefined}
              />
            );
          })}
        </ul>
      ) : (
        <div className="hl-grid">
          {data.items.map((b) => {
            const title = pickTitle(b.title, locale);
            return (
              <BookCard
                key={b.slug}
                href={L.book(b.slug)}
                slug={b.slug}
                title={title.text}
                lang={title.lang}
                titleAr={b.title.ar}
                author={b.author ? pickTitle(b.author.name, locale).text : null}
                imageUrl={coverSrc(b.coverUrl)}
              />
            );
          })}
        </div>
      )}
      <p className="library-request">
        <Link href={`/${locale}/requests`}>{t('req.title')}</Link> · {t('req.intro')}
      </p>
    </div>
  );
}
