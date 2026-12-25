'use client';

import { useEffect, useState } from 'react';
import { ThumbsUp } from 'lucide-react';
import { Button, ButtonLink, EmptyState, Field, Input, Skeleton } from '@hl/ui';
import { useToast } from '@hl/ui/client';
import type { ApiResponse } from '@hl/api-client';
import { translator, type Locale } from '@hl/shared';
import { unwrap } from '@hl/api-client';
import { browserApi, errorOf } from '@/lib/browser-api';
import { useSession } from '../Session';

type Req = ApiResponse<'listBookRequests'>['items'][number];

/** Book requests: ask for a book or vote for one; most votes first. */
export function Requests({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const toast = useToast();
  const { user, loading } = useSession();
  const [items, setItems] = useState<Req[] | null>(null);
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () =>
    browserApi()
      .GET('/v1/requests', { params: { query: { status: 'open' } } })
      .then(({ data }) => setItems(data?.items ?? []));
  useEffect(() => {
    if (!loading) void load();
  }, [loading, user]);

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await unwrap(
        browserApi().POST('/v1/requests', { body: { title, author: author || undefined } }),
      );
    } catch (err) {
      return toast(errorOf(err).message);
    } finally {
      setBusy(false);
    }
    setTitle('');
    setAuthor('');
    await load();
  };
  const vote = async (r: Req) => {
    const opts = { params: { path: { id: r.id } } };
    let data: Req;
    try {
      data = await unwrap(
        r.voted
          ? browserApi().DELETE('/v1/requests/{id}/vote', opts)
          : browserApi().POST('/v1/requests/{id}/vote', opts),
      );
    } catch (err) {
      return toast(errorOf(err).message);
    }
    setItems((list) =>
      list!.map((x) => (x.id === r.id ? data : x)).sort((a, b) => b.votes - a.votes),
    );
  };

  return (
    <>
      {user ? (
        <form className="req-form" onSubmit={ask}>
          <Field label={t('req.bookTitle')} htmlFor="rq-title">
            <Input
              id="rq-title"
              required
              minLength={2}
              maxLength={300}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              dir="auto"
            />
          </Field>
          <Field label={t('req.author')} htmlFor="rq-author">
            <Input
              id="rq-author"
              maxLength={300}
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              dir="auto"
            />
          </Field>
          <Button type="submit" variant="primary" disabled={busy || title.trim().length < 2}>
            {t('req.submit')}
          </Button>
        </form>
      ) : !loading ? (
        <p>
          <ButtonLink variant="secondary" href={`/${locale}/signin?next=/${locale}/requests`}>
            {t('req.signIn')}
          </ButtonLink>
        </p>
      ) : null}
      {!items ? (
        <Skeleton lines={4} />
      ) : !items.length ? (
        <EmptyState title={t('req.none')} />
      ) : (
        <ul className="hl-list" data-testid="requests">
          {items.map((r) => (
            <li key={r.id} className="req-row">
              <span className="req-row__main">
                <bdi dir="auto" className="req-row__title">
                  {r.title}
                </bdi>
                {r.author ? (
                  <bdi dir="auto" className="hl-muted">
                    {r.author}
                  </bdi>
                ) : null}
              </span>
              <span className="hl-muted">{t('req.votes', { n: r.votes })}</span>
              {user ? (
                <Button
                  size="sm"
                  variant={r.voted ? 'primary' : 'secondary'}
                  aria-pressed={r.voted}
                  onClick={() => void vote(r)}
                >
                  <ThumbsUp size={16} strokeWidth={1.5} aria-hidden />{' '}
                  {r.voted ? t('req.voted') : t('req.vote')}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
