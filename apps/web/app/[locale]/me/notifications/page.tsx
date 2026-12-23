import Link from 'next/link';
import type { Metadata } from 'next';
import { NotificationsList } from '@/components/me/Notifications';
import { i18n, localeFrom } from '@/lib/i18n';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  return { title: i18n(await localeFrom(params)).t('notif.title'), robots: { index: false } };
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
        <h1>{t('notif.title')}</h1>
      </header>
      <NotificationsList locale={locale} />
    </div>
  );
}
