'use client';

import { useEffect, useState } from 'react';
import { Check, ExternalLink, MapPin } from 'lucide-react';
import { UiLink } from '@hl/ui';
import { Segmented } from '@hl/ui/client';
import { translator, type Locale } from '@hl/shared';
import {
  RITES,
  STEPS,
  chapterHref,
  readProgress,
  toggleStep,
  writeProgress,
  type HajjProgress,
  type Rite,
} from '@/lib/hajj';
import { HAJJ_SITES, MEQATS, mapsHref, type HajjSite } from '@/lib/holy-places';
import { PlacesMap } from './PlacesMap';
import { RoundCounter } from './RoundCounter';

const HAJJ_ROUTE: HajjSite[] = ['haram', 'arafat', 'muzdalifah', 'jamarat', 'mina', 'haram'];

/** Umrah and Hajj step by step, with ticks kept on the device, counters, and the map. */
export function HajjGuide({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const [rite, setRite] = useState<Rite>('umrah-tamattu');
  const [progress, setProgress] = useState<HajjProgress | null>(null);
  const [site, setSite] = useState<string | null>(HAJJ_SITES.haram.id);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => setProgress(readProgress()), []);
  const { rule, steps } = STEPS[rite];
  const done = progress?.done[rite] ?? [];
  const sites = Object.values(HAJJ_SITES);
  const picked = sites.find((p) => p.id === site);
  const nm = (p: { name: Record<'en' | 'ur' | 'ar', string> }) => p.name[locale];

  return (
    <div className="hl-stack hajj">
      <Segmented<Rite>
        label={t('hajj.rite')}
        options={RITES.map((r) => ({ value: r, label: t(`hajj.rite.${r}`) }))}
        value={[rite]}
        onChange={(v) => {
          setRite(v[v.length - 1] ?? 'umrah-tamattu');
          setOpen(null);
        }}
      />
      <p className="sheet-note" style={{ marginTop: 0 }}>
        {t(`hajj.intro.${rite}`)}{' '}
        <UiLink
          className="ruling-cite"
          href={chapterHref(rite === 'hajj-tamattu' || rite === 'umrah-tamattu' ? 2089 : 2086)}
          target="_blank"
          rel="noreferrer"
        >
          {t('hajj.source', { n: rule })}
          <ExternalLink size={12} strokeWidth={1.6} aria-hidden />
        </UiLink>
      </p>

      <p className="hajj__progress hl-tabular" aria-live="polite">
        {t('hajj.progress', {
          done: done.filter((k) => steps.some((s) => s.key === k)).length,
          all: steps.length,
        })}
      </p>

      <ol className="hajj-steps">
        {steps.map((s, i) => {
          const on = done.includes(s.key);
          const place = s.site ? HAJJ_SITES[s.site] : null;
          const id = `${rite}:${s.key}:${i}`;
          return (
            <li
              key={id}
              className="hajj-step"
              data-done={on || undefined}
              data-testid={`step-${s.key}`}
            >
              <button
                type="button"
                className="prayed-tick"
                aria-pressed={on}
                aria-label={t(on ? 'hajj.unmark' : 'hajj.mark', { step: t(`hajj.step.${s.key}`) })}
                onClick={() => {
                  const p = toggleStep(progress ?? readProgress(), rite, s.key);
                  writeProgress(p);
                  setProgress(p);
                }}
              >
                <Check size={15} strokeWidth={2.4} aria-hidden />
              </button>
              <div className="hajj-step__body">
                <p className="hajj-step__title">
                  <span className="hajj-step__n hl-tabular">{i + 1}</span>
                  {t(`hajj.step.${s.key}`)}
                  {s.day ? <span className="hajj-step__day">{t(`hajj.day.${s.day}`)}</span> : null}
                </p>
                <p className="hajj-step__text">{t(`hajj.text.${s.key}`)}</p>
                <p className="hajj-step__meta">
                  {place ? (
                    <button
                      type="button"
                      className="hajj-step__place"
                      onClick={() => setSite(place.id)}
                    >
                      <MapPin size={13} aria-hidden /> {nm(place)}
                    </button>
                  ) : null}
                  <UiLink
                    className="ruling-cite"
                    href={chapterHref(s.page)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t('hajj.rules')}
                    <ExternalLink size={12} strokeWidth={1.6} aria-hidden />
                  </UiLink>
                  {s.counter ? (
                    <button
                      type="button"
                      className="hajj-step__count"
                      aria-expanded={open === id}
                      onClick={() => setOpen(open === id ? null : id)}
                    >
                      {t(s.counter === 'tawaf' ? 'pilgrim.countTawaf' : 'pilgrim.countSay')}
                    </button>
                  ) : null}
                </p>
                {open === id && s.counter ? (
                  <RoundCounter locale={locale} kind={s.counter} />
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
      {done.length ? (
        <button
          type="button"
          className="round-counter__reset"
          style={{ alignSelf: 'flex-start' }}
          onClick={() => {
            const p = readProgress();
            p.done[rite] = [];
            writeProgress(p);
            setProgress(p);
          }}
        >
          {t('hajj.clear')}
        </button>
      ) : null}

      <section className="hl-stack" aria-labelledby="hajj-map-h">
        <h2 id="hajj-map-h" className="ayat__h">
          {t('hajj.map')}
        </h2>
        <PlacesMap
          locale={locale}
          places={sites}
          active={site}
          route={rite === 'hajj-tamattu' ? HAJJ_ROUTE.map((k) => HAJJ_SITES[k].id) : undefined}
          onPick={setSite}
          label={t('hajj.map')}
          height={300}
        />
        {picked ? (
          <p className="places-pick">
            <strong>{nm(picked)}</strong>{' '}
            <UiLink href={mapsHref(picked)} target="_blank" rel="noreferrer">
              {t('pilgrim.openMap')}
            </UiLink>
          </p>
        ) : null}
      </section>

      <section className="hl-stack" aria-labelledby="meqat-h">
        <h2 id="meqat-h" className="ayat__h">
          {t('hajj.meqats')}
        </h2>
        <p className="sheet-note" style={{ marginTop: 0 }}>
          {t('hajj.meqatNote')}{' '}
          <UiLink className="ruling-cite" href={chapterHref(2091)} target="_blank" rel="noreferrer">
            {t('hajj.rules')}
            <ExternalLink size={12} strokeWidth={1.6} aria-hidden />
          </UiLink>
        </p>
        <PlacesMap
          locale={locale}
          places={[HAJJ_SITES.haram, ...MEQATS]}
          label={t('hajj.meqats')}
          height={280}
        />
        <ul className="hl-grouped">
          {MEQATS.map((m) => (
            <li key={m.id} className="hl-grouped__row places-row">
              <span className="hl-grouped__main">
                <span>{nm(m)}</span>
                <small>{m.for[locale]}</small>
              </span>
              <UiLink
                href={mapsHref(m)}
                target="_blank"
                rel="noreferrer"
                className="places-row__map"
              >
                {t('pilgrim.openMap')}
              </UiLink>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
