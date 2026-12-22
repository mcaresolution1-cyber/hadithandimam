'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { ApiResponse } from '@hl/api-client';
import type { Locale } from '@hl/shared';
import { browserApi } from '@/lib/browser-api';
import { clearLocalAccountData, syncNow, type SyncOutcome } from '@/lib/sync';

export type User = ApiResponse<'getMe'>;

interface SessionValue {
  user: User | null;
  /** True until the first /me answer. */
  loading: boolean;
  sync: SyncOutcome | null;
  refresh: () => Promise<User | null>;
  signOut: (allDevices?: boolean) => Promise<void>;
}

const Ctx = createContext<SessionValue | null>(null);

/**
 * Who is signed in (from the httpOnly cookie, via /me), plus background sync: right after sign-in
 * (merging guest data), whenever something is saved, when the connection returns, and every 5 min.
 */
export function SessionProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [sync, setSync] = useState<SyncOutcome | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    // /session answers 200 for guests too, so a guest page load logs no failed request.
    const { data } = await browserApi()
      .GET('/v1/session')
      .catch(() => ({ data: undefined }));
    const u = data?.user ?? null;
    setUser(u);
    setLoading(false);
    return u;
  }, []);

  const runSync = useCallback(() => {
    void syncNow(locale).then((r) => {
      setSync(r);
      if (!r.ok && r.reason === 'signed-out') setUser(null);
    });
  }, [locale]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!user) return;
    runSync();
    const soon = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(runSync, 1500);
    };
    window.addEventListener('hl:outbox', soon);
    window.addEventListener('online', runSync);
    const every = setInterval(runSync, 5 * 60_000);
    return () => {
      window.removeEventListener('hl:outbox', soon);
      window.removeEventListener('online', runSync);
      clearInterval(every);
    };
  }, [user, runSync]);

  const signOut = useCallback(async (allDevices = false) => {
    await browserApi().POST('/v1/auth/logout', { body: { allDevices } });
    await clearLocalAccountData();
    setUser(null);
  }, []);

  return <Ctx.Provider value={{ user, loading, sync, refresh, signOut }}>{children}</Ctx.Provider>;
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession outside SessionProvider');
  return v;
}
