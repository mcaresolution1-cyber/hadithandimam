'use client';

import { Card, Skeleton } from '@hl/ui';
import { formatNumber, translator, type Locale } from '@hl/shared';
import { browserApi } from '@/lib/browser-api';
import { useLoad } from './use';

export function Dashboard({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const n = (v: number) => formatNumber(locale, v);
  const { data } = useLoad(() => browserApi().GET('/v1/admin/stats'));
  if (!data) return <Skeleton lines={6} />;
  const pendingTr = data.translations
    .filter((x) => x.status === 'pending')
    .reduce((s, x) => s + x.n, 0);
  const tiles: [string, string | number, string?][] = [
    [t('admin.stat.hadith'), n(data.hadith)],
    [
      t('admin.books'),
      n(Object.values(data.books).reduce((a, b) => a + b, 0)),
      `${t('admin.status.published')}: ${n(data.books.published ?? 0)}`,
    ],
    [t('admin.translations'), n(pendingTr), t('admin.stat.pending')],
    [t('admin.submissions'), n(data.submissionsPending), t('admin.stat.pending')],
    [t('admin.sync'), n(data.syncDiffsPending), t('admin.stat.pending')],
    [t('admin.requests'), n(data.requestsOpen), t('req.status.open')],
    [t('admin.stat.aiQueries'), n(data.aiQueries.last7Days)],
    [t('admin.stat.aiCost'), `$${data.aiJobs.costUsd30Days.toFixed(2)}`],
  ];
  return (
    <>
      <div className="admin-tiles" data-testid="admin-stats">
        {tiles.map(([label, value, sub]) => (
          <Card key={label}>
            <div className="admin-tile__value">{value}</div>
            <div className="admin-tile__label">{label}</div>
            {sub ? <div className="hl-muted admin-tile__sub">{sub}</div> : null}
          </Card>
        ))}
      </div>
      <h2>{t('admin.translations')}</h2>
      <table className="admin-table">
        <thead>
          <tr>
            <th>{t('contrib.language')}</th>
            <th>{t('admin.col.kind')}</th>
            <th>{t('admin.col.status')}</th>
            <th>#</th>
          </tr>
        </thead>
        <tbody>
          {data.translations.map((x) => (
            <tr key={`${x.lang}-${x.origin}-${x.status}`}>
              <td>{x.lang}</td>
              <td>
                {t(
                  `tr.${x.origin === 'machine' ? (x.status === 'approved' ? 'machine_approved' : 'machine_pending') : (x.origin as 'published' | 'community')}`,
                )}
              </td>
              <td>{t(`contrib.status.${x.status as 'pending' | 'approved' | 'rejected'}`)}</td>
              <td>{n(x.n)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
