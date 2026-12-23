'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button, ChipLink, EmptyState, ListRow, Skeleton } from '@hl/ui';
import { translator, type Locale } from '@hl/shared';
import { browserApi } from '@/lib/browser-api';
import { links, hrefOf, type Target } from '@/lib/links';
import type { EntityRef, LocalBookmark, LocalNote } from '@/lib/local-db';
import {
  deleteNote,
  listBookmarks,
  listNotes,
  readingHistory,
  removeBookmarkByKey,
} from '@/lib/personal';
import { useSession } from '../Session';

/** Local link for an entity when no server target is known (guest items). */
function hrefForEntity(locale: Locale, e: EntityRef): string | undefined {
  const L = links(locale);
  if (e.type === 'hadith') return L.hadith(e.id);
  return undefined;
}

function useLocal<T>(load: () => Promise<T>) {
  const [v, setV] = useState<T | null>(null);
  useEffect(() => {
    const go = () => void load().then(setV);
    go();
    window.addEventListener('hl:synced', go);
    return () => window.removeEventListener('hl:synced', go);
  }, []);
  return [v, setV] as const;
}

export function BookmarksList({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const { user } = useSession();
  const [items, setItems] = useLocal<LocalBookmark[]>(listBookmarks);
  const [server, setServer] = useState<Map<string, Target>>(new Map());
  const [collections, setCollections] = useState<{ id: string; name: string; count: number }[]>([]);
  const [col, setCol] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    void browserApi()
      .GET('/v1/me/bookmarks', { params: { query: { locale } } })
      .then((r) =>
        setServer(
          new Map((r.data?.items ?? []).map((b) => [`${b.entity.type}:${b.entity.id}`, b.target])),
        ),
      );
    void browserApi()
      .GET('/v1/me/collections')
      .then((r) => setCollections(r.data?.items ?? []));
  }, [user, locale, items?.length]);

  if (!items) return <Skeleton lines={5} />;
  const shown = col ? items.filter((b) => b.collection === col) : items;
  return (
    <>
      {collections.length ? (
        <nav className="hl-cluster" style={{ marginBottom: 16 }}>
          <ChipLink href="#" pressed={!col} onClick={(e) => (e.preventDefault(), setCol(null))}>
            {t('common.all')}
          </ChipLink>
          {collections.map((c) => (
            <ChipLink
              key={c.id}
              href="#"
              pressed={col === c.id}
              onClick={(e) => (e.preventDefault(), setCol(c.id))}
            >
              {c.name} · {c.count}
            </ChipLink>
          ))}
        </nav>
      ) : null}
      {shown.length === 0 ? (
        <EmptyState title={t('me.empty.bookmarks')} />
      ) : (
        <ul className="hl-list">
          {shown.map((b) => {
            const target = server.get(b.key);
            const href = target ? hrefOf(locale, target) : hrefForEntity(locale, b.entity);
            return (
              <ListRow
                key={b.key}
                title={
                  href ? (
                    <Link href={href}>
                      <bdi>{b.label}</bdi>
                    </Link>
                  ) : (
                    <bdi>{b.label}</bdi>
                  )
                }
                subtitle={new Date(b.createdAt).toLocaleDateString(locale)}
                meta={
                  <Button
                    icon
                    size="sm"
                    variant="ghost"
                    aria-label={t('common.delete')}
                    onClick={async (e) => {
                      e.preventDefault();
                      await removeBookmarkByKey(b.key);
                      setItems(items.filter((x) => x.key !== b.key));
                    }}
                  >
                    <Trash2 size={18} strokeWidth={1.5} aria-hidden />
                  </Button>
                }
              />
            );
          })}
        </ul>
      )}
    </>
  );
}

export function NotesList({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const [items, setItems] = useLocal<LocalNote[]>(listNotes);
  if (!items) return <Skeleton lines={5} />;
  if (!items.length) return <EmptyState title={t('me.empty.notes')} />;
  return (
    <ul className="hl-list">
      {items.map((n) => (
        <ListRow
          key={n.id}
          title={(() => {
            const href = hrefForEntity(locale, n.entity);
            return href ? (
              <Link href={href}>
                <bdi>{n.label}</bdi>
              </Link>
            ) : (
              <bdi>{n.label}</bdi>
            );
          })()}
          subtitle={<span style={{ whiteSpace: 'pre-wrap' }}>{n.body}</span>}
          meta={
            <Button
              icon
              size="sm"
              variant="ghost"
              aria-label={t('common.delete')}
              onClick={async (e) => {
                e.preventDefault();
                await deleteNote(n.id);
                setItems(items.filter((x) => x.id !== n.id));
              }}
            >
              <Trash2 size={18} strokeWidth={1.5} aria-hidden />
            </Button>
          }
        />
      ))}
    </ul>
  );
}

export function HistoryList({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const { user } = useSession();
  const [items, setItems] = useLocal(() => readingHistory(200));
  const [remote, setRemote] = useState<
    { id: string; label: string; target: Target; visitedAt: string }[] | null
  >(null);
  useEffect(() => {
    if (user)
      void browserApi()
        .GET('/v1/me/history', { params: { query: { locale, limit: 100 } } })
        .then((r) => setRemote(r.data?.items ?? []));
  }, [user, locale]);

  // Signed in: the account's history (all devices). Guest: this device's.
  const rows = remote
    ? remote.map((h) => ({
        key: h.id,
        href: hrefOf(locale, h.target),
        label: h.label,
        at: Date.parse(h.visitedAt),
      }))
    : (items ?? []).map((h) => ({ key: h.key, href: h.href, label: h.label, at: h.updatedAt }));
  if (!items && !remote) return <Skeleton lines={5} />;
  return (
    <>
      {rows.length ? (
        <ul className="hl-list">
          {rows.map((h) => (
            <ListRow
              key={h.key}
              href={h.href}
              title={<bdi>{h.label}</bdi>}
              meta={new Date(h.at).toLocaleDateString(locale)}
            />
          ))}
        </ul>
      ) : (
        <EmptyState title={t('me.empty.history')} />
      )}
      {rows.length ? (
        <Button
          variant="ghost"
          style={{ marginTop: 16 }}
          onClick={async () => {
            const { localDb } = await import('@/lib/local-db');
            await (await localDb()).clear('history');
            if (user) await browserApi().DELETE('/v1/me/history');
            setItems([]);
            setRemote(user ? [] : null);
          }}
        >
          {t('me.clearHistory')}
        </Button>
      ) : null}
    </>
  );
}
