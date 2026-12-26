'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Card, ChipLink } from '@hl/ui';
import { LOCALES, translator, type Locale } from '@hl/shared';
import { Downloads } from '../pwa/Downloads';
import { PushToggle } from '../pwa/PushToggle';
import { ReadingSettings } from '../ReaderControls';
import { ClockSetting } from '../worship/SalahParts';

const NAMES: Record<Locale, string> = { en: 'English', ur: 'اردو', ar: 'العربية' };

export function SettingsPage({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const path = usePathname() ?? `/${locale}/settings`;

  return (
    <>
      <section className="section">
        <h2>{t('settings.language')}</h2>
        <div className="hl-cluster">
          {LOCALES.map((l) => (
            <ChipLink
              key={l}
              lang={l}
              href={path.replace(/^\/(en|ur|ar)/, `/${l}`)}
              pressed={l === locale}
              onClick={() => {
                document.cookie = `hl_locale=${l}; path=/; max-age=31536000; samesite=lax`;
              }}
            >
              {NAMES[l]}
            </ChipLink>
          ))}
        </div>
      </section>
      <section className="section">
        <h2>{t('onboarding.prefs')}</h2>
        <Card>
          <ReadingSettings locale={locale} />
        </Card>
      </section>
      <section className="section">
        <h2>{t('settings.time')}</h2>
        <Card>
          <ClockSetting locale={locale} />
        </Card>
      </section>
      <section className="section" id="storage">
        <h2>{t('settings.storage')}</h2>
        <Downloads locale={locale} />
      </section>
      <section className="section">
        <h2>{t('offline.notify')}</h2>
        <PushToggle locale={locale} />
      </section>
      <section className="section">
        <h2>{t('settings.about')}</h2>
        <p>
          <Link href={`/${locale}/sources`}>{t('settings.credits')}</Link>
        </p>
      </section>
    </>
  );
}
