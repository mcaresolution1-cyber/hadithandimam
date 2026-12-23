'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Settings2 } from 'lucide-react';
import { Button } from '@hl/ui';
import { BottomSheet, Segmented } from '@hl/ui/client';
import { translator, type Locale } from '@hl/shared';
import { usePrefs } from './Prefs';
import { ThemeSwitch } from './ThemeSwitch';

/** "Aa" button opening the reading settings: languages, view, size, theme. */
export function ReaderControls({ locale, quran = false }: { locale: Locale; quran?: boolean }) {
  const t = translator(locale);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button icon variant="ghost" aria-label={t('reader.view')} onClick={() => setOpen(true)}>
        <Settings2 size={20} strokeWidth={1.5} aria-hidden />
      </Button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title={t('reader.view')}>
        <ReadingSettings locale={locale} quran={quran} />
      </BottomSheet>
    </>
  );
}

/** Languages, view, text size, Urdu font and theme. Used in the reader sheet and on Settings. */
export function ReadingSettings({ locale, quran = false }: { locale: Locale; quran?: boolean }) {
  const t = translator(locale);
  const router = useRouter();
  const { prefs, set } = usePrefs();
  return (
    <div className="hl-stack">
      <h3>{t('reader.languages')}</h3>
      <Segmented
        label={t('reader.languages')}
        multiple
        value={prefs.langs}
        onChange={(langs) => set({ langs })}
        options={[
          { value: 'ar', label: t('lang.ar') },
          { value: 'ur', label: t('lang.ur') },
          { value: 'en', label: t('lang.en') },
        ]}
      />
      {quran ? (
        <>
          <h3>{t('quran.script')}</h3>
          <Segmented
            label={t('quran.script')}
            value={[prefs.script]}
            onChange={([script]) => {
              set({ script: script! });
              // The script is chosen on the server: re-render in place, without a reload.
              router.refresh();
            }}
            options={[
              { value: 'uthmani', label: t('quran.uthmani') },
              { value: 'indopak', label: t('quran.indopak') },
            ]}
          />
        </>
      ) : (
        <>
          <h3>{t('reader.view')}</h3>
          <Segmented
            label={t('reader.view')}
            value={[prefs.view]}
            onChange={([view]) => set({ view: view! })}
            options={[
              { value: 'stacked', label: t('reader.stacked') },
              { value: 'parallel', label: t('reader.parallel') },
              { value: 'interlinear', label: t('reader.interlinear') },
              { value: 'single', label: t('reader.single') },
            ]}
          />
        </>
      )}
      <h3>
        <label htmlFor="hl-size">{t('reader.textSize')}</label>
      </h3>
      <input
        id="hl-size"
        type="range"
        min={0.7}
        max={1.6}
        step={0.05}
        value={prefs.scale}
        onChange={(e) => set({ scale: Number(e.target.value) })}
        style={{ width: '100%', accentColor: 'var(--hl-primary)' }}
      />
      <h3>{t('settings.urduFont')}</h3>
      <Segmented
        label={t('settings.urduFont')}
        value={[prefs.urduFont]}
        onChange={([urduFont]) => set({ urduFont: urduFont! })}
        options={[
          { value: 'nastaliq', label: t('settings.nastaliq') },
          { value: 'naskh', label: t('settings.naskh') },
        ]}
      />
      <h3>{t('theme.label')}</h3>
      <ThemeSwitch locale={locale} />
    </div>
  );
}
