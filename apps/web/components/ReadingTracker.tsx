'use client';

import { useEffect } from 'react';
import { recordReading } from '@/lib/personal';
import { recordRead } from '@/lib/streak';
import type { EntityRef } from '@/lib/local-db';

/** Records progress when a chapter, hadith or page is opened. Renders nothing. */
export function ReadingTracker(props: {
  entity: EntityRef;
  bookSlug: string;
  bookTitle: string;
  href: string;
  label: string;
  position: number;
}) {
  useEffect(() => {
    void recordReading(props).catch(() => {});
    recordRead(props.href);
  }, [props.href]);
  return null;
}
