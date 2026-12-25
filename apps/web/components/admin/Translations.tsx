'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button, EmptyState, Field, Input, Skeleton, Textarea } from '@hl/ui';
import { Segmented } from '@hl/ui/client';
import type { ApiResponse } from '@hl/api-client';
import { translator, type Locale } from '@hl/shared';
import { browserApi } from '@/lib/browser-api';
import { links } from '@/lib/links';
import { useSession } from '../Session';
import { useAct, useLoad } from './use';

type Item = ApiResponse<'adminListTranslations'>['items'][number];
type Status = 'pending' | 'approved' | 'rejected';

/** Translation review (spec §7.5): the Arabic and the draft side by side; approve, edit or reject. */
export function TranslationQueue({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const { user } = useSession();
  const [status, setStatus] = useState<Status>('pending');
  const [lang, setLang] = useState<string>('');
  const [items, setItems] = useState<Item[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const { data } = useLoad(async () => {
    const r = await browserApi().GET('/v1/admin/translations', {
      params: { query: { status, lang: lang || undefined, limit: 20 } },
    });
    setItems(r.data?.items ?? []);
    setNext(r.data?.next ?? null);
    return r;
  }, [status, lang]);
  const more = async () => {
    const r = await browserApi().GET('/v1/admin/translations', {
      params: { query: { status, lang: lang || undefined, limit: 20, before: next ?? undefined } },
    });
    setItems((x) => [...x, ...(r.data?.items ?? [])]);
    setNext(r.data?.next ?? null);
  };
  return (
    <>
      {user?.role === 'admin' ? <StartTranslation locale={locale} /> : null}
      <div className="admin-filters">
        <Segmented
          label={t('admin.translations')}
          value={[status]}
          onChange={([s]) => setStatus(s!)}
          options={(['pending', 'approved', 'rejected'] as const).map((s) => ({
            value: s,
            label: t(`contrib.status.${s}`),
          }))}
        />
        <Segmented
          label={t('contrib.language')}
          value={[lang]}
          onChange={([l]) => setLang(l!)}
          options={[
            { value: '', label: '∗' },
            { value: 'ur', label: 'اردو', lang: 'ur' },
            { value: 'en', label: 'English', lang: 'en' },
          ]}
        />
        {data ? <span className="hl-muted">{data.total}</span> : null}
      </div>
      {!data ? (
        <Skeleton lines={6} />
      ) : !items.length ? (
        <EmptyState title={t('admin.queueEmpty')} />
      ) : (
        <ol className="admin-queue" data-testid="translation-queue">
          {items.map((it) => (
            <ReviewCard
              key={it.id}
              locale={locale}
              it={it}
              onDone={() => setItems((x) => x.filter((y) => y.id !== it.id))}
            />
          ))}
        </ol>
      )}
      {next ? (
        <Button variant="secondary" onClick={() => void more()}>
          {t('admin.more')}
        </Button>
      ) : null}
    </>
  );
}

function ReviewCard({ locale, it, onDone }: { locale: Locale; it: Item; onDone: () => void }) {
  const t = translator(locale);
  const act = useAct();
  const [text, setText] = useState(it.devFallback ? '' : it.text);
  const [busy, setBusy] = useState(false);
  const edited = text.trim() !== it.text.trim();
  const decide = async (action: 'approve' | 'reject') => {
    setBusy(true);
    const r = await act(
      browserApi().POST('/v1/admin/translations/{id}/review', {
        params: { path: { id: it.id } },
        body: { action, text: action === 'approve' && edited ? text : undefined },
      }),
      t('admin.saved'),
    );
    setBusy(false);
    if (r) onDone();
  };
  return (
    <li className="admin-review" data-testid={`review-${it.id}`}>
      <div className="admin-review__meta hl-muted">
        {it.context && it.entityType === 'hadith' ? (
          <Link href={links(locale).hadith(it.entityId)}>
            {it.context.bookTitle ?? it.context.book} {it.context.ref}
          </Link>
        ) : it.context ? (
          `${it.context.bookTitle ?? it.context.book} ${it.context.ref}`
        ) : (
          `${it.entityType} ${it.entityId}`
        )}
        {' · '}
        {it.origin === 'machine'
          ? t('admin.model', { model: it.model ?? '?', g: it.glossaryVersion ?? '—' })
          : it.translator}
        {it.reviewer ? ` · ${t('tr.reviewedBy', { name: it.reviewer })}` : ''}
      </div>
      <div className="admin-review__pair">
        <section>
          <h3>{t('admin.arabic')}</h3>
          <p lang="ar" dir="rtl" className="admin-review__ar">
            {it.arabic ?? '—'}
          </p>
        </section>
        <section>
          <h3>
            {t('admin.draft')} ({it.lang})
          </h3>
          {it.devFallback ? <p className="admin-warn">{t('admin.devFallback')}</p> : null}
          <Textarea
            aria-label={`${t('admin.draft')} ${it.id}`}
            rows={8}
            value={text}
            onChange={(e) => setText(e.target.value)}
            lang={it.lang}
            dir={it.lang === 'ur' || it.lang === 'ar' ? 'rtl' : 'ltr'}
            disabled={it.reviewStatus !== 'pending' && it.origin === 'published'}
          />
        </section>
      </div>
      <div className="admin-review__actions">
        <Button
          variant="primary"
          disabled={busy || !text.trim()}
          onClick={() => void decide('approve')}
        >
          {edited ? t('admin.approveEdited') : t('admin.approve')}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => void decide('reject')}>
          {t('admin.reject')}
        </Button>
      </div>
    </li>
  );
}

function StartTranslation({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const act = useAct();
  const [lang, setLang] = useState<'ur' | 'en'>('ur');
  const [book, setBook] = useState('');
  const [limit, setLimit] = useState(50);
  const [mode, setMode] = useState<'direct' | 'batch'>('direct');
  const jobs = useLoad(() => browserApi().GET('/v1/admin/ai-jobs'));
  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await act(
      browserApi().POST('/v1/admin/translate', {
        body: { lang, book: book || undefined, limit, mode },
      }),
      t('admin.queued'),
    );
    if (r) setTimeout(() => void jobs.reload(), 3000);
  };
  return (
    <details className="admin-box">
      <summary>{t('admin.startTranslation')}</summary>
      <form className="admin-inline-form" onSubmit={start}>
        <Segmented
          label={t('contrib.language')}
          value={[lang]}
          onChange={([l]) => setLang(l!)}
          options={[
            { value: 'ur', label: 'اردو', lang: 'ur' },
            { value: 'en', label: 'English', lang: 'en' },
          ]}
        />
        <Field label={t('admin.books')} htmlFor="tr-book">
          <Input
            id="tr-book"
            placeholder="al-kafi"
            value={book}
            onChange={(e) => setBook(e.target.value)}
          />
        </Field>
        <Field label={t('admin.limit')} htmlFor="tr-limit">
          <Input
            id="tr-limit"
            type="number"
            min={1}
            max={5000}
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
          />
        </Field>
        <Segmented
          label="mode"
          value={[mode]}
          onChange={([m]) => setMode(m!)}
          options={[
            { value: 'direct', label: t('admin.mode.direct') },
            { value: 'batch', label: t('admin.mode.batch') },
          ]}
        />
        <Button type="submit" variant="primary">
          {t('admin.startTranslation')}
        </Button>
      </form>
      <h3>{t('admin.jobs')}</h3>
      <table className="admin-table">
        <tbody>
          {(jobs.data?.items ?? []).map((j) => (
            <tr key={j.id}>
              <td>#{j.id}</td>
              <td>{j.kind}</td>
              <td>{j.model}</td>
              <td>{j.status}</td>
              <td>
                {Object.entries(j.stats)
                  .map(([k, v]) => `${k} ${v}`)
                  .join(', ')}
              </td>
              <td>${j.costUsd.toFixed(4)}</td>
              <td>{new Date(j.createdAt).toLocaleString(locale)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
