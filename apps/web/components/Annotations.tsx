'use client';

import { useCallback, useEffect, useState } from 'react';
import { BookA, Highlighter, NotebookPen, X } from 'lucide-react';
import { Button, Textarea } from '@hl/ui';
import { BottomSheet, useToast } from '@hl/ui/client';
import { translator, type Locale } from '@hl/shared';
import type { EntityRef, LocalHighlight, LocalNote } from '@/lib/local-db';
import {
  addHighlight,
  deleteNote,
  highlightsFor,
  notesFor,
  removeHighlight,
  saveNote,
} from '@/lib/personal';

const COLORS = ['gold', 'green', 'blue', 'rose'] as const;
type Color = (typeof COLORS)[number];

/** Text offset of a DOM point within `root`. */
function offsetIn(root: Node, node: Node, offset: number) {
  const r = document.createRange();
  r.selectNodeContents(root);
  r.setEnd(node, offset);
  return r.toString().length;
}

/** Range covering [start, end) characters of `root`'s text. */
function rangeAt(root: Node, start: number, end: number): Range | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let pos = 0;
  let begun = false;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const len = n.textContent?.length ?? 0;
    if (!begun && start <= pos + len) {
      range.setStart(n, start - pos);
      begun = true;
    }
    if (begun && end <= pos + len) {
      range.setEnd(n, end - pos);
      return range;
    }
    pos += len;
  }
  return null;
}

type HighlightRegistry = { set(name: string, h: unknown): void; delete(name: string): void };
const registry = () =>
  (globalThis as unknown as { CSS?: { highlights?: HighlightRegistry } }).CSS?.highlights;
const HighlightCtor = () =>
  (globalThis as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;

/**
 * Highlights on the text blocks marked `data-hl-text="<lang>"` inside `[data-hl-entity]`, painted
 * with the CSS Custom Highlight API (no change to the page's markup), plus the note editor.
 */
export function Annotations({
  locale,
  entity,
  label,
}: {
  locale: Locale;
  entity: EntityRef;
  label: string;
}) {
  const t = translator(locale);
  const toast = useToast();
  const [items, setItems] = useState<LocalHighlight[]>([]);
  const [notes, setNotes] = useState<LocalNote[]>([]);
  const [noteOpen, setNoteOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const scope = () => document.querySelector(`[data-hl-entity="${entity.type}:${entity.id}"]`);

  const load = useCallback(async () => {
    setItems(await highlightsFor(entity));
    setNotes(await notesFor(entity));
  }, [entity.type, entity.id]);

  useEffect(() => {
    void load();
    window.addEventListener('hl:synced', load);
    return () => window.removeEventListener('hl:synced', load);
  }, [load]);

  useEffect(() => {
    const reg = registry();
    const H = HighlightCtor();
    const root = scope();
    if (!reg || !H || !root) return;
    for (const c of COLORS) {
      const ranges = items
        .filter((h) => h.color === c)
        .map((h) => {
          const el = root.querySelector(`[data-hl-text="${h.lang}"]`);
          return el ? rangeAt(el, h.start, h.end) : null;
        })
        .filter((r): r is Range => !!r);
      if (ranges.length) reg.set(`hl-${c}`, new H(...ranges));
      else reg.delete(`hl-${c}`);
    }
    return () => COLORS.forEach((c) => reg.delete(`hl-${c}`));
  }, [items]);

  async function highlight(color: Color) {
    const sel = window.getSelection();
    const root = scope();
    if (!sel || sel.isCollapsed || !root) return toast(t('reader.selectText'));
    const r = sel.getRangeAt(0);
    const el = (
      r.commonAncestorContainer.nodeType === 1
        ? (r.commonAncestorContainer as Element)
        : r.commonAncestorContainer.parentElement
    )?.closest('[data-hl-text]');
    if (!el || !root.contains(el)) return toast(t('reader.selectText'));
    const start = offsetIn(el, r.startContainer, r.startOffset);
    const end = offsetIn(el, r.endContainer, r.endOffset);
    if (end <= start) return;
    const rec = await addHighlight({
      entity,
      lang: el.getAttribute('data-hl-text')!,
      start,
      end,
      color,
      text: r.toString().slice(0, 500),
    });
    sel.removeAllRanges();
    setItems((x) => [...x, rec]);
  }

  return (
    <>
      <div className="hl-cluster" role="group" aria-label={t('me.highlights')}>
        <Highlighter size={18} strokeWidth={1.5} aria-hidden className="hl-muted" />
        {COLORS.map((c) => (
          <button
            key={c}
            type="button"
            className="hl-swatch-btn"
            data-color={c}
            aria-label={`${t('me.highlights')}: ${c}`}
            // Keep the selection when the button is pressed.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => void highlight(c)}
          />
        ))}
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setDraft(notes[0]?.body ?? '');
            setNoteOpen(true);
          }}
        >
          <NotebookPen size={18} strokeWidth={1.5} aria-hidden />{' '}
          {notes.length ? t('common.edit') : t('reader.addNote')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          title={t('dict.lookUpHint')}
          aria-keyshortcuts="Alt+Shift+D"
          // Keep the selection when the button is pressed.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            const sel = window.getSelection();
            if (!sel || sel.isCollapsed) return void toast(t('dict.selectFirst'));
            window.dispatchEvent(new Event('hl:lookup-selection'));
          }}
        >
          <BookA size={18} strokeWidth={1.5} aria-hidden /> {t('dict.lookUp')}
        </Button>
      </div>
      {items.length ? (
        <ul className="hl-cluster" style={{ listStyle: 'none', padding: 0, margin: '8px 0 0' }}>
          {items.map((h) => (
            <li key={h.id} className="hl-chip" data-color={h.color} style={{ maxWidth: 260 }}>
              <span
                style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                lang={h.lang}
              >
                {h.text || `${h.start}–${h.end}`}
              </span>
              <button
                type="button"
                aria-label={t('common.delete')}
                style={{
                  background: 'none',
                  border: 0,
                  cursor: 'pointer',
                  padding: 0,
                  color: 'inherit',
                }}
                onClick={async () => {
                  await removeHighlight(h.id);
                  setItems((x) => x.filter((y) => y.id !== h.id));
                }}
              >
                <X size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {notes.map((n) => (
        <p key={n.id} className="hl-note" style={{ whiteSpace: 'pre-wrap' }}>
          {n.body}
        </p>
      ))}
      <BottomSheet open={noteOpen} onClose={() => setNoteOpen(false)} title={t('me.notes')}>
        <h2>{t('me.notes')}</h2>
        <Textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={6}
          maxLength={20000}
          aria-label={t('me.notes')}
          style={{ width: '100%' }}
        />
        <div className="hl-cluster" style={{ marginTop: 12 }}>
          <Button
            variant="primary"
            onClick={async () => {
              if (draft.trim()) {
                const n = await saveNote({ id: notes[0]?.id, entity, label, body: draft.trim() });
                setNotes([n]);
              } else if (notes[0]) {
                await deleteNote(notes[0].id);
                setNotes([]);
              }
              setNoteOpen(false);
              toast(t('common.saved'));
            }}
          >
            {t('common.save')}
          </Button>
          <Button variant="ghost" onClick={() => setNoteOpen(false)}>
            {t('common.cancel')}
          </Button>
        </div>
      </BottomSheet>
    </>
  );
}
