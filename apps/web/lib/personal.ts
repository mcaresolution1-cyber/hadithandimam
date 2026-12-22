'use client';

import {
  entityKey,
  localDb,
  type EntityRef,
  type LocalHighlight,
  type LocalNote,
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
  const bm = { key, entity: e, label, createdAt: Date.now(), updatedAt: Date.now() };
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

// ---- highlights and notes (offline first, synced when signed in)

export async function highlightsFor(e: EntityRef) {
  return (await localDb()).getAllFromIndex('highlights', 'entity', entityKey(e));
}

export async function addHighlight(h: Omit<LocalHighlight, 'id' | 'entityKey' | 'createdAt'>) {
  const rec: LocalHighlight = {
    ...h,
    id: crypto.randomUUID(),
    entityKey: entityKey(h.entity),
    createdAt: Date.now(),
  };
  await (await localDb()).put('highlights', rec);
  await enqueue('highlight.put', rec);
  return rec;
}

export async function removeHighlight(id: string) {
  const db = await localDb();
  const h = await db.get('highlights', id);
  if (!h) return;
  await db.delete('highlights', id);
  await enqueue('highlight.delete', h);
}

export async function notesFor(e: EntityRef) {
  return (await (await localDb()).getAll('notes')).filter(
    (n) => entityKey(n.entity) === entityKey(e),
  );
}

export async function listNotes() {
  return (await (await localDb()).getAllFromIndex('notes', 'updatedAt')).reverse();
}

export async function saveNote(n: { id?: string; entity: EntityRef; label: string; body: string }) {
  const rec: LocalNote = {
    id: n.id ?? crypto.randomUUID(),
    entity: n.entity,
    label: n.label,
    body: n.body,
    updatedAt: Date.now(),
  };
  await (await localDb()).put('notes', rec);
  await enqueue('note.put', rec);
  return rec;
}

export async function deleteNote(id: string) {
  const db = await localDb();
  const n = await db.get('notes', id);
  if (!n) return;
  await db.delete('notes', id);
  await enqueue('note.delete', n);
}

export async function removeBookmarkByKey(key: string) {
  const db = await localDb();
  const b = await db.get('bookmarks', key);
  if (!b) return;
  await db.delete('bookmarks', key);
  await enqueue('bookmark.delete', { entity: b.entity });
}
