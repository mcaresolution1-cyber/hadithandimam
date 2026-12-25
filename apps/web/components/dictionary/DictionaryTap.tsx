'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { BottomSheet } from '@hl/ui/client';
import { unwrap } from '@hl/api-client';
import { arabicWordAt, translator, type Locale } from '@hl/shared';
import { browserApi } from '@/lib/browser-api';
import { WordView, type Lookup } from './WordView';

type State =
  | { status: 'idle' }
  | { status: 'loading'; word: string }
  | { status: 'ok'; word: string; data: Lookup }
  | { status: 'error'; word: string };

const cache = new Map<string, Lookup>();
const HIGHLIGHT = 'hl-dict';

/** The text node and offset under a point, in either browser API. */
function caretAt(x: number, y: number): { node: Node; offset: number } | null {
  const d = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
  };
  if (d.caretPositionFromPoint) {
    const p = d.caretPositionFromPoint(x, y);
    return p ? { node: p.offsetNode, offset: p.offset } : null;
  }
  const r = document.caretRangeFromPoint?.(x, y);
  return r ? { node: r.startContainer, offset: r.startOffset } : null;
}

function mark(range: Range | null) {
  const css = globalThis.CSS as unknown as {
    highlights?: Map<string, unknown>;
  };
  const H = (globalThis as unknown as { Highlight?: new (r: Range) => unknown }).Highlight;
  if (!css?.highlights) return;
  if (range && H) css.highlights.set(HIGHLIGHT, new H(range));
  else css.highlights.delete(HIGHLIGHT);
}

/**
 * Tap-to-look-up for Arabic text. Any element marked `data-dict` takes part: a tap (not a text
 * selection, not a link or button) on a word in `lang="ar"` text opens its entry in a sheet.
 * Keyboard users reach the same entries from the dictionary page and search.
 */
export function DictionaryTap({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const [state, setState] = useState<State>({ status: 'idle' });
  const seq = useRef(0);

  const lookup = useCallback(async (word: string) => {
    const n = ++seq.current;
    const hit = cache.get(word);
    if (hit) return setState({ status: 'ok', word, data: hit });
    setState({ status: 'loading', word });
    try {
      const data = await unwrap(
        browserApi().GET('/v1/dictionary/lookup', { params: { query: { word } } }),
      );
      cache.set(word, data);
      if (n === seq.current) setState({ status: 'ok', word, data });
    } catch {
      if (n === seq.current) setState({ status: 'error', word });
    }
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const target = e.target as Element | null;
      const host = target?.closest?.('[data-dict]');
      if (!host || target?.closest('a, button, input, textarea, select, [role="button"]')) return;
      // Leave text selection (annotations, copy) alone.
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.toString().trim()) return;
      const caret = caretAt(e.clientX, e.clientY);
      if (!caret || caret.node.nodeType !== Node.TEXT_NODE || !host.contains(caret.node)) return;
      // Only Arabic: Urdu and Persian share the script but not the dictionary.
      const lang = caret.node.parentElement?.closest('[lang]')?.getAttribute('lang') ?? '';
      if (!/^ar\b/i.test(lang)) return;
      const text = caret.node.textContent ?? '';
      const w = arabicWordAt(text, caret.offset);
      if (!w) return;
      const range = document.createRange();
      range.setStart(caret.node, w.start);
      range.setEnd(caret.node, w.end);
      mark(range);
      void lookup(w.word);
    };
    /** The Arabic word at the start of the reader's selection (the keyboard path). */
    const fromSelection = () => {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) return false;
      const r = sel.getRangeAt(0);
      let node: Node | null = r.startContainer;
      let offset = r.startOffset;
      // A selection that starts on an element: step into its first text node.
      if (node.nodeType !== Node.TEXT_NODE) {
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        node = walker.nextNode();
        offset = 0;
      }
      if (!node || !node.parentElement?.closest('[data-dict]')) return false;
      const lang = node.parentElement.closest('[lang]')?.getAttribute('lang') ?? '';
      if (!/^ar\b/i.test(lang)) return false;
      const text = node.textContent ?? '';
      // Skip spaces and punctuation at the selection's edge.
      let i = offset;
      while (i < text.length && !arabicWordAt(text, i)) i++;
      const w = arabicWordAt(text, Math.min(i, text.length));
      if (!w) return false;
      const range = document.createRange();
      range.setStart(node, w.start);
      range.setEnd(node, w.end);
      mark(range);
      void lookup(w.word);
      return true;
    };
    // Alt+Shift+D, or the "Look up" button under a passage, looks up the selected word.
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || e.code !== 'KeyD') return;
      if (fromSelection()) e.preventDefault();
    };
    const onRequest = () => void fromSelection();
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    window.addEventListener('hl:lookup-selection', onRequest);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('hl:lookup-selection', onRequest);
    };
  }, [lookup]);

  const close = () => {
    seq.current++;
    mark(null);
    setState({ status: 'idle' });
  };

  return (
    <BottomSheet open={state.status !== 'idle'} onClose={close} title={t('dict.title')}>
      <div className="dict-sheet" aria-live="polite">
        {state.status === 'loading' ? (
          <div className="hl-stack">
            <p className="dict-form" lang="ar" dir="rtl">
              {state.word}
            </p>
            <p className="hl-muted">{t('dict.loading')}</p>
          </div>
        ) : null}
        {state.status === 'error' ? (
          <div className="hl-stack">
            <p className="dict-form" lang="ar" dir="rtl">
              {state.word}
            </p>
            <p role="alert">{t('dict.error')}</p>
          </div>
        ) : null}
        {state.status === 'ok' ? <WordView data={state.data} locale={locale} compact /> : null}
      </div>
    </BottomSheet>
  );
}
