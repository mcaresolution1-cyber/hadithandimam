'use client';

import { useEffect, useRef } from 'react';
import { browserApi } from '@/lib/browser-api';
import type { Prefs } from '@/lib/prefs';
import { usePrefs } from './Prefs';
import { useSession } from './Session';

/** Desktop base sizes (tokens.css); the account stores sizes in px against these. */
const BASE_AR = 26;
const BASE_UR = 22;
const BASE_EN = 19;
const step = (v: number, min = 0.7, max = 1.6) =>
  Math.min(max, Math.max(min, Math.round(v * 20) / 20));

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
          // Arabic carries the overall size; Urdu and English are relative to it.
          const scale = step(s.sizeAr / BASE_AR);
          patch.scale = scale;
          patch.scaleAr = 1;
          patch.scaleUr = step(s.sizeUr / BASE_UR / scale);
          patch.scaleEn = step(s.sizeEn / BASE_EN / scale);
          patch.leading = step(s.lineSpacing / 2, 0.85, 1.4);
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
      sizeAr: Math.round(BASE_AR * prefs.scale * prefs.scaleAr),
      sizeUr: Math.round(BASE_UR * prefs.scale * prefs.scaleUr),
      sizeEn: Math.round(BASE_EN * prefs.scale * prefs.scaleEn),
      lineSpacing: Math.round(2 * prefs.leading * 100) / 100,
    };
    const key = JSON.stringify(body);
    if (key === last.current) return;
    last.current = key;
    const id = setTimeout(() => void browserApi().PUT('/v1/me/settings', { body }), 800);
    return () => clearTimeout(id);
  }, [prefs, user]);

  return null;
}
