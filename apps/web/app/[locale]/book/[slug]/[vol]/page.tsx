import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Card, ListRow } from '@hl/ui';
import { api, load } from '@/lib/api';
import { i18n, localeFrom, pickTitle } from '@/lib/i18n';
import { links } from '@/lib/links';

type Params = Promise<{ locale: string; slug: string; vol: string }>;

async function getVolume(slug: string, vol: string) {
  if (!/^\d+$/.test(vol)) notFound();
  const book = await load(api.GET('/v1/books/{slug}', { params: { path: { slug } } }));
  const v = book.volumes.find((x) => x.number === Number(vol));
  if (!v) notFound();
  return {
    book,
    volume: await load(api.GET('/v1/volumes/{id}', { params: { path: { id: v.id } } })),
  };
}

export async function generateMetadata({ params }: { params: Params }) {
  const p = await params;
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const { book } = await getVolume(p.slug, p.vol);
  return { title: `${pickTitle(book.title, locale).text} · ${t('book.volume')} ${p.vol}` };
}

/** Volume table of contents: sections as collapsible groups of chapters. */
export default async function VolumePage({ params }: { params: Params }) {
  const p = await params;
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const L = links(locale);
  const { book, volume } = await getVolume(p.slug, p.vol);
  const text = book.kind === 'text';
  // A text volume whose pages carry no chapter headings has no table of contents: it is read by
  // page, so show the pages instead of an empty list.
  const pages = volume.pageCount;
  const linked = volume.sections.some((s) => s.chapters.some((c) => c.firstPage));
  const byPage = text && pages > 0 && !linked;
  const sections = volume.sections
    .map((s) => ({ ...s, chapters: text ? s.chapters.filter((c) => c.firstPage) : s.chapters }))
    .filter((s) => s.chapters.length);
  const step = pages > 200 ? 20 : 10;
  return (
    <div className="hl-column">
      <header className="page-head">
        <Link className="page-head__eyebrow" href={L.book(book.slug)}>
          {pickTitle(book.title, locale).text}
        </Link>
        <h1>
          {t('book.volume')} {volume.number}
        </h1>
        {text && pages > 0 ? (
          <p className="hl-muted" style={{ margin: 0 }}>
            {pages} {t('book.pages')}
          </p>
        ) : null}
      </header>
      {text && pages > 0 ? (
        <Link
          className="hl-btn hl-btn--primary hl-btn--md volume-read"
          href={L.page(book.slug, volume.number, 1)}
        >
          {t('book.start')}
        </Link>
      ) : null}
      {byPage ? (
        <nav aria-label={t('book.pages')} className="page-index">
          {Array.from({ length: Math.ceil(pages / step) }, (_, i) => i * step + 1).map((n) => (
            <Link key={n} href={L.page(book.slug, volume.number, n)} className="page-index__item">
              {n}–{Math.min(pages, n + step - 1)}
            </Link>
          ))}
        </nav>
      ) : null}
      <div className="hl-stack">
        {sections.map((s, i) => {
          const st = pickTitle(s.title, locale);
          return (
            <Card key={s.id}>
              <details open={sections.length < 4 || i === 0}>
                <summary style={{ cursor: 'pointer', fontWeight: 600, minHeight: 32 }}>
                  <span lang={st.lang}>{st.text || `${t('book.chapters')} ${s.number}`}</span>{' '}
                  <span className="hl-muted" style={{ fontWeight: 400, fontSize: 13 }}>
                    · {s.chapters.length}
                  </span>
                </summary>
                <ul className="hl-list" style={{ marginTop: 12 }}>
                  {s.chapters.map((c) => {
                    const ct = pickTitle(c.title, locale);
                    const href =
                      text && c.firstPage
                        ? L.page(book.slug, volume.number, c.firstPage)
                        : L.chapter(book.slug, {
                            volume: volume.number,
                            section: s.number,
                            chapter: c.number,
                          });
                    return (
                      <ListRow
                        key={c.id}
                        href={href}
                        title={ct.text || `${c.number}`}
                        lang={ct.lang}
                        dir={ct.lang === 'ar' ? 'rtl' : undefined}
                        meta={
                          text
                            ? c.firstPage
                              ? `${t('book.page')} ${c.firstPage}`
                              : undefined
                            : c.hadithCount
                        }
                      />
                    );
                  })}
                </ul>
              </details>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
