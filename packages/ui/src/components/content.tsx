import type { ReactNode } from 'react';
import { UiLink } from './link.js';
import { Rosette } from '../ornaments.js';
import { cx } from './primitives.js';

export type GradeCode = 'sahih' | 'muwaththaq' | 'hasan' | 'daif' | 'majhul' | 'mursal';

/** Grading chip: colour, dot shape and a text label, so colour is never the only signal. */
export function GradingBadge({
  code,
  label,
  title,
}: {
  code: GradeCode | null;
  label: string;
  title?: string;
}) {
  return (
    <span className={cx('hl-badge', `hl-badge--grade-${code ?? 'other'}`)} title={title}>
      <span className="hl-badge__dot" aria-hidden="true" />
      {label}
    </span>
  );
}

export type TranslationKind =
  'published' | 'community' | 'machine_pending' | 'machine_approved' | 'rejected';

/** Shows where a translation comes from and whether it has been reviewed. */
export function TranslationBadge({ kind, label }: { kind: TranslationKind; label: string }) {
  return <span className={cx('hl-badge', 'hl-badge--label', `hl-badge--${kind}`)}>{label}</span>;
}

/** Book · Vol · Chapter · #n, linking to the source. */
export function CitationChip({ href, children }: { href: string; children: ReactNode }) {
  return (
    <UiLink className="hl-citation" href={href}>
      <svg
        width="12"
        height="12"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        aria-hidden="true"
      >
        <path d="M4 5h11a4 4 0 0 1 4 4v10H8a4 4 0 0 1-4-4z" />
      </svg>
      <bdi>{children}</bdi>
    </UiLink>
  );
}

const COVER_PALETTES = [
  ['#0F5B4F', '#F3EBD8'],
  ['#1E3A6B', '#EDE7DA'],
  ['#5E3A22', '#F1E6D0'],
  ['#3E4A26', '#EEE9D6'],
  ['#5A2A2A', '#F2E5D8'],
  ['#2C3E44', '#EAE6DC'],
] as const;

/** Stable colour pair for a slug, so a book keeps the same generated cover everywhere. */
export function coverPalette(slug: string) {
  let h = 0;
  for (const c of slug) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COVER_PALETTES[h % COVER_PALETTES.length]!;
}

/** Book cover: the image if there is one, otherwise an ornamental frame with the Arabic title. */
export function BookCover({
  slug,
  titleAr,
  titleEn,
  imageUrl,
}: {
  slug: string;
  titleAr: string | null;
  titleEn: string | null;
  imageUrl?: string | null;
}) {
  const [bg, fg] = coverPalette(slug);
  return (
    <div
      className="hl-cover hl-grain"
      style={{ ['--hl-cover-bg' as string]: bg, ['--hl-cover-fg' as string]: fg }}
      aria-hidden="true"
    >
      {imageUrl ? (
        <img src={imageUrl} alt="" loading="lazy" />
      ) : (
        <>
          <span className="hl-cover__frame" />
          <span
            className="hl-cover__title"
            lang={titleAr ? 'ar' : 'en'}
            dir={titleAr ? 'rtl' : 'ltr'}
          >
            {titleAr ?? titleEn}
          </span>
          <Rosette />
        </>
      )}
    </div>
  );
}

export function BookCard({
  href,
  slug,
  title,
  titleAr,
  author,
  imageUrl,
  lang,
}: {
  href: string;
  slug: string;
  title: string;
  titleAr: string | null;
  author?: string | null;
  imageUrl?: string | null;
  lang?: string;
}) {
  return (
    <UiLink className="hl-book" href={href}>
      <BookCover slug={slug} titleAr={titleAr} titleEn={title} imageUrl={imageUrl} />
      <span className="hl-book__title" lang={lang}>
        {title}
      </span>
      {author ? <span className="hl-book__author">{author}</span> : null}
    </UiLink>
  );
}

export interface HadithCardText {
  lang: string;
  text: string;
  badge?: ReactNode;
  credit?: ReactNode;
}

/**
 * A hadith: Arabic matn, the isnad collapsed behind "show chain", then translations in the
 * order given. `layout="parallel"` puts Arabic and translations side by side on wide screens.
 */
export function HadithCard({
  number,
  href,
  isnadAr,
  matnAr,
  showChainLabel,
  translations = [],
  badges,
  actions,
  layout = 'stacked',
  id,
}: {
  number: ReactNode;
  href?: string;
  isnadAr?: string | null;
  matnAr: string;
  showChainLabel: string;
  translations?: HadithCardText[];
  badges?: ReactNode;
  actions?: ReactNode;
  layout?: 'stacked' | 'parallel' | 'interlinear' | 'single';
  id?: string;
}) {
  const arabic = (
    <div className="hl-hadith-card__ar">
      {isnadAr ? (
        <details className="hl-isnad">
          <summary>{showChainLabel}</summary>
          <p className="hl-ar" lang="ar" dir="rtl">
            {isnadAr}
          </p>
        </details>
      ) : null}
      <p className="hl-ar" lang="ar" dir="rtl">
        {matnAr}
      </p>
    </div>
  );
  const shown = layout === 'single' ? [] : translations;
  return (
    <article className={cx('hl-card', 'hl-hadith-card', `hl-hadith-card--${layout}`)} id={id}>
      <header className="hl-hadith-card__head">
        {href ? (
          <UiLink className="hl-hadith-card__no" href={href}>
            {number}
          </UiLink>
        ) : (
          <span className="hl-hadith-card__no">{number}</span>
        )}
        <span className="hl-cluster">{badges}</span>
      </header>
      <div className="hl-hadith-card__body">
        {arabic}
        {shown.length ? (
          <div className="hl-hadith-card__tr">
            {shown.map((t, i) => (
              <div key={i} className="hl-stack" style={{ gap: 6 }} data-tr-lang={t.lang}>
                <p
                  className={t.lang === 'ur' ? 'hl-ur' : t.lang === 'ar' ? 'hl-ar' : 'hl-en'}
                  lang={t.lang}
                  dir={t.lang === 'ur' || t.lang === 'ar' ? 'rtl' : 'ltr'}
                  style={{ margin: 0 }}
                >
                  {t.text}
                </p>
                {t.badge || t.credit ? (
                  <span className="hl-cluster hl-muted" style={{ fontSize: 13 }}>
                    {t.badge}
                    {t.credit}
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}
      </div>
      {actions ? <footer className="hl-cluster">{actions}</footer> : null}
    </article>
  );
}
