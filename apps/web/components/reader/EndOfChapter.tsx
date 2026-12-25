import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { ButtonLink } from '@hl/ui';
import { translator, type Locale } from '@hl/shared';

/**
 * The end of a chapter: a large card naming the next chapter (prefetched by SwipeNav, so it opens
 * at once), and a smaller link back to the previous one.
 */
export function EndOfChapter({
  locale,
  prev,
  next,
}: {
  locale: Locale;
  prev: string | null;
  next: { href: string; title: string; lang?: string } | null;
}) {
  const t = translator(locale);
  return (
    <nav className="end-of-chapter" aria-label={t('reader.endOfChapter')}>
      <p className="hl-muted end-of-chapter__label">{t('reader.endOfChapter')}</p>
      {next ? (
        <Link href={next.href} rel="next" className="next-card">
          <span>
            <span className="hl-muted next-card__kicker">{t('reader.nextChapter')}</span>
            <span className="next-card__title" lang={next.lang}>
              {next.title || t('common.next')}
            </span>
          </span>
          <ChevronRight size={24} strokeWidth={1.5} aria-hidden className="hl-mirror" />
        </Link>
      ) : null}
      {prev ? (
        <ButtonLink href={prev} rel="prev" variant="ghost">
          <span className="hl-mirror" aria-hidden>
            ←
          </span>{' '}
          {t('common.prev')}
        </ButtonLink>
      ) : null}
    </nav>
  );
}
