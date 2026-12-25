'use client';

import { useState } from 'react';
import { Button, EmptyState, Skeleton } from '@hl/ui';
import { Segmented } from '@hl/ui/client';
import type { ApiResponse } from '@hl/api-client';
import { translator, type Locale } from '@hl/shared';
import { browserApi } from '@/lib/browser-api';
import { useAct, useLoad } from './use';

type Diff = ApiResponse<'adminListSyncDiffs'>['items'][number];
type Status = 'pending' | 'approved' | 'rejected';

/** Monthly Thaqalayn sync: each difference is applied only when an admin approves it. */
export function SyncAdmin({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const act = useAct();
  const [status, setStatus] = useState<Status>('pending');
  const { data, setData } = useLoad(
    () => browserApi().GET('/v1/admin/sync-diffs', { params: { query: { status, limit: 50 } } }),
    [status],
  );
  const decide = async (d: Diff, action: 'approve' | 'reject') => {
    const r = await act(
      browserApi().POST('/v1/admin/sync-diffs/{id}/decision', {
        params: { path: { id: d.id } },
        body: { action },
      }),
      t('admin.saved'),
    );
    if (r && data)
      setData({ ...data, total: data.total - 1, items: data.items.filter((x) => x.id !== d.id) });
  };
  return (
    <>
      <div className="admin-filters">
        <Segmented
          label={t('admin.sync')}
          value={[status]}
          onChange={([s]) => setStatus(s!)}
          options={(['pending', 'approved', 'rejected'] as const).map((s) => ({
            value: s,
            label: t(`contrib.status.${s}`),
          }))}
        />
        <Button
          variant="secondary"
          onClick={() =>
            void act(
              browserApi().POST('/v1/admin/sync', { body: { full: false } }),
              t('admin.queued'),
            )
          }
        >
          {t('admin.runSync')}
        </Button>
        {data ? <span className="hl-muted">{data.total}</span> : null}
      </div>
      {!data ? (
        <Skeleton lines={6} />
      ) : !data.items.length ? (
        <EmptyState title={t('admin.queueEmpty')} />
      ) : (
        <ol className="admin-queue" data-testid="sync-diffs">
          {data.items.map((d) => {
            const c = d.diff as {
              op: string;
              field?: string;
              path: string;
              book: string;
              before?: string | null;
              after?: string;
              ar?: string;
              en?: string | null;
            };
            const kind = (c.op === 'update' ? c.field : c.op) as 'insert';
            return (
              <li key={d.id} className="admin-review">
                <div className="admin-review__meta hl-muted">
                  {t(`admin.diff.${kind}`)} · {c.book} · {c.path} · {d.source}
                  {d.decidedBy ? ` · ${d.decidedBy}` : ''}
                </div>
                <div className="admin-review__pair">
                  <section>
                    <h3>{t('admin.before')}</h3>
                    <p dir="auto" className="admin-diff__text">
                      {c.before ?? '—'}
                    </p>
                  </section>
                  <section>
                    <h3>{t('admin.after')}</h3>
                    <p dir="auto" className="admin-diff__text">
                      {c.after ?? c.ar ?? '—'}
                      {c.en ? (
                        <>
                          <br />
                          {c.en}
                        </>
                      ) : null}
                    </p>
                  </section>
                </div>
                {d.status === 'pending' ? (
                  <div className="admin-review__actions">
                    <Button variant="primary" onClick={() => void decide(d, 'approve')}>
                      {t('admin.approve')}
                    </Button>
                    <Button variant="secondary" onClick={() => void decide(d, 'reject')}>
                      {t('admin.reject')}
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}
