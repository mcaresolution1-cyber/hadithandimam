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
import { BottomSheet, Picker, Segmented, Slider, Toggle, useToast } from '@hl/ui/client';
import { AMBIENCES, type Ambience } from '@/lib/ambience';
import { translator, type Locale } from '@hl/shared';
import { useSession } from '../Session';
import { QARIS } from '@/lib/qari';
import { RATES, SLEEP, useAudio, type AudioItem, type Lang, type Sleep } from './AudioProvider';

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
  const current =
    a.item?.entity === item.entity &&
    (item.recite
      ? a.item.recite?.surah === item.recite.surah && a.item.recite.ayah === item.recite.ayah
      : a.item.id === item.id);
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
            {a.status === 'error'
              ? statusText(t, a.status, a.error)
              : a.track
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
          <Slider
            min={0}
            max={Math.max(1, dur)}
            step={0.1}
            value={Math.min(a.time, dur)}
            label={t('audio.position')}
            valueText={`${clock(a.time)} / ${clock(dur)}`}
            onChange={(v) => a.track && a.seek(v)}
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

        {a.item.recite ? (
          <div className="hl-player__row">
            <span>{t('audio.qari')}</span>
            <Picker
              label={t('audio.qari')}
              value={a.qari}
              onChange={(v) => a.setQari(v)}
              options={QARIS.map((q) => ({ value: q.id, label: q.name, detail: q.style }))}
            />
          </div>
        ) : null}

        {a.item.recite ? (
          <div className="hl-player__row">
            <span>{t('sleep.repeat')}</span>
            <Toggle label={t('sleep.repeat')} checked={a.repeat} onChange={a.setRepeat} />
          </div>
        ) : null}

        {a.item.recite || a.ambience ? (
          <div className="hl-player__row">
            <span>{t('sleep.sound')}</span>
            <Picker
              label={t('sleep.sound')}
              value={a.ambience ?? 'off'}
              onChange={(v) => a.setAmbience(v === 'off' ? null : (v as Ambience))}
              options={(['off', ...AMBIENCES] as const).map((k) => ({
                value: k,
                label: t(`sleep.sound.${k}`),
              }))}
            />
          </div>
        ) : null}

        {a.track?.kind === 'tts' && (a.voices[a.track.lang as Lang]?.length ?? 0) > 1 ? (
          <div className="hl-player__row">
            <span>{t('audio.voice')}</span>
            <Picker
              label={t('audio.voice')}
              value={a.voiceOf(a.track.lang as Lang) ?? ''}
              onChange={(v) => a.setVoice(a.track!.lang as Lang, v)}
              options={a.voices[a.track.lang as Lang]!.map((v) => ({
                value: v.id,
                label: v.label.split(' · ')[0]!,
                detail: v.label.split(' · ')[1],
              }))}
            />
          </div>
        ) : null}

        {a.tracks.length > 1 ? (
          <div className="hl-player__row">
            <span>{t('audio.narrator')}</span>
            <Picker
              label={t('audio.narrator')}
              value={String(a.track?.id ?? '')}
              onChange={(v) => a.choose(Number(v))}
              options={a.tracks.map((x) => ({
                value: String(x.id),
                label: x.narrator,
                detail: `${LANG_NAME[x.lang as keyof typeof LANG_NAME] ?? x.lang}${
                  x.kind === 'tts' ? ` · ${t('audio.synthetic')}` : ''
                }`,
              }))}
            />
          </div>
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

        <div className="hl-player__row">
          <span>{t('audio.sleep')}</span>
          <Picker
            label={t('audio.sleep')}
            value={a.sleep}
            onChange={(v) => a.setSleep(v as Sleep)}
            options={SLEEP.map((s) => ({
              value: s,
              label:
                s === 'off'
                  ? t('audio.sleepOff')
                  : s === 'end'
                    ? a.item?.recite
                      ? t('sleep.endOfSurah')
                      : t('audio.sleepEnd')
                    : t('audio.minutes', { n: s }),
            }))}
          />
          {a.sleepLeft != null ? (
            <span className="hl-muted hl-tabular">{clock(a.sleepLeft)}</span>
          ) : null}
        </div>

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
