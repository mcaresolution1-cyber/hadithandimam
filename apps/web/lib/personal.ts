'use client';

import {
  entityKey,
  localDb,
  type EntityRef,
  type LocalProgress,
  type OutboxItem,
} from './local-db';

export type { EntityRef };

/** Queue a change for the server; flushed by the sync loop when signed in and online. */
async function enqueue(op: OutboxItem['op'], payload: unknown) {
  const db = await localDb();
  await db.add('outbox', { op, payload, at: Date.now() });
  window.dispatchEvent(new Event('hl:outbox'));
}

export async function isBookmarked(e: EntityRef) {
  return !!(await (await localDb()).get('bookmarks', entityKey(e)));
}

export async function toggleBookmark(e: EntityRef, label: string): Promise<boolean> {
  const db = await localDb();
  const key = entityKey(e);
  const existing = await db.get('bookmarks', key);
  if (existing) {
    await db.delete('bookmarks', key);
    await enqueue('bookmark.delete', { entity: e, serverId: existing.serverId });
    return false;
  }
  const bm = { key, entity: e, label, createdAt: Date.now() };
  await db.put('bookmarks', bm);
  await enqueue('bookmark.put', bm);
  return true;
}

export async function listBookmarks() {
  return (await (await localDb()).getAllFromIndex('bookmarks', 'createdAt')).reverse();
}

/** Remember where the reader is: per-book progress plus a reading history entry. */
export async function recordReading(p: Omit<LocalProgress, 'updatedAt'>) {
  const db = await localDb();
  const rec = { ...p, updatedAt: Date.now() };
  await db.put('progress', rec);
  await db.put('history', { ...rec, key: p.href });
  await enqueue('progress.put', rec);
}

export async function recentProgress(limit = 5) {
  return (await (await localDb()).getAllFromIndex('progress', 'updatedAt'))
    .reverse()
    .slice(0, limit);
}

export async function readingHistory(limit = 100) {
  return (await (await localDb()).getAllFromIndex('history', 'updatedAt'))
    .reverse()
    .slice(0, limit);
}
