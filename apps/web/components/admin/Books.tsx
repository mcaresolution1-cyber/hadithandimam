'use client';

import { useState, type FormEvent } from 'react';
import { BookCover, Button, Input, Skeleton, UiLink } from '@hl/ui';
import { Picker, useToast } from '@hl/ui/client';
import type { ApiResponse } from '@hl/api-client';
import { translator, type Locale } from '@hl/shared';
import { browserApi, errorOf, postMultipart } from '@/lib/browser-api';
import { coverSrc } from '@/lib/cover';
import { useAct, useLoad } from './use';

type Source = ApiResponse<'adminListSources'>['items'][number];
type Book = ApiResponse<'adminListBooks'>['items'][number];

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
              <th>{t('admin.cover')}</th>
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
                  <CoverCell locale={locale} b={b} onSaved={() => void books.reload()} />
                </td>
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
                  <Picker
                    label={`${t('admin.col.status')} · ${b.titleEn ?? b.slug}`}
                    value={b.status}
                    onChange={(v) => void setStatus(b.id, v as 'draft')}
                    options={(['draft', 'review', 'published'] as const).map((s) => ({
                      value: s,
                      label: t(`admin.status.${s}`),
                      disabled: s === 'published' && !b.publishable,
                    }))}
                  />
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
              <UiLink href={s.url}>{new URL(s.url).host}</UiLink>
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
      <Picker
        label={`${t('admin.permission')} · ${s.name}`}
        value={permission}
        onChange={(v) => setPermission(v as 'cleared')}
        options={(['cleared', 'pending', 'denied'] as const).map((p) => ({
          value: p,
          label: t(`admin.permission.${p}`),
        }))}
      />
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

/**
 * A book's cover: the uploaded image, or the generated one. Changing it needs a note saying where
 * the image came from and who allowed its use (kept with the book and in the audit log).
 */
function CoverCell({ locale, b, onSaved }: { locale: Locale; b: Book; onSaved: () => void }) {
  const t = translator(locale);
  const toast = useToast();
  const act = useAct();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const name = b.titleEn ?? b.slug;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    try {
      await postMultipart(`/v1/admin/books/${b.id}/cover`, new FormData(e.currentTarget), 'PUT');
      toast(t('admin.cover.saved'));
      setOpen(false);
      onSaved();
    } catch (err) {
      const x = errorOf(err);
      toast(x.status === 413 ? t('admin.cover.tooLarge') : x.message);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    const r = await act(
      browserApi().DELETE('/v1/admin/books/{id}/cover', { params: { path: { id: b.id } } }),
      t('admin.cover.removed'),
    );
    if (r) onSaved();
  }

  return (
    <div className="admin-cover" data-testid={`cover-${b.slug}`}>
      <div className="admin-cover__thumb">
        <BookCover
          slug={b.slug}
          titleAr={b.titleAr}
          titleEn={b.titleEn}
          imageUrl={coverSrc(b.coverUrl)}
        />
      </div>
      {b.coverPermission ? (
        <div className="hl-muted admin-cover__note">{b.coverPermission}</div>
      ) : null}
      {open ? (
        <form className="admin-form admin-cover__form" onSubmit={submit}>
          <label>
            {t('admin.cover.file')}
            <input
              type="file"
              name="file"
              accept="image/jpeg,image/png,image/webp"
              required
              aria-label={`${t('admin.cover.file')} · ${name}`}
            />
          </label>
          <Input
            name="permission"
            required
            minLength={3}
            maxLength={500}
            defaultValue={b.coverPermission ?? ''}
            aria-label={`${t('admin.cover.permission')} · ${name}`}
            placeholder={t('admin.cover.permission')}
          />
          <div className="hl-cluster">
            <Button size="sm" variant="primary" type="submit" disabled={busy}>
              {t('admin.cover.upload')}
            </Button>
            <Button size="sm" type="button" onClick={() => setOpen(false)}>
              {t('common.cancel')}
            </Button>
          </div>
        </form>
      ) : (
        <div className="hl-cluster">
          <Button
            size="sm"
            onClick={() => setOpen(true)}
            aria-label={`${b.coverUrl ? t('admin.cover.change') : t('admin.cover.add')} · ${name}`}
          >
            {b.coverUrl ? t('admin.cover.change') : t('admin.cover.add')}
          </Button>
          {b.coverUrl ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void remove()}
              aria-label={`${t('admin.cover.remove')} · ${name}`}
            >
              {t('admin.cover.remove')}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
