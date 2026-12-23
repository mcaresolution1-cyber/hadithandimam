import { HeaderBand } from '@hl/ui';
import { i18n, localeFrom } from '@/lib/i18n';
import { SectionTabs } from '@/components/nav/SectionTabs';
import { PrayerTimesView } from '@/components/worship/PrayerTimesView';

type Params = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: Params }) {
  const { t } = i18n(await localeFrom(params));
  return { title: t('prayer.title') };
}

export default async function Page({ params }: { params: Params }) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  return (
    <div className="hl-column">
      <SectionTabs locale={locale} group="today" />
      <HeaderBand />
      <header className="page-head">
        <h1>{t('prayer.title')}</h1>
        <p className="hl-muted" style={{ margin: 0 }}>
          {t('prayer.intro')}
        </p>
      </header>
      <PrayerTimesView locale={locale} />
    </div>
  );
}
