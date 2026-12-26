/**
 * The kind of text a dua is, read from its category and its English title (the imported book
 * names each one: "Taʿqibat after…", "Munajat al-…", "Ziyarat of…"). Nothing is guessed beyond the
 * title; untitled sections fall under plain duas.
 */
export const DUA_KINDS = ['taqib', 'munajat', 'dua', 'ziyarat'] as const;
export type DuaKind = (typeof DUA_KINDS)[number];

export function duaKind(d: { category: string; title: { en?: string | null } }): DuaKind {
  if (d.category === 'ziyarat') return 'ziyarat';
  const en = (d.title.en ?? '').trim();
  if (/^ta[ʿ']?qib/i.test(en)) return 'taqib';
  if (/^munajat/i.test(en)) return 'munajat';
  return 'dua';
}

/** Search by name in any of the three languages, ignoring diacritics and ʿ marks. */
export function matchesName(title: Record<string, string | null | undefined>, q: string): boolean {
  const norm = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f\u064b-\u065f\u0670ʿʾ'’]/g, '')
      .toLowerCase();
  const n = norm(q.trim());
  if (!n) return true;
  return Object.values(title).some((v) => v && norm(v).includes(n));
}
