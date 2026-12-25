'use client';

import { useEffect, useState } from 'react';
import { Bookmark, BookmarkCheck } from 'lucide-react';
import { Button } from '@hl/ui';
import { useToast } from '@hl/ui/client';
import { translator, type Locale } from '@hl/shared';
import { isBookmarked, toggleBookmark, type EntityRef } from '@/lib/personal';

/** Bookmark toggle. Works for guests (stored locally) and syncs for signed-in readers. */
export function BookmarkButton({
  locale,
  entity,
  label,
  compact,
}: {
  locale: Locale;
  entity: EntityRef;
  label: string;
  compact?: boolean;
}) {
  const t = translator(locale);
  const toast = useToast();
  const [on, setOn] = useState(false);
  useEffect(() => {
    void isBookmarked(entity).then(setOn);
  }, [entity.type, entity.id]);
  const Icon = on ? BookmarkCheck : Bookmark;
  return (
    <Button
      size="sm"
      variant="ghost"
      aria-pressed={on}
      aria-label={compact ? t('reader.bookmark') : undefined}
      onClick={async () => {
        const next = await toggleBookmark(entity, label);
        setOn(next);
        toast(next ? t('common.saved') : t('common.delete'));
      }}
    >
      <Icon
        size={18}
        strokeWidth={1.5}
        aria-hidden
        style={on ? { color: 'var(--hl-accent)' } : undefined}
      />
      {compact ? null : t('reader.bookmark')}
    </Button>
  );
}
