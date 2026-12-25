'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { unwrap } from '@hl/api-client';
import { Button, ButtonLink, Card, Divider, Field, Input } from '@hl/ui';
import { translator, type Locale } from '@hl/shared';
import { browserApi, errorOf } from '@/lib/browser-api';
import { useSession } from '../Session';

type T = ReturnType<typeof translator>;

function Shell({
  title,
  children,
  foot,
}: {
  title: string;
  children: ReactNode;
  foot?: ReactNode;
}) {
  return (
    <div className="hl-column" style={{ maxWidth: 440, paddingTop: 32 }}>
      <Card>
        <h1 style={{ marginTop: 0 }}>{title}</h1>
        {children}
      </Card>
      {foot ? <p style={{ textAlign: 'center', marginTop: 16 }}>{foot}</p> : null}
    </div>
  );
}

function ErrorLine({ msg }: { msg: string | null }) {
  return msg ? (
    <p role="alert" style={{ color: 'var(--hl-error)', margin: '0 0 12px' }}>
      {msg}
    </p>
  ) : null;
}

function codeMessage(t: T, reason?: string) {
  return reason === 'locked'
    ? t('auth.codeLocked')
    : reason === 'expired'
      ? t('auth.codeExpired')
      : t('auth.codeWrong');
}

/** Only same-app paths are followed after sign-in. */
function nextPath(locale: Locale, raw: string | null) {
  return raw && /^\/(?!\/)/.test(raw) ? raw : `/${locale}/me`;
}

function GoogleButton({ locale, next }: { locale: Locale; next: string }) {
  const t = translator(locale);
  const [google, setGoogle] = useState<'configured' | 'dev' | 'off' | null>(null);
  useEffect(() => {
    void browserApi()
      .GET('/v1/auth/providers')
      .then((r) => setGoogle(r.data?.google ?? 'off'))
      .catch(() => setGoogle('off'));
  }, []);
  if (google === 'off')
    return (
      <Button block disabled aria-disabled title={t('auth.googleOff')}>
        {t('auth.googleOff')}
      </Button>
    );
  return (
    <ButtonLink
      block
      href={`/api/v1/auth/google?redirect=${encodeURIComponent(next)}`}
      title={google === 'dev' ? t('auth.googleDev') : undefined}
    >
      <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
        <path
          fill="#FFC107"
          d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
        />
        <path
          fill="#FF3D00"
          d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
        />
        <path
          fill="#4CAF50"
          d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
        />
        <path
          fill="#1976D2"
          d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
        />
      </svg>
      {t('auth.google')}
      {google === 'dev' ? <span className="hl-muted"> · {t('auth.googleDev')}</span> : null}
    </ButtonLink>
  );
}

export function SignInForm({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const router = useRouter();
  const params = useSearchParams();
  const { refresh } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(
    params.get('auth_error') ? t('error.generic') : null,
  );
  const next = nextPath(locale, params.get('next'));

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await unwrap(
        browserApi().POST('/v1/auth/login', {
          body: {
            email: String(f.get('email')),
            password: String(f.get('password')),
            client: 'web',
          },
        }),
      );
      await refresh();
      router.push(next);
    } catch (err) {
      const { status } = errorOf(err);
      setError(
        status === 401
          ? t('auth.invalid')
          : status === 429
            ? t('auth.codeLocked')
            : t('error.generic'),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell
      title={t('auth.signIn')}
      foot={
        <>
          {t('auth.noAccount')}{' '}
          <Link href={`/${locale}/register?next=${encodeURIComponent(next)}`}>
            {t('auth.register')}
          </Link>
        </>
      }
    >
      <ErrorLine msg={error} />
      <form onSubmit={submit} className="hl-stack" noValidate={false}>
        <Field label={t('auth.email')} htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" required dir="ltr" />
        </Field>
        <Field label={t('auth.password')} htmlFor="password">
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            dir="ltr"
          />
        </Field>
        <Button type="submit" variant="primary" block loading={busy}>
          {t('auth.signIn')}
        </Button>
        <Link href={`/${locale}/forgot`} style={{ fontSize: 14 }}>
          {t('auth.forgot')}
        </Link>
      </form>
      <Divider />
      <div className="hl-stack" style={{ gap: 8 }}>
        <GoogleButton locale={locale} next={next} />
        <ButtonLink block variant="ghost" href={`/${locale}`}>
          {t('auth.guest')}
        </ButtonLink>
        <p className="hl-muted" style={{ fontSize: 13, margin: 0 }}>
          {t('auth.guestNote')}
        </p>
      </div>
    </Shell>
  );
}

/** Six-digit code entry, shared by email verification and password reset. */
function CodeForm({
  locale,
  email,
  purpose,
  onDone,
}: {
  locale: Locale;
  email: string;
  purpose: 'email_verify' | 'password_reset';
  onDone: (resetToken?: string) => void;
}) {
  const t = translator(locale);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get('code')).trim();
    setBusy(true);
    setError(null);
    try {
      const r = await unwrap(
        browserApi().POST('/v1/auth/otp/verify', { body: { email, code, purpose } }),
      );
      onDone(r.resetToken);
    } catch (err) {
      setError(codeMessage(t, errorOf(err).reason));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="hl-stack">
      <ErrorLine msg={error} />
      <Field label={t('auth.enterCode')} htmlFor="code">
        <Input
          id="code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          required
          dir="ltr"
          style={{
            letterSpacing: '0.4em',
            fontSize: 22,
            textAlign: 'center',
            fontVariantNumeric: 'tabular-nums',
          }}
        />
      </Field>
      <Button type="submit" variant="primary" block loading={busy}>
        {t('auth.verify')}
      </Button>
    </form>
  );
}

export function RegisterForm({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const router = useRouter();
  const params = useSearchParams();
  const { refresh } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const next = nextPath(locale, params.get('next'));

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get('email'));
    setBusy(true);
    setError(null);
    try {
      await unwrap(
        browserApi().POST('/v1/auth/register', {
          body: {
            email,
            password: String(f.get('password')),
            name: String(f.get('name') || '') || undefined,
            locale,
            client: 'web',
          },
        }),
      );
      await refresh();
      setSentTo(email);
    } catch (err) {
      const { status, message } = errorOf(err);
      setError(status === 409 ? t('auth.exists') : status === 400 ? message : t('error.generic'));
    } finally {
      setBusy(false);
    }
  }

  if (sentTo)
    return (
      <Shell title={t('auth.checkEmail')}>
        <p>{t('auth.sentTo', { email: sentTo })}</p>
        <CodeForm
          locale={locale}
          email={sentTo}
          purpose="email_verify"
          onDone={async () => {
            await refresh();
            router.push(next);
          }}
        />
        <p style={{ marginTop: 16 }}>
          <Link href={next}>{t('common.continue')}</Link>
        </p>
      </Shell>
    );

  return (
    <Shell
      title={t('auth.register')}
      foot={
        <>
          {t('auth.haveAccount')}{' '}
          <Link href={`/${locale}/signin?next=${encodeURIComponent(next)}`}>
            {t('auth.signIn')}
          </Link>
        </>
      }
    >
      <ErrorLine msg={error} />
      <form onSubmit={submit} className="hl-stack">
        <Field label={t('auth.name')} htmlFor="name">
          <Input id="name" name="name" autoComplete="name" maxLength={100} />
        </Field>
        <Field label={t('auth.email')} htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" required dir="ltr" />
        </Field>
        <Field label={`${t('auth.password')} · ${t('auth.passwordHint')}`} htmlFor="password">
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
            dir="ltr"
          />
        </Field>
        <Button type="submit" variant="primary" block loading={busy}>
          {t('auth.register')}
        </Button>
      </form>
      <Divider />
      <GoogleButton locale={locale} next={next} />
    </Shell>
  );
}

function NewPasswordForm({ locale, token }: { locale: Locale; token: string }) {
  const t = translator(locale);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await unwrap(
        browserApi().POST('/v1/auth/reset-password', {
          body: { token, password: String(new FormData(e.currentTarget).get('password')) },
        }),
      );
      setDone(true);
    } catch (err) {
      setError(errorOf(err).status === 400 ? t('auth.linkInvalid') : t('error.generic'));
    } finally {
      setBusy(false);
    }
  }
  if (done)
    return (
      <>
        <p role="status">{t('auth.resetDone')}</p>
        <ButtonLink variant="primary" block href={`/${locale}/signin`}>
          {t('auth.signIn')}
        </ButtonLink>
      </>
    );
  return (
    <form onSubmit={submit} className="hl-stack">
      <ErrorLine msg={error} />
      <Field label={`${t('auth.newPassword')} · ${t('auth.passwordHint')}`} htmlFor="password">
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          dir="ltr"
        />
      </Field>
      <Button type="submit" variant="primary" block loading={busy}>
        {t('common.save')}
      </Button>
    </form>
  );
}

export function ForgotForm({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [resetToken, setResetToken] = useState<string | null>(null);

  async function send(address: string) {
    setBusy(true);
    try {
      await browserApi().POST('/v1/auth/forgot-password', { body: { email: address, locale } });
      setEmail(address);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell
      title={t('auth.reset')}
      foot={<Link href={`/${locale}/signin`}>{t('auth.signIn')}</Link>}
    >
      {resetToken ? (
        <NewPasswordForm locale={locale} token={resetToken} />
      ) : email ? (
        <>
          <p>{t('auth.sentTo', { email })}</p>
          <CodeForm
            locale={locale}
            email={email}
            purpose="password_reset"
            onDone={(tok) => setResetToken(tok ?? null)}
          />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => send(email)}
            loading={busy}
            style={{ marginTop: 12 }}
          >
            {t('auth.resend')}
          </Button>
        </>
      ) : (
        <form
          className="hl-stack"
          onSubmit={(e) => {
            e.preventDefault();
            void send(String(new FormData(e.currentTarget).get('email')));
          }}
        >
          <p className="hl-muted" style={{ margin: 0 }}>
            {t('auth.forgotIntro')}
          </p>
          <Field label={t('auth.email')} htmlFor="email">
            <Input id="email" name="email" type="email" autoComplete="email" required dir="ltr" />
          </Field>
          <Button type="submit" variant="primary" block loading={busy}>
            {t('auth.sendLink')}
          </Button>
        </form>
      )}
    </Shell>
  );
}

/** Landing page of the emailed reset link. */
export function ResetForm({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const token = useSearchParams().get('token');
  return (
    <Shell title={t('auth.reset')}>
      {token ? <NewPasswordForm locale={locale} token={token} /> : <p>{t('auth.linkInvalid')}</p>}
    </Shell>
  );
}

/** Landing page of the emailed verification link; also accepts the code. */
export function VerifyForm({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const params = useSearchParams();
  const { user, refresh } = useSession();
  const [state, setState] = useState<'idle' | 'busy' | 'ok' | 'bad'>('idle');
  const token = params.get('token');
  const email = params.get('email') ?? user?.email ?? null;

  async function confirm() {
    setState('busy');
    const res = await browserApi().POST('/v1/auth/verify-email', { body: { token: token! } });
    setState(res.response.ok ? 'ok' : 'bad');
    if (res.response.ok) await refresh();
  }

  return (
    <Shell title={t('auth.verify')}>
      {state === 'ok' ? (
        <>
          <p role="status">{t('auth.verified')}</p>
          <ButtonLink variant="primary" block href={`/${locale}/me`}>
            {t('common.continue')}
          </ButtonLink>
        </>
      ) : token ? (
        <>
          {state === 'bad' ? <ErrorLine msg={t('auth.linkInvalid')} /> : null}
          {/* A button, not an automatic request, so mail scanners that open links do not use the token up. */}
          <Button variant="primary" block loading={state === 'busy'} onClick={confirm}>
            {t('auth.verify')} {email ? <bdi>{email}</bdi> : null}
          </Button>
        </>
      ) : email ? (
        <CodeForm
          locale={locale}
          email={email}
          purpose="email_verify"
          onDone={async () => {
            await refresh();
            setState('ok');
          }}
        />
      ) : (
        <p>{t('auth.linkInvalid')}</p>
      )}
    </Shell>
  );
}
