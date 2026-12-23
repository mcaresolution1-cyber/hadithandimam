'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button, EmptyState, Skeleton, Textarea } from '@hl/ui';
import type { ApiResponse } from '@hl/api-client';
import { translator, type Locale } from '@hl/shared';
import { browserApi } from '@/lib/browser-api';
import { useAct, useLoad } from './use';

type Item = ApiResponse<'adminOcrQueue'>['items'][number];

/**
 * OCR review (M10): the page image beside its editable text, least confident pages first. Lines
 * the engine was unsure of are listed so the reviewer checks those first.
 */
export function OcrReview({ locale, pdf }: { locale: Locale; pdf?: number }) {
  const t = translator(locale);
  const [all, setAll] = useState(false);
  const { data, setData, reload } = useLoad(
    () =>
      browserApi().GET('/v1/admin/ocr-review', {
        params: { query: { pdf, limit: 10, ...(all ? { below: 1 } : {}) } },
      }),
    [pdf, all],
  );
  return (
    <>
      <p className="hl-muted">{t('admin.ocr.intro')}</p>
      <label className="admin-check">
        <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />{' '}
        {t('admin.ocr.all')}
      </label>
      {!data ? (
        <Skeleton lines={6} />
      ) : !data.items.length ? (
        <EmptyState title={t('admin.ocr.empty')} />
      ) : (
        <>
          <p className="hl-muted" aria-live="polite">
            {t('admin.pdf.toReview', { n: data.total })}
          </p>
          <ol className="admin-queue" data-testid="ocr-queue">
            {data.items.map((p) => (
              <OcrCard
                key={p.id}
                locale={locale}
                p={p}
                onDone={() => {
                  const rest = data.items.filter((x) => x.id !== p.id);
                  setData({ total: data.total - 1, items: rest });
                  if (!rest.length) void reload();
                }}
              />
            ))}
          </ol>
        </>
      )}
    </>
  );
}

function OcrCard({ locale, p, onDone }: { locale: Locale; p: Item; onDone: () => void }) {
  const t = translator(locale);
  const act = useAct();
  const [text, setText] = useState(p.text);
  const doubtful = p.lines.filter((l) => l.confidence < 0.6);
  const decide = async (action: 'approve' | 'reject') => {
    const r = await act(
      browserApi().POST('/v1/admin/ocr-review/{id}', {
        params: { path: { id: p.id } },
        body: { action, text: action === 'approve' && text !== p.text ? text : undefined },
      }),
      t('admin.saved'),
    );
    if (r) onDone();
  };
  return (
    <li className="admin-review" data-testid={`ocr-${p.id}`}>
      <div className="admin-review__meta hl-muted">
        <Link href={`/${locale}/pdf/${p.pdfId}?page=${p.page}`}>
          <bdi dir="auto">{p.book.title}</bdi> · {t('search.page', { n: p.page })}
        </Link>
        {p.confidence != null
          ? ` · ${t('pdf.confidence', { n: Math.round(p.confidence * 100) })}`
          : ''}
        {p.engine ? ` · ${p.engine}` : ''}
      </div>
      <div className="admin-ocr">
        <img
          src={`/api${p.imageUrl}`}
          alt={t('pdf.imageAlt', { n: p.page, title: p.book.title })}
          className="admin-ocr__image"
        />
        <div className="admin-ocr__text">
          <Textarea
            aria-label={t('pdf.text')}
            rows={18}
            dir="rtl"
            lang="ar"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          {doubtful.length ? (
            <details open>
              <summary>{t('pdf.doubtful')}</summary>
              <ul className="admin-ocr__doubt" dir="rtl" lang="ar">
                {doubtful.map((l, i) => (
                  <li key={i}>
                    {l.text} <span className="hl-muted">({Math.round(l.confidence * 100)}%)</span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      </div>
      <div className="admin-review__actions">
        <Button variant="primary" onClick={() => void decide('approve')}>
          {t('admin.ocr.approve')}
        </Button>
        <Button variant="secondary" onClick={() => void decide('reject')}>
          {t('admin.ocr.reject')}
        </Button>
      </div>
    </li>
  );
}
