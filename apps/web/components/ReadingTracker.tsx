'use client';

import { useEffect } from 'react';
import { recordReading } from '@/lib/personal';

/** Records progress when a chapter, hadith or page is opened. Renders nothing. */
export function ReadingTracker(props: {
  bookSlug: string;
  bookTitle: string;
  href: string;
  label: string;
  position: number;
}) {
  useEffect(() => {
    void recordReading(props).catch(() => {});
  }, [props.href]);
  return null;
}
