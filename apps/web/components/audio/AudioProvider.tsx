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
import { AmbienceLoop, ambienceUrl, type Ambience, type Level } from '@/lib/ambience';
import { QARIS, qariById, recitationUrls } from '@/lib/qari';
import { deviceVoices, speak, speechSupported, voiceFor, type Speaking } from './speech';

export type Track = ApiResponse<'listAudio'>['tracks'][number];
export type Lang = 'ar' | 'ur' | 'en';

export type Voice = { id: string; label: string };

/** Where a Quran recitation is: surah, ayah, and how many ayahs the surah has. */
export interface Recite {
  surah: number;
  ayah: number;
  count: number;
  /** Surah name for the title ("Al-Baqarah"). */
  name: string;
  /** The surah page, without a fragment. */
  href: string;
}

/** What is playing: one hadith, dua or ayah, with its neighbours for next/previous. */
export interface AudioItem {
  entity: 'hadith' | 'ayah' | 'dua';
  id: number;
  title: string;
  href: string;
  prev: number | null;
  next: number | null;
  /** The text on the page, for the device's own voice when there is no recording. */
  texts?: Partial<Record<Lang, string>>;
  /** For an ayah: recite it with a human Qari, then carry on through the surah. */
  recite?: Recite;
}

/** Rejects after `ms`: no audio request may leave the player waiting for ever. */
function within<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'timeout' })), ms),
    ),
  ]);
}
const LIST_MS = 12_000;
const TTS_MS = 45_000;
const START_MS = 15_000;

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
  /** Server voices per language (first is the default); empty when the server has no choice. */
  voices: Partial<Record<Lang, Voice[]>>;
  voiceOf(lang: Lang): string | undefined;
  /** Chooses a voice and, when that language is playing, reads it again in the new voice. */
  setVoice(lang: Lang, id: string): void;
  /** The chosen Qari (see lib/qari). */
  qari: string;
  setQari(id: string): void;
  /** Reading with the device's own voice (no recording, no server speech). */
  device: { lang: Lang; voice: string } | null;
  /** Languages the device can read this passage in. */
  deviceLangs: Lang[];
  status: AudioStatus;
  error: string | null;
  playing: boolean;
  time: number;
  duration: number;
  rate: number;
  sleep: Sleep;
  sleepLeft: number | null;
  /** Rain or other ambience under the recitation (Sleep mode); null when off. */
  ambience: Ambience | null;
  level: Level;
  /** Start the surah again when it ends. */
  repeat: boolean;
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
  speakDevice(lang?: Lang): Promise<void>;
  retry(): void;
  setRate(r: number): void;
  setSleep(s: Sleep): void;
  setAmbience(a: Ambience | null): void;
  setLevel(l: Level): void;
  setRepeat(v: boolean): void;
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

const srcOf = (t: Track) => (/^https?:/.test(t.url) ? t.url : `/api${t.url}`);

/** A Qari's recitation of one ayah, shaped like a track so the player treats it the same. */
function recitationTrack(r: Recite, qari: string, url: string): Track {
  const q = qariById(qari);
  return {
    id: -(r.surah * 1000 + r.ayah),
    lang: 'ar',
    kind: 'human',
    narrator: q.style ? `${q.name} (${q.style})` : q.name,
    voice: q.id,
    dev: false,
    durationS: null,
    mime: 'audio/mpeg',
    sizeBytes: null,
    url,
    timings: [],
    textHash: null,
    license: url.includes('everyayah.com')
      ? 'Recitation: EveryAyah.com'
      : 'Recitation: Islamic Network CDN (alquran.cloud)',
  };
}

/** Marks the ayah being recited and brings it into view, when it is on this page. */
function markAyah(n: number | null) {
  for (const el of document.querySelectorAll('.is-reciting')) el.classList.remove('is-reciting');
  if (n == null) return;
  const el = document.getElementById(`ayah-${n}`);
  if (!el) return;
  el.classList.add('is-reciting');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
}

async function sha256(text: string) {
  // crypto.subtle exists only in secure contexts (HTTPS or localhost): without it, no follow-along.
  if (!globalThis.crypto?.subtle) return '';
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
  /**
   * Two players take turns on a recitation: while one recites an ayah, the other has the next one
   * loaded, and starts the moment the first ends, so a surah plays without pauses. `audio` is the
   * one playing; `spare` the one waiting.
   */
  const audio = useRef<HTMLAudioElement | null>(null);
  const spare = useRef<HTMLAudioElement | null>(null);
  const [, setSlot] = useState(0);
  const unlocked = useRef(false);
  const amb = useRef<HTMLAudioElement | null>(null);
  const amb2 = useRef<HTMLAudioElement | null>(null);
  const ambLoop = useRef<AmbienceLoop | null>(null);
  /** The two ambience players, taking turns so the sound never restarts audibly. */
  const ambience$ = () =>
    (ambLoop.current ??=
      amb.current && amb2.current ? new AmbienceLoop([amb.current, amb2.current]) : null);
  const [ambience, setAmbienceState] = useState<Ambience | null>(null);
  const [level, setLevelState] = useState<Level>('medium');
  const [repeat, setRepeatState] = useState(false);
  const repeatRef = useRef(false);
  const [item, setItem] = useState<AudioItem | null>(null);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [trackId, setTrackId] = useState<number | null>(null);
  const [ttsLangs, setTtsLangs] = useState<Lang[]>([]);
  const [voices, setVoices] = useState<Partial<Record<Lang, Voice[]>>>({});
  const [qari, setQariState] = useState('alafasy');
  /** The recitation in progress: which URL of the ayah is playing, and the next one preloaded. */
  const recite = useRef<{ r: Recite; urls: string[]; at: number } | null>(null);
  /** A long passage read in parts by a free voice (see requestTts): which part is playing. */
  const parts = useRef<{
    it: AudioItem;
    lang: Lang;
    voice: Voice;
    list: { from: number; to: number }[];
    at: number;
    retried: boolean;
  } | null>(null);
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
  const [device, setDevice] = useState<{ lang: Lang; voice: string } | null>(null);
  const [deviceLangs, setDeviceLangs] = useState<Lang[]>([]);
  const speaking = useRef<Speaking | null>(null);
  const texts = useRef<Partial<Record<Lang, string>>>({});
  const watchdog = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearWatchdog = () => {
    if (watchdog.current) clearTimeout(watchdog.current);
    watchdog.current = null;
  };
  const stopDevice = () => {
    speaking.current?.stop();
    speaking.current = null;
    setDevice(null);
  };
  /** Lowers the ambience over a few seconds where the browser allows it, then stops it. */
  const fadeOutAmbience = useCallback(() => {
    const l = ambLoop.current;
    if (!l?.playing) return setAmbienceState(null);
    let v = 1;
    const i = setInterval(() => {
      v = Math.max(0, v - 0.05);
      try {
        l.setVolume(v);
      } catch {
        v = 0; // volume is fixed on some phones: stop straight away
      }
      if (v <= 0) {
        clearInterval(i);
        setAmbienceState(null);
        l.setVolume(1);
      }
    }, 200);
  }, []);
  const track = tracks.find((t) => t.id === trackId) ?? null;

  useEffect(() => {
    const lv = store.get('level');
    if (lv === 'soft' || lv === 'medium' || lv === 'loud') setLevelState(lv);
    const r = Number(store.get('rate'));
    if (RATES.includes(r as never)) setRateState(r);
    const q = store.get('qari');
    if (q && QARIS.some((x) => x.id === q)) setQariState(q);
  }, []);

  const load = useCallback(async (it: AudioItem) => {
    const res = await within(
      unwrap(
        browserApi().GET('/v1/audio/{entityType}/{id}', {
          params: { path: { entityType: it.entity, id: it.id } },
        }),
      ),
      LIST_MS,
    );
    setTracks(res.tracks);
    setTtsLangs(res.tts.available ? (res.tts.langs as Lang[]) : []);
    setVoices((res.tts.voices ?? {}) as Partial<Record<Lang, Voice[]>>);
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

  const start = useCallback((t: Track | null, keepRecitation = false, keepParts = false) => {
    stopDevice();
    if (!keepParts) parts.current = null;
    if (!keepRecitation) {
      recite.current = null;
      markAyah(null);
    }
    setTrackId(t?.id ?? null);
    passage.current = null;
    highlight(null);
    const el = audio.current;
    if (!el || !t) return;
    const src = new URL(srcOf(t), location.href).href;
    if (el.src === src && el.readyState > 0) el.currentTime = 0;
    else el.src = src;
    el.playbackRate = Number(store.get('rate')) || 1;
    // The file must start within START_MS, or the player says so and offers Retry.
    clearWatchdog();
    watchdog.current = setTimeout(() => {
      if (!el.paused && el.currentTime > 0) return;
      el.pause();
      setStatus('error');
      setError(null);
    }, START_MS);
    void el.play().catch((e: DOMException) => {
      setPlaying(false);
      // Autoplay refused (no user gesture): the reader presses play; anything else is an error.
      if (e?.name === 'NotAllowedError') return clearWatchdog();
      clearWatchdog();
      setStatus('error');
      setError(null);
    });
  }, []);

  /** The passage's text in each language: from the page, or fetched for a neighbour. */
  const textsOf = useCallback(async (it: AudioItem) => {
    if (it.texts && Object.values(it.texts).some(Boolean)) return it.texts;
    if (it.entity !== 'hadith') return {};
    const h = await within(
      unwrap(browserApi().GET('/v1/hadith/{id}', { params: { path: { id: it.id } } })),
      LIST_MS,
    );
    const tr = (l: string) => h.translations.find((x) => x.lang === l)?.text;
    return { ar: h.matnAr ?? h.textAr, en: tr('en'), ur: tr('ur') };
  }, []);

  /** Reads the passage with the device's voice (Web Speech). */
  const speakDevice = useCallback(
    async (want?: Lang, it: AudioItem | null = item): Promise<boolean> => {
      if (!it) return false;
      audio.current?.pause();
      clearWatchdog();
      setTrackId(null);
      if (!speechSupported()) {
        setStatus('none');
        return false;
      }
      setStatus('loading');
      try {
        texts.current = await textsOf(it);
        // Never the Quran's Arabic in a synthetic voice (recitation is human only).
        if (it.entity === 'ayah') delete texts.current.ar;
        const voices = await deviceVoices();
        const can = (['ar', 'ur', 'en'] as Lang[]).filter(
          (l) => texts.current[l] && voiceFor(voices, l),
        );
        setDeviceLangs(can);
        const pref = store.get('lang') as Lang | null;
        const lang = [want, pref, 'ar', 'ur', 'en'].find(
          (l): l is Lang => !!l && can.includes(l as Lang),
        );
        if (!lang) {
          setStatus('none');
          return false;
        }
        const voice = voiceFor(voices, lang)!;
        speaking.current?.stop();
        setDevice({ lang, voice: voice.name });
        setTime(0);
        setDuration(0);
        setStatus('ready');
        speaking.current = speak(texts.current[lang]!, voice, Number(store.get('rate')) || 1, {
          start: () => setPlaying(true),
          progress: (done) => setTime(done),
          end: () => {
            setPlaying(false);
            speaking.current = null;
          },
          error: (message) => {
            setPlaying(false);
            setStatus('error');
            setError(message);
          },
        });
        setDuration(1);
        return true;
      } catch (e) {
        setStatus('error');
        setError(errorOf(e).message);
        return false;
      }
    },
    [item, textsOf],
  );

  /** When the waiting player already holds `url`, it becomes the playing one (no gap). */
  const takeSpare = useCallback((url: string) => {
    const sp = spare.current;
    if (sp && audio.current && sp.src === url && sp.getAttribute('src')) {
      const was = audio.current;
      audio.current = sp;
      spare.current = was;
      was.pause();
      setSlot((n) => n + 1);
      // Its length was loaded while it waited, out of sight of the event handlers.
      setTime(0);
      setDuration(Number.isFinite(sp.duration) ? sp.duration : 0);
    }
  }, []);

  /** Loads `url` into the waiting player, ready to take over. */
  const preloadSpare = useCallback((url: string) => {
    const w = spare.current;
    if (!w || w.src === url) return;
    w.preload = 'auto';
    w.src = url;
    w.load();
  }, []);

  /** Plays part `i` of a passage read in parts, with the next part loading behind it. */
  const partAt = useCallback(
    (i: number) => {
      const p = parts.current;
      if (!p) return;
      p.at = i;
      const path = (n: number) =>
        `/v1/audio/${p.it.entity}/${p.it.id}/tts/parts/${n}?lang=${p.lang}&voice=${encodeURIComponent(p.voice.id)}`;
      takeSpare(new URL(`/api${path(i)}`, location.href).href);
      const t: Track = {
        id: -(2_000_000 + i),
        lang: p.lang,
        kind: 'tts',
        narrator: `${p.voice.label} · ${i + 1}/${p.list.length}`,
        voice: p.voice.id,
        dev: false,
        durationS: null,
        mime: 'audio/mpeg',
        sizeBytes: null,
        url: path(i),
        timings: [],
        textHash: null,
        license: null,
      };
      setTracks([t]);
      setStatus('ready');
      setError(null);
      start(t, false, true);
      if (i + 1 < p.list.length) preloadSpare(new URL(`/api${path(i + 1)}`, location.href).href);
    },
    [start, takeSpare, preloadSpare],
  );

  const generate = useCallback(
    async (lang: Lang, target?: AudioItem) => {
      const it = target ?? item;
      if (!it) return;
      setStatus('generating');
      setError(null);
      try {
        const res = await within(
          browserApi().POST('/v1/audio/{entityType}/{id}/tts', {
            params: { path: { entityType: it.entity, id: it.id } },
            body: { lang, voice: store.get(`voice.${lang}`) ?? undefined },
          }),
          TTS_MS,
        );
        if (res.error)
          throw Object.assign(new Error(), { status: res.response.status, body: res.error });
        const body = res.data as { status?: string } | undefined;
        if (res.response.status === 200 && body?.status === 'parts') {
          const d = res.data as unknown as {
            lang: Lang;
            voice: Voice;
            parts: { from: number; to: number }[];
          };
          parts.current = {
            it,
            lang: d.lang,
            voice: d.voice,
            list: d.parts,
            at: 0,
            retried: false,
          };
          setTtsLangs([]);
          return partAt(0);
        }
        if (res.response.status === 200) {
          // No server voice could read it: the device reads it instead.
          if (await speakDevice(lang, it)) return;
          setStatus('none');
          return;
        }
        if (res.response.status === 202) {
          // Queued for the workers: check back until the track appears (about two minutes).
          for (let i = 0; i < 40; i++) {
            await new Promise((r) => setTimeout(r, 3000));
            const list = await load(it);
            const made = list.tracks.find((t) => t.kind === 'tts' && t.lang === lang);
            if (made) {
              setStatus('ready');
              return start(made);
            }
          }
          throw new Error('timeout');
        }
        const list = await load(it);
        setStatus('ready');
        start(list.tracks.find((t) => t.id === (res.data as { track: Track }).track.id) ?? null);
      } catch (e) {
        // The server could not make it (off, busy, rate-limited, timed out): the device reads it,
        // or the player says what went wrong and offers Retry.
        if (await speakDevice(lang, it)) return;
        setStatus('error');
        setError(errorOf(e).message);
      }
    },
    [item, load, start, speakDevice, partAt],
  );

  /**
   * Recites one ayah with the chosen Qari. If the waiting player already holds this ayah it takes
   * over at once (no pause between ayahs), and the other one loads the ayah after.
   */
  const reciteAt = useCallback(
    (r: Recite, which = qari, urlIndex = 0) => {
      const urls = recitationUrls(qariById(which), r.surah, r.ayah);
      const url = urls[urlIndex];
      if (!url) {
        recite.current = null;
        setStatus('error');
        setError(null);
        return;
      }
      takeSpare(url);
      setItem({
        entity: 'ayah',
        id: r.surah * 1000 + r.ayah,
        title: `${r.name} ${r.surah}:${r.ayah}`,
        href: `${r.href}#ayah-${r.ayah}`,
        prev: r.ayah > 1 ? r.ayah - 1 : null,
        next: r.ayah < r.count ? r.ayah + 1 : null,
        recite: r,
      });
      const t = recitationTrack(r, which, url);
      setTracks([t]);
      setTtsLangs([]);
      setVoices({});
      setStatus('ready');
      setError(null);
      recite.current = { r, urls, at: urlIndex };
      start(t, true);
      markAyah(r.ayah);
      // The waiting player loads the next ayah (or the first again, when repeating).
      const nextAyah = r.ayah < r.count ? r.ayah + 1 : repeatRef.current ? 1 : null;
      if (nextAyah) preloadSpare(recitationUrls(qariById(which), r.surah, nextAyah)[0]!);
    },
    [qari, start, takeSpare, preloadSpare],
  );

  /**
   * Browsers on phones let a player start by itself only after it has played once from a tap, so
   * the waiting player plays a moment of silence during the tap that starts a recitation.
   */
  const unlockSpare = useCallback(() => {
    const w = spare.current;
    if (unlocked.current || !w) return;
    unlocked.current = true;
    w.src = '/audio/silence.mp3';
    void w
      .play()
      .then(() => w.pause())
      .catch(() => {
        unlocked.current = false;
      });
  }, []);

  const play = useCallback<Ctx['play']>(
    async (it, opts) => {
      if (opts) ctx.current = opts;
      if (it.recite) {
        stopDevice();
        clearWatchdog();
        setFull(false);
        unlockSpare();
        return reciteAt(it.recite);
      }
      stopDevice();
      clearWatchdog();
      setItem(it);
      setStatus('loading');
      setError(null);
      setTracks([]);
      setDeviceLangs([]);
      setTime(0);
      setDuration(0);
      // Every path ends playing, generating, reading with the device's voice, or with an error
      // and Retry: never "loading" for ever.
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
        const langs = res.tts.available ? (res.tts.langs as Lang[]) : [];
        if (langs.length) {
          // Nothing recorded yet: have it read aloud straight away (guests too).
          const pref = store.get('lang') as Lang | null;
          const lang =
            pref && langs.includes(pref) ? pref : langs.includes('ar') ? 'ar' : langs[0]!;
          return void (await generate(lang, it));
        }
        return void (await speakDevice(undefined, it));
      } catch (e) {
        // The server did not answer: the device's voice, else an error with Retry.
        if (await speakDevice(undefined, it)) return;
        setStatus('error');
        setError(errorOf(e).message);
      }
    },
    [load, start, generate, speakDevice, reciteAt, unlockSpare],
  );

  const goto = useCallback(
    async (id: number | null) => {
      if (!id) return;
      try {
        const h = await within(
          unwrap(browserApi().GET('/v1/hadith/{id}', { params: { path: { id } } })),
          LIST_MS,
        );
        const tr = (l: string) => h.translations.find((x) => x.lang === l)?.text;
        await play({
          texts: { ar: h.matnAr ?? h.textAr, en: tr('en'), ur: tr('ur') },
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

  const next = useCallback(() => {
    const r = recite.current?.r;
    if (r) return r.ayah < r.count ? reciteAt({ ...r, ayah: r.ayah + 1 }) : undefined;
    void goto(item?.next ?? null);
  }, [goto, item, reciteAt]);
  const prev = useCallback(() => {
    const r = recite.current?.r;
    if (r) return r.ayah > 1 ? reciteAt({ ...r, ayah: r.ayah - 1 }) : undefined;
    void goto(item?.prev ?? null);
  }, [goto, item, reciteAt]);

  const close = useCallback(() => {
    stopDevice();
    clearWatchdog();
    audio.current?.pause();
    if (audio.current) audio.current.removeAttribute('src');
    highlight(null);
    recite.current = null;
    parts.current = null;
    spare.current?.removeAttribute('src');
    markAyah(null);
    setAmbienceState(null);
    setItem(null);
    setTracks([]);
    setTrackId(null);
    setStatus('idle');
    setFull(false);
    setSleepState('off');
    setSleepAt(null);
  }, []);

  // Element events. Both players are listened to all the time, and only the one playing counts:
  // an event can arrive in the moment between a hand-over and the next render.
  useEffect(() => {
    const els = [audio.current, spare.current].filter((x): x is HTMLAudioElement => !!x);
    const cleanups = els.map((el) => listen(el));
    return () => cleanups.forEach((c) => c());
  }, [item, next, sleep, qari, reciteAt, partAt]);

  function listen(el: HTMLAudioElement) {
    const mine =
      <T extends unknown[]>(f: (...a: T) => void) =>
      (...a: T) => {
        if (audio.current === el) f(...a);
      };
    const on = {
      play: () => setPlaying(true),
      playing: () => {
        clearWatchdog();
        if (parts.current) parts.current.retried = false;
      },
      pause: () => setPlaying(false),
      error: () => {
        // The file could not be fetched or decoded.
        if (!el.getAttribute('src')) return;
        clearWatchdog();
        // A part failed (the voice service refused it): ask once more.
        const pc = parts.current;
        if (pc && !pc.retried) {
          pc.retried = true;
          return void setTimeout(() => partAt(pc.at), 1500);
        }
        // A recitation file failed: try the same ayah from the fallback CDN.
        const rc = recite.current;
        if (rc && rc.at + 1 < rc.urls.length) return reciteAt(rc.r, qari, rc.at + 1);
        setPlaying(false);
        setStatus('error');
        setError(null);
      },
      loadedmetadata: () => setDuration(el.duration || 0),
      durationchange: () => setDuration(el.duration || 0),
      timeupdate: () => setTime(el.currentTime),
      ended: () => {
        setPlaying(false);
        highlight(null);
        const pc = parts.current;
        if (pc) {
          if (pc.at + 1 < pc.list.length) return partAt(pc.at + 1);
          parts.current = null;
          if (sleep === 'end') setSleepState('off');
          return;
        }
        const rc = recite.current;
        // A surah recites to its end ("end of chapter" included), then stops.
        if (rc) {
          if (rc.r.ayah < rc.r.count) return reciteAt({ ...rc.r, ayah: rc.r.ayah + 1 });
          if (repeatRef.current && sleep !== 'end') return reciteAt({ ...rc.r, ayah: 1 });
          markAyah(null);
          if (sleep === 'end') {
            setSleepState('off');
            fadeOutAmbience();
          }
          return;
        }
        if (sleep === 'end') return setSleepState('off');
        if (item?.next && item.entity === 'hadith') next();
      },
    } as const;
    const bound = Object.entries(on).map(([k, f]) => [k, mine(f as () => void)] as const);
    for (const [k, f] of bound) el.addEventListener(k, f);
    return () => {
      for (const [k, f] of bound) el.removeEventListener(k, f);
    };
  }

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

  // Ambience: a looped sound made on the device, at the chosen level.
  useEffect(() => {
    const l = ambience$();
    if (!l) return;
    if (!ambience) return l.stop();
    l.setVolume(1);
    void l.play(ambienceUrl(ambience, level)).catch(() => setAmbienceState(null));
  }, [ambience, level]);

  // Sleep timer.
  useEffect(() => {
    if (!sleepAt) return setSleepLeft(null);
    const tick = () => {
      const left = Math.max(0, Math.round((sleepAt - Date.now()) / 1000));
      setSleepLeft(left);
      if (left === 0) {
        audio.current?.pause();
        fadeOutAmbience();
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
    const el = () => audio.current!;
    const handlers: [MediaSessionAction, MediaSessionActionHandler | null][] = [
      ['play', () => void el().play()],
      ['pause', () => el().pause()],
      ['seekbackward', () => (el().currentTime = Math.max(0, el().currentTime - 15))],
      [
        'seekforward',
        () => (el().currentTime = Math.min(el().duration || 0, el().currentTime + 15)),
      ],
      ['seekto', (d) => d.seekTime != null && (el().currentTime = d.seekTime)],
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
      voices,
      voiceOf: (l) => store.get(`voice.${l}`) ?? voices[l]?.[0]?.id,
      setVoice: (l, id) => {
        store.set(`voice.${l}`, id);
        if (track?.kind === 'tts' && track.lang === l && track.voice !== id) void generate(l);
        else setVoices((v) => ({ ...v }));
      },
      qari,
      setQari: (id) => {
        setQariState(id);
        store.set('qari', id);
        const rc = recite.current;
        if (rc) reciteAt(rc.r, id);
      },
      device,
      deviceLangs,
      status,
      error,
      playing,
      time,
      duration,
      rate,
      sleep,
      sleepLeft,
      ambience,
      level,
      repeat,
      setAmbience: (a) => {
        // Called from a tap, so the sound may start even on phones.
        if (a)
          void ambience$()
            ?.play(ambienceUrl(a, level))
            .catch(() => setAmbienceState(null));
        setAmbienceState(a);
      },
      setLevel: (l) => {
        setLevelState(l);
        store.set('level', l);
      },
      setRepeat: (v) => {
        repeatRef.current = v;
        setRepeatState(v);
        const rc = recite.current;
        // Load the first ayah into the waiting player now if the last one is playing.
        if (v && rc && rc.r.ayah === rc.r.count && spare.current) {
          spare.current.src = recitationUrls(qariById(qari), rc.r.surah, 1)[0]!;
          spare.current.load();
        }
      },
      saved,
      full,
      play,
      generate,
      speakDevice: async (l) => void (await speakDevice(l)),
      retry: () => {
        if (parts.current) return partAt(parts.current.at);
        if (item) void play(item);
      },
      next,
      prev,
      close,
      setFull,
      toggle: () => {
        if (device) {
          if (!speaking.current) return void speakDevice(device.lang);
          if (playing) {
            speaking.current.pause();
            setPlaying(false);
          } else {
            speaking.current.resume();
            setPlaying(true);
          }
          return;
        }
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
        if (spare.current) spare.current.playbackRate = r;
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
      voices,
      qari,
      reciteAt,
      device,
      deviceLangs,
      status,
      error,
      playing,
      time,
      duration,
      rate,
      sleep,
      sleepLeft,
      ambience,
      level,
      repeat,
      saved,
      full,
      play,
      generate,
      speakDevice,
      next,
      prev,
      close,
      start,
      partAt,
    ],
  );

  return (
    <AudioCtx.Provider value={value}>
      {children}
      <audio ref={audio} preload="metadata" hidden data-role="player" />
      <audio ref={spare} preload="auto" hidden data-role="player" />
      <audio ref={amb} hidden data-role="ambience" data-ambience={ambience ?? ''} />
      <audio ref={amb2} hidden data-role="ambience-next" />
    </AudioCtx.Provider>
  );
}
