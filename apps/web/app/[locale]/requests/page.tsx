import Link from 'next/link';
import type { Metadata } from 'next';
import { OfferPdf } from '@/components/contrib/OfferPdf';
import { Requests } from '@/components/contrib/Requests';
import { i18n, localeFrom } from '@/lib/i18n';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  return { title: i18n(await localeFrom(params)).t('req.title') };
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  return (
    <div className="hl-column">
      <header className="page-head">
        <Link className="page-head__eyebrow" href={`/${locale}/library`}>
          {t('nav.library')}
        </Link>
        <h1>{t('req.title')}</h1>
        <p className="hl-muted" style={{ margin: 0 }}>
          {t('req.intro')}
        </p>
      </header>
      <Requests locale={locale} />
      <OfferPdf locale={locale} />
    </div>
  );
}
