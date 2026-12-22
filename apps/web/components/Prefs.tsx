'use client';

import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import type { Prefs } from '@/lib/prefs';

const Ctx = createContext<{ prefs: Prefs; set: (p: Partial<Prefs>) => void } | null>(null);

/** Client side of the preferences cookie: updates <html> at once and persists for the server. */
export function PrefsProvider({ initial, children }: { initial: Prefs; children: ReactNode }) {
  const [prefs, setPrefs] = useState(initial);
  const set = useCallback((patch: Partial<Prefs>) => {
    setPrefs((p) => {
      const next = { ...p, ...patch };
      const html = document.documentElement;
      if (next.theme === 'auto') html.removeAttribute('data-theme');
      else html.setAttribute('data-theme', next.theme);
      html.setAttribute('data-urdu-font', next.urduFont);
      html.setAttribute('data-langs', next.langs.join(' '));
      html.setAttribute('data-view', next.view);
      html.style.setProperty('--hl-reading-scale', String(next.scale));
      document.cookie = `hl_prefs=${encodeURIComponent(JSON.stringify(next))}; path=/; max-age=31536000; samesite=lax`;
      return next;
    });
  }, []);
  return <Ctx.Provider value={{ prefs, set }}>{children}</Ctx.Provider>;
}

export function usePrefs() {
  const c = useContext(Ctx);
  if (!c) throw new Error('usePrefs outside PrefsProvider');
  return c;
}
