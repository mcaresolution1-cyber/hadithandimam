import Link from 'next/link';
import { Moon } from 'lucide-react';
import { HeaderBand, ListRow } from '@hl/ui';
import { api, load } from '@/lib/api';
import { i18n, localeFrom } from '@/lib/i18n';
import { links } from '@/lib/links';
import { SectionTabs } from '@/components/nav/SectionTabs';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { title: i18n(await localeFrom(params)).t('nav.quran') };
}

export default async function QuranPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const L = links(locale);
  const { items } = await load(api.GET('/v1/quran/surahs'));
  return (
    <div className="hl-column hl-column--wide">
      <SectionTabs locale={locale} group="worship" />
      <HeaderBand />
      <header className="page-head">
        <h1>{t('quran.surahs')}</h1>
      </header>
      <Link href={`/${locale}/sleep`} prefetch className="sleep-card">
        <Moon size={26} strokeWidth={1.5} aria-hidden />
        <span>
          <strong>{t('sleep.card')}</strong>
          <small>{t('sleep.cardSub')}</small>
        </span>
      </Link>
      <ul className="hl-list">
        {items.map((s) => (
          <ListRow
            key={s.number}
            href={L.quran(s.number)}
            leading={
              <span
                className="hl-muted"
                style={{ width: 32, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}
              >
                {s.number}
              </span>
            }
            title={locale === 'en' ? (s.name.en ?? s.name.ar) : s.name.ar}
            lang={locale === 'en' ? 'en' : 'ar'}
            subtitle={`${s.revelationPlace === 'Medinan' ? t('quran.medinan') : t('quran.meccan')} · ${s.ayahCount} ${t('quran.ayahs')}`}
            meta={
              <span className="hl-quran" lang="ar" style={{ fontSize: 22 }}>
                {s.name.ar}
              </span>
            }
          />
        ))}
      </ul>
    </div>
  );
}
