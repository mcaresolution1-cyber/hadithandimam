import type { Metadata } from 'next';
import { SettingsPage } from '@/components/me/SettingsPage';
import { i18n, localeFrom } from '@/lib/i18n';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  return { title: i18n(await localeFrom(params)).t('settings.title'), robots: { index: false } };
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFrom(params);
  return (
    <div className="hl-column">
      <header className="page-head">
        <h1>{i18n(locale).t('settings.title')}</h1>
      </header>
      <SettingsPage locale={locale} />
    </div>
  );
}
