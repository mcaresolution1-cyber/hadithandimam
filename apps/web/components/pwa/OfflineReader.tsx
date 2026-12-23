'use client';
/* eslint-disable no-restricted-syntax -- the offline reader runs without the network: its links
   must be full loads that the service worker answers from the downloaded pack. */

import { useEffect, useState } from 'react';
import { EmptyState, HeaderBand, ListRow } from '@hl/ui';
import { formatCitation, translator, type Locale } from '@hl/shared';
import { findHadithPack, listPacks, type PackData } from '@/lib/offline';
import type { PackRecord } from '@/lib/local-db';
import { pickTitle } from '@/lib/i18n';
import { links } from '@/lib/links';
import { HadithBlock } from '@/components/reader/HadithBlock';
import { ReaderControls } from '@/components/ReaderControls';
import { SwipeNav } from '@/components/SwipeNav';

type Chapter = PackData['chapters'][number];
type View =
  | { kind: 'loading' }
  | { kind: 'index'; packs: PackRecord[] }
  | { kind: 'missing'; packs: PackRecord[] }
  | { kind: 'book'; pack: PackData; volume?: number; all: PackData[] }
  | { kind: 'chapter'; pack: PackData; chapter: Chapter; prev?: Chapter; next?: Chapter }
  | { kind: 'hadith'; pack: PackData; chapter: Chapter; id: number }
  | {
      kind: 'page';
      pack: PackData;
      volume: number;
      page: PackData['pages'][number];
      prev?: number;
      next?: number;
    };

const data = (p: PackRecord) => p.data as PackData;

/** Chooses what to show for the address the reader asked for. */
async function resolve(path: string): Promise<View> {
  const s = path.split('/').filter(Boolean).slice(1).map(decodeURIComponent); // drop the locale
  const packs = await listPacks();
  const bookPacks = (slug: string) => packs.filter((p) => p.slug === slug).map(data);
  if (s.length === 0 || s[0] === 'offline') return { kind: 'index', packs };
  if (s[0] === 'hadith' && /^\d+$/.test(s[1] ?? '')) {
    const id = Number(s[1]);
    const rec = await findHadithPack(id);
    const pack = rec && data(rec);
    const chapter = pack?.chapters.find((c) => c.hadith.some((h) => h.id === id));
    return pack && chapter ? { kind: 'hadith', pack, chapter, id } : { kind: 'missing', packs };
  }
  if (s[0] === 'book' && s[1]) {
    const all = bookPacks(s[1]);
    if (!all.length) return { kind: 'missing', packs };
    const vol = s[2] ? Number(s[2]) : undefined;
    const pack = (vol && all.find((p) => p.book.volumes.some((v) => v.number === vol))) || all[0]!;
    if (s.length <= 3) return { kind: 'book', pack, volume: vol, all };
    if (s[3] === 'page' && s[4]) {
      const pages = pack.pages.filter((p) => p.volume === vol);
      const i = pages.findIndex((p) => p.pageNo === Number(s[4]));
      if (i < 0) return { kind: 'missing', packs };
      return {
        kind: 'page',
        pack,
        volume: vol!,
        page: pages[i]!,
        prev: pages[i - 1]?.pageNo,
        next: pages[i + 1]?.pageNo,
      };
    }
    const volume = pack.book.volumes.find((v) => v.number === vol);
    const section = volume?.sections.find((x) => x.number === Number(s[3]));
    const chapters = pack.chapters;
    const i = chapters.findIndex((c) => c.sectionId === section?.id && c.number === Number(s[4]));
    if (i < 0) return { kind: 'missing', packs };
    return {
      kind: 'chapter',
      pack,
      chapter: chapters[i]!,
      prev: chapters[i - 1],
      next: chapters[i + 1],
    };
  }
  return { kind: 'missing', packs };
}

export function OfflineReader({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const L = links(locale);
  const [view, setView] = useState<View>({ kind: 'loading' });
  useEffect(() => {
    void resolve(window.location.pathname).then(setView);
  }, []);
  // The precached page's title says "Offline"; show what is actually being read.
  useEffect(() => {
    const suffix = document.title.includes(' · ')
      ? document.title.slice(document.title.indexOf(' · '))
      : '';
    const name =
      view.kind === 'chapter' || view.kind === 'hadith'
        ? pickTitle(view.chapter.title, locale).text || pickTitle(view.pack.book.title, locale).text
        : view.kind === 'book' || view.kind === 'page'
          ? pickTitle(view.pack.book.title, locale).text
          : null;
    if (!name) return;
    const want = `${name}${suffix}`;
    document.title = want;
    // Next may write the page's own ("Offline") title after hydration; keep ours.
    const head = document.querySelector('head')!;
    const keep = new MutationObserver(() => {
      if (document.title !== want) document.title = want;
    });
    keep.observe(head, { subtree: true, childList: true, characterData: true });
    return () => keep.disconnect();
  }, [view, locale]);

  const chapterPath = (pack: PackData, c: Chapter) => {
    const sec = pack.book.volumes
      .find((v) => v.number === c.volume)
      ?.sections.find((x) => x.id === c.sectionId);
    return L.chapter(pack.slug, { volume: c.volume, section: sec?.number ?? 0, chapter: c.number });
  };
  const badge = (
    <p className="offline-badge" role="status">
      {t('offline.reading')}
    </p>
  );

  switch (view.kind) {
    case 'loading':
      return null;
    case 'index':
    case 'missing':
      return (
        <div className="hl-column">
          <HeaderBand />
          <header className="page-head">
            <h1>{t('offline.title')}</h1>
            <p className="hl-muted" style={{ margin: 0 }}>
              {view.kind === 'missing' ? t('offline.notSaved') : t('offline.body')}
            </p>
          </header>
          <section className="section">
            <div className="section__head">
              <h2>{t('offline.saved')}</h2>
            </div>
            {view.packs.length === 0 ? (
              <EmptyState title={t('me.empty.downloads')} />
            ) : (
              <ul className="hl-list">
                {view.packs.map((p) => (
                  <ListRow
                    key={p.key}
                    href={`${L.book(p.slug)}${p.volume ? `/${p.volume}` : ''}`}
                    title={p.title}
                  />
                ))}
              </ul>
            )}
          </section>
        </div>
      );
    case 'book': {
      const title = pickTitle(view.pack.book.title, locale);
      // One pack per volume for multi-volume books: list every volume that is on the device.
      const vols = view.all
        .flatMap((p) => p.book.volumes.map((v) => ({ v, pack: p })))
        .filter(({ v }, i, a) => a.findIndex((x) => x.v.number === v.number) === i)
        .filter(({ v }) => !view.volume || v.number === view.volume)
        .sort((a, b) => a.v.number - b.v.number);
      return (
        <div className="hl-column">
          {badge}
          <header className="page-head">
            <h1 lang={title.lang}>{title.text}</h1>
          </header>
          {vols.map(({ v, pack }) => (
            <section key={v.number} className="section">
              <h2>{`${t('book.volume')} ${v.number}`}</h2>
              {pack.book.kind === 'text' ? (
                <ul className="hl-list">
                  {pack.pages
                    .filter((p) => p.volume === v.number && p.chapterId != null)
                    .filter((p, i, a) => a.findIndex((x) => x.chapterId === p.chapterId) === i)
                    .map((p) => {
                      const c = pack.chapters.find((x) => x.id === p.chapterId);
                      const ct = c
                        ? pickTitle(c.title, locale)
                        : { text: `${p.pageNo}`, lang: locale };
                      return (
                        <ListRow
                          key={p.pageNo}
                          href={L.page(pack.slug, v.number, p.pageNo)}
                          title={ct.text}
                          lang={ct.lang}
                        />
                      );
                    })}
                </ul>
              ) : (
                v.sections.map((sec) => {
                  const st = pickTitle(sec.title, locale);
                  return (
                    <details key={sec.id} open={v.sections.length === 1}>
                      <summary lang={st.lang}>{st.text}</summary>
                      <ul className="hl-list">
                        {pack.chapters
                          .filter((c) => c.sectionId === sec.id)
                          .map((c) => {
                            const ct = pickTitle(c.title, locale);
                            return (
                              <ListRow
                                key={c.id}
                                href={chapterPath(pack, c)}
                                title={ct.text || `${c.number}`}
                                lang={ct.lang}
                              />
                            );
                          })}
                      </ul>
                    </details>
                  );
                })
              )}
            </section>
          ))}
        </div>
      );
    }
    case 'chapter':
    case 'hadith': {
      const { pack, chapter } = view;
      const bookTitle = pickTitle(pack.book.title, locale).text;
      const title = pickTitle(chapter.title, locale);
      const list =
        view.kind === 'hadith' ? chapter.hadith.filter((h) => h.id === view.id) : chapter.hadith;
      const prev = view.kind === 'chapter' && view.prev ? chapterPath(pack, view.prev) : null;
      const next = view.kind === 'chapter' && view.next ? chapterPath(pack, view.next) : null;
      return (
        <div className="hl-column">
          {view.kind === 'chapter' && <SwipeNav prev={prev} next={next} />}
          {badge}
          <header className="page-head">
            <nav className="page-head__eyebrow">
              <a href={L.book(pack.slug)}>{bookTitle}</a> ›{' '}
              {`${t('book.volume')} ${chapter.volume}`}
            </nav>
            <div className="toolbar" style={{ justifyContent: 'space-between' }}>
              <h1 lang={title.lang} style={{ margin: 0 }}>
                {view.kind === 'hadith' ? (
                  <a href={chapterPath(pack, chapter)}>{title.text}</a>
                ) : (
                  title.text
                )}
              </h1>
              <ReaderControls locale={locale} />
            </div>
          </header>
          <div className="hl-stack">
            {list.map((h) => {
              const cite = {
                book: bookTitle,
                bookSlug: pack.slug,
                volume: chapter.volume,
                chapter: title.text || undefined,
                hadithNo: h.number,
                url: `${window.location.origin}${L.hadith(h.id)}`,
              };
              return (
                <HadithBlock
                  key={h.id}
                  h={h}
                  locale={locale}
                  citation={{ ...cite, text: formatCitation(cite, locale) }}
                />
              );
            })}
          </div>
          {(prev || next) && (
            <nav className="pager">
              {prev ? <a href={prev}>{t('common.prev')}</a> : <span />}
              {next ? <a href={next}>{t('common.next')}</a> : null}
            </nav>
          )}
        </div>
      );
    }
    case 'page': {
      const { pack, page } = view;
      const prev = view.prev != null ? L.page(pack.slug, view.volume, view.prev) : null;
      const next = view.next != null ? L.page(pack.slug, view.volume, view.next) : null;
      return (
        <div className="hl-column">
          <SwipeNav prev={prev} next={next} />
          {badge}
          <header className="page-head">
            <nav className="page-head__eyebrow">
              <a href={L.book(pack.slug)}>{pickTitle(pack.book.title, locale).text}</a> ›{' '}
              {`${t('book.volume')} ${view.volume}`}
            </nav>
            <h1>{t('search.page', { n: String(page.pageNo) })}</h1>
          </header>
          <article className="hl-card" lang="ar" dir="rtl">
            {page.textAr
              .split(/\n+/)
              .filter((l) => l.trim())
              .map((b, i) =>
                b.startsWith('##') ? (
                  <h2
                    key={i}
                    className="hl-ar"
                    style={{ fontWeight: 700, fontSize: 'calc(var(--hl-reading-ar) * 1.1)' }}
                  >
                    {b.replace(/^#+\s*/, '')}
                  </h2>
                ) : (
                  <p key={i} className="hl-ar" style={{ margin: '0 0 12px' }}>
                    {b}
                  </p>
                ),
              )}
          </article>
          <nav className="pager">
            {prev ? <a href={prev}>{t('common.prev')}</a> : <span />}
            {next ? <a href={next}>{t('common.next')}</a> : null}
          </nav>
        </div>
      );
    }
  }
}
