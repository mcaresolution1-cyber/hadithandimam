'use client';

import { useEffect, useState } from 'react';
import { Download, CheckCircle2 } from 'lucide-react';
import { Button } from '@hl/ui';
import { useToast } from '@hl/ui/client';
import { translator, type Locale } from '@hl/shared';
import { downloadPack, getPack } from '@/lib/offline';

export function DownloadButton({
  locale,
  slug,
  title,
  version,
}: {
  locale: Locale;
  slug: string;
  title: string;
  version: number;
}) {
  const t = translator(locale);
  const toast = useToast();
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'stale'>('idle');
  useEffect(() => {
    void getPack(slug).then((p) => p && setState(p.version === version ? 'done' : 'stale'));
  }, [slug, version]);
  return (
    <Button
      loading={state === 'busy'}
      onClick={async () => {
        setState('busy');
        try {
          await downloadPack(slug, title);
          setState('done');
          toast(t('common.downloaded'));
        } catch {
          setState('idle');
          toast(t('error.generic'));
        }
      }}
    >
      {state === 'done' ? (
        <CheckCircle2 size={18} strokeWidth={1.5} aria-hidden />
      ) : (
        <Download size={18} strokeWidth={1.5} aria-hidden />
      )}
      {state === 'done' ? t('common.downloaded') : t('common.download')}
    </Button>
  );
}
