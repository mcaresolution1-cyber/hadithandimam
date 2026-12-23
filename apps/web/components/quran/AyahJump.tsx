'use client';

import { useState } from 'react';
import { translator, type Locale } from '@hl/shared';

/** "Go to ayah": scrolls to the ayah in this surah (each ayah has id `ayah-N`). */
export function AyahJump({ locale, count }: { locale: Locale; count: number }) {
  const t = translator(locale);
  const [n, setN] = useState('');
  return (
    <form
      className="ayah-jump"
      onSubmit={(e) => {
        e.preventDefault();
        const k = Math.min(count, Math.max(1, Number(n) || 1));
        const el = document.getElementById(`ayah-${k}`);
        if (!el) return;
        history.replaceState(null, '', `#ayah-${k}`);
        el.scrollIntoView({ block: 'start' });
      }}
    >
      <label className="hl-visually-hidden" htmlFor="ayah-jump">
        {t('quran.ayahNo')}
      </label>
      <input
        id="ayah-jump"
        className="hl-input"
        type="number"
        inputMode="numeric"
        min={1}
        max={count}
        placeholder={`${t('quran.jumpAyah')} (1–${count})`}
        value={n}
        onChange={(e) => setN(e.target.value)}
      />
      <button type="submit" className="hl-btn hl-btn--secondary">
        {t('common.go')}
      </button>
    </form>
  );
}
