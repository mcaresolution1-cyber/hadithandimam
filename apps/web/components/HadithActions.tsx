'use client';

import { Copy, Share2, MessageCircleQuestion } from 'lucide-react';
import { Button, ButtonLink } from '@hl/ui';
import { useToast } from '@hl/ui/client';
import { translator, withCitation, type Citation, type Locale } from '@hl/shared';
import { BookmarkButton } from './BookmarkButton';
import { ShareCardButton } from './ShareCard';
import { SuggestButton, type SuggestTranslation } from './contrib/Suggest';

const icon = { size: 18, strokeWidth: 1.5, 'aria-hidden': true } as const;

/** Bookmark, copy with citation, share, share image and "ask about this". */
export function HadithActions({
  locale,
  hadithId,
  text,
  citation,
  compact = false,
  translation,
  translations,
}: {
  locale: Locale;
  hadithId: number;
  text: string;
  citation: Citation & { text: string };
  compact?: boolean;
  /** Translation shown on the share image. */
  translation?: { text: string; lang: string };
  /** Translations a correction can point at. */
  translations?: SuggestTranslation[];
}) {
  const t = translator(locale);
  const toast = useToast();
  const url = citation.url ?? '';
  const copy = async () => {
    const selected = window.getSelection()?.toString().trim();
    await navigator.clipboard.writeText(withCitation(selected || text, citation, locale));
    toast(t('common.copied'));
  };
  const share = async () => {
    if (navigator.share)
      await navigator
        .share({ title: citation.text, text: withCitation(text, citation, locale), url })
        .catch(() => {});
    else {
      await navigator.clipboard.writeText(url);
      toast(t('common.copied'));
    }
  };
  const label = (s: string) => (compact ? <span className="hl-visually-hidden">{s}</span> : s);
  return (
    <>
      <BookmarkButton
        locale={locale}
        entity={{ type: 'hadith', id: hadithId }}
        label={citation.text}
        compact={compact}
      />
      <Button
        size="sm"
        variant="ghost"
        onClick={copy}
        aria-label={compact ? t('reader.copyCite') : undefined}
      >
        <Copy {...icon} /> {label(t('common.copy'))}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        onClick={share}
        aria-label={compact ? t('common.share') : undefined}
      >
        <Share2 {...icon} /> {label(t('common.share'))}
      </Button>
      {!compact ? (
        <>
          <ShareCardButton
            locale={locale}
            arabic={text}
            translation={translation}
            citation={citation.text}
          />
          <ButtonLink size="sm" variant="ghost" href={`/${locale}/ask?about=hadith:${hadithId}`}>
            <MessageCircleQuestion {...icon} /> {t('reader.ask')}
          </ButtonLink>
          <SuggestButton
            locale={locale}
            entity={{ type: 'hadith', id: hadithId }}
            translations={translations}
          />
        </>
      ) : null}
    </>
  );
}
