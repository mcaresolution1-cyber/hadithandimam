import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ButtonLink, CitationChip } from '@hl/ui';
import { api, load } from '@/lib/api';
import { i18n, localeFrom, pickTitle } from '@/lib/i18n';
import { links } from '@/lib/links';
import { ReaderControls } from '@/components/ReaderControls';
import { ReadingTracker } from '@/components/ReadingTracker';
import { SwipeNav } from '@/components/SwipeNav';
import { CopyCitation } from '@/components/CopyCitation';
import { BookmarkButton } from '@/components/BookmarkButton';

type Params = Promise<{ locale: string; slug: string; vol: string; page: string }>;

async function getPage(p: Awaited<Params>, locale: 'en' | 'ur' | 'ar') {
  if (!/^\d+$/.test(p.vol) || !/^\d+$/.test(p.page)) notFound();
  return load(
    api.GET('/v1/books/{slug}/volumes/{volume}/pages/{page}', {
      params: {
        path: { slug: p.slug, volume: Number(p.vol), page: Number(p.page) },
        query: { locale },
      },
    }),
  );
}

export async function generateMetadata({ params }: { params: Params }) {
  const locale = await localeFrom(params);
  const pg = await getPage(await params, locale);
  return { title: pg.citation.text };
}

/** Text-book page reader: one page of Arabic with page-exact citation. */
export default async function TextPage({ params }: { params: Params }) {
  const p = await params;
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const L = links(locale);
  const pg = await getPage(p, locale);
  const bookTitle = pickTitle(pg.book.title, locale).text;
  const prev = pg.prev ? L.page(pg.book.slug, pg.volume.number, pg.prev) : null;
  const next = pg.next ? L.page(pg.book.slug, pg.volume.number, pg.next) : null;
  const here = L.page(pg.book.slug, pg.volume.number, pg.pageNo);
  // `##` lines are chapter headings in the source text.
  const blocks = pg.textAr.split(/\n+/).filter((l) => l.trim());
  return (
    <div className="hl-column">
      <SwipeNav prev={prev} next={next} />
      <ReadingTracker
        entity={{ type: 'book_page', id: pg.id }}
        bookSlug={pg.book.slug}
        bookTitle={bookTitle}
        href={here}
        label={pg.citation.text}
        position={(pg.pageNo / pg.pageCount) * 100}
      />
      <header className="page-head">
        <nav className="page-head__eyebrow">
          <Link href={L.book(pg.book.slug)}>{bookTitle}</Link> ›{' '}
          <Link
            href={L.volume(pg.book.slug, pg.volume.number)}
          >{`${t('book.volume')} ${pg.volume.number}`}</Link>
        </nav>
        <div className="toolbar" style={{ justifyContent: 'space-between' }}>
          <span className="hl-muted">
            {t('book.page')} {pg.pageNo} {t('common.of')} {pg.pageCount}
          </span>
          <ReaderControls locale={locale} />
        </div>
      </header>
      <article className="hl-card" lang="ar" dir="rtl">
        {blocks.map((b, i) =>
          b.startsWith('##') ? (
            <h2
              key={i}
              className="hl-ar"
              style={{ fontWeight: 700, fontSize: 'calc(var(--hl-reading-ar) * 1.1)' }}
            >
              {b.replace(/^#+\s*/, '')}
            </h2>
          ) : (
            <p key={i} className="hl-ar" style={{ margin: '0 0 12px' }}>
              {b}
            </p>
          ),
        )}
      </article>
      <div className="toolbar" style={{ marginTop: 16 }}>
        <CitationChip href={here}>{pg.citation.text}</CitationChip>
        <CopyCitation
          locale={locale}
          text={pg.textAr.replace(/^#+\s*/gm, '')}
          citation={pg.citation}
        />
        <BookmarkButton
          locale={locale}
          entity={{ type: 'book_page', id: pg.id }}
          label={pg.citation.text}
        />
      </div>
      <p className="hl-muted" style={{ fontSize: 12 }}>
        {pg.source.name} · {pg.source.license}
      </p>
      <nav className="pager">
        {prev ? (
          <ButtonLink href={prev} rel="prev">
            <span className="hl-mirror" aria-hidden>
              ←
            </span>{' '}
            {t('common.prev')}
          </ButtonLink>
        ) : (
          <span />
        )}
        {next ? (
          <ButtonLink href={next} rel="next" variant="primary">
            {t('common.next')}{' '}
            <span className="hl-mirror" aria-hidden>
              →
            </span>
          </ButtonLink>
        ) : null}
      </nav>
    </div>
  );
}
