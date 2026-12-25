/** Removes the source's own leading number, e.g. "1ـ " / "12 - " / "3. ". */
export function stripLeadingNumber(s: string): string {
  return s.replace(/^\s*[0-9٠-٩]+\s*[ـ\-–.:)]\s*/, '').trim();
}

/** Lower-case ASCII slug. */
export function slugify(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[‘’ʿʾ'`]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Run `fn` over `items` in chunks of `size` (bulk inserts stay under parameter limits). */
export async function inChunks<T>(items: T[], size: number, fn: (chunk: T[]) => Promise<void>) {
  for (let i = 0; i < items.length; i += size) await fn(items.slice(i, i + size));
}
