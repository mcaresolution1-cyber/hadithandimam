'use client';

import { useEffect, useState } from 'react';

/**
 * Whether the server voice works right now (GET /v1/audio/tts/status). Asked once per page load
 * and shared; null until known. Listen on duas, hadith and books depends on it; the Quran's
 * recordings do not.
 */
let asked: Promise<boolean> | null = null;
let known: boolean | null = null;

export function serverVoice(): Promise<boolean> {
  asked ??= fetch('/api/v1/audio/tts/status', { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : { serverVoice: false }))
    .then((b: { serverVoice?: boolean }) => (known = !!b.serverVoice))
    .catch(() => (known = false));
  return asked;
}

export function useServerVoice(): boolean | null {
  const [ok, setOk] = useState<boolean | null>(known);
  useEffect(() => {
    let live = true;
    void serverVoice().then((v) => live && setOk(v));
    return () => {
      live = false;
    };
  }, []);
  return ok;
}
