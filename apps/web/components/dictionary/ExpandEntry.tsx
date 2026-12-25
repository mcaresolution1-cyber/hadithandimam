'use client';

import { useState } from 'react';
import { unwrap } from '@hl/api-client';
import { browserApi } from '@/lib/browser-api';
import { LexiconText, type Lookup } from './WordView';

/** A shortened lexicon article that loads its full text on request. */
export function ExpandEntry({
  id,
  text,
  marks,
  label,
  errorLabel,
}: {
  id: number;
  text: string;
  marks: Lookup['marks'];
  label: string;
  errorLabel: string;
}) {
  const [full, setFull] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <>
      <LexiconText text={full ?? text} marks={marks} />
      {full === null ? (
        <button
          type="button"
          className="dict-more dict-more--button"
          aria-busy={busy}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const e = await unwrap(
                browserApi().GET('/v1/dictionary/entries/{id}', { params: { path: { id } } }),
              );
              setFull(e.text);
            } catch {
              setFailed(true);
            } finally {
              setBusy(false);
            }
          }}
        >
          {label}
        </button>
      ) : null}
      {failed ? <p role="alert">{errorLabel}</p> : null}
    </>
  );
}
