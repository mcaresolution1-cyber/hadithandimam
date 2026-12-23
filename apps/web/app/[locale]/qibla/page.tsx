import { HeaderBand } from '@hl/ui';
import { i18n, localeFrom } from '@/lib/i18n';
import { SectionTabs } from '@/components/nav/SectionTabs';
import { QiblaView } from '@/components/worship/QiblaView';

type Params = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: Params }) {
  const { t } = i18n(await localeFrom(params));
  return { title: t('qibla.title') };
}

export default async function Page({ params }: { params: Params }) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  return (
    <div className="hl-column">
      <SectionTabs locale={locale} group="today" />
      <HeaderBand />
      <header className="page-head">
        <h1>{t('qibla.title')}</h1>
        <p className="hl-muted" style={{ margin: 0 }}>
          {t('qibla.intro')}
        </p>
      </header>
      <QiblaView locale={locale} />
    </div>
  );
}
