'use client';

import { useState } from 'react';
import { Button, Skeleton } from '@hl/ui';
import type { ApiResponse } from '@hl/api-client';
import { translator, type Locale } from '@hl/shared';
import { browserApi } from '@/lib/browser-api';
import { useLoad } from './use';

type Entry = ApiResponse<'adminAuditLog'>['items'][number];

export function AuditLog({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const [items, setItems] = useState<Entry[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const page = async (before?: number) => {
    const r = await browserApi().GET('/v1/admin/audit', {
      params: { query: { limit: 50, before } },
    });
    setItems((x) => (before ? [...x, ...(r.data?.items ?? [])] : (r.data?.items ?? [])));
    setNext(r.data?.next ?? null);
    return r;
  };
  const { data } = useLoad(() => page());
  if (!data) return <Skeleton lines={8} />;
  return (
    <>
      <table className="admin-table" data-testid="audit">
        <tbody>
          {items.map((a) => (
            <tr key={a.id}>
              <td className="hl-muted">{new Date(a.at).toLocaleString(locale)}</td>
              <td>{a.actor ?? '—'}</td>
              <td>
                <code>{a.action}</code>
              </td>
              <td>
                {a.entityType} {a.entityId}
              </td>
              <td>
                <details>
                  <summary>{t('admin.after')}</summary>
                  <pre className="admin-json">
                    {JSON.stringify({ before: a.before, after: a.after }, null, 2)}
                  </pre>
                </details>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {next ? (
        <Button variant="secondary" onClick={() => void page(next)}>
          {t('admin.more')}
        </Button>
      ) : null}
    </>
  );
}
