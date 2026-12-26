import { api, load } from '@/lib/api';
import { i18n, localeFrom, pickTitle } from '@/lib/i18n';
import { SectionTabs } from '@/components/nav/SectionTabs';
import { ScreenHeader } from '@/components/ScreenHeader';
import { PilgrimTabs } from '@/components/pilgrimage/PilgrimTabs';
import { ZiyaratPlaces } from '@/components/pilgrimage/ZiyaratPlaces';

type Params = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: Params }) {
  const { t } = i18n(await localeFrom(params));
  return { title: t('pilgrim.places') };
}

export default async function Page({ params }: { params: Params }) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  // Titles of the ziyarat in the library, so each shrine links to what is read there.
  let titles: Record<string, string> = {};
  try {
    const { items } = await load(
      api.GET('/v1/duas', { params: { query: { category: 'ziyarat' } } }),
    );
    titles = Object.fromEntries(items.map((d) => [d.slug, pickTitle(d.title, locale).text]));
  } catch {
    /* the places still show, without links to texts */
  }
  return (
    <div className="hl-column">
      <SectionTabs locale={locale} group="worship" />
      <ScreenHeader title={t('pilgrim.title')} sub={t('pilgrim.sub')} />
      <PilgrimTabs locale={locale} current="places" />
      <ZiyaratPlaces locale={locale} titles={titles} />
    </div>
  );
}
