import { HeaderBand } from '@hl/ui';
import { api, load } from '@/lib/api';
import { i18n, localeFrom } from '@/lib/i18n';
import { SleepMode } from '@/components/audio/SleepMode';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { title: i18n(await localeFrom(params)).t('sleep.title') };
}

/** Sleep: a surah recited through to the end, with rain or other soft sounds and a timer. */
export default async function SleepPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const { items } = await load(api.GET('/v1/quran/surahs'));
  return (
    <div className="hl-column sleep">
      <HeaderBand />
      <header className="page-head">
        <h1>{t('sleep.title')}</h1>
        <p className="hl-muted">{t('sleep.lede')}</p>
      </header>
      <SleepMode
        locale={locale}
        surahs={items.map((s) => ({
          number: s.number,
          name: s.name.en ?? s.name.ar ?? String(s.number),
          ar: s.name.ar ?? '',
          count: s.ayahCount,
        }))}
      />
    </div>
  );
}
