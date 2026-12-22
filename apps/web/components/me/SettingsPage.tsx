'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Trash2 } from 'lucide-react';
import { Button, Card, ChipLink, EmptyState, ListRow } from '@hl/ui';
import { LOCALES, translator, type Locale } from '@hl/shared';
import { listPacks, removePack } from '@/lib/offline';
import type { PackRecord } from '@/lib/local-db';
import { ReadingSettings } from '../ReaderControls';

const NAMES: Record<Locale, string> = { en: 'English', ur: 'اردو', ar: 'العربية' };

function size(bytes: number, locale: Locale) {
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(bytes / 1_048_576)} MB`;
}

export function SettingsPage({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const path = usePathname() ?? `/${locale}/settings`;
  const [packs, setPacks] = useState<PackRecord[] | null>(null);
  const [quota, setQuota] = useState<{ usage: number; quota: number } | null>(null);
  useEffect(() => {
    void listPacks().then(setPacks);
    void navigator.storage
      ?.estimate?.()
      .then((e) => setQuota({ usage: e.usage ?? 0, quota: e.quota ?? 0 }));
  }, []);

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
      <section className="section" id="storage">
        <h2>{t('settings.storage')}</h2>
        {quota ? (
          <p className="hl-muted" style={{ marginTop: 0 }}>
            {size(quota.usage, locale)} / {size(quota.quota, locale)}
          </p>
        ) : null}
        {packs && packs.length === 0 ? <EmptyState title={t('me.empty.downloads')} /> : null}
        <ul className="hl-list">
          {(packs ?? []).map((p) => (
            <ListRow
              key={p.key}
              title={<a href={`/${locale}/book/${p.slug}`}>{p.title}</a>}
              subtitle={`${size(p.bytes, locale)} · v${p.version} · ${new Date(p.savedAt).toLocaleDateString(locale)}`}
              meta={
                <Button
                  icon
                  size="sm"
                  variant="ghost"
                  aria-label={t('common.delete')}
                  onClick={async () => {
                    await removePack(p.key);
                    setPacks((x) => (x ?? []).filter((y) => y.key !== p.key));
                  }}
                >
                  <Trash2 size={18} strokeWidth={1.5} aria-hidden />
                </Button>
              }
            />
          ))}
        </ul>
      </section>
      <section className="section">
        <h2>{t('settings.about')}</h2>
        <p>
          <a href={`/${locale}/sources`}>{t('settings.credits')}</a>
        </p>
      </section>
    </>
  );
}
