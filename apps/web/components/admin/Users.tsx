'use client';

import { useState } from 'react';
import { Button, Input, Skeleton } from '@hl/ui';
import { translator, type Locale } from '@hl/shared';
import { browserApi } from '@/lib/browser-api';
import { useSession } from '../Session';
import { useAct, useLoad } from './use';

const ROLES = ['reader', 'contributor', 'reviewer', 'admin'] as const;

export function UsersAdmin({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const act = useAct();
  const { user: me } = useSession();
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const { data, reload } = useLoad(
    () => browserApi().GET('/v1/admin/users', { params: { query: { q: query || undefined } } }),
    [query],
  );
  const update = async (
    id: string,
    body: { role?: (typeof ROLES)[number]; disabled?: boolean },
  ) => {
    if (
      await act(
        browserApi().PATCH('/v1/admin/users/{id}', { params: { path: { id } }, body }),
        t('admin.saved'),
      )
    )
      await reload();
  };
  return (
    <>
      <form
        className="admin-inline-form"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(q);
        }}
      >
        <Input
          aria-label={t('admin.searchUsers')}
          placeholder={t('admin.searchUsers')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Button type="submit" variant="secondary">
          {t('nav.search')}
        </Button>
      </form>
      {!data ? (
        <Skeleton lines={6} />
      ) : (
        <table className="admin-table" data-testid="users">
          <tbody>
            {data.items.map((u) => (
              <tr key={u.id} className={u.disabled ? 'admin-row--off' : undefined}>
                <td>
                  {u.name ?? '—'}
                  <div className="hl-muted">{u.email}</div>
                </td>
                <td>
                  <select
                    className="hl-input"
                    aria-label={`${t('admin.role')}: ${u.email}`}
                    value={u.role}
                    disabled={u.id === me?.id}
                    onChange={(e) => void update(u.id, { role: e.target.value as 'reader' })}
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {t(`role.${r}`)}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  {u.id === me?.id ? null : (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void update(u.id, { disabled: !u.disabled })}
                    >
                      {u.disabled ? t('admin.enable') : t('admin.disable')}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
