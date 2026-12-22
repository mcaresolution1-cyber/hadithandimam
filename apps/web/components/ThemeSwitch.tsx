'use client';

import { Segmented } from '@hl/ui/client';
import { translator, type Locale } from '@hl/shared';
import { usePrefs } from './Prefs';

export function ThemeSwitch({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const { prefs, set } = usePrefs();
  return (
    <Segmented
      label={t('theme.label')}
      value={[prefs.theme]}
      onChange={([theme]) => set({ theme: theme! })}
      options={[
        { value: 'auto', label: t('theme.auto') },
        { value: 'light', label: t('theme.light') },
        { value: 'sepia', label: t('theme.sepia') },
        { value: 'dark', label: t('theme.dark') },
      ]}
    />
  );
}
