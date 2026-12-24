'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { Button, EmptyState, Field, Input, Skeleton } from '@hl/ui';
import { Picker, Segmented, useToast } from '@hl/ui/client';
import type { ApiResponse } from '@hl/api-client';
import { translator, type Locale } from '@hl/shared';
import { browserApi, errorOf, postMultipart } from '@/lib/browser-api';
import { useSession } from '../Session';
import { useAct, useLoad } from './use';

type Pdf = ApiResponse<'adminListPdfs'>['items'][number];
type Status = Pdf['status'];
const LANGS = ['ar', 'ur', 'fa', 'en'] as const;
const BUSY: Status[] = ['queued', 'extracting', 'ocr'];

/**
 * PDFs (spec §8.11 / M10): upload against an existing book or a new draft book, then watch text
 * extraction and OCR run. A new book takes its licence from a source in the licence register, so
 * nothing uploaded here can be published until that source is cleared.
 */
export function PdfAdmin({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const { user } = useSession();
  const [status, setStatus] = useState<Status | 'all'>('all');
  const { data, reload } = useLoad(
    () =>
      browserApi().GET('/v1/admin/pdfs', {
        params: { query: status === 'all' ? {} : { status } },
      }),
    [status],
  );
  // Poll while anything is still being processed.
  useEffect(() => {
    if (!data?.items.some((p) => BUSY.includes(p.status))) return;
    const h = setInterval(() => void reload(), 4000);
    return () => clearInterval(h);
  }, [data, reload]);
  return (
    <>
      {user?.role === 'admin' ? <UploadForm locale={locale} onDone={() => void reload()} /> : null}
      <div className="admin-filters">
        <Segmented
          label={t('admin.pdfs')}
          value={[status]}
          onChange={([s]) => setStatus(s!)}
          options={[
            { value: 'all' as const, label: t('admin.all') },
            ...(['queued', 'extracting', 'ocr', 'review', 'indexed', 'failed'] as const).map(
              (s) => ({
                value: s,
                label: t(`admin.pdf.status.${s}`),
              }),
            ),
          ]}
        />
      </div>
      {!data ? (
        <Skeleton lines={6} />
      ) : !data.items.length ? (
        <EmptyState title={t('admin.queueEmpty')} />
      ) : (
        <ol className="admin-queue" data-testid="pdf-list">
          {data.items.map((p) => (
            <PdfRow key={p.id} locale={locale} p={p} onChange={() => void reload()} />
          ))}
        </ol>
      )}
    </>
  );
}

function PdfRow({ locale, p, onChange }: { locale: Locale; p: Pdf; onChange: () => void }) {
  const t = translator(locale);
  const act = useAct();
  const { user } = useSession();
  return (
    <li className="admin-review" data-testid={`pdf-${p.id}`}>
      <div className="admin-pdf__head">
        <strong>
          <bdi dir="auto">{p.book.title}</bdi>
        </strong>
        {p.volume ? ` · ${t('admin.pdf.volume')} ${p.volume}` : ''}
        {p.edition ? <span className="hl-muted"> · {p.edition}</span> : null}
        <span className={`admin-pill admin-pill--${p.status}`}>
          {t(`admin.pdf.status.${p.status}`)}
        </span>
      </div>
      <div className="admin-review__meta hl-muted">
        {[
          p.pages != null ? `${p.pages} ${t('book.pages')}` : null,
          p.language ? t(`lang.${p.language as 'ar'}`) : null,
          p.hasTextLayer == null ? null : p.hasTextLayer ? t('pdf.badge.text-layer') : 'OCR',
          p.meanConfidence != null
            ? `${t('admin.pdf.meanConf')} ${Math.round(p.meanConfidence * 100)}%`
            : null,
          p.toReview ? t('admin.pdf.toReview', { n: p.toReview }) : null,
          p.book.status,
          p.license,
          p.uploadedBy ? t('admin.from', { name: p.uploadedBy }) : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </div>
      {p.error ? <p className="admin-error">{p.error}</p> : null}
      <details>
        <summary>{t('admin.pdf.log')}</summary>
        <ol className="admin-log">
          {p.log.map((l, i) => (
            <li key={i}>
              <time dateTime={l.at}>{new Date(l.at).toLocaleTimeString(locale)}</time> {l.msg}
            </li>
          ))}
        </ol>
      </details>
      <div className="admin-review__actions">
        {p.pages ? <Link href={`/${locale}/pdf/${p.id}`}>{t('pdf.read')}</Link> : null}
        {p.toReview ? (
          <Link href={`/${locale}/admin/ocr?pdf=${p.id}`}>{t('admin.ocr')}</Link>
        ) : null}
        {user?.role === 'admin' && !BUSY.includes(p.status) ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={async () => {
              const r = await act(
                browserApi().POST('/v1/admin/pdfs/{id}/reingest', {
                  params: { path: { id: p.id } },
                }),
                t('admin.saved'),
              );
              if (r) onChange();
            }}
          >
            {t('admin.pdf.reingest')}
          </Button>
        ) : null}
      </div>
    </li>
  );
}

function UploadForm({ locale, onDone }: { locale: Locale; onDone: () => void }) {
  const t = translator(locale);
  const toast = useToast();
  const books = useLoad(() => browserApi().GET('/v1/admin/books', { params: { query: {} } }));
  const sources = useLoad(() => browserApi().GET('/v1/admin/sources'));
  const [mode, setMode] = useState<'existing' | 'new'>('existing');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    try {
      await postMultipart('/v1/admin/pdfs', new FormData(form));
      toast(t('admin.pdf.uploaded'));
      form.reset();
      onDone();
    } catch (err) {
      const e = errorOf(err);
      toast(e.status === 413 ? t('pdf.tooLarge') : e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="admin-form admin-upload" onSubmit={submit} data-testid="pdf-upload">
      <h2>{t('admin.pdf.upload')}</h2>
      <Segmented
        label={t('admin.pdf.upload')}
        value={[mode]}
        onChange={([m]) => setMode(m!)}
        options={[
          { value: 'existing' as const, label: t('admin.pdf.existingBook') },
          { value: 'new' as const, label: t('admin.pdf.newBook') },
        ]}
      />
      <div className="admin-form__grid">
        <Field label={t('pdf.file')} htmlFor="pdf-file">
          <input id="pdf-file" name="file" type="file" accept="application/pdf,.pdf" required />
        </Field>
        <Field label={t('pdf.language')} htmlFor="pdf-language">
          <Picker
            id="pdf-language"
            name="language"
            label={t('pdf.language')}
            defaultValue="ar"
            options={LANGS.map((l) => ({ value: l, label: t(`lang.${l}`) }))}
          />
        </Field>
        {mode === 'existing' ? (
          <Field label={t('admin.pdf.existingBook')} htmlFor="pdf-bookId">
            <Picker
              id="pdf-bookId"
              name="bookId"
              required
              label={t('admin.pdf.existingBook')}
              placeholder="—"
              options={(books.data?.items ?? []).map((b) => ({
                value: String(b.id),
                label: b.titleEn ?? b.titleAr ?? b.slug,
                detail: b.status,
              }))}
            />
          </Field>
        ) : (
          <>
            <Field label={t('admin.pdf.titleAr')} htmlFor="pdf-titleAr">
              <Input id="pdf-titleAr" name="titleAr" dir="rtl" lang="ar" required />
            </Field>
            <Field label={t('admin.pdf.titleEn')} htmlFor="pdf-titleEn">
              <Input id="pdf-titleEn" name="titleEn" />
            </Field>
            <Field label={t('admin.pdf.source')} htmlFor="pdf-sourceId">
              <Picker
                id="pdf-sourceId"
                name="sourceId"
                required
                label={t('admin.pdf.source')}
                placeholder="—"
                options={(sources.data?.items ?? []).map((s) => ({
                  value: String(s.id),
                  label: s.name,
                  detail: [s.permissionStatus, s.license].filter(Boolean).join(' · '),
                }))}
              />
            </Field>
          </>
        )}
        <Field label={t('admin.pdf.volume')} htmlFor="pdf-volume">
          <Input id="pdf-volume" name="volume" inputMode="numeric" />
        </Field>
        <Field label={t('pdf.edition')} htmlFor="pdf-edition">
          <Input id="pdf-edition" name="edition" />
        </Field>
        <Field label={t('admin.pdf.publisher')} htmlFor="pdf-publisher">
          <Input id="pdf-publisher" name="publisher" />
        </Field>
        <Field label={t('admin.pdf.translator')} htmlFor="pdf-translator">
          <Input id="pdf-translator" name="translator" />
        </Field>
        <Field label={t('pdf.licence')} htmlFor="pdf-license">
          <Input id="pdf-license" name="license" />
        </Field>
      </div>
      <Button type="submit" variant="primary" loading={busy}>
        {t('admin.pdf.upload')}
      </Button>
    </form>
  );
}
