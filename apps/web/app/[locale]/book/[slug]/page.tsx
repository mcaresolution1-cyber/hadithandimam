import type { Metadata } from 'next';
import { BookCover, ButtonLink, Card, Divider, ListRow, TranslationBadge, UiLink } from '@hl/ui';
import { api, load } from '@/lib/api';
import { i18n, localeFrom, pickTitle } from '@/lib/i18n';
import { links } from '@/lib/links';
import { DownloadButton } from '@/components/DownloadButton';
import { BADGE_KIND } from '@/components/pdf/PdfReader';
import { coverSrc } from '@/lib/cover';

type Params = Promise<{ locale: string; slug: string }>;

async function getBook(slug: string) {
  return load(api.GET('/v1/books/{slug}', { params: { path: { slug } } }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = await localeFrom(params);
  const b = await getBook((await params).slug);
  return {
    title: pickTitle(b.title, locale).text,
    description: [b.title.ar, b.author?.name.en].filter(Boolean).join(' · '),
  };
}

export default async function BookPage({ params }: { params: Params }) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const L = links(locale);
  const b = await getBook((await params).slug);
  const title = pickTitle(b.title, locale);
  const firstVol = b.volumes[0];
  const start = firstVol
    ? b.kind === 'text'
      ? firstVol.pageCount
        ? L.page(b.slug, firstVol.number, 1)
        : L.volume(b.slug, firstVol.number)
      : L.volume(b.slug, firstVol.number)
    : null;
  const totalHadith = b.volumes.flatMap((v) => v.sections).reduce((n, s) => n + s.hadithCount, 0);
  return (
    <div className="hl-column">
      <div className="book-hero" style={{ marginTop: 24 }}>
        <BookCover
          slug={b.slug}
          titleAr={b.title.ar}
          titleEn={b.title.en}
          imageUrl={coverSrc(b.coverUrl)}
        />
        <div className="hl-stack" style={{ gap: 12 }}>
          <h1 lang={title.lang} style={{ margin: 0 }}>
            {title.text}
          </h1>
          {b.title.ar && title.lang !== 'ar' ? (
            <p className="hl-ar" lang="ar" dir="rtl" style={{ margin: 0, fontSize: 24 }}>
              {b.title.ar}
            </p>
          ) : null}
          {b.author ? (
            <p className="hl-muted" style={{ margin: 0 }}>
              {pickTitle(b.author.name, locale).text}
            </p>
          ) : null}
          <div className="hl-cluster">
            {start ? (
              <ButtonLink variant="primary" href={start}>
                {t('book.start')}
              </ButtonLink>
            ) : b.pdfs[0] ? (
              <ButtonLink variant="primary" href={L.pdf(b.pdfs[0].id)}>
                {t('pdf.read')}
              </ButtonLink>
            ) : null}
            <DownloadButton
              locale={locale}
              slug={b.slug}
              title={title.text}
              version={b.contentVersion}
              volumes={b.volumes.map((v) => v.number)}
            />
          </div>
        </div>
      </div>

      <Divider />

      <dl className="meta-grid">
        {totalHadith ? (
          <>
            <dt>{t('book.hadith')}</dt>
            <dd>{new Intl.NumberFormat(locale).format(totalHadith)}</dd>
          </>
        ) : null}
        {b.translators.length ? (
          <>
            <dt>{t('book.translators')}</dt>
            <dd>
              {b.translators.map((x) => (
                <div key={`${x.lang}-${x.translator}`}>
                  {x.translator}{' '}
                  <span className="hl-muted">({t(`lang.${x.lang as 'en' | 'ur'}`)})</span>
                </div>
              ))}
            </dd>
          </>
        ) : null}
        <dt>{t('book.source')}</dt>
        <dd>
          {b.source.url ? <UiLink href={b.source.url}>{b.source.name}</UiLink> : b.source.name}
        </dd>
        <dt>{t('book.licence')}</dt>
        <dd>{b.license}</dd>
      </dl>
      {b.source.attribution ? (
        <p className="hl-muted" style={{ fontSize: 13 }}>
          {b.source.attribution}
        </p>
      ) : null}

      {b.pdfs.length ? (
        <section className="section pdf-list">
          <h2>{t('pdf.section')}</h2>
          <Card>
            <ul className="hl-list">
              {b.pdfs.map((p) => (
                <ListRow
                  key={p.id}
                  href={L.pdf(p.id)}
                  title={
                    [p.volume ? `${t('book.volume')} ${p.volume}` : null, p.edition]
                      .filter(Boolean)
                      .join(' · ') || t('pdf.read')
                  }
                  subtitle={
                    <TranslationBadge kind={BADGE_KIND[p.text]} label={t(`pdf.badge.${p.text}`)} />
                  }
                  meta={`${p.pages} ${t('book.pages')}`}
                />
              ))}
            </ul>
          </Card>
        </section>
      ) : null}

      {b.volumes.length ? (
        <section className="section">
          <h2>{b.volumes.length > 1 ? t('book.volumes') : t('book.contents')}</h2>
          <Card>
            <ul className="hl-list">
              {b.volumes.map((v) => (
                <ListRow
                  key={v.id}
                  href={L.volume(b.slug, v.number)}
                  title={`${t('book.volume')} ${v.number}`}
                  subtitle={v.sections
                    .map((s) => pickTitle(s.title, locale).text)
                    .filter(Boolean)
                    .slice(0, 3)
                    .join(' · ')}
                  meta={
                    b.kind === 'text'
                      ? `${v.pageCount} ${t('book.pages')}`
                      : `${v.sections.reduce((n, s) => n + s.hadithCount, 0)} ${t('book.hadith')}`
                  }
                />
              ))}
            </ul>
          </Card>
        </section>
      ) : null}
    </div>
  );
}
