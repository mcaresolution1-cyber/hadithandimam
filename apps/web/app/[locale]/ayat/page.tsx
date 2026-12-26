import { i18n, localeFrom } from '@/lib/i18n';
import { SectionTabs } from '@/components/nav/SectionTabs';
import { ScreenHeader } from '@/components/ScreenHeader';
import { AyatView } from '@/components/worship/AyatView';

type Params = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: Params }) {
  const { t } = i18n(await localeFrom(params));
  return { title: t('ayat.title') };
}

export default async function Page({ params }: { params: Params }) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  return (
    <div className="hl-column">
      <SectionTabs locale={locale} group="today" />
      <ScreenHeader title={t('ayat.title')} sub={t('ayat.sub')} />
      <AyatView locale={locale} />
    </div>
  );
}
