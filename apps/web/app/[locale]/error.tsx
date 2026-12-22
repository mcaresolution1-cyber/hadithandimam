'use client';

import { useEffect } from 'react';
import { Button, EmptyState } from '@hl/ui';

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => console.error(error), [error]);
  const offline = typeof navigator !== 'undefined' && !navigator.onLine;
  return (
    <div className="hl-column">
      <EmptyState
        title={
          offline
            ? 'Offline · آف لائن · دون اتصال'
            : 'Something went wrong · کچھ غلط ہو گیا · حدث خطأ'
        }
        action={
          <Button variant="primary" onClick={reset}>
            ↻
          </Button>
        }
      />
    </div>
  );
}
