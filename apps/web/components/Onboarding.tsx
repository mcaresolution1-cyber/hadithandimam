'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, ButtonLink, Card, ChipLink } from '@hl/ui';
import { LOCALES, translator, type Locale } from '@hl/shared';
import { ReadingSettings } from './ReaderControls';

const NAMES: Record<Locale, string> = { en: 'English', ur: 'اردو', ar: 'العربية' };
export const ONBOARDED_COOKIE = 'hl_onboarded';
const SLIDES = ['onboarding.1', 'onboarding.2', 'onboarding.3'] as const;
const LAST = SLIDES.length + 1; // slides, then language, then reading preferences

/** First run: three one-line slides, choose a language, set reading preferences (spec 9.6 #2, #8). */
export function Onboarding({ locale, initialStep }: { locale: Locale; initialStep: number }) {
  const t = translator(locale);
  const router = useRouter();
  const [step, setStep] = useState(initialStep);
  const heading = useRef<HTMLHeadingElement>(null);
  // Move focus to the new step's heading so screen readers announce it.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    heading.current?.focus();
  }, [step]);

  const finish = () => {
    document.cookie = `${ONBOARDED_COOKIE}=1; path=/; max-age=31536000; samesite=lax`;
    router.push(`/${locale}`);
  };

  return (
    <div className="hl-column onboarding">
      <p className="hl-muted onboarding__count" aria-live="polite">
        {t('onboarding.step', { n: step + 1, total: LAST + 1 })}
      </p>
      {step < SLIDES.length ? (
        <section className="onboarding__slide" aria-labelledby="ob-h">
          <svg className="onboarding__motif" viewBox="0 0 100 100" aria-hidden>
            <g fill="none" stroke="currentColor" strokeWidth="1">
              <rect x="22" y="22" width="56" height="56" />
              <rect x="22" y="22" width="56" height="56" transform="rotate(45 50 50)" />
              <circle cx="50" cy="50" r="12" />
            </g>
          </svg>
          <h1 id="ob-h" ref={heading} tabIndex={-1}>
            {t(SLIDES[step]!)}
          </h1>
        </section>
      ) : step === SLIDES.length ? (
        <section aria-labelledby="ob-h">
          <h1 id="ob-h" ref={heading} tabIndex={-1}>
            {t('onboarding.language')}
          </h1>
          <div className="hl-cluster">
            {LOCALES.map((l) => (
              <ChipLink
                key={l}
                lang={l}
                href={`/${l}/welcome?step=${SLIDES.length + 1}`}
                pressed={l === locale}
                onClick={() => {
                  document.cookie = `hl_locale=${l}; path=/; max-age=31536000; samesite=lax`;
                }}
              >
                {NAMES[l]}
              </ChipLink>
            ))}
          </div>
        </section>
      ) : (
        <section aria-labelledby="ob-h">
          <h1 id="ob-h" ref={heading} tabIndex={-1}>
            {t('onboarding.prefs')}
          </h1>
          <Card>
            <ReadingSettings locale={locale} />
          </Card>
        </section>
      )}
      <div className="onboarding__nav">
        {step > 0 ? (
          <Button variant="ghost" onClick={() => setStep(step - 1)}>
            {t('common.back')}
          </Button>
        ) : (
          <span />
        )}
        <div className="hl-cluster">
          {step < LAST ? (
            <>
              <Button variant="ghost" onClick={finish}>
                {t('onboarding.skip')}
              </Button>
              <Button variant="primary" onClick={() => setStep(step + 1)}>
                {t('common.next')}
              </Button>
            </>
          ) : (
            <Button variant="primary" onClick={finish}>
              {t('onboarding.start')}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/** A quiet link on the home page until the visitor has been through (or skipped) onboarding. */
export function WelcomeHint({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const [show, setShow] = useState(false);
  useEffect(() => {
    setShow(!document.cookie.split('; ').some((c) => c.startsWith(`${ONBOARDED_COOKIE}=`)));
  }, []);
  if (!show) return null;
  return (
    <p className="section welcome-hint">
      <ButtonLink size="sm" href={`/${locale}/welcome`}>
        {t('onboarding.cta')}
      </ButtonLink>
    </p>
  );
}
