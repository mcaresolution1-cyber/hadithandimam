'use client';

import { useState } from 'react';
import { GradingBadge } from '@hl/ui';
import { BottomSheet } from '@hl/ui/client';
import { translator, type Locale } from '@hl/shared';

type Grade = {
  grader: string;
  work: string | null;
  gradeAr: string | null;
  gradeEn: string | null;
  gradeCode: 'sahih' | 'muwaththaq' | 'hasan' | 'daif' | 'majhul' | 'mursal' | null;
  reference: string | null;
};

/** Grading badges; tapping opens a sheet that explains each grade and who gave it. */
export function GradeExplain({ locale, gradings }: { locale: Locale; gradings: Grade[] }) {
  const t = translator(locale);
  const [open, setOpen] = useState(false);
  if (!gradings.length) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="hl-cluster"
        style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer' }}
        aria-haspopup="dialog"
      >
        {gradings.map((g, i) => (
          <GradingBadge
            key={i}
            code={g.gradeCode}
            label={g.gradeCode ? t(`grade.${g.gradeCode}`) : (g.gradeAr ?? t('grade.other'))}
          />
        ))}
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title={t('reader.gradings')}>
        <h2>{t('reader.gradings')}</h2>
        <div className="hl-stack">
          {gradings.map((g, i) => (
            <div key={i} className="hl-stack" style={{ gap: 6 }}>
              <GradingBadge
                code={g.gradeCode}
                label={g.gradeCode ? t(`grade.${g.gradeCode}`) : (g.gradeAr ?? t('grade.other'))}
              />
              {g.gradeCode ? (
                <p style={{ margin: 0 }}>{t(`grade.explain.${g.gradeCode}`)}</p>
              ) : null}
              <p className="hl-muted" style={{ margin: 0, fontSize: 14 }}>
                {g.grader}
                {g.work ? ` · ${g.work}` : ''}
                {g.reference ? ` · ${g.reference}` : ''}
              </p>
              {g.gradeAr ? (
                <p lang="ar" dir="rtl" className="hl-muted" style={{ margin: 0 }}>
                  {g.gradeAr}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      </BottomSheet>
    </>
  );
}
