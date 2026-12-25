'use client';

import { localDb, type PackRecord } from './local-db';

// Same origin (the /api rewrite): no CORS, and the service worker sees these requests.
const API = '/api';

/** Downloads a versioned book pack into IndexedDB. Re-downloads only when the version changed. */
export async function downloadPack(
  slug: string,
  title: string,
  volume?: number,
): Promise<PackRecord> {
  const db = await localDb();
  const key = volume ? `${slug}:${volume}` : slug;
  const existing = await db.get('packs', key);
  const res = await fetch(
    `${API}/v1/offline/books/${slug}.json${volume ? `?volume=${volume}` : ''}`,
    {
      headers: existing
        ? { 'if-none-match': `"${slug}-v${existing.version}${volume ? `-${volume}` : ''}"` }
        : {},
    },
  );
  if (res.status === 304 && existing) return existing;
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const text = await res.text();
  const data = JSON.parse(text) as { version: number };
  const rec: PackRecord = {
    key,
    slug,
    volume: volume ?? null,
    version: data.version,
    title,
    bytes: text.length,
    savedAt: Date.now(),
    data,
  };
  await db.put('packs', rec);
  return rec;
}

export async function getPack(slug: string) {
  return (await localDb()).get('packs', slug);
}

export async function listPacks() {
  return (await localDb()).getAll('packs');
}

export async function removePack(key: string) {
  await (await localDb()).delete('packs', key);
}

/** Packs whose server version moved on. */
export async function stalePacks(): Promise<string[]> {
  const packs = await listPacks();
  if (!packs.length) return [];
  const res = await fetch(`${API}/v1/offline/manifest`);
  if (!res.ok) return [];
  const { items } = (await res.json()) as { items: { slug: string; version: number }[] };
  const v = new Map(items.map((i) => [i.slug, i.version]));
  return packs.filter((p) => v.has(p.slug) && v.get(p.slug) !== p.version).map((p) => p.key);
}

/** Finds the downloaded pack that holds a hadith (for offline hadith pages). */
export async function findHadithPack(id: number): Promise<PackRecord | undefined> {
  for (const p of await listPacks()) {
    const d = p.data as PackData;
    if (d.chapters?.some((c) => c.hadith.some((h) => h.id === id))) return p;
  }
  return undefined;
}

/** Shape of a pack from GET /v1/offline/books/{slug}.json (format 1). */
export type PackData = import('@hl/api-client').ApiResponse<'getOfflinePack'>;
