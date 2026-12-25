'use client';

import { useState } from 'react';
import { Button, Input, Skeleton } from '@hl/ui';
import type { ApiResponse } from '@hl/api-client';
import { translator, type Locale } from '@hl/shared';
import { browserApi } from '@/lib/browser-api';
import { useAct, useLoad } from './use';

type Term = ApiResponse<'adminListGlossary'>['items'][number];
const blank = { termAr: '', preferredUr: '', preferredEn: '', notes: '' };

/** The glossary passed into every machine-translation prompt (spec §7.2). */
export function GlossaryAdmin({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const act = useAct();
  const { data, reload } = useLoad(() => browserApi().GET('/v1/admin/glossary'));
  const [draft, setDraft] = useState(blank);
  const [filter, setFilter] = useState('');
  const save = async (v: typeof blank) => {
    const r = await act(
      browserApi().PUT('/v1/admin/glossary', {
        body: {
          termAr: v.termAr,
          preferredUr: v.preferredUr || null,
          preferredEn: v.preferredEn || null,
          notes: v.notes || null,
        },
      }),
      t('admin.saved'),
    );
    if (r) await reload();
    return r;
  };
  const del = async (term: Term) => {
    if (
      await act(
        browserApi().DELETE('/v1/admin/glossary/{id}', { params: { path: { id: term.id } } }),
        t('admin.saved'),
      )
    )
      await reload();
  };
  if (!data) return <Skeleton lines={8} />;
  const shown = data.items.filter((x) => !filter || JSON.stringify(x).includes(filter));
  return (
    <>
      <form
        className="admin-inline-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await save(draft)) setDraft(blank);
        }}
      >
        <Input
          aria-label={t('admin.term')}
          placeholder={t('admin.term')}
          lang="ar"
          dir="rtl"
          required
          value={draft.termAr}
          onChange={(e) => setDraft({ ...draft, termAr: e.target.value })}
        />
        <Input
          aria-label={t('admin.urdu')}
          placeholder={t('admin.urdu')}
          lang="ur"
          dir="rtl"
          value={draft.preferredUr}
          onChange={(e) => setDraft({ ...draft, preferredUr: e.target.value })}
        />
        <Input
          aria-label={t('admin.english')}
          placeholder={t('admin.english')}
          value={draft.preferredEn}
          onChange={(e) => setDraft({ ...draft, preferredEn: e.target.value })}
        />
        <Input
          aria-label={t('admin.notes')}
          placeholder={t('admin.notes')}
          value={draft.notes}
          onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
        />
        <Button type="submit" variant="primary">
          {t('admin.save')}
        </Button>
      </form>
      <Input
        aria-label={t('nav.search')}
        placeholder={t('nav.search')}
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      <table className="admin-table" data-testid="glossary">
        <thead>
          <tr>
            <th>{t('admin.term')}</th>
            <th>{t('admin.urdu')}</th>
            <th>{t('admin.english')}</th>
            <th>{t('admin.notes')}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {shown.map((x) => (
            <tr key={x.id}>
              <td lang="ar" dir="rtl">
                {x.termAr}
              </td>
              <td lang="ur" dir="rtl">
                {x.preferredUr}
              </td>
              <td>{x.preferredEn}</td>
              <td className="hl-muted">{x.notes}</td>
              <td>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setDraft({
                      termAr: x.termAr,
                      preferredUr: x.preferredUr ?? '',
                      preferredEn: x.preferredEn ?? '',
                      notes: x.notes ?? '',
                    })
                  }
                >
                  {t('common.edit')}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void del(x)}
                  aria-label={`${t('admin.delete')}: ${x.termAr}`}
                >
                  {t('admin.delete')}
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
