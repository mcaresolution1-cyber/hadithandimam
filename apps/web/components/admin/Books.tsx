'use client';

import { useState } from 'react';
import { Button, Input, Skeleton } from '@hl/ui';
import type { ApiResponse } from '@hl/api-client';
import { translator, type Locale } from '@hl/shared';
import { browserApi } from '@/lib/browser-api';
import { useAct, useLoad } from './use';

type Source = ApiResponse<'adminListSources'>['items'][number];

/**
 * Licence register and publishing (spec §5). The database refuses to publish a book without a
 * cleared source and a licence; its message is shown as is.
 */
export function BooksAdmin({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const act = useAct();
  const books = useLoad(() => browserApi().GET('/v1/admin/books', { params: { query: {} } }));
  const sources = useLoad(() => browserApi().GET('/v1/admin/sources'));
  const setStatus = async (id: number, status: 'draft' | 'review' | 'published') => {
    if (
      await act(
        browserApi().PATCH('/v1/admin/books/{id}', { params: { path: { id } }, body: { status } }),
        t('admin.saved'),
      )
    )
      await books.reload();
  };
  return (
    <>
      <h2>{t('admin.sources')}</h2>
      {!sources.data ? (
        <Skeleton lines={4} />
      ) : (
        <ul className="admin-sources" data-testid="sources">
          {sources.data.items.map((s) => (
            <SourceRow
              key={s.id}
              locale={locale}
              s={s}
              onSaved={() => void Promise.all([sources.reload(), books.reload()])}
            />
          ))}
        </ul>
      )}
      <h2>{t('admin.books')}</h2>
      {!books.data ? (
        <Skeleton lines={8} />
      ) : (
        <table className="admin-table" data-testid="books">
          <thead>
            <tr>
              <th>{t('admin.books')}</th>
              <th>{t('admin.sources')}</th>
              <th>{t('admin.licence')}</th>
              <th>{t('admin.col.status')}</th>
            </tr>
          </thead>
          <tbody>
            {books.data.items.map((b) => (
              <tr key={b.id}>
                <td>
                  {b.titleEn ?? b.slug}
                  <div className="hl-muted">
                    {b.slug} · v{b.contentVersion}
                  </div>
                </td>
                <td>
                  {b.source ? (
                    <>
                      {b.source.key} ·{' '}
                      {t(`admin.permission.${b.source.permissionStatus as 'cleared'}`)}
                    </>
                  ) : (
                    '—'
                  )}
                </td>
                <td>{b.license ?? b.source?.license ?? <span className="admin-warn">—</span>}</td>
                <td>
                  <select
                    className="hl-input"
                    aria-label={`${t('admin.col.status')}: ${b.titleEn ?? b.slug}`}
                    value={b.status}
                    onChange={(e) => void setStatus(b.id, e.target.value as 'draft')}
                  >
                    {(['draft', 'review', 'published'] as const).map((s) => (
                      <option key={s} value={s} disabled={s === 'published' && !b.publishable}>
                        {t(`admin.status.${s}`)}
                      </option>
                    ))}
                  </select>
                  {!b.publishable ? (
                    <div className="admin-warn">{t('admin.notPublishable')}</div>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function SourceRow({ locale, s, onSaved }: { locale: Locale; s: Source; onSaved: () => void }) {
  const t = translator(locale);
  const act = useAct();
  const [license, setLicense] = useState(s.license ?? '');
  const [permission, setPermission] = useState(s.permissionStatus);
  const [commercialOk, setCommercialOk] = useState(s.commercialOk);
  const dirty =
    license !== (s.license ?? '') ||
    permission !== s.permissionStatus ||
    commercialOk !== s.commercialOk;
  const save = async () => {
    const r = await act(
      browserApi().PATCH('/v1/admin/sources/{id}', {
        params: { path: { id: s.id } },
        body: { license: license.trim() || null, permissionStatus: permission, commercialOk },
      }),
      t('admin.saved'),
    );
    if (r) onSaved();
    else {
      setPermission(s.permissionStatus);
      setLicense(s.license ?? '');
    }
  };
  return (
    <li className="admin-source">
      <div>
        <strong>{s.name}</strong>
        <div className="hl-muted">
          {s.key} · {s.books} {t('admin.books')}
          {s.url ? (
            <>
              {' · '}
              <a href={s.url} rel="noreferrer" target="_blank">
                {new URL(s.url).host}
              </a>
            </>
          ) : null}
        </div>
      </div>
      <Input
        aria-label={`${t('admin.licence')}: ${s.name}`}
        placeholder={t('admin.licence')}
        value={license}
        onChange={(e) => setLicense(e.target.value)}
      />
      <select
        className="hl-input"
        aria-label={`${t('admin.permission')}: ${s.name}`}
        value={permission}
        onChange={(e) => setPermission(e.target.value as 'cleared')}
      >
        {(['cleared', 'pending', 'denied'] as const).map((p) => (
          <option key={p} value={p}>
            {t(`admin.permission.${p}`)}
          </option>
        ))}
      </select>
      <label className="admin-check">
        <input
          type="checkbox"
          checked={commercialOk}
          onChange={(e) => setCommercialOk(e.target.checked)}
        />{' '}
        {t('admin.commercialOk')}
      </label>
      <Button size="sm" variant="primary" disabled={!dirty} onClick={() => void save()}>
        {t('admin.save')}
      </Button>
    </li>
  );
}
