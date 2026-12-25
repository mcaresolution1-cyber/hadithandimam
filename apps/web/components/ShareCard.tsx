'use client';

import { useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { Button } from '@hl/ui';
import { appName, translator, type Locale } from '@hl/shared';

/** Breaks text into lines that fit `width` with the current canvas font. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > width && line) {
      lines.push(line);
      line = word;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Draws the hadith as an image in the app's typography (canvas, so Arabic is shaped by the
 * browser), then shares it or downloads it.
 */
export async function renderCard(opts: {
  arabic: string;
  translation?: { text: string; lang: string };
  citation: string;
}) {
  const W = 1080;
  const H = 1350;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  await Promise.all([
    document.fonts.load('44px Amiri'),
    document.fonts.load('30px "Noto Nastaliq Urdu"'),
    document.fonts.load('30px "Source Serif 4 Variable"'),
    document.fonts.load('24px "Inter Variable"'),
  ]);
  const css = getComputedStyle(document.documentElement);
  const v = (n: string, d: string) => css.getPropertyValue(n).trim() || d;
  const paper = v('--hl-paper', '#F7F1E3');
  const ink = v('--hl-ink', '#1F1A14');
  const muted = v('--hl-ink-muted', '#5B5246');
  const gold = v('--hl-accent', '#B08A3E');
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, W, H);
  // Double frame in gold hairlines.
  ctx.strokeStyle = gold;
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 48, W - 96, H - 96);
  ctx.globalAlpha = 0.4;
  ctx.strokeRect(60, 60, W - 120, H - 120);
  ctx.globalAlpha = 1;

  let y = 170;
  const maxW = W - 220;
  ctx.fillStyle = ink;
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  let size = 46;
  let lines: string[];
  do {
    ctx.font = `${size}px Amiri`;
    lines = wrap(ctx, opts.arabic, maxW);
    size -= 2;
  } while (lines.length * size * 1.9 > 620 && size > 26);
  for (const l of lines) {
    ctx.fillText(l, W / 2, y);
    y += size * 1.95;
  }
  if (opts.translation) {
    y += 20;
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = gold;
    ctx.fillRect(W / 2 - 60, y - 20, 120, 2);
    ctx.globalAlpha = 1;
    y += 40;
    const ur = opts.translation.lang === 'ur';
    ctx.direction = ur ? 'rtl' : 'ltr';
    ctx.fillStyle = ink;
    let tsize = ur ? 30 : 32;
    let tl: string[];
    do {
      ctx.font = ur
        ? `${tsize}px "Noto Nastaliq Urdu"`
        : `${tsize}px "Source Serif 4 Variable", Georgia, serif`;
      tl = wrap(ctx, opts.translation.text, maxW);
      tsize -= 2;
    } while (tl.length * tsize * (ur ? 2.3 : 1.6) > H - y - 220 && tsize > 18);
    for (const l of tl) {
      ctx.fillText(l, W / 2, y);
      y += tsize * (ur ? 2.4 : 1.6);
    }
  }
  ctx.direction = 'ltr';
  ctx.font = '26px "Inter Variable", system-ui, sans-serif';
  ctx.fillStyle = muted;
  ctx.fillText(opts.citation, W / 2, H - 140);
  ctx.font = '22px "Inter Variable", system-ui, sans-serif';
  ctx.fillStyle = gold;
  ctx.fillText(appName(), W / 2, H - 96);
  return new Promise<Blob>((res) => c.toBlob((b) => res(b!), 'image/png'));
}

export function ShareCardButton({
  locale,
  arabic,
  translation,
  citation,
}: {
  locale: Locale;
  arabic: string;
  translation?: { text: string; lang: string };
  citation: string;
}) {
  const t = translator(locale);
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      variant="ghost"
      loading={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const blob = await renderCard({ arabic, translation, citation });
          const file = new File([blob], 'hadith.png', { type: 'image/png' });
          if (navigator.canShare?.({ files: [file] }))
            await navigator.share({ files: [file], title: citation }).catch(() => {});
          else {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = 'hadith.png';
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
          }
        } finally {
          setBusy(false);
        }
      }}
    >
      <ImageIcon size={18} strokeWidth={1.5} aria-hidden /> {t('reader.card')}
    </Button>
  );
}
