'use client';

import { useEffect, useState } from 'react';
import { toHijri } from '@hl/shared';
import { readWorship } from '@/lib/place';

/** "This month" badge, worked out on the device (its date and the sighting offset). */
export function CurrentMonthMark({ month, label }: { month: number; label: string }) {
  const [current, setCurrent] = useState<number | null>(null);
  useEffect(() => {
    setCurrent(toHijri(new Date(), readWorship().hijriOffset).month);
  }, []);
  return current === month ? <span className="hl-badge amaal-now">{label}</span> : null;
}
