import { HeaderBand, TranslationBadge } from '@hl/ui';
import { api, load } from '@/lib/api';
import { i18n, localeFrom, pickTitle } from '@/lib/i18n';
import Link from 'next/link';
import { ReadingPill } from '@/components/reader/ReadingPill';
import { links } from '@/lib/links';

type Params = Promise<{ locale: string; slug: string }>;

async function getDua(slug: string) {
  return load(
    api.GET('/v1/duas/{slug}', { params: { path: { slug }, query: { langs: 'ur,en' } } }),
  );
}

export async function generateMetadata({ params }: { params: Params }) {
  const locale = await localeFrom(params);
  return { title: pickTitle((await getDua((await params).slug)).title, locale).text };
}

export default async function DuaPage({ params }: { params: Params }) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const d = await getDua((await params).slug);
  const title = pickTitle(d.title, locale);
  const L = links(locale);
  const book = d.book ? pickTitle(d.book.title, locale) : null;
  return (
    <div className="hl-column">
      <ReadingPill
        locale={locale}
        indexHref={L.duas()}
        listen={{
          entity: 'dua',
          id: d.id,
          title: title.text,
          href: L.duas(d.slug),
          prev: null,
          next: null,
          texts: { ar: d.segments.map((x) => x.ar).join(' ') },
        }}
      />
      <HeaderBand />
      <header className="page-head">
        <h1 lang={title.lang} style={{ margin: 0 }}>
          {title.text}
        </h1>
        {title.lang !== 'ar' && d.title.ar ? (
          <p lang="ar" dir="rtl" className="hl-muted" style={{ margin: 0 }}>
            {d.title.ar}
          </p>
        ) : null}
      </header>
      <article className="hl-card hl-stack">
        {d.segments.map((s, i) => (
          <div key={i} className="hl-stack" style={{ gap: 4 }}>
            <p className="hl-ar" lang="ar" dir="rtl" style={{ margin: 0 }}>
              {s.ar}
            </p>
            {s.translit ? (
              <p className="hl-translit" style={{ margin: 0 }}>
                {s.translit}
              </p>
            ) : null}
          </div>
        ))}
      </article>
      {d.translations.map((x) => (
        <section key={x.id} className="section" data-tr-lang={x.lang}>
          <p
            className={x.lang === 'ur' ? 'hl-ur' : 'hl-en'}
            lang={x.lang}
            dir={x.lang === 'ur' ? 'rtl' : 'ltr'}
          >
            {x.text}
          </p>
          <TranslationBadge kind={x.label.kind} label={t(`tr.${x.label.kind}`)} />
        </section>
      ))}
      {d.translations.length === 0 ? (
        <p className="hl-tag hl-urdu-soon">{t('duas.noTranslation')}</p>
      ) : null}
      <footer className="hl-muted" style={{ fontSize: 13, marginTop: 24 }}>
        {d.book && book ? (
          <p style={{ margin: 0 }}>
            {t('duas.from')}{' '}
            <Link
              href={
                d.book.page != null
                  ? L.page(d.book.slug, d.book.volume ?? 1, d.book.page)
                  : L.book(d.book.slug)
              }
              lang={book.lang}
            >
              {book.text}
              {d.book.page != null ? ` · ${t('duas.page', { n: d.book.page })}` : ''}
            </Link>
          </p>
        ) : null}
        {d.source ? (
          <p style={{ margin: 0 }}>
            {d.source.attribution ?? d.source.name}
            {d.source.license ? ` · ${d.source.license}` : ''}
          </p>
        ) : null}
      </footer>
    </div>
  );
}
