import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ButtonLink, Card, CitationChip, Divider, ListRow, TranslationBadge, UiLink } from '@hl/ui';
import { chainNameKey, isChainName, LOCALES } from '@hl/shared';
import { api, load, READER_LANGS } from '@/lib/api';
import { i18n, localeFrom, pickTitle } from '@/lib/i18n';
import { links } from '@/lib/links';
import { GradeExplain } from '@/components/GradeExplain';
import { Annotations } from '@/components/Annotations';
import { ListenButton } from '@/components/audio/Player';
import { HadithActions } from '@/components/HadithActions';
import { ReaderBar } from '@/components/reader/ReaderBar';
import { ReadingTracker } from '@/components/ReadingTracker';
import { SwipeNav } from '@/components/SwipeNav';

type Params = Promise<{ locale: string; id: string }>;

async function getHadith(id: string, locale: 'en' | 'ur' | 'ar') {
  if (!/^\d+$/.test(id)) notFound();
  return load(
    api.GET('/v1/hadith/{id}', {
      params: { path: { id: Number(id) }, query: { locale, langs: READER_LANGS } },
    }),
  );
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = await localeFrom(params);
  const { id } = await params;
  const h = await getHadith(id, locale);
  const en =
    h.translations.find((x) => x.lang === (locale === 'ar' ? 'en' : locale)) ?? h.translations[0];
  const description = (en?.text ?? h.matnAr ?? h.textAr).slice(0, 200);
  return {
    title: h.citation.text,
    description,
    alternates: {
      canonical: `/${locale}/hadith/${id}`,
      languages: Object.fromEntries(LOCALES.map((l) => [l, `/${l}/hadith/${id}`])),
    },
    openGraph: {
      title: h.citation.text,
      description,
      type: 'article',
      images: [`/${locale}/hadith/${id}/og.png`],
    },
  };
}

/** Shareable hadith page: every translation, gradings explained, the chain, refs and citation. */
export default async function HadithPage({ params }: { params: Params }) {
  const { id } = await params;
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const L = links(locale);
  const h = await getHadith(id, locale);
  const bookTitle = pickTitle(h.book.title, locale).text;
  const chapterTitle = pickTitle(h.chapter.title, locale);
  const sectionTitle = pickTitle(h.section.title, locale);
  const chapterHref = L.chapter(h.book.slug, {
    volume: h.volume.number,
    section: h.section.number,
    chapter: h.chapter.number,
  });
  const shareTr =
    h.translations.find((x) => x.lang === (locale === 'ar' ? 'en' : locale)) ?? h.translations[0];
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Quotation',
    text: h.textAr,
    inLanguage: 'ar',
    isPartOf: {
      '@type': 'Book',
      name: bookTitle,
      bookEdition: h.source.name,
      license: h.source.license,
    },
    citation: h.citation.text,
    url: h.citation.url,
  };
  return (
    <div className="hl-column">
      <SwipeNav prev={h.prev ? L.hadith(h.prev) : null} next={h.next ? L.hadith(h.next) : null} />
      <ReadingTracker
        entity={{ type: 'hadith', id: h.id }}
        bookSlug={h.book.slug}
        bookTitle={bookTitle}
        href={L.hadith(h.id)}
        label={h.citation.text}
        position={0}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <ReaderBar
        locale={locale}
        backHref={chapterHref}
        crumbs={[
          { label: bookTitle, href: L.book(h.book.slug) },
          { label: `${t('book.volume')} ${h.volume.number}` },
          { label: sectionTitle.text, lang: sectionTitle.lang },
          ...(chapterTitle.text && chapterTitle.text !== sectionTitle.text
            ? [{ label: chapterTitle.text, lang: chapterTitle.lang, href: chapterHref }]
            : []),
        ]}
        status={
          h.inChapter
            ? t('reader.hadithOf', { n: h.inChapter.position, total: h.inChapter.count })
            : undefined
        }
        progress={h.inChapter ? h.inChapter.position / h.inChapter.count : undefined}
        book={{ slug: h.book.slug, volume: h.volume.number, chapterId: h.chapter.id }}
        prev={h.prev ? L.hadith(h.prev) : null}
        next={h.next ? L.hadith(h.next) : null}
      />
      <header className="page-head">
        <div className="toolbar" style={{ justifyContent: 'space-between' }}>
          <h1 style={{ margin: 0 }}>{t('reader.hadithN', { n: h.number })}</h1>
          <GradeExplain locale={locale} gradings={h.gradings} />
        </div>
        <p className="hl-muted" style={{ margin: 0 }}>
          <Link href={chapterHref} lang={chapterTitle.lang}>
            {chapterTitle.text}
          </Link>
          {h.inChapter && h.inChapter.count > 1 ? (
            <>
              {' · '}
              <Link href={`${chapterHref}#h-${h.number}`}>{t('reader.wholeChapter')}</Link>
            </>
          ) : null}
        </p>
      </header>

      <article className="hl-card hl-hadith-card" data-hl-entity={`hadith:${h.id}`}>
        <div className="hl-hadith-card__body">
          <div className="hl-hadith-card__ar">
            {h.isnadAr ? (
              <details className="hl-isnad">
                <summary>{t('reader.showChain')}</summary>
                <p className="hl-ar" lang="ar" dir="rtl">
                  {h.isnadAr}
                </p>
              </details>
            ) : null}
            <p className="hl-ar" lang="ar" dir="rtl" data-hl-text="ar">
              {h.matnAr ?? h.textAr}
            </p>
          </div>
          <div className="hl-hadith-card__tr">
            {h.translations.length === 0 ? (
              <p className="hl-muted">{t('reader.noTranslation')}</p>
            ) : locale === 'ur' && !h.translations.some((x) => x.lang === 'ur') ? (
              <p className="hl-tag hl-urdu-soon" lang="ur" dir="rtl">
                {t('reader.urduSoon')}
              </p>
            ) : null}
            {h.translations.map((x) => (
              <div key={x.id} className="hl-stack" style={{ gap: 6 }} data-tr-lang={x.lang}>
                <p
                  className={x.lang === 'ur' ? 'hl-ur' : 'hl-en'}
                  data-hl-text={x.lang}
                  lang={x.lang}
                  dir={x.lang === 'ur' ? 'rtl' : 'ltr'}
                  style={{ margin: 0 }}
                >
                  {x.text}
                </p>
                <span className="hl-cluster hl-muted" style={{ fontSize: 13 }}>
                  <TranslationBadge kind={x.label.kind} label={t(`tr.${x.label.kind}`)} />
                  {x.translator ? <span>{x.translator}</span> : null}
                </span>
              </div>
            ))}
          </div>
        </div>
        <Annotations
          locale={locale}
          entity={{ type: 'hadith', id: h.id }}
          label={h.citation.text}
        />
        <footer className="hl-cluster">
          <HadithActions
            locale={locale}
            hadithId={h.id}
            text={h.matnAr ?? h.textAr}
            citation={h.citation}
            translation={shareTr}
          />
          <ListenButton
            locale={locale}
            item={{
              entity: 'hadith',
              id: h.id,
              title: `${bookTitle} #${h.number}`,
              href: L.hadith(h.id),
              prev: h.prev ?? null,
              next: h.next ?? null,
            }}
          />
        </footer>
      </article>

      {h.footnotes.length ? (
        <section className="section">
          <h2>{t('reader.footnotes')}</h2>
          <ol>
            {h.footnotes.map((f, i) => (
              <li key={i} lang={f.lang ?? 'ar'}>
                {f.text}
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {h.chain.length ? (
        <section className="section">
          <h2>{t('reader.chain')}</h2>
          <ol className="hl-cluster" style={{ listStyle: 'none', padding: 0 }} lang="ar" dir="rtl">
            {h.chain.map((c, i) => (
              <li key={c.position} className="hl-cluster">
                {c.narrator ? (
                  <Link className="hl-chip" href={L.narrator(c.narrator.id)}>
                    {c.narrator.nameAr}
                  </Link>
                ) : isChainName(chainNameKey(c.rawNameAr)) ? (
                  <Link
                    className="hl-chip"
                    href={`${L.narrators()}?name=${encodeURIComponent(chainNameKey(c.rawNameAr))}`}
                  >
                    {c.rawNameAr}
                  </Link>
                ) : (
                  <span className="hl-chip" style={{ cursor: 'default' }}>
                    {c.rawNameAr}
                  </span>
                )}
                {i < h.chain.length - 1 ? (
                  <span aria-hidden className="hl-muted">
                    ←
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
          {h.chainSplit === 'heuristic' ? (
            <p className="hl-muted" style={{ fontSize: 13 }}>
              {t('reader.chainAuto')}
            </p>
          ) : null}
        </section>
      ) : null}

      {h.quranRefs.length ? (
        <section className="section">
          <h2>{t('reader.quranRefs')}</h2>
          <div className="hl-cluster">
            {h.quranRefs.map((r) => {
              const [s, a] = r.split(':').map(Number);
              return (
                <Link key={r} className="hl-citation" href={L.quran(s, a)}>
                  {r}
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}

      <section className="section">
        <h2>{t('reader.citation')}</h2>
        <Card>
          <p style={{ margin: '0 0 8px' }}>
            <CitationChip href={L.hadith(h.id)}>{h.citation.text}</CitationChip>
          </p>
          <p className="hl-muted" style={{ margin: 0, fontSize: 13 }}>
            {h.source.name} · {h.source.license}
            {h.sourceUrl ? (
              <>
                {' · '}
                <UiLink href={h.sourceUrl}>{new URL(h.sourceUrl).hostname}</UiLink>
              </>
            ) : null}
          </p>
        </Card>
      </section>

      {h.related.length ? (
        <section className="section">
          <h2>{t('reader.related')}</h2>
          <ul className="hl-list">
            {h.related.map((r) => (
              <ListRow
                key={r.id}
                href={L.hadith(r.id)}
                title={`${r.excerptAr}…`}
                lang="ar"
                dir="rtl"
                meta={`#${r.number}`}
              />
            ))}
          </ul>
        </section>
      ) : null}

      <Divider />
      <nav className="pager">
        {h.prev ? (
          <ButtonLink href={L.hadith(h.prev)} rel="prev">
            <span className="hl-mirror" aria-hidden>
              ←
            </span>{' '}
            {t('common.prev')}
          </ButtonLink>
        ) : (
          <span />
        )}
        {h.next ? (
          <ButtonLink href={L.hadith(h.next)} rel="next" variant="primary">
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
