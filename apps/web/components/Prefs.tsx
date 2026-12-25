'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
  useRef,
} from 'react';
import { usePathname } from 'next/navigation';
import type { Prefs } from '@/lib/prefs';
import { readingVars } from '@/lib/reading-vars';

const Ctx = createContext<{ prefs: Prefs; set: (p: Partial<Prefs>) => void } | null>(null);

/** Client side of the preferences cookie: updates <html> at once and persists for the server. */
export function PrefsProvider({ initial, children }: { initial: Prefs; children: ReactNode }) {
  const [prefs, setPrefs] = useState(initial);
  // The latest prefs, so `set` can apply and persist synchronously: a caller may refresh the
  // server render right after, and the server reads the cookie.
  const current = useRef(initial);
  const set = useCallback((patch: Partial<Prefs>) => {
    const next = { ...current.current, ...patch };
    current.current = next;
    const html = document.documentElement;
    if (next.theme === 'auto') html.removeAttribute('data-theme');
    else html.setAttribute('data-theme', next.theme);
    html.setAttribute('data-urdu-font', next.urduFont);
    html.setAttribute('data-langs', next.langs.join(' '));
    html.setAttribute('data-view', next.view);
    html.setAttribute('data-isnad', next.isnad);
    html.setAttribute('data-translit', next.translit ? 'on' : 'off');
    openChains(next.isnad === 'open');
    for (const [k, v] of Object.entries(readingVars(next))) html.style.setProperty(k, v);
    document.cookie = `hl_prefs=${encodeURIComponent(JSON.stringify(next))}; path=/; max-age=31536000; samesite=lax`;
    setPrefs(next);
  }, []);
  return <Ctx.Provider value={{ prefs, set }}>{children}</Ctx.Provider>;
}

/** Opens (or closes) every "show chain" on the page, for the "always show the isnad" setting. */
function openChains(open: boolean) {
  document.querySelectorAll<HTMLDetailsElement>('details.hl-isnad').forEach((d) => (d.open = open));
}

/** Keeps chains open on pages reached later, while "always show" is on. */
export function IsnadOpener() {
  const { prefs } = usePrefs();
  const path = usePathname();
  useEffect(() => {
    if (prefs.isnad !== 'open') return;
    openChains(true);
    // Chapters load more hadith as the reader scrolls; open those too.
    const mo = new MutationObserver(() => openChains(true));
    mo.observe(document.body, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [prefs.isnad, path]);
  return null;
}

export function usePrefs() {
  const c = useContext(Ctx);
  if (!c) throw new Error('usePrefs outside PrefsProvider');
  return c;
}
