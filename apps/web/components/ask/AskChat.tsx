'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUp, History, Plus, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { Button, EmptyState } from '@hl/ui';
import { BottomSheet, Segmented, useToast } from '@hl/ui/client';
import type { ApiResponse } from '@hl/api-client';
import { unwrap } from '@hl/api-client';
import { translator, type Locale } from '@hl/shared';
import { browserApi, errorOf } from '@/lib/browser-api';
import { useSession } from '../Session';

type Answer = ApiResponse<'ask'>;
type Citation = Answer['citations'][number];
type Source = Answer['sources'][number];
type Scope = 'all' | 'hadith' | 'pdf';
type T = ReturnType<typeof translator>;

const icon = { size: 18, strokeWidth: 1.5, 'aria-hidden': true } as const;

/** "Al-Kafi › 1 › #4" or "Book › p. 12". */
export function citeLabel(t: T, c: Citation) {
  return [
    c.book,
    c.volume ? t('ask.vol', { n: c.volume }) : null,
    c.hadithNo ? `#${c.hadithNo}` : null,
    c.page ? t('ask.page', { n: c.page }) : null,
  ]
    .filter(Boolean)
    .join(' › ');
}

/** The answer text with each [Sn] turned into a numbered link to its source. */
function AnswerText({ locale, a }: { locale: Locale; a: Answer }) {
  const byRef = new Map(a.citations.map((c) => [c.ref, c]));
  const render = (text: string, k: number) => {
    const out: ReactNode[] = [];
    text.split(/(\[S\d+\])/).forEach((part, i) => {
      const m = /^\[S(\d+)\]$/.exec(part);
      const c = m ? byRef.get(Number(m[1])) : undefined;
      if (m && c)
        out.push(
          <Link
            key={`${k}-${i}`}
            className="ask-ref"
            href={`/${locale}${c.url}`}
            aria-label={`${m[1]}`}
          >
            {m[1]}
          </Link>,
        );
      else if (!m) out.push(<span key={`${k}-${i}`}>{part}</span>);
    });
    return out;
  };
  // Without a model the answer quotes passages as written, often in another language than the
  // question: each paragraph then takes its own direction.
  if (a.dev)
    return (
      <div className="ask-answer__text ask-answer__quotes">
        {a.answer
          // The label is shown as a tag above, in the reader's language.
          .replace(/^\[DEV FALLBACK[^\]]*\]\s*/, '')
          // The heading line is shown as the tag above.
          .replace(/^[^\n]*\n(?=\n)/, '')
          .split(/\n{2,}/)
          .map((para) => para.trim())
          .filter(Boolean)
          .map((para, k) => (
            <p key={k} dir="auto">
              {render(para, k)}
            </p>
          ))}
      </div>
    );
  return (
    <p className="ask-answer__text" lang={a.lang} dir={a.lang === 'en' ? 'ltr' : 'rtl'}>
      {render(a.answer, 0)}
    </p>
  );
}

function Sources({ locale, t, sources }: { locale: Locale; t: T; sources: Source[] }) {
  if (!sources.length) return null;
  return (
    <details className="ask-sources">
      <summary>{t('ask.passages', { n: sources.length })}</summary>
      <ol>
        {sources.map((s) => (
          <li key={s.ref} value={s.ref}>
            <Link href={`/${locale}${s.url}`} className="ask-sources__cite">
              {citeLabel(t, s)}
            </Link>
            {s.arabic ? (
              <p lang="ar" dir="rtl" className="hl-ar ask-sources__ar">
                {s.arabic.length > 400 ? `${s.arabic.slice(0, 400)}…` : s.arabic}
              </p>
            ) : null}
            {s.text ? (
              <p lang={s.textLang ?? undefined} dir={s.textLang === 'ur' ? 'rtl' : 'ltr'}>
                {s.text.length > 400 ? `${s.text.slice(0, 400)}…` : s.text}
              </p>
            ) : null}
          </li>
        ))}
      </ol>
    </details>
  );
}

function AnswerCard({
  locale,
  a,
  onFeedback,
}: {
  locale: Locale;
  a: Answer;
  onFeedback: (v: 1 | -1 | 0) => void;
}) {
  const t = translator(locale);
  return (
    <div className="ask-turn">
      <p className="ask-q" lang={a.lang} dir={a.lang === 'en' ? 'ltr' : 'rtl'}>
        {a.question}
      </p>
      <article className="hl-card ask-answer" aria-live="polite">
        {a.ruling ? <p className="ask-notice">{t('ask.noFatwa')}</p> : null}
        {a.noSource ? (
          <div className="ask-nosource">
            <strong>{t('ask.noSource')}</strong>
            <p className="hl-muted">{t('ask.noSourceHint')}</p>
          </div>
        ) : (
          <>
            {a.dev ? <span className="hl-tag ask-dev">{t('ask.dev')}</span> : null}
            <AnswerText locale={locale} a={a} />
            <ul className="ask-cites" aria-label={t('ask.citations')}>
              {a.citations.map((c) => (
                <li key={c.ref}>
                  <Link href={`/${locale}${c.url}`} className="ask-chip">
                    <span className="ask-chip__n">{c.ref}</span> {citeLabel(t, c)}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
        <Sources locale={locale} t={t} sources={a.sources} />
        {!a.noSource ? (
          <div className="hl-cluster ask-feedback">
            <Button
              variant="ghost"
              size="sm"
              aria-label={t('ask.helpful')}
              aria-pressed={a.feedback === 1}
              onClick={() => onFeedback(a.feedback === 1 ? 0 : 1)}
            >
              <ThumbsUp {...icon} />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              aria-label={t('ask.notHelpful')}
              aria-pressed={a.feedback === -1}
              onClick={() => onFeedback(a.feedback === -1 ? 0 : -1)}
            >
              <ThumbsDown {...icon} />
            </Button>
          </div>
        ) : null}
      </article>
    </div>
  );
}

/** Ask (spec §8.8, screens 22–23): answers only from the library, with citations and history. */
export function AskChat({
  locale,
  about: aboutInit,
  conversation,
}: {
  locale: Locale;
  about: string | null;
  conversation: string | null;
}) {
  const t = translator(locale);
  const toast = useToast();
  const { user } = useSession();
  const [turns, setTurns] = useState<Answer[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(conversation);
  const [about, setAbout] = useState<string | null>(aboutInit);
  const [scope, setScope] = useState<Scope>('all');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const open = useCallback(
    async (id: string) => {
      try {
        const c = await unwrap(
          browserApi().GET('/v1/ask/conversations/{id}', { params: { path: { id } } }),
        );
        setTurns(c.items);
        setConversationId(c.id);
        setAbout(null);
        setHistory(false);
      } catch (e) {
        toast(errorOf(e).message);
      }
    },
    [toast],
  );

  useEffect(() => {
    if (conversation && user) void open(conversation);
  }, [conversation, user, open]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [turns.length]);

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    const question = q.trim();
    if (question.length < 3 || busy) return;
    setBusy(true);
    try {
      const a = await unwrap(
        browserApi().POST('/v1/ask', {
          body: {
            question,
            scope,
            ...(about ? { about } : {}),
            ...(conversationId && user ? { conversationId } : {}),
          },
        }),
      );
      setTurns((x) => [...x, a]);
      if (a.conversationId) setConversationId(a.conversationId);
      setAbout(null);
      setQ('');
    } catch (err) {
      const er = errorOf(err);
      toast(
        er.status === 429
          ? t('ask.rateLimited')
          : er.status === 503
            ? t('ask.unavailable')
            : er.message,
      );
    } finally {
      setBusy(false);
    }
  }

  const feedback = async (a: Answer, value: 1 | -1 | 0) => {
    try {
      const r = await unwrap(
        browserApi().POST('/v1/ask/{id}/feedback', {
          params: { path: { id: a.id } },
          body: { value },
        }),
      );
      setTurns((x) => x.map((y) => (y.id === a.id ? { ...y, feedback: r.feedback } : y)));
    } catch (e) {
      toast(errorOf(e).message);
    }
  };

  const restart = () => {
    setTurns([]);
    setConversationId(null);
    setAbout(null);
  };

  return (
    <div className="ask">
      <header className="page-head ask-head">
        <h1>{t('ask.title')}</h1>
        <div className="hl-cluster">
          {turns.length ? (
            <Button variant="ghost" size="sm" onClick={restart}>
              <Plus {...icon} /> {t('ask.new')}
            </Button>
          ) : null}
          {user ? (
            <Button variant="ghost" size="sm" onClick={() => setHistory(true)}>
              <History {...icon} /> {t('ask.history')}
            </Button>
          ) : null}
        </div>
      </header>

      {turns.length ? (
        <div className="ask-thread">
          {turns.map((a) => (
            <AnswerCard key={a.id} locale={locale} a={a} onFeedback={(v) => void feedback(a, v)} />
          ))}
        </div>
      ) : (
        <EmptyState title={t('ask.empty')} />
      )}
      <div ref={end} />

      <form className="ask-form" onSubmit={submit}>
        {about ? (
          <span className="ask-about">
            {t('ask.about', { what: `#${about.split(':')[1]}` })}
            <button type="button" aria-label={t('ask.clearAbout')} onClick={() => setAbout(null)}>
              <X {...icon} />
            </button>
          </span>
        ) : null}
        <div className="ask-form__row">
          <label htmlFor="ask-q" className="hl-visually-hidden">
            {t('ask.label')}
          </label>
          <textarea
            id="ask-q"
            className="hl-input ask-input"
            rows={1}
            maxLength={500}
            dir="auto"
            placeholder={t('ask.placeholder')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void submit();
              }
            }}
          />
          <Button
            type="submit"
            variant="primary"
            loading={busy}
            disabled={q.trim().length < 3}
            aria-label={t('ask.send')}
            className="ask-send"
          >
            <ArrowUp {...icon} />
          </Button>
        </div>
        <div className="ask-form__meta">
          <Segmented
            label={t('ask.scope')}
            value={[scope]}
            onChange={([s]) => s && setScope(s)}
            options={[
              { value: 'all' as const, label: t('ask.scopeAll') },
              { value: 'hadith' as const, label: t('ask.scopeHadith') },
              { value: 'pdf' as const, label: t('ask.scopePdf') },
            ]}
          />
          <p className="hl-muted ask-disclaimer">{t('ask.disclaimer')}</p>
        </div>
      </form>

      {user ? (
        <HistorySheet
          locale={locale}
          open={history}
          onClose={() => setHistory(false)}
          onOpen={(id) => void open(id)}
        />
      ) : null}
    </div>
  );
}

function HistorySheet({
  locale,
  open,
  onClose,
  onOpen,
}: {
  locale: Locale;
  open: boolean;
  onClose: () => void;
  onOpen: (id: string) => void;
}) {
  const t = translator(locale);
  const toast = useToast();
  const [items, setItems] = useState<ApiResponse<'askHistory'>['items'] | null>(null);
  const load = useCallback(async () => {
    try {
      setItems(
        (await unwrap(browserApi().GET('/v1/ask/history', { params: { query: { limit: 50 } } })))
          .items,
      );
    } catch (e) {
      toast(errorOf(e).message);
    }
  }, [toast]);
  useEffect(() => {
    if (open) void load();
  }, [open, load]);
  const remove = async (id: string) => {
    try {
      await unwrap(browserApi().DELETE('/v1/ask/conversations/{id}', { params: { path: { id } } }));
      setItems((x) => x?.filter((c) => c.id !== id) ?? null);
    } catch (e) {
      toast(errorOf(e).message);
    }
  };
  return (
    <BottomSheet open={open} onClose={onClose} title={t('ask.history')}>
      {!items ? null : !items.length ? (
        <p className="hl-muted">{t('ask.noHistory')}</p>
      ) : (
        <ul className="ask-history">
          {items.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className="ask-history__open"
                onClick={() => onOpen(c.id)}
                dir="auto"
              >
                <span>{c.title}</span>
                <span className="hl-muted">
                  {new Date(c.lastAskedAt).toLocaleDateString(locale)} ·{' '}
                  {t('ask.questions', { n: c.questions })}
                </span>
              </button>
              <Button
                variant="ghost"
                size="sm"
                aria-label={t('ask.delete')}
                onClick={() => void remove(c.id)}
              >
                <X {...icon} />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </BottomSheet>
  );
}
