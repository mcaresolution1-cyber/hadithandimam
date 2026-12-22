'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { ApiResponse } from '@hl/api-client';
import { unwrap } from '@hl/api-client';
import { browserApi, errorOf } from '@/lib/browser-api';

export type Track = ApiResponse<'listAudio'>['tracks'][number];
type Lang = 'ar' | 'ur' | 'en';

/** What is playing: one hadith, with its neighbours for next/previous. */
export interface AudioItem {
  entity: 'hadith';
  id: number;
  title: string;
  href: string;
  prev: number | null;
  next: number | null;
}

export type AudioStatus = 'idle' | 'loading' | 'generating' | 'ready' | 'none' | 'signin' | 'error';

export const RATES = [0.75, 1, 1.25, 1.5, 2] as const;
export const SLEEP = ['off', '5', '15', '30', '60', 'end'] as const;
export type Sleep = (typeof SLEEP)[number];
export const AUDIO_CACHE = 'hl-audio-v1';

interface Ctx {
  item: AudioItem | null;
  tracks: Track[];
  track: Track | null;
  ttsLangs: Lang[];
  status: AudioStatus;
  error: string | null;
  playing: boolean;
  time: number;
  duration: number;
  rate: number;
  sleep: Sleep;
  sleepLeft: number | null;
  saved: boolean;
  full: boolean;
  play(
    item: AudioItem,
    opts?: { signedIn: boolean; hrefFor: (id: number) => string },
  ): Promise<void>;
  toggle(): void;
  seek(s: number): void;
  skip(by: number): void;
  choose(trackId: number): void;
  generate(lang: Lang): Promise<void>;
  setRate(r: number): void;
  setSleep(s: Sleep): void;
  next(): void;
  prev(): void;
  close(): void;
  setFull(v: boolean): void;
  save(): Promise<void>;
  unsave(): Promise<void>;
}

const AudioCtx = createContext<Ctx | null>(null);

export function useAudio() {
  const v = useContext(AudioCtx);
  if (!v) throw new Error('useAudio outside AudioProvider');
  return v;
}

const store = {
  get(k: string) {
    try {
      return localStorage.getItem(`hl.audio.${k}`);
    } catch {
      return null;
    }
  },
  set(k: string, v: string) {
    try {
      localStorage.setItem(`hl.audio.${k}`, v);
    } catch {
      /* private mode: the setting lasts for this page only */
    }
  },
};

const srcOf = (t: Track) => `/api${t.url}`;

async function sha256(text: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The paragraph on this page that holds the text the track reads (matched by its hash). */
async function findPassage(item: AudioItem, t: Track): Promise<Text | null> {
  if (!t.textHash) return null;
  const card = document.querySelector(`[data-hl-entity="${item.entity}:${item.id}"]`);
  if (!card) return null;
  for (const el of card.querySelectorAll<HTMLElement>(`[data-hl-text="${t.lang}"]`)) {
    const node = [...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE) as Text | undefined;
    if (node && (await sha256((node.textContent ?? '').trim())) === t.textHash) return node;
  }
  return null;
}

type Highlights = { highlights?: Map<string, unknown> };
function highlight(node: Text | null, from?: number, to?: number) {
  const css = globalThis.CSS as unknown as Highlights;
  const H = (globalThis as unknown as { Highlight?: new (r: Range) => unknown }).Highlight;
  if (!css?.highlights || !H) return;
  if (!node || from == null || to == null) return void css.highlights.delete('hl-audio');
  // The passage was trimmed before hashing: shift offsets past leading whitespace.
  const text = node.textContent ?? '';
  const lead = text.length - text.trimStart().length;
  const r = document.createRange();
  r.setStart(node, Math.min(text.length, from + lead));
  r.setEnd(node, Math.min(text.length, to + lead));
  css.highlights.set('hl-audio', new H(r));
}

/**
 * One audio element for the whole app, so playback survives navigation between pages. Holds the
 * queue (the current hadith and its neighbours), speed, sleep timer, follow-along highlighting,
 * Media Session controls and offline copies.
 */
export function AudioProvider({ children }: { children: ReactNode }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [item, setItem] = useState<AudioItem | null>(null);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [trackId, setTrackId] = useState<number | null>(null);
  const [ttsLangs, setTtsLangs] = useState<Lang[]>([]);
  const [status, setStatus] = useState<AudioStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRateState] = useState(1);
  const [sleep, setSleepState] = useState<Sleep>('off');
  const [sleepAt, setSleepAt] = useState<number | null>(null);
  const [sleepLeft, setSleepLeft] = useState<number | null>(null);
  const [saved, setSaved] = useState(false);
  const [full, setFull] = useState(false);
  const ctx = useRef<{ signedIn: boolean; hrefFor: (id: number) => string }>({
    signedIn: false,
    hrefFor: (id) => `/hadith/${id}`,
  });
  const passage = useRef<{ trackId: number; node: Text | null } | null>(null);
  const track = tracks.find((t) => t.id === trackId) ?? null;

  useEffect(() => {
    const r = Number(store.get('rate'));
    if (RATES.includes(r as never)) setRateState(r);
  }, []);

  const load = useCallback(async (it: AudioItem) => {
    const res = await unwrap(
      browserApi().GET('/v1/audio/{entityType}/{id}', {
        params: { path: { entityType: it.entity, id: it.id } },
      }),
    );
    setTracks(res.tracks);
    setTtsLangs(res.tts.available ? (res.tts.langs as Lang[]) : []);
    return res;
  }, []);

  /** Human narration first unless the reader chose otherwise, then their language. */
  const pick = (list: Track[]) => {
    const kind = store.get('kind');
    const lang = store.get('lang');
    return (
      list.find((t) => t.kind === kind && t.lang === lang) ??
      list.find((t) => t.lang === lang) ??
      list.find((t) => t.kind === kind) ??
      list.find((t) => t.kind === 'human') ??
      // The original before a translation, unless the reader chose otherwise.
      list.find((t) => t.lang === 'ar') ??
      list[0] ??
      null
    );
  };

  const start = useCallback((t: Track | null) => {
    setTrackId(t?.id ?? null);
    passage.current = null;
    highlight(null);
    const el = audio.current;
    if (!el || !t) return;
    el.src = srcOf(t);
    el.playbackRate = Number(store.get('rate')) || 1;
    void el.play().catch(() => setPlaying(false));
  }, []);

  const generate = useCallback(
    async (lang: Lang) => {
      if (!item) return;
      if (!ctx.current.signedIn) return setStatus('signin');
      setStatus('generating');
      setError(null);
      try {
        const res = await browserApi().POST('/v1/audio/{entityType}/{id}/tts', {
          params: { path: { entityType: item.entity, id: item.id } },
          body: { lang },
        });
        if (res.error)
          throw Object.assign(new Error(), { status: res.response.status, body: res.error });
        if (res.response.status === 202) {
          // Queued for the workers: check back until the track appears (about two minutes).
          for (let i = 0; i < 40; i++) {
            await new Promise((r) => setTimeout(r, 3000));
            const list = await load(item);
            const made = list.tracks.find((t) => t.kind === 'tts' && t.lang === lang);
            if (made) {
              setStatus('ready');
              return start(made);
            }
          }
          throw new Error('timeout');
        }
        const list = await load(item);
        setStatus('ready');
        start(list.tracks.find((t) => t.id === (res.data as { track: Track }).track.id) ?? null);
      } catch (e) {
        setStatus('error');
        setError(errorOf(e).message);
      }
    },
    [item, load, start],
  );

  const play = useCallback<Ctx['play']>(
    async (it, opts) => {
      if (opts) ctx.current = opts;
      setItem(it);
      setStatus('loading');
      setError(null);
      setTracks([]);
      setTime(0);
      setDuration(0);
      try {
        const res = await load(it);
        const t = pick(res.tracks);
        if (t) {
          setStatus('ready');
          start(t);
          return;
        }
        audio.current?.pause();
        setTrackId(null);
        setStatus(
          res.tts.available && res.tts.langs.length
            ? ctx.current.signedIn
              ? 'none'
              : 'signin'
            : 'none',
        );
      } catch (e) {
        setStatus('error');
        setError(errorOf(e).message);
      }
    },
    [load, start],
  );

  const goto = useCallback(
    async (id: number | null) => {
      if (!id) return;
      try {
        const h = await unwrap(browserApi().GET('/v1/hadith/{id}', { params: { path: { id } } }));
        await play({
          entity: 'hadith',
          id,
          title: `${h.book.title.en ?? h.book.title.ar ?? ''} #${h.number ?? id}`.trim(),
          href: ctx.current.hrefFor(id),
          prev: h.prev ?? null,
          next: h.next ?? null,
        });
      } catch (e) {
        setStatus('error');
        setError(errorOf(e).message);
      }
    },
    [play],
  );

  const next = useCallback(() => void goto(item?.next ?? null), [goto, item]);
  const prev = useCallback(() => void goto(item?.prev ?? null), [goto, item]);

  const close = useCallback(() => {
    audio.current?.pause();
    if (audio.current) audio.current.removeAttribute('src');
    highlight(null);
    setItem(null);
    setTracks([]);
    setTrackId(null);
    setStatus('idle');
    setFull(false);
    setSleepState('off');
    setSleepAt(null);
  }, []);

  // Element events.
  useEffect(() => {
    const el = audio.current;
    if (!el) return;
    const on = {
      play: () => setPlaying(true),
      pause: () => setPlaying(false),
      loadedmetadata: () => setDuration(el.duration || 0),
      durationchange: () => setDuration(el.duration || 0),
      timeupdate: () => setTime(el.currentTime),
      ended: () => {
        setPlaying(false);
        highlight(null);
        if (sleep === 'end') return setSleepState('off');
        if (item?.next) next();
      },
    } as const;
    for (const [k, f] of Object.entries(on)) el.addEventListener(k, f);
    return () => {
      for (const [k, f] of Object.entries(on)) el.removeEventListener(k, f);
    };
  }, [item, next, sleep]);

  // Follow-along: highlight the segment being read when the passage is on this page.
  useEffect(() => {
    if (!item || !track || !track.timings.length) return;
    let cancelled = false;
    const ms = time * 1000;
    const seg = track.timings.find((t) => ms >= t.startMs && ms < t.endMs + 300);
    void (async () => {
      if (passage.current?.trackId !== track.id || !passage.current.node?.isConnected)
        passage.current = { trackId: track.id, node: await findPassage(item, track) };
      if (!cancelled)
        highlight(playing || time > 0 ? passage.current.node : null, seg?.from, seg?.to);
    })();
    return () => {
      cancelled = true;
    };
  }, [item, track, time, playing]);

  // Sleep timer.
  useEffect(() => {
    if (!sleepAt) return setSleepLeft(null);
    const tick = () => {
      const left = Math.max(0, Math.round((sleepAt - Date.now()) / 1000));
      setSleepLeft(left);
      if (left === 0) {
        audio.current?.pause();
        setSleepState('off');
        setSleepAt(null);
      }
    };
    tick();
    const i = setInterval(tick, 1000);
    return () => clearInterval(i);
  }, [sleepAt]);

  // Media Session: lock screen and headset controls.
  useEffect(() => {
    const ms = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined;
    if (!ms || !item) return;
    ms.metadata = new MediaMetadata({
      title: item.title,
      artist: track?.narrator ?? '',
      artwork: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
    });
    const el = audio.current!;
    const handlers: [MediaSessionAction, MediaSessionActionHandler | null][] = [
      ['play', () => void el.play()],
      ['pause', () => el.pause()],
      ['seekbackward', () => (el.currentTime = Math.max(0, el.currentTime - 15))],
      ['seekforward', () => (el.currentTime = Math.min(el.duration || 0, el.currentTime + 15))],
      ['seekto', (d) => d.seekTime != null && (el.currentTime = d.seekTime)],
      ['previoustrack', item.prev ? prev : null],
      ['nexttrack', item.next ? next : null],
    ];
    for (const [a, h] of handlers)
      try {
        ms.setActionHandler(a, h);
      } catch {
        /* action not supported by this browser */
      }
  }, [item, track, next, prev]);

  useEffect(() => {
    const ms = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined;
    if (!ms?.setPositionState || !duration) return;
    try {
      ms.setPositionState({ duration, position: Math.min(time, duration), playbackRate: rate });
    } catch {
      /* ignore invalid states while loading */
    }
  }, [time, duration, rate]);

  // Offline copy of the current track.
  useEffect(() => {
    if (!track || typeof caches === 'undefined') return setSaved(false);
    void caches
      .open(AUDIO_CACHE)
      .then((c) => c.match(srcOf(track)))
      .then((r) => setSaved(!!r))
      .catch(() => setSaved(false));
  }, [track]);

  const value: Ctx = useMemo(
    () => ({
      item,
      tracks,
      track,
      ttsLangs,
      status,
      error,
      playing,
      time,
      duration,
      rate,
      sleep,
      sleepLeft,
      saved,
      full,
      play,
      generate,
      next,
      prev,
      close,
      setFull,
      toggle: () => {
        const el = audio.current;
        if (!el || !track) return;
        if (el.paused) void el.play();
        else el.pause();
      },
      seek: (s) => {
        if (audio.current) audio.current.currentTime = s;
      },
      skip: (by) => {
        const el = audio.current;
        if (el) el.currentTime = Math.max(0, Math.min(el.duration || 0, el.currentTime + by));
      },
      choose: (id) => {
        const t = tracks.find((x) => x.id === id) ?? null;
        if (t) {
          store.set('kind', t.kind);
          store.set('lang', t.lang);
        }
        start(t);
      },
      setRate: (r) => {
        setRateState(r);
        store.set('rate', String(r));
        if (audio.current) audio.current.playbackRate = r;
      },
      setSleep: (s) => {
        setSleepState(s);
        setSleepAt(s === 'off' || s === 'end' ? null : Date.now() + Number(s) * 60_000);
      },
      save: async () => {
        if (!track) return;
        const c = await caches.open(AUDIO_CACHE);
        await c.add(new Request(srcOf(track), { credentials: 'same-origin' }));
        setSaved(true);
      },
      unsave: async () => {
        if (!track) return;
        await (await caches.open(AUDIO_CACHE)).delete(srcOf(track));
        setSaved(false);
      },
    }),
    [
      item,
      tracks,
      track,
      ttsLangs,
      status,
      error,
      playing,
      time,
      duration,
      rate,
      sleep,
      sleepLeft,
      saved,
      full,
      play,
      generate,
      next,
      prev,
      close,
      start,
    ],
  );

  return (
    <AudioCtx.Provider value={value}>
      {children}
      <audio ref={audio} preload="metadata" hidden />
    </AudioCtx.Provider>
  );
}
