import type { Metadata } from 'next';
import { Card, HeaderBand } from '@hl/ui';
import { api, load } from '@/lib/api';
import { i18n, localeFrom } from '@/lib/i18n';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  return { title: i18n(await localeFrom(params)).t('sources.title') };
}

/** The licence register: what each source is, its licence, and how many of its books are published. */
export default async function SourcesPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const { items } = await load(api.GET('/v1/sources'));
  return (
    <div className="hl-column">
      <HeaderBand />
      <header className="page-head">
        <h1>{t('sources.title')}</h1>
        <p className="hl-muted" style={{ margin: 0 }}>
          {t('sources.intro')}
        </p>
      </header>
      <div className="hl-stack">
        {items
          .filter((s) => s.permissionStatus === 'cleared')
          .map((s) => (
            <Card key={s.key}>
              <h2 style={{ marginTop: 0, fontSize: 18 }}>
                {s.url ? (
                  <a href={s.url} rel="noopener">
                    {s.name}
                  </a>
                ) : (
                  s.name
                )}
              </h2>
              <dl className="meta-grid">
                <dt>{t('book.licence')}</dt>
                <dd>{s.license}</dd>
                <dt>{t('library.title')}</dt>
                <dd>{t('sources.books', { n: s.publishedBooks })}</dd>
              </dl>
              {s.attribution ? (
                <p className="hl-muted" style={{ fontSize: 13, marginBottom: 0 }}>
                  {s.attribution}
                </p>
              ) : null}
            </Card>
          ))}
      </div>
    </div>
  );
}
