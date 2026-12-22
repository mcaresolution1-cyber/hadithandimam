'use client';

import { useEffect, useRef } from 'react';
import { browserApi } from '@/lib/browser-api';
import type { Prefs } from '@/lib/prefs';
import { usePrefs } from './Prefs';
import { useSession } from './Session';

const BASE_AR = 26;

/**
 * Keeps reading preferences (a cookie, so pages render right on first paint) in step with the
 * account: on sign-in the account's settings win if they were ever changed; later changes on
 * this device are saved to the account.
 */
export function SettingsSync() {
  const { user } = useSession();
  const { prefs, set } = usePrefs();
  const ready = useRef(false);
  const last = useRef<string>('');

  useEffect(() => {
    ready.current = false;
    if (!user) return;
    void browserApi()
      .GET('/v1/me/settings')
      .then(({ data: s }) => {
        if (s && Date.parse(s.updatedAt) - Date.parse(user.createdAt) > 10_000) {
          const patch: Partial<Prefs> = {};
          if (['auto', 'light', 'sepia', 'dark'].includes(s.theme))
            patch.theme = s.theme as Prefs['theme'];
          if (['stacked', 'parallel', 'interlinear', 'single'].includes(s.layout))
            patch.view = s.layout as Prefs['view'];
          if (s.translationsShown.length)
            patch.langs = s.translationsShown.filter((l): l is 'ar' | 'ur' | 'en' =>
              ['ar', 'ur', 'en'].includes(l),
            );
          if (s.fontUr === 'nastaliq' || s.fontUr === 'naskh') patch.urduFont = s.fontUr;
          patch.scale = Math.min(1.6, Math.max(0.7, Math.round((s.sizeAr / BASE_AR) * 20) / 20));
          set(patch);
        }
        ready.current = true;
      });
  }, [user?.id]);

  useEffect(() => {
    if (!user || !ready.current) return;
    const body = {
      theme: prefs.theme,
      layout: prefs.view,
      translationsShown: prefs.langs,
      fontUr: prefs.urduFont,
      sizeAr: Math.round(BASE_AR * prefs.scale),
    };
    const key = JSON.stringify(body);
    if (key === last.current) return;
    last.current = key;
    const id = setTimeout(() => void browserApi().PUT('/v1/me/settings', { body }), 800);
    return () => clearTimeout(id);
  }, [prefs, user]);

  return null;
}
