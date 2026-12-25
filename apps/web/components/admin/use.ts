'use client';

import { useCallback, useEffect, useState } from 'react';
import { useToast } from '@hl/ui/client';
import { unwrap } from '@hl/api-client';
import { errorOf } from '@/lib/browser-api';

/** Load-on-mount with reload, for admin lists. */
export function useLoad<T>(fn: () => Promise<{ data?: T }>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const reload = useCallback(async () => {
    const r = await fn();
    setData(r.data ?? null);
  }, deps);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { data, setData, reload };
}

/** Runs an API write, toasting the API's message when it fails. Returns the data or null. */
export function useAct() {
  const toast = useToast();
  return async <T>(p: Promise<{ data?: T; error?: unknown; response: Response }>, ok?: string) => {
    try {
      const data = await unwrap(p);
      if (ok) toast(ok);
      return data;
    } catch (err) {
      toast(errorOf(err).message);
      return null;
    }
  };
}
