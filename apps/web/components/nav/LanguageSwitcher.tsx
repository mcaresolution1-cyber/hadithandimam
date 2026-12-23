'use client';

import Link from 'next/link';
import { Suspense } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { LOCALES, type Locale } from '@hl/shared';

const NAMES: Record<Locale, string> = { en: 'EN', ur: 'اردو', ar: 'العربية' };

/** The same page in another language: /en/search?q=x → /ur/search?q=x. */
export function swapLocale(path: string, query: string, to: Locale) {
  return `/${to}${path.replace(/^\/(en|ur|ar)(?=\/|$)/, '')}${query ? `?${query}` : ''}`;
}

interface Props {
  locale: Locale;
  label: string;
  compact?: boolean;
}

function Switcher({ locale, label, compact, query }: Props & { query: string }) {
  const path = usePathname() ?? `/${locale}`;
  return (
    <div
      className={compact ? 'lang-switch lang-switch--compact' : 'lang-switch'}
      role="group"
      aria-label={label}
    >
      {LOCALES.map((l) => (
        <Link
          key={l}
          href={swapLocale(path, query, l)}
          hrefLang={l}
          lang={l}
          aria-current={l === locale ? 'true' : undefined}
          className="lang-switch__item"
        >
          {NAMES[l]}
        </Link>
      ))}
    </div>
  );
}

function WithQuery(props: Props) {
  return <Switcher {...props} query={useSearchParams()?.toString() ?? ''} />;
}

/**
 * EN | اردو | العربية, keeping the current page and its query. The query is read under its own
 * Suspense boundary, so statically rendered pages keep their static shell (without it, they
 * render the links without the query until hydration).
 */
export function LanguageSwitcher(props: Props) {
  return (
    <Suspense fallback={<Switcher {...props} query="" />}>
      <WithQuery {...props} />
    </Suspense>
  );
}
