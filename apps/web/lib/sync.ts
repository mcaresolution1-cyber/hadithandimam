'use client';

import type { Locale } from '@hl/shared';
import { browserApi } from './browser-api';
import { entityKey, localDb, type EntityRef } from './local-db';
import { hrefOf } from './links';
import { unwrap } from '@hl/api-client';

let running: Promise<SyncOutcome> | null = null;

export type SyncOutcome =
  | { ok: true; at: string; rejected: number }
  | { ok: false; reason: 'offline' | 'signed-out' | 'error' };

/**
 * Pushes this device's queued changes (including everything saved as a guest) and pulls what
 * changed on the account since the last sync. The server keeps the newest change per item.
 */
export function syncNow(locale: Locale): Promise<SyncOutcome> {
  running ??= run(locale).finally(() => {
    running = null;
  });
  return running;
}

async function run(locale: Locale): Promise<SyncOutcome> {
  if (!navigator.onLine) return { ok: false, reason: 'offline' };
  const db = await localDb();
  const outbox = await db.getAll('outbox');
  const since = (await db.get('kv', 'lastSync')) as string | undefined;

  // Collapse the queue to the latest change per item.
  const bookmarks = new Map<string, { entity: EntityRef; updatedAt: string; deleted: boolean }>();
  const highlights = new Map<string, Record<string, unknown>>();
  const notes = new Map<string, Record<string, unknown>>();
  const progress = new Map<string, { entity: EntityRef; percent: number; updatedAt: string }>();
  const history: { entity: EntityRef; visitedAt: string }[] = [];
  for (const item of outbox) {
    const at = new Date(item.at).toISOString();
    const p = item.payload as Record<string, unknown> & { entity: EntityRef };
    switch (item.op) {
      case 'bookmark.put':
      case 'bookmark.delete':
        bookmarks.set(entityKey(p.entity), {
          entity: p.entity,
          updatedAt: at,
          deleted: item.op === 'bookmark.delete',
        });
        break;
      case 'highlight.put':
      case 'highlight.delete':
        highlights.set(p.id as string, {
          id: p.id,
          entity: p.entity,
          lang: p.lang,
          start: p.start,
          end: p.end,
          color: p.color,
          updatedAt: at,
          deleted: item.op === 'highlight.delete',
        });
        break;
      case 'note.put':
      case 'note.delete':
        notes.set(p.id as string, {
          id: p.id,
          entity: p.entity,
          bodyMd: p.body || '-',
          updatedAt: at,
          deleted: item.op === 'note.delete',
        });
        break;
      case 'progress.put':
        if (p.entity) {
          progress.set(p.bookSlug as string, {
            entity: p.entity,
            percent: (p.position as number) ?? 0,
            updatedAt: at,
          });
          history.push({ entity: p.entity, visitedAt: at });
        }
        break;
    }
  }

  const res = await browserApi().POST('/v1/me/sync', {
    body: {
      since,
      locale,
      bookmarks: [...bookmarks.values()],
      highlights: [...highlights.values()] as never,
      notes: [...notes.values()] as never,
      progress: [...progress.values()],
      history: history.slice(-500),
    },
  });
  if (res.response.status === 401) return { ok: false, reason: 'signed-out' };
  const data = await unwrap(Promise.resolve(res)).catch(() => null);
  if (!data) return { ok: false, reason: 'error' };

  const tx = db.transaction(
    ['outbox', 'bookmarks', 'highlights', 'notes', 'progress', 'kv'],
    'readwrite',
  );
  // Only remove what was sent; changes made during the request stay queued.
  for (const item of outbox) await tx.objectStore('outbox').delete(item.id!);
  if (!since) await tx.objectStore('bookmarks').clear();
  for (const b of data.bookmarks) {
    const key = entityKey(b.entity);
    if (b.deleted) await tx.objectStore('bookmarks').delete(key);
    else
      await tx.objectStore('bookmarks').put({
        key,
        entity: b.entity,
        label: b.label,
        collection: b.collectionId,
        createdAt: Date.parse(b.createdAt),
        updatedAt: Date.parse(b.updatedAt),
        serverId: b.id,
      });
  }
  for (const h of data.highlights) {
    if (h.deleted) await tx.objectStore('highlights').delete(h.id);
    else
      await tx.objectStore('highlights').put({
        id: h.id,
        entity: h.entity,
        entityKey: entityKey(h.entity),
        lang: h.lang,
        start: h.start,
        end: h.end,
        text: '',
        color: h.color as 'gold',
        createdAt: Date.parse(h.createdAt),
        serverId: h.id,
      });
  }
  for (const n of data.notes) {
    if (n.deleted) await tx.objectStore('notes').delete(n.id);
    else
      await tx.objectStore('notes').put({
        id: n.id,
        entity: n.entity,
        label: n.label,
        body: n.bodyMd,
        updatedAt: Date.parse(n.updatedAt),
        serverId: n.id,
      });
  }
  for (const p of data.progress)
    await tx.objectStore('progress').put({
      entity: p.entity,
      bookSlug: p.book.slug,
      bookTitle: p.book.title,
      href: hrefOf(locale, p.target),
      label: p.label,
      position: p.percent,
      updatedAt: Date.parse(p.updatedAt),
    });
  await tx.objectStore('kv').put(data.serverTime, 'lastSync');
  await tx.done;
  window.dispatchEvent(new Event('hl:synced'));
  return { ok: true, at: data.serverTime, rejected: data.rejected.length };
}

/** Forget the account's copy on this device (sign-out). Guest data saved before sign-in went to the account. */
export async function clearLocalAccountData() {
  const db = await localDb();
  const tx = db.transaction(
    ['bookmarks', 'highlights', 'notes', 'progress', 'history', 'outbox', 'kv'],
    'readwrite',
  );
  for (const s of ['bookmarks', 'highlights', 'notes', 'progress', 'history', 'outbox'] as const)
    await tx.objectStore(s).clear();
  await tx.objectStore('kv').delete('lastSync');
  await tx.done;
  window.dispatchEvent(new Event('hl:synced'));
}
