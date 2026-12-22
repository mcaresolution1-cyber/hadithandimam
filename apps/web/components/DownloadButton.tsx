'use client';

import { useEffect, useState } from 'react';
import { Download, CheckCircle2 } from 'lucide-react';
import { Button } from '@hl/ui';
import { useToast } from '@hl/ui/client';
import { translator, type Locale } from '@hl/shared';
import { downloadPack, listPacks } from '@/lib/offline';

export function DownloadButton({
  locale,
  slug,
  title,
  version,
  volumes = [],
}: {
  locale: Locale;
  slug: string;
  title: string;
  version: number;
  /** Multi-volume books download one volume per pack, so no single response is huge. */
  volumes?: number[];
}) {
  const t = translator(locale);
  const toast = useToast();
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'stale'>('idle');
  const [progress, setProgress] = useState<string | null>(null);
  const split = volumes.length > 1;
  const keys = split ? volumes.map((v) => `${slug}:${v}`) : [slug];
  const keyList = keys.join(',');
  useEffect(() => {
    void listPacks().then((all) => {
      const mine = all.filter((p) => keyList.split(',').includes(p.key));
      if (mine.length === keyList.split(',').length)
        setState(mine.every((p) => p.version === version) ? 'done' : 'stale');
    });
  }, [keyList, version]);
  return (
    <Button
      loading={state === 'busy'}
      onClick={async () => {
        setState('busy');
        try {
          if (split) {
            for (const [i, v] of volumes.entries()) {
              setProgress(`${i + 1}/${volumes.length}`);
              await downloadPack(slug, `${title} · ${v}`, v);
            }
          } else await downloadPack(slug, title);
          setState('done');
          toast(t('common.downloaded'));
        } catch {
          setState('idle');
          toast(t('error.generic'));
        } finally {
          setProgress(null);
        }
      }}
    >
      {state === 'done' ? (
        <CheckCircle2 size={18} strokeWidth={1.5} aria-hidden />
      ) : (
        <Download size={18} strokeWidth={1.5} aria-hidden />
      )}
      {state === 'done' ? t('common.downloaded') : t('common.download')}
      {progress ? <span className="hl-muted"> {progress}</span> : null}
    </Button>
  );
}
