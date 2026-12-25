'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { StreakCard } from '../worship/StreakCard';
import { useRouter } from 'next/navigation';
import {
  Bell,
  BookPlus,
  Bookmark,
  Download,
  History,
  LogOut,
  MonitorSmartphone,
  NotebookPen,
  PencilLine,
  Settings,
  ShieldCheck,
  LayoutGrid,
} from 'lucide-react';
import { unwrap } from '@hl/api-client';
import { Button, ButtonLink, Card, EmptyState, Field, Input, ListRow, Skeleton } from '@hl/ui';
import { useToast } from '@hl/ui/client';
import { translator, type Locale } from '@hl/shared';
import { browserApi, errorOf } from '@/lib/browser-api';
import { listBookmarks } from '@/lib/personal';
import { useSession } from '../Session';
import { LanguageSwitcher } from '../nav/LanguageSwitcher';
import { ThemeSwitch } from '../ThemeSwitch';
import { InstallApp } from '@/components/pwa/InstallApp';

const icon = { size: 20, strokeWidth: 1.5, 'aria-hidden': true } as const;

function Sections({ locale, counts }: { locale: Locale; counts?: { bookmarks: number } }) {
  const t = translator(locale);
  const role = useSession().user?.role;
  const b = `/${locale}/me`;
  return (
    <Card>
      <ul className="hl-list">
        <ListRow
          href={`${b}/bookmarks`}
          leading={<Bookmark {...icon} />}
          title={t('me.bookmarks')}
          meta={counts?.bookmarks}
        />
        <ListRow href={`${b}/notes`} leading={<NotebookPen {...icon} />} title={t('me.notes')} />
        <ListRow href={`${b}/history`} leading={<History {...icon} />} title={t('me.history')} />
        <ListRow
          href={`${b}/notifications`}
          leading={<Bell {...icon} />}
          title={t('notif.title')}
        />
        <ListRow
          href={`/${locale}/settings`}
          leading={<Settings {...icon} />}
          title={t('settings.title')}
        />
        <ListRow
          href={`/${locale}/me/downloads`}
          leading={<Download {...icon} />}
          title={t('me.downloads')}
        />
        <ListRow
          href={`${b}/contributions`}
          leading={<PencilLine {...icon} />}
          title={t('contrib.mine')}
        />
        <ListRow
          href={`/${locale}/requests`}
          leading={<BookPlus {...icon} />}
          title={t('req.title')}
        />
        <ListRow
          href={`/${locale}/explore`}
          leading={<LayoutGrid {...icon} />}
          title={t('me.allSections')}
        />
        {role === 'reviewer' || role === 'admin' ? (
          <ListRow
            href={`/${locale}/admin`}
            leading={<ShieldCheck {...icon} />}
            title={t('admin.title')}
          />
        ) : null}
      </ul>
    </Card>
  );
}

export function Profile({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const { user, loading, sync } = useSession();
  const [count, setCount] = useState<number | undefined>();
  useEffect(() => {
    const load = () => void listBookmarks().then((b) => setCount(b.length));
    load();
    window.addEventListener('hl:synced', load);
    return () => window.removeEventListener('hl:synced', load);
  }, []);
  if (loading)
    return (
      <div className="hl-column" style={{ paddingTop: 32 }}>
        <Skeleton lines={4} />
      </div>
    );
  return (
    <div className="hl-column">
      <header className="page-head">
        <h1>{t('me.title')}</h1>
        {user ? (
          <p className="hl-muted" style={{ margin: 0 }}>
            {t('me.signedInAs', { email: user.email })}
            {sync?.ok ? ` · ${t('me.synced')}` : ''}
          </p>
        ) : null}
      </header>
      <InstallApp locale={locale} />
      {!user ? (
        <Card>
          <h2 style={{ marginTop: 0 }}>{t('me.guest')}</h2>
          <p className="hl-muted">{t('auth.guestNote')}</p>
          <div className="hl-cluster">
            <ButtonLink variant="primary" href={`/${locale}/signin?next=/${locale}/me`}>
              {t('auth.signIn')}
            </ButtonLink>
            <ButtonLink href={`/${locale}/register?next=/${locale}/me`}>
              {t('auth.register')}
            </ButtonLink>
          </div>
        </Card>
      ) : !user.emailVerified ? (
        <VerifyBanner locale={locale} email={user.email} />
      ) : null}
      <section className="section">
        <Card>
          <StreakCard locale={locale} editable />
        </Card>
      </section>
      <section className="section">
        <Card>
          <h2 style={{ marginTop: 0, fontSize: 16 }}>{t('me.quick')}</h2>
          <div className="hl-stack">
            <LanguageSwitcher locale={locale} label={t('nav.language')} />
            <ThemeSwitch locale={locale} />
          </div>
        </Card>
      </section>
      <section className="section">
        <Sections locale={locale} counts={count === undefined ? undefined : { bookmarks: count }} />
      </section>
      {user ? <Account locale={locale} /> : null}
    </div>
  );
}

function VerifyBanner({ locale, email }: { locale: Locale; email: string }) {
  const t = translator(locale);
  const toast = useToast();
  return (
    <Card>
      <p style={{ marginTop: 0 }}>{t('auth.notVerified')}</p>
      <div className="hl-cluster">
        <ButtonLink
          size="sm"
          variant="primary"
          href={`/${locale}/verify?email=${encodeURIComponent(email)}`}
        >
          {t('auth.enterCode')}
        </ButtonLink>
        <Button
          size="sm"
          variant="ghost"
          onClick={async () => {
            await browserApi().POST('/v1/auth/verify-email', { body: { resend: true, locale } });
            toast(t('auth.checkEmail'));
          }}
        >
          {t('auth.resend')}
        </Button>
      </div>
    </Card>
  );
}

function Account({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const router = useRouter();
  const toast = useToast();
  const { user, signOut } = useSession();
  const [sessions, setSessions] = useState<
    {
      id: string;
      client: string;
      current: boolean;
      lastUsedAt: string | null;
      userAgent: string | null;
    }[]
  >([]);
  useEffect(() => {
    void browserApi()
      .GET('/v1/me/sessions')
      .then((r) => setSessions(r.data?.items ?? []));
  }, []);

  async function changePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    try {
      await unwrap(
        browserApi().POST('/v1/me/password', {
          body: {
            current: String(f.get('current') || '') || undefined,
            password: String(f.get('password')),
          },
        }),
      );
      toast(t('common.saved'));
      (e.target as HTMLFormElement).reset();
    } catch (err) {
      toast(errorOf(err).status === 403 ? t('auth.invalid') : errorOf(err).message);
    }
  }

  async function deleteAccount(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    try {
      await unwrap(
        browserApi().DELETE('/v1/me', {
          body: { password: String(f.get('password') || '') || undefined, confirm: 'DELETE' },
        }),
      );
      await signOut().catch(() => {});
      router.push(`/${locale}`);
    } catch (err) {
      toast(errorOf(err).status === 403 ? t('auth.invalid') : errorOf(err).message);
    }
  }

  return (
    <>
      <section className="section">
        <h2>{t('me.devices')}</h2>
        <Card>
          <ul className="hl-list">
            {sessions.map((s) => (
              <li key={s.id} className="hl-row">
                <MonitorSmartphone {...icon} />
                <span className="hl-row__main">
                  <span className="hl-row__title">
                    {s.current
                      ? t('me.thisDevice')
                      : (s.userAgent?.replace(/\(.*?\)/g, '').slice(0, 60) ?? s.client)}
                  </span>
                  <span className="hl-row__sub">
                    {s.lastUsedAt ? new Date(s.lastUsedAt).toLocaleString(locale) : ''}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </Card>
        <div className="hl-cluster" style={{ marginTop: 12 }}>
          <Button
            onClick={async () => {
              await signOut();
              router.push(`/${locale}`);
            }}
          >
            <LogOut {...icon} /> {t('auth.signOut')}
          </Button>
          <Button
            variant="ghost"
            onClick={async () => {
              await signOut(true);
              router.push(`/${locale}`);
            }}
          >
            {t('me.signOutAll')}
          </Button>
        </div>
      </section>
      <section className="section">
        <h2>{t('me.changePassword')}</h2>
        <form onSubmit={changePassword} className="hl-stack">
          {user?.hasPassword ? (
            <Field label={t('me.currentPassword')} htmlFor="current">
              <Input
                id="current"
                name="current"
                type="password"
                autoComplete="current-password"
                required
                dir="ltr"
              />
            </Field>
          ) : null}
          <Field
            label={`${t('auth.newPassword')} · ${t('auth.passwordHint')}`}
            htmlFor="new-password"
          >
            <Input
              id="new-password"
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              dir="ltr"
            />
          </Field>
          <div>
            <Button type="submit">{t('common.save')}</Button>
          </div>
        </form>
      </section>
      <section className="section">
        <details>
          <summary style={{ cursor: 'pointer' }}>{t('me.deleteAccount')}</summary>
          <form onSubmit={deleteAccount} className="hl-stack" style={{ marginTop: 12 }}>
            <p className="hl-muted" style={{ margin: 0 }}>
              {t('me.deleteConfirm')}
            </p>
            {user?.hasPassword ? (
              <Field label={t('auth.password')} htmlFor="del-password">
                <Input
                  id="del-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  dir="ltr"
                />
              </Field>
            ) : null}
            <Field label="DELETE" htmlFor="del-confirm">
              <Input id="del-confirm" name="confirm" required pattern="DELETE" dir="ltr" />
            </Field>
            <div>
              <Button type="submit" variant="danger">
                {t('me.deleteAccount')}
              </Button>
            </div>
          </form>
        </details>
      </section>
    </>
  );
}

export { EmptyState };
