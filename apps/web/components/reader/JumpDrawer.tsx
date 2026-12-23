'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BottomSheet } from '@hl/ui/client';
import { translator, type Locale } from '@hl/shared';
import { links } from '@/lib/links';

type Titles = { ar: string | null; en: string | null; ur: string | null };
type Volume = { id: number; number: number; title: Titles };
type Toc = {
  sections: {
    number: number;
    title: Titles;
    chapters: { id: number; number: number; title: Titles; hadithCount: number }[];
  }[];
};

const pick = (t: Titles, locale: Locale) =>
  (locale === 'ur' ? (t.ur ?? t.ar ?? t.en) : locale === 'ar' ? (t.ar ?? t.en) : (t.en ?? t.ar)) ??
  '';
const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f\u064B-\u0652\u0670]/g, '');

/**
 * Volume → section → chapter tree of a book, with a filter, the current chapter highlighted and
 * client-side links. The contents load when the drawer opens; nothing is fetched before.
 */
export function JumpDrawer({
  open,
  onClose,
  locale,
  bookSlug,
  volume,
  chapterId,
}: {
  open: boolean;
  onClose: () => void;
  locale: Locale;
  bookSlug: string;
  volume: number;
  chapterId: number | null;
}) {
  const t = translator(locale);
  const L = links(locale);
  const [volumes, setVolumes] = useState<Volume[] | null>(null);
  const [vol, setVol] = useState(volume);
  const [toc, setToc] = useState<Record<number, Toc | 'error'>>({});
  const [filter, setFilter] = useState('');
  const current = useRef<HTMLAnchorElement | null>(null);

  useEffect(() => {
    if (!open || volumes) return;
    fetch(`/api/v1/books/${encodeURIComponent(bookSlug)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((b: { volumes: Volume[] }) => setVolumes(b.volumes))
      .catch(() => setVolumes([]));
  }, [open, volumes, bookSlug]);

  const volId = volumes?.find((v) => v.number === vol)?.id;
  useEffect(() => {
    if (!open || !volId || toc[vol]) return;
    fetch(`/api/v1/volumes/${volId}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: Toc) => setToc((m) => ({ ...m, [vol]: d })))
      .catch(() => setToc((m) => ({ ...m, [vol]: 'error' })));
  }, [open, volId, vol, toc]);

  useEffect(() => {
    if (open && toc[vol]) current.current?.scrollIntoView({ block: 'center' });
  }, [open, toc, vol]);

  const data = toc[vol];
  const shown = useMemo(() => {
    if (!data || data === 'error') return [];
    const f = fold(filter.trim());
    return data.sections
      .map((s) => ({
        ...s,
        chapters: f
          ? s.chapters.filter((c) =>
              fold(`${pick(c.title, locale)} ${pick(s.title, locale)}`).includes(f),
            )
          : s.chapters,
      }))
      .filter((s) => s.chapters.length);
  }, [data, filter, locale]);

  return (
    <BottomSheet open={open} onClose={onClose} title={t('book.contents')}>
      <div className="hl-stack jump">
        {volumes && volumes.length > 1 ? (
          <div className="hl-cluster" role="tablist" aria-label={t('book.volume')}>
            {volumes.map((v) => (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={v.number === vol}
                className="hl-chip"
                onClick={() => setVol(v.number)}
              >
                {t('book.volume')} {v.number}
              </button>
            ))}
          </div>
        ) : null}
        <input
          type="search"
          className="hl-input"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={t('reader.filterChapters')}
          aria-label={t('reader.filterChapters')}
          dir="auto"
        />
        {!data ? (
          <p className="hl-muted" role="status">
            {t('common.loading')}
          </p>
        ) : data === 'error' ? (
          <p role="alert">{t('common.error')}</p>
        ) : shown.length === 0 ? (
          <p className="hl-muted">{t('search.noResults')}</p>
        ) : (
          shown.map((s) => (
            <section key={s.number} className="jump__section">
              <h3 dir="auto">{pick(s.title, locale)}</h3>
              <ol className="jump__list">
                {s.chapters.map((c) => {
                  const here = c.id === chapterId;
                  return (
                    <li key={c.id}>
                      <Link
                        ref={here ? current : undefined}
                        href={L.chapter(bookSlug, {
                          volume: vol,
                          section: s.number,
                          chapter: c.number,
                        })}
                        aria-current={here ? 'page' : undefined}
                        className="jump__item"
                        onClick={onClose}
                      >
                        <span dir="auto">{pick(c.title, locale) || `${c.number}`}</span>
                        <span className="hl-muted">{c.hadithCount}</span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))
        )}
      </div>
    </BottomSheet>
  );
}
