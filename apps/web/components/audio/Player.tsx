'use client';

import {
  Download,
  Check,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Rewind,
  FastForward,
  X,
  Maximize2,
  Volume2,
} from 'lucide-react';
import Link from 'next/link';
import { Button } from '@hl/ui';
import { BottomSheet, Segmented, useToast } from '@hl/ui/client';
import { translator, type Locale } from '@hl/shared';
import { useSession } from '../Session';
import { RATES, SLEEP, useAudio, type AudioItem, type Sleep } from './AudioProvider';

const icon = { size: 18, strokeWidth: 1.5, 'aria-hidden': true } as const;
const big = { size: 26, strokeWidth: 1.5, 'aria-hidden': true } as const;

export const clock = (s: number) => {
  if (!Number.isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
};

const LANG_NAME = { ar: 'العربية', ur: 'اردو', en: 'English' } as const;

/** "Listen" on a hadith: starts the shared player with this passage and its neighbours. */
export function ListenButton({ locale, item }: { locale: Locale; item: AudioItem }) {
  const t = translator(locale);
  const a = useAudio();
  const { user } = useSession();
  const current = a.item?.entity === item.entity && a.item.id === item.id;
  return (
    <Button
      variant="ghost"
      aria-pressed={current && a.playing}
      onClick={() => {
        if (current && (a.track || a.device)) return a.toggle();
        void a.play(item, {
          signedIn: !!user,
          hrefFor: (id) => `/${locale}/hadith/${id}`,
        });
      }}
    >
      {current && a.playing ? <Pause {...icon} /> : <Volume2 {...icon} />}{' '}
      {current && a.playing ? t('audio.pause') : t('audio.listen')}
    </Button>
  );
}

/** The bar above the bottom navigation while something is loaded. */
export function MiniPlayer({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const a = useAudio();
  if (!a.item) return null;
  const pct = a.duration ? Math.min(100, (a.time / a.duration) * 100) : 0;
  return (
    <>
      <div className="hl-mini" role="region" aria-label={t('audio.player')}>
        <div className="hl-mini__progress" style={{ inlineSize: `${pct}%` }} aria-hidden />
        <Button
          variant="ghost"
          className="hl-mini__btn"
          aria-label={a.playing ? t('audio.pause') : t('audio.play')}
          disabled={!a.track && !a.device}
          onClick={a.toggle}
        >
          {a.playing ? <Pause {...icon} /> : <Play {...icon} />}
        </Button>
        <button type="button" className="hl-mini__info" onClick={() => a.setFull(true)}>
          <span className="hl-mini__title">{a.item.title}</span>
          <span className="hl-mini__sub hl-muted" role="status">
            {a.track
              ? `${clock(a.time)} / ${clock(a.duration || a.track.durationS || 0)} · ${a.track.narrator ?? ''}`
              : a.device
                ? `${t('audio.deviceVoice')} · ${LANG_NAME[a.device.lang]}`
                : statusText(t, a.status, a.error)}
          </span>
        </button>
        {a.status === 'error' ? (
          <Button variant="ghost" className="hl-mini__btn" onClick={a.retry}>
            {t('audio.retry')}
          </Button>
        ) : null}
        <Button
          variant="ghost"
          className="hl-mini__btn"
          aria-label={t('audio.open')}
          onClick={() => a.setFull(true)}
        >
          <Maximize2 {...icon} />
        </Button>
        <Button
          variant="ghost"
          className="hl-mini__btn"
          aria-label={t('audio.close')}
          onClick={a.close}
        >
          <X {...icon} />
        </Button>
      </div>
      <FullPlayer locale={locale} />
    </>
  );
}

function statusText(t: ReturnType<typeof translator>, status: string, error: string | null) {
  if (status === 'loading') return t('audio.loading');
  if (status === 'generating') return t('audio.generating');
  if (status === 'signin') return t('audio.signinToGenerate');
  if (status === 'none') return t('audio.noneAnywhere');
  if (status === 'error') return error === 'timeout' || !error ? t('audio.error') : error;
  return '';
}

function FullPlayer({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const a = useAudio();
  const toast = useToast();
  if (!a.item) return null;
  const dur = a.duration || a.track?.durationS || 0;
  const offline = async () => {
    try {
      if (a.saved) await a.unsave();
      else await a.save();
      toast(a.saved ? t('audio.removed') : t('audio.saved'));
    } catch {
      toast(t('audio.saveFailed'));
    }
  };
  return (
    <BottomSheet open={a.full} onClose={() => a.setFull(false)} title={t('audio.player')}>
      <div className="hl-player">
        <Link href={a.item.href} className="hl-player__title" onClick={() => a.setFull(false)}>
          {a.item.title}
        </Link>
        {a.track ? (
          <p className="hl-muted hl-player__narrator">
            {a.track.narrator}
            {a.track.dev ? <span className="hl-tag">{t('audio.devVoice')}</span> : null}
            {a.track.kind === 'tts' ? <span className="hl-tag">{t('audio.synthetic')}</span> : null}
          </p>
        ) : a.device ? (
          <p className="hl-muted hl-player__narrator">
            {a.device.voice}
            <span className="hl-tag">{t('audio.deviceVoice')}</span>
          </p>
        ) : (
          <div className="hl-cluster" role="status">
            <p className="hl-muted">{statusText(t, a.status, a.error)}</p>
            {a.status === 'error' ? (
              <Button variant="secondary" onClick={a.retry}>
                {t('audio.retry')}
              </Button>
            ) : null}
          </div>
        )}

        <div className="hl-player__seek">
          <input
            type="range"
            min={0}
            max={Math.max(1, dur)}
            step={0.1}
            value={Math.min(a.time, dur)}
            disabled={!a.track}
            aria-label={t('audio.position')}
            aria-valuetext={`${clock(a.time)} / ${clock(dur)}`}
            onChange={(e) => a.seek(Number(e.target.value))}
          />
          <div className="hl-player__times hl-muted">
            <span>{clock(a.time)}</span>
            <span>{clock(dur)}</span>
          </div>
        </div>

        <div className="hl-player__controls">
          <Button
            variant="ghost"
            aria-label={t('audio.prev')}
            disabled={!a.item.prev}
            onClick={a.prev}
          >
            <SkipBack {...icon} />
          </Button>
          <Button
            variant="ghost"
            aria-label={t('audio.back15')}
            disabled={!a.track}
            onClick={() => a.skip(-15)}
          >
            <Rewind {...icon} />
          </Button>
          <Button
            variant="primary"
            className="hl-player__play"
            aria-label={a.playing ? t('audio.pause') : t('audio.play')}
            disabled={!a.track && !a.device}
            onClick={a.toggle}
          >
            {a.playing ? <Pause {...big} /> : <Play {...big} />}
          </Button>
          <Button
            variant="ghost"
            aria-label={t('audio.fwd15')}
            disabled={!a.track}
            onClick={() => a.skip(15)}
          >
            <FastForward {...icon} />
          </Button>
          <Button
            variant="ghost"
            aria-label={t('audio.next')}
            disabled={!a.item.next}
            onClick={a.next}
          >
            <SkipForward {...icon} />
          </Button>
        </div>

        {a.tracks.length > 1 ? (
          <label className="hl-player__row">
            <span>{t('audio.narrator')}</span>
            <select
              className="hl-input"
              value={a.track?.id ?? ''}
              onChange={(e) => a.choose(Number(e.target.value))}
            >
              {a.tracks.map((x) => (
                <option key={x.id} value={x.id}>
                  {LANG_NAME[x.lang as keyof typeof LANG_NAME] ?? x.lang} · {x.narrator}
                  {x.kind === 'tts' ? ` (${t('audio.synthetic')})` : ''}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        {a.device && a.deviceLangs.length > 1 ? (
          <div className="hl-player__row">
            <span>{t('audio.language')}</span>
            <Segmented
              label={t('audio.language')}
              value={[a.device.lang]}
              onChange={(v) => v[0] && void a.speakDevice(v[0] as 'ar' | 'ur' | 'en')}
              options={a.deviceLangs.map((l) => ({ value: l, label: LANG_NAME[l] }))}
            />
          </div>
        ) : null}

        {a.ttsLangs.length ? (
          <div className="hl-player__row">
            <span>{t('audio.generate')}</span>
            <span className="hl-cluster">
              {a.ttsLangs.map((l) => (
                <Button
                  key={l}
                  variant="ghost"
                  loading={a.status === 'generating'}
                  onClick={() => void a.generate(l)}
                >
                  {LANG_NAME[l]}
                </Button>
              ))}
            </span>
          </div>
        ) : null}

        <div className="hl-player__row">
          <span>{t('audio.speed')}</span>
          <Segmented
            label={t('audio.speed')}
            value={[String(a.rate)]}
            onChange={(v) => v[0] && a.setRate(Number(v[0]))}
            options={RATES.map((r) => ({ value: String(r), label: `${r}×` }))}
          />
        </div>

        <label className="hl-player__row">
          <span>{t('audio.sleep')}</span>
          <select
            className="hl-input"
            value={a.sleep}
            onChange={(e) => a.setSleep(e.target.value as Sleep)}
          >
            {SLEEP.map((s) => (
              <option key={s} value={s}>
                {s === 'off'
                  ? t('audio.sleepOff')
                  : s === 'end'
                    ? t('audio.sleepEnd')
                    : t('audio.minutes', { n: s })}
              </option>
            ))}
          </select>
          {a.sleepLeft != null ? <span className="hl-muted">{clock(a.sleepLeft)}</span> : null}
        </label>

        <div className="hl-cluster">
          <Button variant="ghost" disabled={!a.track} onClick={() => void offline()}>
            {a.saved ? <Check {...icon} /> : <Download {...icon} />}{' '}
            {a.saved ? t('audio.savedOffline') : t('audio.saveOffline')}
          </Button>
        </div>
        {a.track?.license ? <p className="hl-muted hl-player__licence">{a.track.license}</p> : null}
      </div>
    </BottomSheet>
  );
}
