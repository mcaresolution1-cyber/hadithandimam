'use client';

import { useState } from 'react';
import { Button, EmptyState, Input, Skeleton, Textarea } from '@hl/ui';
import { Segmented } from '@hl/ui/client';
import type { ApiResponse } from '@hl/api-client';
import { translator, type Locale } from '@hl/shared';
import { browserApi } from '@/lib/browser-api';
import { links } from '@/lib/links';
import { useAct, useLoad } from './use';

type Item = ApiResponse<'adminListSubmissions'>['items'][number];
type Status = 'pending' | 'approved' | 'rejected';

/** Contributor submissions (spec §8.11): approve, edit the wording, or decline with a note. */
export function SubmissionQueue({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const [status, setStatus] = useState<Status>('pending');
  const { data, setData } = useLoad(
    () => browserApi().GET('/v1/admin/submissions', { params: { query: { status } } }),
    [status],
  );
  return (
    <>
      <div className="admin-filters">
        <Segmented
          label={t('admin.submissions')}
          value={[status]}
          onChange={([s]) => setStatus(s!)}
          options={(['pending', 'approved', 'rejected'] as const).map((s) => ({
            value: s,
            label: t(`contrib.status.${s}`),
          }))}
        />
      </div>
      {!data ? (
        <Skeleton lines={6} />
      ) : !data.items.length ? (
        <EmptyState title={t('admin.queueEmpty')} />
      ) : (
        <ol className="admin-queue" data-testid="submission-queue">
          {data.items.map((s) => (
            <SubmissionCard
              key={s.id}
              locale={locale}
              s={s}
              onDone={() => setData({ items: data.items.filter((x) => x.id !== s.id) })}
            />
          ))}
        </ol>
      )}
    </>
  );
}

function SubmissionCard({ locale, s, onDone }: { locale: Locale; s: Item; onDone: () => void }) {
  const t = translator(locale);
  const act = useAct();
  const p = s.payload as Record<string, string | undefined>;
  const proposal = p.text ?? p.suggested ?? '';
  const [text, setText] = useState(proposal);
  const [note, setNote] = useState('');
  const [sourceId, setSourceId] = useState('');
  const isPdf = s.kind === 'pdf';
  const sources = useLoad(
    () =>
      isPdf && s.status === 'pending'
        ? browserApi().GET('/v1/admin/sources')
        : Promise.resolve({ data: undefined }),
    [isPdf],
  );
  const decide = async (action: 'approve' | 'reject') => {
    const r = await act(
      browserApi().POST('/v1/admin/submissions/{id}/decision', {
        params: { path: { id: s.id } },
        body: {
          action,
          note: note || undefined,
          text: action === 'approve' && text !== proposal && !isPdf ? text : undefined,
          sourceId: action === 'approve' && isPdf && sourceId ? Number(sourceId) : undefined,
        },
      }),
      t('admin.saved'),
    );
    if (r) onDone();
  };
  const pending = s.status === 'pending';
  return (
    <li className="admin-review" data-testid={`submission-${s.id}`}>
      <div className="admin-review__meta hl-muted">
        {t(`contrib.kind.${s.kind}`)}
        {p.field ? ` · ${t(`contrib.field.${p.field as 'arabic'}`)}` : ''}
        {p.lang ? ` · ${p.lang}` : ''} · {t('admin.from', { name: s.user.name ?? '—' })} ·{' '}
        {new Date(s.createdAt).toLocaleDateString(locale)}
        {s.entityType === 'hadith' && s.entityId ? (
          <>
            {' · '}
            <a href={links(locale).hadith(s.entityId)}>#{s.entityId}</a>
          </>
        ) : null}
      </div>
      {isPdf ? (
        <div className="admin-pdf-sub">
          <p>
            <strong>
              <bdi dir="auto">{p.title}</bdi>
            </strong>
            {p.author ? <bdi dir="auto"> · {p.author}</bdi> : null}
            {p.language ? ` · ${t(`lang.${p.language as 'ar'}`)}` : ''}
            {p.license ? ` · ${t('admin.licence')}: ${p.license}` : ''}
            {p.bookSlug ? (
              <>
                {' · '}
                <a href={links(locale).book(p.bookSlug)}>{p.bookSlug}</a>
              </>
            ) : null}
          </p>
          <p className="admin-pdf-sub__perm">
            <strong>{t('pdf.permission')}:</strong> <bdi dir="auto">{p.permission}</bdi>
          </p>
          {pending ? (
            <>
              <label className="admin-check" htmlFor={`src-${s.id}`}>
                {t('admin.sub.chooseSource')}
              </label>
              <select
                id={`src-${s.id}`}
                className="hl-input"
                value={sourceId}
                onChange={(e) => setSourceId(e.target.value)}
              >
                <option value="" />
                {sources.data?.items.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} · {x.permissionStatus}
                    {x.license ? ` · ${x.license}` : ''}
                  </option>
                ))}
              </select>
              <p className="hl-muted">{t('admin.sub.pdfNeedsSource')}</p>
            </>
          ) : null}
        </div>
      ) : s.kind === 'book' ? (
        <p>
          <strong>
            <bdi dir="auto">{p.title}</bdi>
          </strong>
          {p.author ? <bdi dir="auto"> · {p.author}</bdi> : null}
          {p.url ? (
            <>
              {' · '}
              <a href={p.url} rel="noreferrer nofollow" target="_blank">
                {p.url}
              </a>
            </>
          ) : null}
          {p.license ? ` · ${t('admin.licence')}: ${p.license}` : ''}
        </p>
      ) : (
        <div className="admin-review__pair">
          <section>
            <h3>{s.current ? t('admin.current') : t('admin.arabic')}</h3>
            <p
              dir="auto"
              lang={s.current ? undefined : 'ar'}
              className={s.current ? undefined : 'admin-review__ar'}
            >
              {s.current ?? s.arabic ?? '—'}
            </p>
          </section>
          <section>
            <h3>{t('admin.suggested')}</h3>
            <Textarea
              aria-label={t('admin.suggested')}
              rows={6}
              dir="auto"
              lang={p.lang}
              value={text}
              onChange={(e) => setText(e.target.value)}
              disabled={!pending}
            />
          </section>
        </div>
      )}
      {p.note ? <p className="hl-muted">“{p.note}”</p> : null}
      {pending ? (
        <div className="admin-review__actions">
          <Input
            aria-label={t('admin.note')}
            placeholder={t('admin.note')}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            dir="auto"
          />
          <Button
            variant="primary"
            disabled={isPdf && !sourceId}
            onClick={() => void decide('approve')}
          >
            {t('admin.approve')}
          </Button>
          <Button variant="secondary" onClick={() => void decide('reject')}>
            {t('admin.reject')}
          </Button>
        </div>
      ) : s.reviewerNote ? (
        <p className="hl-muted">{t('contrib.reviewerNote', { note: s.reviewerNote })}</p>
      ) : null}
    </li>
  );
}
