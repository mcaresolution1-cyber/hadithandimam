'use client';

import { useState } from 'react';
import { EmptyState, Skeleton } from '@hl/ui';
import { Segmented } from '@hl/ui/client';
import { translator, type Locale } from '@hl/shared';
import { browserApi } from '@/lib/browser-api';
import { useAct, useLoad } from './use';

const STATUSES = ['open', 'planned', 'added', 'declined'] as const;
type S = (typeof STATUSES)[number];

/** Book requests by votes; reviewers move them along. */
export function RequestsAdmin({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const act = useAct();
  const [status, setStatus] = useState<S>('open');
  const { data, reload } = useLoad(
    () => browserApi().GET('/v1/requests', { params: { query: { status } } }),
    [status],
  );
  const move = async (id: string, to: S) => {
    if (
      await act(
        browserApi().PATCH('/v1/admin/requests/{id}', {
          params: { path: { id } },
          body: { status: to },
        }),
        t('admin.saved'),
      )
    )
      await reload();
  };
  return (
    <>
      <div className="admin-filters">
        <Segmented
          label={t('admin.requests')}
          value={[status]}
          onChange={([s]) => setStatus(s!)}
          options={STATUSES.map((s) => ({ value: s, label: t(`req.status.${s}`) }))}
        />
      </div>
      {!data ? (
        <Skeleton lines={5} />
      ) : !data.items.length ? (
        <EmptyState title={t('admin.queueEmpty')} />
      ) : (
        <table className="admin-table">
          <tbody>
            {data.items.map((r) => (
              <tr key={r.id}>
                <td>
                  <bdi dir="auto">{r.title}</bdi>
                  {r.author ? (
                    <bdi dir="auto" className="hl-muted">
                      {' '}
                      · {r.author}
                    </bdi>
                  ) : null}
                </td>
                <td>{t('req.votes', { n: r.votes })}</td>
                <td>
                  <select
                    className="hl-input"
                    aria-label={t('admin.col.status')}
                    value={r.status}
                    onChange={(e) => void move(r.id, e.target.value as S)}
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {t(`req.status.${s}`)}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
