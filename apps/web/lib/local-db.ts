'use client';

import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

/**
 * Everything the reader keeps on the device: personal data (guest mode, and the offline copy of a
 * signed-in reader's data), an outbox of changes waiting to sync, and downloaded books.
 */
/** Same shape as the API's EntityRef, so local items sync without translation. */
export interface EntityRef {
  type: 'book' | 'chapter' | 'hadith' | 'book_page' | 'pdf_page' | 'ayah' | 'dua';
  id: number;
}

export interface LocalBookmark {
  key: string; // `${type}:${id}`
  entity: EntityRef;
  label: string;
  collection?: string | null;
  createdAt: number;
  /** Last change, for last-write-wins merging with the account. */
  updatedAt?: number;
  serverId?: string;
}
export interface LocalHighlight {
  id: string;
  entity: EntityRef;
  entityKey: string;
  lang: string;
  start: number;
  end: number;
  text: string;
  color: 'gold' | 'green' | 'blue' | 'rose';
  createdAt: number;
  serverId?: string;
}
export interface LocalNote {
  id: string;
  entity: EntityRef;
  label: string;
  body: string;
  updatedAt: number;
  serverId?: string;
}
export interface LocalProgress {
  entity: EntityRef;
  bookSlug: string;
  bookTitle: string;
  href: string;
  label: string;
  position: number; // percent through the book, 0–100
  updatedAt: number;
}
export interface OutboxItem {
  id?: number;
  op:
    | 'bookmark.put'
    | 'bookmark.delete'
    | 'highlight.put'
    | 'highlight.delete'
    | 'note.put'
    | 'note.delete'
    | 'progress.put';
  payload: unknown;
  at: number;
}
export interface PackRecord {
  key: string; // `${slug}` or `${slug}:${volume}`
  slug: string;
  volume: number | null;
  version: number;
  title: string;
  bytes: number;
  savedAt: number;
  data: unknown;
}

interface HlDB extends DBSchema {
  bookmarks: { key: string; value: LocalBookmark; indexes: { createdAt: number } };
  highlights: { key: string; value: LocalHighlight; indexes: { entity: string } };
  notes: { key: string; value: LocalNote; indexes: { updatedAt: number } };
  progress: { key: string; value: LocalProgress; indexes: { updatedAt: number } };
  history: { key: string; value: LocalProgress & { key: string }; indexes: { updatedAt: number } };
  outbox: { key: number; value: OutboxItem };
  packs: { key: string; value: PackRecord };
  kv: { key: string; value: unknown };
}

let dbp: Promise<IDBPDatabase<HlDB>> | null = null;

export function localDb() {
  dbp ??= openDB<HlDB>('hadith-library', 1, {
    upgrade(db) {
      db.createObjectStore('bookmarks', { keyPath: 'key' }).createIndex('createdAt', 'createdAt');
      db.createObjectStore('highlights', { keyPath: 'id' }).createIndex('entity', 'entityKey');
      db.createObjectStore('notes', { keyPath: 'id' }).createIndex('updatedAt', 'updatedAt');
      db.createObjectStore('progress', { keyPath: 'bookSlug' }).createIndex(
        'updatedAt',
        'updatedAt',
      );
      db.createObjectStore('history', { keyPath: 'key' }).createIndex('updatedAt', 'updatedAt');
      db.createObjectStore('outbox', { keyPath: 'id', autoIncrement: true });
      db.createObjectStore('packs', { keyPath: 'key' });
      db.createObjectStore('kv');
    },
  });
  return dbp;
}

export const entityKey = (e: EntityRef) => `${e.type}:${e.id}`;
