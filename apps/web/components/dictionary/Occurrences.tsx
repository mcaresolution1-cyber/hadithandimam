'use client';

import Link from 'next/link';
import { useState } from 'react';
import { unwrap } from '@hl/api-client';
import { Button } from '@hl/ui';
import { translator, type Locale } from '@hl/shared';
import { Highlight } from '@/components/search/Highlight';
import { browserApi } from '@/lib/browser-api';
import { links } from '@/lib/links';

type Item = {
  hadith: number;
  number: number | string | null;
  book: { slug: string; title: { ar: string | null; en: string | null } };
  volume: number | null;
  snippet: string;
};

/** Every hadith that uses a lemma, twenty at a time. */
export function Occurrences({
  locale,
  lemmaId,
  total,
  initial,
  marks,
}: {
  locale: Locale;
  lemmaId: number;
  total: number;
  initial: Item[];
  marks: { start: string; end: string };
}) {
  const t = translator(locale);
  const L = links(locale);
  const [items, setItems] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!total) return null;
  const more = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const r = await unwrap(
        browserApi().GET('/v1/dictionary/occurrences', {
          params: { query: { lemma: lemmaId, offset: items.length, limit: 20 } },
        }),
      );
      setItems((x) => [...x, ...r.items]);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section id="occurrences" aria-labelledby="occ-h">
      <h2 id="occ-h" className="dict-h">
        {t('dict.occurrences')}
      </h2>
      <p className="hl-muted" style={{ margin: 0 }}>
        {t('dict.usedIn', { n: total.toLocaleString(locale) })}
      </p>
      <ol className="dict-occ dict-occ--full">
        {items.map((o) => {
          const book = locale === 'en' ? o.book.title.en : (o.book.title.ar ?? o.book.title.en);
          return (
            <li key={o.hadith}>
              <Link href={L.hadith(o.hadith)}>
                <span className="dict-occ__text" lang="ar" dir="rtl">
                  <Highlight text={o.snippet} start={marks.start} end={marks.end} />
                </span>
                <span className="dict-occ__meta">
                  <bdi>{book}</bdi>
                  {o.number != null ? ` · #${o.number}` : ''}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
      {items.length < total ? (
        <Button variant="secondary" onClick={more} loading={busy}>
          {t('dict.more')}
        </Button>
      ) : null}
      {failed ? <p role="alert">{t('dict.error')}</p> : null}
    </section>
  );
}
