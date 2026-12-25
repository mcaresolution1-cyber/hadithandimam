import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createApiClient, unwrap } from '@hl/api-client';
import { seedBase, sql, type Db } from '@hl/db';
import { freshDatabase } from '@hl/db/testing';
import { importThaqalayn, importTanzil } from '@hl/data';
import { buildApp } from './app.js';
import { devGoogleProvider } from './auth/google.js';
import { devMailer } from './auth/mail.js';
import { signAccess } from './auth/tokens.js';
import { loadEnv } from './env.js';

/*
 * Accounts are created through the API itself. Content comes from the real importers on their
 * offline fixtures; email goes to the dev mailer's in-memory outbox.
 */
let db: Db;
let close: () => Promise<void>;
let app: FastifyInstance;
const mail = devMailer();
const env = loadEnv({
  NODE_ENV: 'test',
  RATE_LIMIT_MAX: '10000',
  AUTH_RATE_LIMIT_MAX: '10000',
  WEB_URL: 'http://web.test',
  API_URL: 'http://api.test',
});
const ids: Record<string, number> = {};

type Res = Awaited<ReturnType<FastifyInstance['inject']>>;
const cookieOf = (res: Res) => {
  const c = res.cookies.find((x) => x.name === 'hl_session');
  return c ? `hl_session=${c.value}` : '';
};
const lastMail = () => mail.outbox.at(-1)!;
const codeIn = (text: string) => /:\s*(\d{6})\b/.exec(text)![1]!;
const linkToken = (text: string) => /token=([\w-]+)/.exec(text)![1]!;

async function call(
  method: string,
  url: string,
  opts: { cookie?: string; bearer?: string; body?: unknown; origin?: string; csrf?: boolean } = {},
) {
  const headers: Record<string, string> = {};
  if (opts.cookie) headers.cookie = opts.cookie;
  if (opts.bearer) headers.authorization = `Bearer ${opts.bearer}`;
  if (opts.origin) headers.origin = opts.origin;
  if (opts.csrf) headers['x-hl-csrf'] = '1';
  return app.inject({
    method: method as 'GET',
    url: `/v1${url}`,
    headers,
    ...(opts.body !== undefined ? { payload: opts.body as object } : {}),
  });
}

async function register(email: string, password = 'correct horse battery') {
  const res = await call('POST', '/auth/register', {
    body: { email, password, name: 'Test Reader' },
  });
  expect(res.statusCode).toBe(201);
  return { cookie: cookieOf(res), user: res.json().user };
}

beforeAll(async () => {
  const conn = await freshDatabase({ suffix: 'auth' });
  db = conn.db;
  close = () => conn.client.end();
  await seedBase(db);
  await importThaqalayn(db, { quiet: true });
  await importTanzil(db, { quiet: true });
  const n = async (q: ReturnType<typeof sql>) =>
    Number(Object.values(((await db.execute(q)) as unknown as Record<string, unknown>[])[0]!)[0]);
  ids.hadith = await n(sql`select min(id) from hadith`);
  ids.hadith2 = await n(sql`select max(id) from hadith`);
  ids.chapter = await n(sql`select chapter_id from hadith where id = ${ids.hadith}`);
  ids.ayah = await n(sql`select min(id) from ayahs`);
  app = await buildApp({
    env,
    db,
    logger: !!process.env.DEBUG_API,
    mailer: mail,
    google: devGoogleProvider(env),
  });
});

afterAll(async () => {
  await app?.close();
  await close?.();
});

describe('register, verify, sign in', () => {
  it('registers, sets an httpOnly cookie and emails a link and a code', async () => {
    const res = await call('POST', '/auth/register', {
      body: { email: 'Amina@Example.org', password: 'correct horse battery', locale: 'ur' },
    });
    expect(res.statusCode).toBe(201);
    const c = res.cookies.find((x) => x.name === 'hl_session')!;
    expect(c.httpOnly).toBe(true);
    expect(c.sameSite).toBe('Lax');
    expect(res.json().user).toMatchObject({
      email: 'amina@example.org',
      emailVerified: false,
      role: 'reader',
      locale: 'ur',
      hasPassword: true,
    });
    expect(res.json().tokens).toBeUndefined();
    const m = lastMail();
    expect(m.to).toBe('amina@example.org');
    expect(m.text).toContain('http://web.test/ur/verify?token=');
    expect(codeIn(m.text)).toMatch(/^\d{6}$/);
    // The password is stored as an argon2id hash.
    const [row] = (await db.execute(
      sql`select password_hash from users where email = 'amina@example.org'`,
    )) as unknown as { password_hash: string }[];
    expect(row!.password_hash).toMatch(/^\$argon2id\$/);
  });

  it('refuses duplicate emails case-insensitively, weak passwords and bad emails', async () => {
    expect(
      (
        await call('POST', '/auth/register', {
          body: { email: 'amina@example.org', password: 'another long one' },
        })
      ).statusCode,
    ).toBe(409);
    expect(
      (
        await call('POST', '/auth/register', {
          body: { email: 'x@example.org', password: 'short' },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await call('POST', '/auth/register', {
          body: { email: 'not-an-email', password: 'long enough pw' },
        })
      ).statusCode,
    ).toBe(400);
  });

  it('verifies the email with the link token, once', async () => {
    const { cookie } = await register('link@example.org');
    const token = linkToken(lastMail().text);
    expect((await call('POST', '/auth/verify-email', { body: { token } })).statusCode).toBe(200);
    expect((await call('GET', '/me', { cookie })).json().emailVerified).toBe(true);
    expect((await call('POST', '/auth/verify-email', { body: { token } })).statusCode).toBe(400);
  });

  it('verifies the email with the 6-digit code', async () => {
    const { cookie } = await register('code@example.org');
    const code = codeIn(lastMail().text);
    const res = await call('POST', '/auth/otp/verify', {
      body: { email: 'code@example.org', code, purpose: 'email_verify' },
    });
    expect(res.statusCode).toBe(200);
    expect((await call('GET', '/me', { cookie })).json().emailVerified).toBe(true);
  });

  it('resends verification only for the signed-in user, and the old code stops working', async () => {
    const { cookie } = await register('resend@example.org');
    const old = codeIn(lastMail().text);
    expect((await call('POST', '/auth/verify-email', { body: { resend: true } })).statusCode).toBe(
      401,
    );
    expect(
      (await call('POST', '/auth/verify-email', { cookie, csrf: true, body: { resend: true } }))
        .statusCode,
    ).toBe(200);
    const fresh = codeIn(lastMail().text);
    if (old !== fresh)
      expect(
        (
          await call('POST', '/auth/otp/verify', {
            body: { email: 'resend@example.org', code: old, purpose: 'email_verify' },
          })
        ).statusCode,
      ).toBe(400);
    expect(
      (
        await call('POST', '/auth/otp/verify', {
          body: { email: 'resend@example.org', code: fresh, purpose: 'email_verify' },
        })
      ).statusCode,
    ).toBe(200);
  });

  it('signs in with the right password only, with one error for unknown email and wrong password', async () => {
    const ok = await call('POST', '/auth/login', {
      body: { email: 'AMINA@example.org', password: 'correct horse battery' },
    });
    expect(ok.statusCode).toBe(200);
    expect(cookieOf(ok)).not.toBe('');
    const wrong = await call('POST', '/auth/login', {
      body: { email: 'amina@example.org', password: 'wrong password!' },
    });
    const unknown = await call('POST', '/auth/login', {
      body: { email: 'nobody@example.org', password: 'wrong password!' },
    });
    expect(wrong.statusCode).toBe(401);
    expect(unknown.statusCode).toBe(401);
    expect(wrong.json().error.message).toBe(unknown.json().error.message);
  });

  it('logs out: the cookie stops working', async () => {
    const { cookie } = await register('logout@example.org');
    expect((await call('GET', '/me', { cookie })).statusCode).toBe(200);
    expect((await call('POST', '/auth/logout', { cookie, csrf: true, body: {} })).statusCode).toBe(
      200,
    );
    expect((await call('GET', '/me', { cookie })).statusCode).toBe(401);
  });

  it('reports the session with 200 for guests and signed-in readers alike', async () => {
    const guest = await call('GET', '/session', {});
    expect(guest.statusCode).toBe(200);
    expect(guest.json()).toEqual({ user: null });
    // Outside production without keys, Google is the labelled local stand-in.
    expect((await call('GET', '/auth/providers', {})).json()).toEqual({
      password: true,
      google: 'dev',
    });
    const { cookie } = await register('session@example.org');
    const me = await call('GET', '/session', { cookie });
    expect(me.json().user.email).toBe('session@example.org');
    expect(me.headers['cache-control']).toContain('no-store');
  });
});

describe('native tokens', () => {
  it('issues Bearer + refresh tokens, rotates the refresh token, and logout ends both', async () => {
    await register('native@example.org');
    const res = await call('POST', '/auth/login', {
      body: { email: 'native@example.org', password: 'correct horse battery', client: 'native' },
    });
    expect(res.cookies).toHaveLength(0);
    const t = res.json().tokens;
    expect(t).toMatchObject({ tokenType: 'Bearer', expiresIn: 900 });
    expect((await call('GET', '/me', { bearer: t.accessToken })).json().email).toBe(
      'native@example.org',
    );

    const r1 = await call('POST', '/auth/refresh', { body: { refreshToken: t.refreshToken } });
    expect(r1.statusCode).toBe(200);
    // The old refresh token and its access token are both finished after rotation.
    expect(
      (await call('POST', '/auth/refresh', { body: { refreshToken: t.refreshToken } })).statusCode,
    ).toBe(401);
    expect((await call('GET', '/me', { bearer: t.accessToken })).statusCode).toBe(401);
    const t2 = r1.json();
    // Bearer requests need no CSRF header: they cannot be forged by a browser.
    expect(
      (await call('POST', '/auth/logout', { bearer: t2.accessToken, body: {} })).statusCode,
    ).toBe(200);
    expect((await call('GET', '/me', { bearer: t2.accessToken })).statusCode).toBe(401);
    expect(
      (await call('POST', '/auth/refresh', { body: { refreshToken: t2.refreshToken } })).statusCode,
    ).toBe(401);
  });

  it('rejects forged, expired and web-session tokens', async () => {
    const { cookie, user } = await register('forge@example.org');
    expect((await call('GET', '/me', { bearer: 'abc.def' })).statusCode).toBe(401);
    const forged = signAccess('another-secret-that-is-long-enough-000', {
      sid: crypto.randomUUID(),
      uid: user.id,
    });
    expect((await call('GET', '/me', { bearer: forged })).statusCode).toBe(401);
    const [s] = (await db.execute(
      sql`select id from sessions where user_id = ${user.id}`,
    )) as unknown as { id: string }[];
    const expired = signAccess(env.AUTH_SECRET, { sid: s!.id, uid: user.id }, -10);
    expect((await call('GET', '/me', { bearer: expired })).statusCode).toBe(401);
    // A web cookie value is not a refresh token.
    expect(
      (await call('POST', '/auth/refresh', { body: { refreshToken: cookie.split('=')[1] } }))
        .statusCode,
    ).toBe(401);
  });
});

describe('password reset', () => {
  it('always answers 202, and only emails real accounts', async () => {
    const before = mail.outbox.length;
    expect(
      (await call('POST', '/auth/forgot-password', { body: { email: 'ghost@example.org' } }))
        .statusCode,
    ).toBe(202);
    expect(mail.outbox.length).toBe(before);
  });

  it('resets with the emailed link and signs out every device', async () => {
    const { cookie } = await register('reset@example.org');
    await call('POST', '/auth/forgot-password', { body: { email: 'reset@example.org' } });
    const token = linkToken(lastMail().text);
    expect(lastMail().text).toContain('/en/reset?token=');
    expect(
      (
        await call('POST', '/auth/reset-password', {
          body: { token, password: 'a brand new password' },
        })
      ).statusCode,
    ).toBe(200);
    expect((await call('GET', '/me', { cookie })).statusCode).toBe(401);
    expect(
      (
        await call('POST', '/auth/login', {
          body: { email: 'reset@example.org', password: 'a brand new password' },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await call('POST', '/auth/reset-password', {
          body: { token, password: 'yet another password' },
        })
      ).statusCode,
    ).toBe(400);
  });

  it('resets with the OTP, which locks after 5 wrong tries', async () => {
    await register('otp@example.org');
    await call('POST', '/auth/forgot-password', { body: { email: 'otp@example.org' } });
    const code = codeIn(lastMail().text);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i++) {
      const r = await call('POST', '/auth/otp/verify', {
        body: { email: 'otp@example.org', code: wrong, purpose: 'password_reset' },
      });
      expect(r.json().error.details.reason).toBe('invalid');
    }
    const fifth = await call('POST', '/auth/otp/verify', {
      body: { email: 'otp@example.org', code: wrong, purpose: 'password_reset' },
    });
    expect(fifth.json().error.details.reason).toBe('locked');
    // Even the right code is refused once locked.
    const locked = await call('POST', '/auth/otp/verify', {
      body: { email: 'otp@example.org', code, purpose: 'password_reset' },
    });
    expect(locked.json().error.details.reason).toBe('locked');

    await call('POST', '/auth/forgot-password', { body: { email: 'otp@example.org' } });
    const ok = await call('POST', '/auth/otp/verify', {
      body: { email: 'otp@example.org', code: codeIn(lastMail().text), purpose: 'password_reset' },
    });
    expect(ok.statusCode).toBe(200);
    const { resetToken } = ok.json();
    expect(
      (
        await call('POST', '/auth/reset-password', {
          body: { token: resetToken, password: 'otp reset password' },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await call('POST', '/auth/login', {
          body: { email: 'otp@example.org', password: 'otp reset password' },
        })
      ).statusCode,
    ).toBe(200);
  });

  it('expired codes are refused', async () => {
    await register('expired@example.org');
    await call('POST', '/auth/forgot-password', { body: { email: 'expired@example.org' } });
    const code = codeIn(lastMail().text);
    await db.execute(
      sql`update verification_tokens set expires_at = now() - interval '1 minute' where identifier = 'password_reset:expired@example.org'`,
    );
    const r = await call('POST', '/auth/otp/verify', {
      body: { email: 'expired@example.org', code, purpose: 'password_reset' },
    });
    expect(r.json().error.details.reason).toBe('expired');
  });
});

describe('Google sign-in (dev stand-in)', () => {
  it('redirects with signed state, then signs in and returns to the web path', async () => {
    const start = await call('GET', '/auth/google?redirect=/ur/me');
    expect(start.statusCode).toBe(302);
    const loc = new URL(start.headers.location as string);
    expect(loc.pathname).toBe('/v1/auth/google/dev');
    const state = loc.searchParams.get('state')!;
    const nonce = start.cookies.find((c) => c.name === 'hl_oauth')!.value;
    const page = await call('GET', `/auth/google/dev?state=${encodeURIComponent(state)}`);
    expect(page.body).toContain('DEV FALLBACK');

    const code = `dev:${Buffer.from(JSON.stringify({ email: 'Google.User@example.org', name: 'G User' })).toString('base64url')}`;
    const cb = await call(
      'GET',
      `/auth/google/callback?state=${encodeURIComponent(state)}&code=${code}`,
      { cookie: `hl_oauth=${nonce}` },
    );
    expect(cb.statusCode).toBe(302);
    expect(cb.headers.location).toBe('http://web.test/ur/me');
    const me = await call('GET', '/me', { cookie: cookieOf(cb) });
    expect(me.json()).toMatchObject({
      email: 'Google.User@example.org',
      emailVerified: true,
      hasPassword: false,
      name: 'G User',
    });
  });

  it('refuses a callback without the matching state cookie, and open redirects', async () => {
    const start = await call('GET', '/auth/google?redirect=//evil.example');
    const state = new URL(start.headers.location as string).searchParams.get('state')!;
    const code = `dev:${Buffer.from(JSON.stringify({ email: 'x@example.org' })).toString('base64url')}`;
    expect(
      (await call('GET', `/auth/google/callback?state=${encodeURIComponent(state)}&code=${code}`))
        .statusCode,
    ).toBe(400);
    const nonce = start.cookies.find((c) => c.name === 'hl_oauth')!.value;
    const cb = await call(
      'GET',
      `/auth/google/callback?state=${encodeURIComponent(state)}&code=${code}`,
      { cookie: `hl_oauth=${nonce}` },
    );
    expect(cb.headers.location).toBe('http://web.test/');
  });

  it('links Google to an existing account with the same email', async () => {
    await register('both@example.org');
    const start = await call('GET', '/auth/google');
    const state = new URL(start.headers.location as string).searchParams.get('state')!;
    const nonce = start.cookies.find((c) => c.name === 'hl_oauth')!.value;
    const code = `dev:${Buffer.from(JSON.stringify({ email: 'both@example.org' })).toString('base64url')}`;
    const cb = await call(
      'GET',
      `/auth/google/callback?state=${encodeURIComponent(state)}&code=${code}`,
      { cookie: `hl_oauth=${nonce}` },
    );
    expect((await call('GET', '/me', { cookie: cookieOf(cb) })).json()).toMatchObject({
      email: 'both@example.org',
      hasPassword: true,
      emailVerified: true,
    });
  });

  it('is not offered in production without Google keys', async () => {
    const prod = await buildApp({
      env: { ...env, NODE_ENV: 'production', AUTH_SECRET: 'x'.repeat(40) },
      db,
      logger: false,
      mailer: mail,
    });
    expect((await prod.inject({ url: '/v1/auth/google' })).statusCode).toBe(404);
    expect((await prod.inject({ url: '/v1/auth/google/dev?state=x' })).statusCode).toBe(404);
    expect((await prod.inject({ url: '/v1/auth/providers' })).json()).toEqual({
      password: true,
      google: 'off',
    });
    // Over HTTPS (via the proxy) the API adds HSTS and COOP; over plain HTTP it does not.
    const plain = await prod.inject({ url: '/v1/auth/providers' });
    expect(plain.headers['strict-transport-security']).toBeUndefined();
    expect(plain.headers['cross-origin-opener-policy']).toBeUndefined();
    const tls = await prod.inject({
      url: '/v1/auth/providers',
      headers: { 'x-forwarded-proto': 'https' },
    });
    expect(tls.headers['strict-transport-security']).toContain('max-age=');
    expect(tls.headers['cross-origin-opener-policy']).toBe('same-origin');
    await prod.close();
  });
});

describe('CSRF and roles', () => {
  it('limits credential endpoints per IP with the standard error body', async () => {
    const tight = await buildApp({
      env: { ...env, AUTH_RATE_LIMIT_MAX: 2 },
      db,
      logger: !!process.env.DEBUG_API,
      mailer: mail,
    });
    const login = () =>
      tight.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: { email: 'a@example.org', password: 'whatever!' },
      });
    await login();
    await login();
    const third = await login();
    expect(third.statusCode).toBe(429);
    expect(third.json().error).toMatchObject({ code: 'rate_limited' });
    await tight.close();
  });

  it('refuses cookie writes from other origins or without the header', async () => {
    const { cookie } = await register('csrf@example.org');
    const body = { entity: { type: 'hadith', id: ids.hadith } };
    expect((await call('POST', '/me/bookmarks', { cookie, body })).statusCode).toBe(403);
    expect(
      (await call('POST', '/me/bookmarks', { cookie, body, origin: 'https://evil.example' }))
        .statusCode,
    ).toBe(403);
    expect(
      (await call('POST', '/me/bookmarks', { cookie, body, origin: 'http://web.test' })).statusCode,
    ).toBe(201);
    expect((await call('POST', '/me/bookmarks', { cookie, body, csrf: true })).statusCode).toBe(
      201,
    );
    // Reads need neither.
    expect((await call('GET', '/me/bookmarks', { cookie })).statusCode).toBe(200);
  });

  it('personal routes need a user and are never cached', async () => {
    expect((await call('GET', '/me/bookmarks')).statusCode).toBe(401);
    const { cookie } = await register('cache@example.org');
    expect((await call('GET', '/me/settings', { cookie })).headers['cache-control']).toBe(
      'private, no-store',
    );
  });

  it('requireRole ranks roles', async () => {
    const { requireRole } = await import('./auth/plugin.js');
    const req = (role: string) =>
      ({ user: { id: 'u', email: 'e', role, emailVerified: true, sessionId: 's' } }) as never;
    expect(() => requireRole(req('reader'), 'reviewer')).toThrow(/reviewer/);
    expect(requireRole(req('admin'), 'reviewer').role).toBe('admin');
    expect(() => requireRole({ user: null } as never, 'reader')).toThrow(/Sign in/);
  });
});

describe('personal data', () => {
  let cookie: string;
  const w = (method: string, url: string, body?: unknown) =>
    call(method, url, { cookie, csrf: true, body });
  beforeAll(async () => {
    cookie = (await register('reader@example.org')).cookie;
  });

  it('bookmarks: add (idempotent), label and target, collections, delete', async () => {
    const a = await w('POST', '/me/bookmarks', { entity: { type: 'hadith', id: ids.hadith } });
    const b = await w('POST', '/me/bookmarks', { entity: { type: 'hadith', id: ids.hadith } });
    expect(a.json().id).toBe(b.json().id);
    await w('POST', '/me/bookmarks', { entity: { type: 'ayah', id: ids.ayah } });
    expect(
      (await w('POST', '/me/bookmarks', { entity: { type: 'hadith', id: 999999999 } })).statusCode,
    ).toBe(400);

    const list = (await call('GET', '/me/bookmarks', { cookie })).json().items;
    expect(list).toHaveLength(2);
    const h = list.find((x: { entity: { type: string } }) => x.entity.type === 'hadith');
    expect(h.label).toMatch(/Al-Kafi/);
    expect(h.target).toMatchObject({ book: 'al-kafi', hadith: ids.hadith });
    expect(list.find((x: { entity: { type: string } }) => x.entity.type === 'ayah').target).toEqual(
      { surah: 1, ayah: 1 },
    );

    const col = (await w('POST', '/me/collections', { name: 'Intellect' })).json().id;
    await w('POST', '/me/bookmarks', {
      entity: { type: 'hadith', id: ids.hadith },
      collectionId: col,
    });
    expect((await call('GET', '/me/collections', { cookie })).json().items[0]).toMatchObject({
      name: 'Intellect',
      count: 1,
    });
    expect(
      (await call('GET', `/me/bookmarks?collection=${col}`, { cookie })).json().items,
    ).toHaveLength(1);

    expect((await w('DELETE', `/me/bookmarks/${a.json().id}`)).statusCode).toBe(200);
    expect((await w('DELETE', `/me/bookmarks/${a.json().id}`)).statusCode).toBe(404);
    expect((await call('GET', '/me/bookmarks', { cookie })).json().items).toHaveLength(1);
  });

  it('one user cannot see or change another user’s data', async () => {
    const other = (await register('other@example.org')).cookie;
    const note = (
      await w('POST', '/me/notes', { entity: { type: 'hadith', id: ids.hadith }, bodyMd: 'Mine' })
    ).json().id;
    expect((await call('GET', '/me/notes', { cookie: other })).json().items).toHaveLength(0);
    expect(
      (await call('DELETE', `/me/notes/${note}`, { cookie: other, csrf: true })).statusCode,
    ).toBe(404);
    // Reusing someone else's id in an upsert must not overwrite their row.
    await call('POST', '/me/notes', {
      cookie: other,
      csrf: true,
      body: { id: note, entity: { type: 'hadith', id: ids.hadith }, bodyMd: 'Hijacked' },
    });
    expect((await call('GET', '/me/notes', { cookie })).json().items[0].bodyMd).toBe('Mine');
  });

  it('highlights and notes for one entity; progress; history; settings', async () => {
    const hl = await w('POST', '/me/highlights', {
      entity: { type: 'hadith', id: ids.hadith },
      lang: 'en',
      start: 0,
      end: 12,
      color: 'gold',
    });
    expect(hl.statusCode).toBe(201);
    expect(
      (
        await w('POST', '/me/highlights', {
          entity: { type: 'hadith', id: ids.hadith },
          lang: 'en',
          start: 5,
          end: 2,
          color: 'gold',
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (await call('GET', `/me/highlights?type=hadith&id=${ids.hadith}`, { cookie })).json().items,
    ).toHaveLength(1);

    expect(
      (
        await w('PUT', '/me/progress', {
          entity: { type: 'chapter', id: ids.chapter },
          percent: 12.5,
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (await w('PUT', '/me/progress', { entity: { type: 'ayah', id: ids.ayah }, percent: 1 }))
        .statusCode,
    ).toBe(400);
    const p = (await call('GET', '/me/progress', { cookie })).json().items[0];
    expect(p).toMatchObject({
      book: { slug: 'al-kafi' },
      percent: 12.5,
      entity: { type: 'chapter' },
    });
    expect(p.target).toMatchObject({ book: 'al-kafi', volume: 1 });

    await w('POST', '/me/history', { entity: { type: 'hadith', id: ids.hadith } });
    await w('POST', '/me/history', { entity: { type: 'hadith', id: ids.hadith } });
    expect((await call('GET', '/me/history', { cookie })).json().items).toHaveLength(1);
    expect((await w('DELETE', '/me/history')).statusCode).toBe(200);

    const s = await w('PUT', '/me/settings', {
      theme: 'sepia',
      translationsShown: ['ur', 'en'],
      sizeAr: 30,
    });
    expect(s.json()).toMatchObject({
      theme: 'sepia',
      translationsShown: ['ur', 'en'],
      sizeAr: 30,
      fontUr: 'nastaliq',
    });
    expect((await w('PUT', '/me/settings', { theme: 'neon' })).statusCode).toBe(400);
  });

  it('sync merges guest data, keeps the newer change and returns tombstones', async () => {
    const guest = (await register('guest@example.org')).cookie;
    const sync = (body: unknown) => call('POST', '/me/sync', { cookie: guest, csrf: true, body });
    const t0 = new Date(Date.now() - 60_000).toISOString();
    const hid = crypto.randomUUID();
    const first = await sync({
      bookmarks: [
        { entity: { type: 'hadith', id: ids.hadith }, updatedAt: t0 },
        { entity: { type: 'hadith', id: 999999999 }, updatedAt: t0 },
      ],
      highlights: [
        {
          id: hid,
          entity: { type: 'hadith', id: ids.hadith2 },
          lang: 'ar',
          start: 1,
          end: 4,
          color: 'green',
          updatedAt: t0,
        },
      ],
      progress: [{ entity: { type: 'hadith', id: ids.hadith }, percent: 3, updatedAt: t0 }],
      history: [{ entity: { type: 'hadith', id: ids.hadith }, visitedAt: t0 }],
    });
    expect(first.statusCode).toBe(200);
    const r = first.json();
    expect(r.bookmarks).toHaveLength(1);
    expect(r.highlights[0].id).toBe(hid);
    expect(r.progress).toHaveLength(1);
    expect(r.rejected).toEqual([expect.objectContaining({ kind: 'bookmarks', index: 1 })]);

    // An older change loses; a newer delete wins and comes back as a tombstone.
    const older = new Date(Date.now() - 120_000).toISOString();
    await sync({
      highlights: [
        {
          id: hid,
          entity: { type: 'hadith', id: ids.hadith2 },
          lang: 'ar',
          start: 1,
          end: 4,
          color: 'rose',
          updatedAt: older,
        },
      ],
    });
    expect((await call('GET', '/me/highlights', { cookie: guest })).json().items[0].color).toBe(
      'green',
    );
    const del = await sync({
      since: r.serverTime,
      bookmarks: [
        {
          entity: { type: 'hadith', id: ids.hadith },
          updatedAt: new Date().toISOString(),
          deleted: true,
        },
      ],
    });
    expect(del.json().bookmarks).toEqual([
      expect.objectContaining({ deleted: true, entity: { type: 'hadith', id: ids.hadith } }),
    ]);
    expect((await call('GET', '/me/bookmarks', { cookie: guest })).json().items).toHaveLength(0);
    // Future timestamps are clamped to the server clock.
    const future = new Date(Date.now() + 86_400_000).toISOString();
    await sync({
      notes: [
        {
          id: crypto.randomUUID(),
          entity: { type: 'hadith', id: ids.hadith },
          bodyMd: 'n',
          updatedAt: future,
        },
      ],
    });
    const [n] = (await call('GET', '/me/notes', { cookie: guest })).json().items;
    expect(new Date(n.updatedAt).getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('profile, password change and account deletion', async () => {
    const { cookie: c } = await register('profile@example.org');
    expect(
      (
        await call('PATCH', '/me', {
          cookie: c,
          csrf: true,
          body: { name: 'New Name', locale: 'ar' },
        })
      ).json(),
    ).toMatchObject({ name: 'New Name', locale: 'ar' });
    expect(
      (
        await call('POST', '/me/password', {
          cookie: c,
          csrf: true,
          body: { current: 'wrong one!', password: 'next password' },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await call('POST', '/me/password', {
          cookie: c,
          csrf: true,
          body: { current: 'correct horse battery', password: 'next password' },
        })
      ).statusCode,
    ).toBe(200);
    expect((await call('GET', '/me/sessions', { cookie: c })).json().items).toEqual([
      expect.objectContaining({ current: true }),
    ]);
    expect(
      (
        await call('DELETE', '/me', {
          cookie: c,
          csrf: true,
          body: { password: 'next password', confirm: 'DELETE' },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await call('POST', '/auth/login', {
          body: { email: 'profile@example.org', password: 'next password' },
        })
      ).statusCode,
    ).toBe(401);
  });

  it('works through the typed client with a Bearer token', async () => {
    const res = await call('POST', '/auth/login', {
      body: { email: 'reader@example.org', password: 'correct horse battery', client: 'native' },
    });
    const client = createApiClient({
      baseUrl: 'http://api.test',
      token: () => res.json().tokens.accessToken,
      fetch: async (input: string | URL | Request) => {
        if (!(input instanceof Request)) throw new Error('expected a Request');
        const r = await app.inject({
          method: input.method as 'GET',
          url: new URL(input.url).pathname + new URL(input.url).search,
          headers: Object.fromEntries(input.headers),
          payload: input.body ? await input.text() : undefined,
        });
        return new Response(r.body || null, {
          status: r.statusCode,
          headers: r.headers as Record<string, string>,
        });
      },
    });
    const me = await unwrap(client.GET('/v1/me'));
    expect(me.email).toBe('reader@example.org');
    const added = await unwrap(
      client.POST('/v1/me/bookmarks', { body: { entity: { type: 'ayah', id: ids.ayah! } } }),
    );
    expect(added.id).toBeTruthy();
  });
});
