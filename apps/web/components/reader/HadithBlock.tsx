import { GradingBadge, HadithCard, TranslationBadge } from '@hl/ui';
import { translator, type Locale } from '@hl/shared';
import type { Hadith } from '@/lib/api';
import { links } from '@/lib/links';
import { HadithActions } from '../HadithActions';

type Brief = Pick<
  Hadith,
  'id' | 'number' | 'isnadAr' | 'matnAr' | 'textAr' | 'translations' | 'gradings'
>;

/** One hadith as rendered in chapter lists and on its own page. */
export function HadithBlock({
  h,
  locale,
  citation,
  compactActions = true,
  linkNumber = true,
}: {
  h: Brief;
  locale: Locale;
  citation: Hadith['citation'];
  compactActions?: boolean;
  linkNumber?: boolean;
}) {
  const t = translator(locale);
  const L = links(locale);
  // One translation per language: the first is the best (approved, published first).
  const seen = new Set<string>();
  const translations = h.translations.filter((x) => !seen.has(x.lang) && seen.add(x.lang));
  // An Urdu reader is told when English stands in for a missing Urdu translation.
  const urduMissing = locale === 'ur' && !translations.some((x) => x.lang === 'ur');
  const grade = h.gradings[0];
  return (
    <HadithCard
      id={`h-${h.number}`}
      number={`#${h.number}`}
      href={linkNumber ? L.hadith(h.id) : undefined}
      isnadAr={h.isnadAr}
      matnAr={h.matnAr ?? h.textAr}
      showChainLabel={t('reader.showChain')}
      translations={translations.map((x, i) => ({
        lang: x.lang,
        text: x.text,
        badge: (
          <>
            {x.label.kind === 'published' ? null : (
              <TranslationBadge kind={x.label.kind} label={t(`tr.${x.label.kind}`)} />
            )}
            {urduMissing && i === 0 ? (
              <span className="hl-tag hl-urdu-soon" lang="ur" dir="rtl">
                {t('reader.urduSoon')}
              </span>
            ) : null}
          </>
        ),
        credit:
          x.translator || x.reviewedBy ? (
            <span>
              {x.translator}
              {x.reviewedBy ? (
                <>
                  {x.translator ? ' · ' : ''}
                  {t('tr.reviewedBy', { name: x.reviewedBy.name })}
                </>
              ) : null}
            </span>
          ) : undefined,
      }))}
      badges={
        grade ? (
          <GradingBadge
            code={grade.gradeCode}
            label={
              grade.gradeCode ? t(`grade.${grade.gradeCode}`) : (grade.gradeAr ?? t('grade.other'))
            }
            title={grade.gradeCode ? t(`grade.explain.${grade.gradeCode}`) : undefined}
          />
        ) : null
      }
      actions={
        <HadithActions
          locale={locale}
          hadithId={h.id}
          text={h.matnAr ?? h.textAr}
          citation={citation}
          compact={compactActions}
          translation={
            translations.find((x) => x.lang === (locale === 'ar' ? 'en' : locale)) ??
            translations[0]
          }
          translations={translations.map((x) => ({
            id: x.id,
            lang: x.lang,
            translator: x.translator,
            origin: x.origin,
          }))}
        />
      }
    />
  );
}
