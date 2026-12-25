'use client';

import { useEffect, useState } from 'react';
import { ChipLink } from '@hl/ui';

const KEY = 'hl:recent-searches';
const MAX = 8;

function read(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, MAX) : [];
  } catch {
    return [];
  }
}
function write(list: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    /* storage unavailable: recent searches are a convenience only */
  }
}

/** Remembers the current query (on this device only). */
export function RememberSearch({ q }: { q: string }) {
  useEffect(() => {
    const v = q.trim();
    if (v) write([v, ...read().filter((x) => x !== v)]);
  }, [q]);
  return null;
}

/** Recent searches on this device, as chips. */
export function RecentSearches({
  base,
  label,
  clearLabel,
}: {
  base: string;
  label: string;
  clearLabel: string;
}) {
  const [list, setList] = useState<string[]>([]);
  useEffect(() => setList(read()), []);
  if (!list.length) return null;
  return (
    <section className="section" aria-label={label}>
      <div className="section__head">
        <h2>{label}</h2>
      </div>
      <div className="hl-cluster">
        {list.map((q) => (
          <ChipLink key={q} href={`${base}?q=${encodeURIComponent(q)}`} dir="auto">
            {q}
          </ChipLink>
        ))}
        <button
          type="button"
          className="link-button"
          onClick={() => {
            write([]);
            setList([]);
          }}
        >
          {clearLabel}
        </button>
      </div>
    </section>
  );
}
