'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { SearchBar } from '@hl/ui';

interface Suggestion {
  id: string;
  word: string;
  gloss: string | null;
}

const strip = (s: string) => s.replace(/[\uE000-\uE003]/g, '');

/**
 * The dictionary search box with suggestions as you type (Arabic, transliteration such as
 * "ilm", or an English meaning). A combobox: arrow keys move through the list, Enter opens the
 * highlighted word, and Enter with nothing highlighted submits the form for the full results.
 */
export function DictionarySuggest({
  defaultValue,
  label,
  wordHref,
  autoFocus,
}: {
  defaultValue: string;
  label: string;
  /** Path of a word page; the word is appended, encoded. */
  wordHref: string;
  autoFocus?: boolean;
}) {
  const router = useRouter();
  const [q, setQ] = useState(defaultValue);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const typed = useRef(false);

  useEffect(() => {
    const term = q.trim();
    if (!typed.current || term.length < 2) {
      setItems([]);
      return;
    }
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/v1/dictionary/search?limit=8&q=${encodeURIComponent(term)}`, {
        signal: ctl.signal,
      })
        .then((r) => (r.ok ? r.json() : { hits: [] }))
        .then(
          (d: {
            hits: { id: string; target: { word?: string }; snippets: { text: string }[] }[];
          }) => {
            // The search was submitted meanwhile: don't open the list over the results.
            if (!typed.current) return;
            setItems(
              d.hits
                .filter((h) => h.target.word)
                .map((h) => ({
                  id: h.id,
                  word: strip(h.target.word!),
                  gloss: h.snippets[0] ? strip(h.snippets[0].text) : null,
                })),
            );
            setActive(-1);
            setOpen(true);
          },
        )
        .catch(() => {});
    }, 180);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [q]);

  const go = (s: Suggestion) => {
    setOpen(false);
    router.push(`${wordHref}/${encodeURIComponent(s.word)}`);
  };
  const shown = open && items.length > 0;

  return (
    <div className="dict-suggest">
      <SearchBar
        name="q"
        value={q}
        label={label}
        placeholder={label}
        dir="auto"
        autoFocus={autoFocus}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={listId}
        aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
        onChange={(e) => {
          typed.current = true;
          setQ(e.target.value);
        }}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onFocus={() => items.length && setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !(shown && active >= 0)) {
            // Submitting for the full results: close the list and drop late suggestions.
            typed.current = false;
            setOpen(false);
            return;
          }
          if (!shown) return;
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => (a + 1) % items.length);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => (a <= 0 ? items.length - 1 : a - 1));
          } else if (e.key === 'Escape') {
            setOpen(false);
          } else if (e.key === 'Enter' && active >= 0) {
            e.preventDefault();
            go(items[active]!);
          }
        }}
      />
      {shown ? (
        <ul id={listId} role="listbox" className="dict-suggest__list" aria-label={label}>
          {items.map((s, i) => (
            <li
              key={s.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className="dict-suggest__item"
              onMouseDown={(e) => {
                e.preventDefault();
                go(s);
              }}
            >
              <span lang="ar" dir="rtl" className="dict-suggest__word">
                {s.word}
              </span>
              {s.gloss ? <span className="dict-suggest__gloss">{s.gloss}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
