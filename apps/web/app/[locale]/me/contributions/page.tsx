import Link from 'next/link';
import type { Metadata } from 'next';
import { Contributions } from '@/components/contrib/Contributions';
import { i18n, localeFrom } from '@/lib/i18n';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  return { title: i18n(await localeFrom(params)).t('contrib.mine'), robots: { index: false } };
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  return (
    <div className="hl-column">
      <header className="page-head">
        <Link className="page-head__eyebrow" href={`/${locale}/me`}>
          {t('me.title')}
        </Link>
        <h1>{t('contrib.mine')}</h1>
        <p className="hl-muted" style={{ margin: 0 }}>
          {t('contrib.reviewFirst')}
        </p>
      </header>
      <Contributions locale={locale} />
    </div>
  );
}
