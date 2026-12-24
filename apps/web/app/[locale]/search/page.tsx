import Form from 'next/form';
import Link from 'next/link';
import type { Metadata } from 'next';
import { Button, ChipLink, EmptyState, GradingBadge, HeaderBand, SearchBar } from '@hl/ui';
import type { GradeCode } from '@hl/ui';
import { Picker } from '@hl/ui/client';
import { api, type ApiResponse } from '@/lib/api';
import { i18n, localeFrom, pickTitle } from '@/lib/i18n';
import { hrefOf, links } from '@/lib/links';
import { Highlight } from '@/components/search/Highlight';
import { RecentSearches, RememberSearch } from '@/components/search/Recent';
import { SectionTabs } from '@/components/nav/SectionTabs';

type Result = ApiResponse<'search'>;
type Scope = Result['groups'][number]['scope'];
const SCOPES: Scope[] = ['hadith', 'books', 'quran', 'pages', 'duas', 'narrators', 'dictionary'];
const GRADES: GradeCode[] = ['sahih', 'muwaththaq', 'hasan', 'daif', 'majhul', 'mursal'];
const PER_GROUP = 5;
const PER_PAGE = 20;

type SP = {
  q?: string;
  scope?: string;
  book?: string;
  grade?: string;
  lang?: string;
  phrase?: string;
  offset?: string;
};

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SP>;
}): Promise<Metadata> {
  const { t } = i18n(await localeFrom(params));
  const q = (await searchParams).q?.trim();
  return {
    title: q ? `${q} · ${t('search.title')}` : t('search.title'),
    robots: { index: false, follow: true },
  };
}

export default async function SearchPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SP>;
}) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const L = links(locale);
  const sp = await searchParams;
  const q = (sp.q ?? '').trim().slice(0, 200);
  const scope = SCOPES.includes(sp.scope as Scope) ? (sp.scope as Scope) : undefined;
  const grade = GRADES.includes(sp.grade as GradeCode) ? (sp.grade as GradeCode) : undefined;
  const lang = sp.lang === 'en' || sp.lang === 'ur' ? sp.lang : undefined;
  const book = sp.book && /^[a-z0-9-]{1,100}$/.test(sp.book) ? sp.book : undefined;
  const phrase = sp.phrase === 'true';
  const offset = scope ? Math.max(0, Math.min(1000, Number(sp.offset) || 0)) : 0;

  const qs = (over: Partial<Record<keyof SP, string | undefined>>) => {
    const u = new URLSearchParams();
    const all = { q, scope, book, grade, lang, phrase: phrase ? 'true' : undefined, ...over };
    for (const [k, v] of Object.entries(all)) if (v) u.set(k, v);
    return `${L.search()}?${u}`;
  };

  let result: Result | null = null;
  let failed = false;
  if (q) {
    const { data, error } = await api.GET('/v1/search', {
      params: {
        query: {
          q,
          scope,
          book,
          grade,
          lang,
          phrase: phrase ? 'true' : 'false',
          limit: scope ? PER_PAGE : PER_GROUP,
          offset,
        },
      },
    });
    if (data) result = data;
    else failed = !!error;
  }
  const { data: books } = await api.GET('/v1/books', { params: { query: { limit: 100 } } });
  const groups = result?.groups.filter((g) => g.total > 0) ?? [];
  // Meilisearch estimates totals up to 1,000; beyond that the count is shown as "1,000+".
  const count = (n: number) =>
    n >= 1000 ? `${(1000).toLocaleString(locale)}+` : n.toLocaleString(locale);
  const scopeLabel = (s: Scope) => t(`search.scope.${s}` as 'search.scope.hadith');

  return (
    <div className="hl-column hl-column--wide">
      <SectionTabs locale={locale} group="search" />
      <HeaderBand />
      <header className="page-head">
        <h1>{t('search.title')}</h1>
      </header>

      <Form action={L.search()} className="search-form">
        <SearchBar
          name="q"
          defaultValue={q}
          label={t('search.placeholder')}
          placeholder={t('search.placeholder')}
          dir="auto"
          autoFocus={!q}
        />
        {scope && <input type="hidden" name="scope" value={scope} />}
        <details className="search-filters" open={!!(book || grade || lang || phrase)}>
          <summary>{t('search.filters')}</summary>
          <div className="search-filters__grid">
            <div className="hl-field">
              <span className="hl-field__label">{t('search.book')}</span>
              <Picker
                name="book"
                label={t('search.book')}
                searchLabel={t('search.placeholder')}
                defaultValue={book ?? ''}
                options={[
                  { value: '', label: t('search.any') },
                  ...(books?.items.map((b) => ({
                    value: b.slug,
                    label: pickTitle(b.title, locale).text,
                  })) ?? []),
                ]}
              />
            </div>
            <div className="hl-field">
              <span className="hl-field__label">{t('search.grade')}</span>
              <Picker
                name="grade"
                label={t('search.grade')}
                defaultValue={grade ?? ''}
                options={[
                  { value: '', label: t('search.any') },
                  ...GRADES.map((g) => ({ value: g, label: t(`grade.${g}` as const) })),
                ]}
              />
            </div>
            <div className="hl-field">
              <span className="hl-field__label">{t('search.lang')}</span>
              <Picker
                name="lang"
                label={t('search.lang')}
                defaultValue={lang ?? ''}
                options={[
                  { value: '', label: t('search.any') },
                  { value: 'ur', label: 'اردو', lang: 'ur' },
                  { value: 'en', label: 'English', lang: 'en' },
                ]}
              />
            </div>
            <label className="search-check">
              <input type="checkbox" name="phrase" value="true" defaultChecked={phrase} />
              {t('search.phrase')}
            </label>
          </div>
          <Button type="submit">{t('search.apply')}</Button>
        </details>
      </Form>

      <nav className="hl-cluster search-scopes" aria-label={t('search.filters')}>
        <ChipLink href={qs({ scope: undefined, offset: undefined })} pressed={!scope}>
          {t('search.scope.all')}
        </ChipLink>
        {SCOPES.map((s) => (
          <ChipLink key={s} href={qs({ scope: s, offset: undefined })} pressed={scope === s}>
            {scopeLabel(s)}
          </ChipLink>
        ))}
      </nav>

      {!q && (
        <>
          <p className="search-hint">{t('search.hint')}</p>
          <RecentSearches
            base={L.search()}
            label={t('search.recent')}
            clearLabel={t('search.clearRecent')}
          />
        </>
      )}
      {q && <RememberSearch q={q} />}
      {failed && <EmptyState title={t('search.error')} />}
      {result?.engine === 'postgres' && (
        <p className="search-notice" role="status">
          {t('search.fallback')}
        </p>
      )}
      {result && groups.length === 0 && <EmptyState title={t('search.noResults')} />}

      {result &&
        groups.map((g) => (
          <section key={g.scope} className="section" aria-labelledby={`g-${g.scope}`}>
            <div className="section__head">
              <h2 id={`g-${g.scope}`}>{scopeLabel(g.scope)}</h2>
              <span className="search-count">{t('search.found', { n: count(g.total) })}</span>
            </div>
            <ol className="search-hits">
              {g.hits.map((h) => (
                <Hit key={h.id} hit={h} locale={locale} marks={result!.marks} t={t} />
              ))}
            </ol>
            {!scope && g.total > g.hits.length && (
              <Link className="search-more" href={qs({ scope: g.scope, offset: undefined })}>
                {t('search.seeAll', { n: count(g.total) })}
              </Link>
            )}
            {scope && (offset > 0 || g.total > offset + g.hits.length) && (
              <nav className="pager">
                {offset > 0 ? (
                  <Link href={qs({ offset: String(Math.max(0, offset - PER_PAGE)) })}>
                    {t('common.prev')}
                  </Link>
                ) : (
                  <span />
                )}
                {g.total > offset + g.hits.length && offset + PER_PAGE <= 1000 && (
                  <Link href={qs({ offset: String(offset + PER_PAGE) })}>{t('common.next')}</Link>
                )}
              </nav>
            )}
          </section>
        ))}
    </div>
  );
}

type T = ReturnType<typeof i18n>['t'];
type HitT = Result['groups'][number]['hits'][number];

function Hit({
  hit,
  locale,
  marks,
  t,
}: {
  hit: HitT;
  locale: Parameters<typeof links>[0];
  marks: Result['marks'];
  t: T;
}) {
  const title = pickTitle(hit.title, locale);
  const bookTitle = hit.book ? pickTitle({ ...hit.book.title, ur: null }, locale) : null;
  const href = hrefOf(locale, hit.target.narrator ? {} : hit.target);
  const link = hit.target.narrator ? links(locale).narrator(hit.target.narrator) : href;
  const meta = [
    bookTitle?.text,
    hit.scope === 'hadith' && hit.number != null ? `#${hit.number}` : null,
    hit.scope === 'pages' && hit.number != null
      ? t('search.page', { n: String(hit.number) })
      : null,
  ].filter(Boolean);
  const grade = hit.grade[0] as GradeCode | undefined;
  return (
    <li className="search-hit">
      <Link href={link} className="search-hit__link">
        <div className="search-hit__head">
          {title.text ? (
            <span className="search-hit__title" lang={title.lang} dir="auto">
              <Highlight text={title.text} start={marks.start} end={marks.end} />
            </span>
          ) : null}
          {meta.length > 0 && <span className="search-hit__meta">{meta.join(' · ')}</span>}
          {grade && <GradingBadge code={grade} label={t(`grade.${grade}` as const)} />}
        </div>
        {hit.snippets.map((s, i) => (
          <p
            key={i}
            className={`search-hit__snippet search-hit__snippet--${s.lang}`}
            lang={s.lang}
            dir={s.lang === 'en' ? 'ltr' : 'rtl'}
          >
            <Highlight text={s.text} start={marks.start} end={marks.end} />
          </p>
        ))}
      </Link>
    </li>
  );
}
