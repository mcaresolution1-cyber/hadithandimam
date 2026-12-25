import { EmptyState, HeaderBand, ListRow } from '@hl/ui';
import { api, load } from '@/lib/api';
import { i18n, localeFrom, pickTitle } from '@/lib/i18n';
import { links } from '@/lib/links';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { title: i18n(await localeFrom(params)).t('pdfs.title') };
}

/** Every readable PDF: scanned or born-digital editions, with how their text was obtained. */
export default async function PdfsPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const L = links(locale);
  const { items } = await load(api.GET('/v1/pdfs', {}));
  return (
    <div className="hl-column hl-column--wide">
      <HeaderBand />
      <header className="page-head">
        <h1>{t('pdfs.title')}</h1>
        <p className="hl-muted" style={{ margin: 0 }}>
          {t('pdfs.intro')}
        </p>
      </header>
      {items.length === 0 ? (
        <EmptyState title={t('pdfs.empty')} />
      ) : (
        <ul className="hl-list">
          {items.map((f) => {
            const title = pickTitle(f.book.title, locale);
            const bits = [
              f.volume != null ? t('pdfs.volume', { n: f.volume }) : null,
              t('pdfs.pages', { n: f.pages }),
              f.hasTextLayer ? t('pdfs.textLayer') : t('pdfs.ocr'),
              f.status === 'review' ? t('pdfs.inReview') : null,
              f.edition,
            ].filter(Boolean);
            return (
              <ListRow
                key={f.id}
                href={L.pdf(f.id)}
                title={title.text}
                lang={title.lang}
                subtitle={bits.join(' · ')}
                meta={f.license ?? undefined}
              />
            );
          })}
        </ul>
      )}
    </div>
  );
}
