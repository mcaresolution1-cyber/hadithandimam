'use client';

import { Copy } from 'lucide-react';
import { Button } from '@hl/ui';
import { useToast } from '@hl/ui/client';
import { translator, withCitation, type Citation, type Locale } from '@hl/shared';

/** Copies the selection (or the whole text) with its citation and link. */
export function CopyCitation({
  locale,
  text,
  citation,
}: {
  locale: Locale;
  text: string;
  citation: Citation;
}) {
  const t = translator(locale);
  const toast = useToast();
  return (
    <Button
      size="sm"
      variant="ghost"
      onClick={async () => {
        const sel = window.getSelection()?.toString().trim();
        await navigator.clipboard.writeText(withCitation(sel || text, citation, locale));
        toast(t('common.copied'));
      }}
    >
      <Copy size={18} strokeWidth={1.5} aria-hidden /> {t('reader.copyCite')}
    </Button>
  );
}
