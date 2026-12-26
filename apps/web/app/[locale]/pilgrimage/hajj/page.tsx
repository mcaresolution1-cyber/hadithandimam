import { i18n, localeFrom } from '@/lib/i18n';
import { SectionTabs } from '@/components/nav/SectionTabs';
import { ScreenHeader } from '@/components/ScreenHeader';
import { HajjGuide } from '@/components/pilgrimage/HajjGuide';
import { PilgrimTabs } from '@/components/pilgrimage/PilgrimTabs';

type Params = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: Params }) {
  const { t } = i18n(await localeFrom(params));
  return { title: t('pilgrim.hajj') };
}

export default async function Page({ params }: { params: Params }) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  return (
    <div className="hl-column">
      <SectionTabs locale={locale} group="worship" />
      <ScreenHeader title={t('pilgrim.title')} sub={t('pilgrim.sub')} />
      <PilgrimTabs locale={locale} current="hajj" />
      <HajjGuide locale={locale} />
    </div>
  );
}
