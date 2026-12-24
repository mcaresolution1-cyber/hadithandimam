import { notFound } from 'next/navigation';
import { Divider } from '@hl/ui';
import { formatCitation } from '@hl/shared';
import { api, load, READER_LANGS } from '@/lib/api';
import { i18n, localeFrom, pickTitle } from '@/lib/i18n';
import { links } from '@/lib/links';
import { HadithBlock } from '@/components/reader/HadithBlock';
import { ReaderBar } from '@/components/reader/ReaderBar';
import { EndOfChapter } from '@/components/reader/EndOfChapter';
import { ReadingTracker } from '@/components/ReadingTracker';
import { SwipeNav } from '@/components/SwipeNav';

type Params = Promise<{
  locale: string;
  slug: string;
  vol: string;
  section: string;
  chapter: string;
}>;

async function getChapter(p: Awaited<Params>) {
  const n = [p.vol, p.section, p.chapter];
  if (!n.every((x) => /^\d+$/.test(x))) notFound();
  return load(
    api.GET('/v1/books/{slug}/volumes/{volume}/sections/{section}/chapters/{chapter}', {
      params: {
        path: {
          slug: p.slug,
          volume: Number(p.vol),
          section: Number(p.section),
          chapter: Number(p.chapter),
        },
        query: { langs: READER_LANGS },
      },
    }),
  );
}

export async function generateMetadata({ params }: { params: Params }) {
  const locale = await localeFrom(params);
  const c = await getChapter(await params);
  return { title: `${pickTitle(c.title, locale).text} · ${pickTitle(c.book.title, locale).text}` };
}

/** Chapter view: the list of hadith with the reader controls. */
export default async function ChapterPage({ params }: { params: Params }) {
  const p = await params;
  const locale = await localeFrom(params);
  const { t } = i18n(locale);
  const L = links(locale);
  const c = await getChapter(p);
  const bookTitle = pickTitle(c.book.title, locale).text;
  const sectionTitle = pickTitle(c.section.title, locale);
  const title = pickTitle(c.title, locale);
  const prev = c.prev ? L.chapter(c.book.slug, c.prev.path) : null;
  const next = c.next ? L.chapter(c.book.slug, c.next.path) : null;
  const here = L.chapter(c.book.slug, {
    volume: c.volume.number,
    section: c.section.number,
    chapter: c.number,
  });
  return (
    <div className="hl-column">
      <SwipeNav prev={prev} next={next} />
      <ReadingTracker
        entity={{ type: 'chapter', id: c.id }}
        bookSlug={c.book.slug}
        bookTitle={bookTitle}
        href={here}
        label={`${t('book.volume')} ${c.volume.number} › ${title.text}`}
        position={0}
      />
      <ReaderBar
        locale={locale}
        backHref={L.volume(c.book.slug, c.volume.number)}
        crumbs={[
          { label: bookTitle, href: L.book(c.book.slug) },
          { label: `${t('book.volume')} ${c.volume.number}` },
          { label: sectionTitle.text, lang: sectionTitle.lang },
          ...(title.text && title.text !== sectionTitle.text
            ? [{ label: title.text, lang: title.lang }]
            : []),
        ]}
        status={t('reader.hadithCount', { n: c.hadith.length })}
        book={{ slug: c.book.slug, volume: c.volume.number, chapterId: c.id }}
        rememberKey={`chapter:${c.id}`}
        prev={prev}
        next={next}
        listen={
          c.hadith[0]
            ? {
                entity: 'hadith',
                id: c.hadith[0].id,
                title: `${bookTitle} #${c.hadith[0].number}`,
                href: L.hadith(c.hadith[0].id),
                // The player continues through the chapter, then into the next one.
                prev: null,
                next: c.hadith[1]?.id ?? null,
              }
            : null
        }
      />
      <header className="page-head">
        <h1 lang={title.lang} style={{ margin: 0 }}>
          {title.text}
        </h1>
        <p className="hl-muted" style={{ margin: 0 }}>
          <span lang={sectionTitle.lang}>{sectionTitle.text}</span> ·{' '}
          {t('reader.hadithCount', { n: c.hadith.length })}
        </p>
      </header>
      <div className="hl-stack">
        {c.hadith.map((h) => {
          const cite = {
            book: bookTitle,
            bookSlug: c.book.slug,
            volume: c.volume.number,
            section: sectionTitle.text || undefined,
            chapter: title.text && title.text !== sectionTitle.text ? title.text : undefined,
            hadithNo: h.number,
            url: `${process.env.WEB_URL ?? 'http://localhost:3000'}${L.hadith(h.id)}`,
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
      <Divider />
      <EndOfChapter
        locale={locale}
        prev={prev}
        next={
          next && c.next
            ? {
                href: next,
                title: pickTitle(c.next.title, locale).text,
                lang: pickTitle(c.next.title, locale).lang,
              }
            : null
        }
      />
    </div>
  );
}
