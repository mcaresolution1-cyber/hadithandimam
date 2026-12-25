'use client';

import { CloudLightning, CloudRain, Moon, Square, VolumeX, Waves, Wind } from 'lucide-react';
import { translator, type Locale } from '@hl/shared';
import { Button } from '@hl/ui';
import { Picker, Segmented, Toggle } from '@hl/ui/client';
import { useState } from 'react';
import { AMBIENCES, LEVELS, type Ambience } from '@/lib/ambience';
import { QARIS } from '@/lib/qari';
import { clock } from './Player';
import { SLEEP, useAudio, type Sleep } from './AudioProvider';

export interface SleepSurah {
  number: number;
  name: string;
  ar: string;
  count: number;
}

/** Surahs offered first; any other can be picked from the full list. */
const SUGGESTED = [67, 36, 56, 55, 1];
const NONE = '0';

const ICON = { rain: CloudRain, storm: CloudLightning, wind: Wind, waves: Waves } as const;
const icon = { size: 20, strokeWidth: 1.75, 'aria-hidden': true } as const;

export function SleepMode({ locale, surahs }: { locale: Locale; surahs: SleepSurah[] }) {
  const t = translator(locale);
  const a = useAudio();
  const [surah, setSurah] = useState('67');
  const [sound, setSound] = useState<Ambience | 'off'>('rain');
  const [timer, setTimer] = useState<Sleep>('30');
  const byNumber = new Map(surahs.map((s) => [String(s.number), s]));
  const chosen = byNumber.get(surah);
  const reciting = !!a.item?.recite;
  const active = reciting || !!a.ambience;
  const label = (s: SleepSurah) => (locale === 'en' ? s.name : s.ar || s.name);

  const startSleep = () => {
    // Everything starts inside this tap, which phones require before sound may play.
    if (sound !== 'off') a.setAmbience(sound);
    else a.setAmbience(null);
    if (chosen) {
      const name = label(chosen);
      const href = `/${locale}/quran/${chosen.number}`;
      void a.play({
        entity: 'ayah',
        id: chosen.number * 1000 + 1,
        title: `${name} ${chosen.number}:1`,
        href: `${href}#ayah-1`,
        prev: null,
        next: chosen.count > 1 ? 2 : null,
        recite: { surah: chosen.number, ayah: 1, count: chosen.count, name, href },
      });
    }
    a.setSleep(!chosen && timer === 'end' ? '30' : timer);
  };

  const stop = () => {
    if (a.item) a.close();
    a.setAmbience(null);
    a.setSleep('off');
  };

  const timerLabel = (s: Sleep) =>
    s === 'off'
      ? t('audio.sleepOff')
      : s === 'end'
        ? t('sleep.endOfSurah')
        : t('audio.minutes', { n: s });

  return (
    <div className="sleep__body">
      {active ? (
        <section className="sleep__now" aria-live="polite">
          <Moon size={40} strokeWidth={1.25} aria-hidden className="sleep__moon" />
          <p className="sleep__title">
            {reciting && a.item ? a.item.title : t(`sleep.sound.${a.ambience ?? 'rain'}`)}
          </p>
          <p className="hl-muted">
            {[
              reciting ? QARIS.find((q) => q.id === a.qari)?.name : null,
              a.ambience ? t(`sleep.sound.${a.ambience}`) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {a.sleepLeft != null ? (
            <p className="sleep__left hl-tabular">
              {t('sleep.stopsIn', { time: clock(a.sleepLeft) })}
            </p>
          ) : a.sleep === 'end' ? (
            <p className="sleep__left">{t('sleep.stopsAtEnd')}</p>
          ) : null}
          <Button variant="secondary" onClick={stop}>
            <Square {...icon} /> {t('sleep.stop')}
          </Button>
        </section>
      ) : null}

      <ul className="hl-grouped" aria-label={t('sleep.recitation')}>
        <li className="sleep__row">
          <span>{t('sleep.surah')}</span>
          <Picker
            label={t('sleep.surah')}
            value={surah}
            onChange={setSurah}
            searchable
            options={[
              { value: NONE, label: t('sleep.noRecitation') },
              ...SUGGESTED.map((n) => byNumber.get(String(n))).filter((s): s is SleepSurah => !!s),
              ...surahs.filter((s) => !SUGGESTED.includes(s.number)),
            ].map((s) =>
              'number' in s
                ? {
                    value: String(s.number),
                    label: `${s.number}. ${label(s)}`,
                    detail: `${s.count} ${t('quran.ayahs')}`,
                  }
                : s,
            )}
          />
        </li>
        {chosen ? (
          <>
            <li className="sleep__row">
              <span>{t('audio.qari')}</span>
              <Picker
                label={t('audio.qari')}
                value={a.qari}
                onChange={(v) => a.setQari(v)}
                options={QARIS.map((q) => ({ value: q.id, label: q.name, detail: q.style }))}
              />
            </li>
            <li className="sleep__row">
              <span>{t('sleep.repeat')}</span>
              <Toggle label={t('sleep.repeat')} checked={a.repeat} onChange={a.setRepeat} />
            </li>
          </>
        ) : null}
      </ul>

      <section className="sleep__sounds" aria-label={t('sleep.sound')}>
        <h2 className="hl-section-title">{t('sleep.sound')}</h2>
        <div className="sleep__grid" role="group" aria-label={t('sleep.sound')}>
          {(['off', ...AMBIENCES] as const).map((k) => {
            const Icon = k === 'off' ? VolumeX : ICON[k];
            const on = (active ? (a.ambience ?? 'off') : sound) === k;
            return (
              <button
                key={k}
                type="button"
                className="sleep__tile"
                aria-pressed={on}
                onClick={() => {
                  setSound(k);
                  if (active) a.setAmbience(k === 'off' ? null : k);
                }}
              >
                <Icon {...icon} />
                <span>{t(`sleep.sound.${k}`)}</span>
              </button>
            );
          })}
        </div>
        <Segmented
          label={t('sleep.level')}
          value={[a.level]}
          onChange={(v) => v[0] && a.setLevel(v[0])}
          options={LEVELS.map((l) => ({ value: l, label: t(`sleep.level.${l}`) }))}
        />
      </section>

      <ul className="hl-grouped" aria-label={t('audio.sleep')}>
        <li className="sleep__row">
          <span>{t('audio.sleep')}</span>
          <Picker
            label={t('audio.sleep')}
            value={active ? a.sleep : timer}
            onChange={(v) => {
              setTimer(v as Sleep);
              if (active) a.setSleep(v as Sleep);
            }}
            options={SLEEP.filter((s) => s !== 'end' || chosen || reciting).map((s) => ({
              value: s,
              label: timerLabel(s),
            }))}
          />
        </li>
      </ul>

      {!active ? (
        <Button className="sleep__start" onClick={startSleep} disabled={!chosen && sound === 'off'}>
          <Moon {...icon} /> {t('sleep.start')}
        </Button>
      ) : null}

      <p className="sleep__note hl-muted">{t('sleep.note')}</p>
    </div>
  );
}
