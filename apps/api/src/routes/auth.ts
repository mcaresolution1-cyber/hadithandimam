import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '@hl/db';
import { isLocale, LOCALES, type Locale } from '@hl/shared';
import type { Env } from '../env.js';
import { authEmail } from '../auth/emails.js';
import type { GoogleProvider } from '../auth/google.js';
import type { Mailer } from '../auth/mail.js';
import {
  clearSessionCookie,
  requireUser,
  SESSION_COOKIE,
  setSessionCookie,
} from '../auth/plugin.js';
import * as auth from '../auth/service.js';
import { hmac, newToken, safeEqual } from '../auth/tokens.js';
import { ApiError } from '../lib/errors.js';
import { ErrorBody } from '../schemas/common.js';

export interface AuthDeps {
  db: Db;
  env: Env;
  mailer: Mailer;
  google: GoogleProvider | null;
}

const Email = z.string().trim().toLowerCase().email().max(254);
/** At least 8 characters; long passphrases welcome. */
const Password = z.string().min(8).max(200);
const Client = z
  .enum(['web', 'native'])
  .default('web')
  .describe('web sets the session cookie; native returns Bearer + refresh tokens');

export const PublicUser = z
  .object({
    id: z.string().uuid(),
    email: z.string(),
    emailVerified: z.boolean(),
    name: z.string().nullable(),
    image: z.string().nullable(),
    role: z.enum(['reader', 'contributor', 'reviewer', 'admin']),
    locale: z.string(),
    hasPassword: z.boolean(),
    createdAt: z.string(),
  })
  .meta({ id: 'User' });

const Tokens = z
  .object({
    accessToken: z.string(),
    refreshToken: z.string(),
    tokenType: z.literal('Bearer'),
    expiresIn: z.number().int(),
    refreshExpiresAt: z.string(),
  })
  .meta({ id: 'Tokens' });

const AuthResult = z
  .object({ user: PublicUser, tokens: Tokens.optional() })
  .meta({ id: 'AuthResult' });
const Ok = z.object({ ok: z.literal(true) }).meta({ id: 'Ok' });
const errors = { 400: ErrorBody, 401: ErrorBody, 403: ErrorBody, 409: ErrorBody, 429: ErrorBody };

const safeRedirect = (p: unknown) =>
  typeof p === 'string' && /^\/(?!\/)[\w\-/?=&%.]*$/.test(p) ? p : '/';

export const authRoutes: FastifyPluginAsync<AuthDeps> = async (
  app,
  { db, env, mailer, google },
) => {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const web = env.WEB_URL.replace(/\/$/, '');
  /** Tight per-IP limit on credential endpoints (on top of the global one). */
  const strict = {
    rateLimit: {
      max: env.AUTH_RATE_LIMIT_MAX,
      timeWindow: '1 minute',
      keyGenerator: (req: FastifyRequest) => `auth:${req.ip}`,
    },
  };
  const meta = (req: FastifyRequest) => ({ ip: req.ip, userAgent: req.headers['user-agent'] });

  async function startSession(
    req: FastifyRequest,
    reply: FastifyReply,
    user: auth.UserRow,
    client: 'web' | 'native',
  ) {
    const s = await auth.createSession(db, user.id, client, meta(req));
    if (client === 'web') {
      setSessionCookie(reply, env, s.token, s.expiresAt);
      return { user: auth.publicUser(user) };
    }
    return { user: auth.publicUser(user), tokens: auth.tokenPair(env.AUTH_SECRET, s, user.id) };
  }

  async function sendVerification(purpose: auth.Purpose, email: string, locale: Locale) {
    const v = await auth.issueVerification(db, env.AUTH_SECRET, purpose, email);
    const path = purpose === 'email_verify' ? 'verify' : 'reset';
    const link = `${web}/${locale}/${path}?token=${v.link}&email=${encodeURIComponent(email)}`;
    const m = authEmail(locale, purpose === 'email_verify' ? 'verify' : 'reset', {
      app: env.APP_NAME,
      link,
      code: v.code,
      mins: v.otpTtlMin,
    });
    await mailer.send({ to: email, ...m });
  }

  r.post(
    '/auth/register',
    {
      config: strict,
      schema: {
        tags: ['auth'],
        operationId: 'register',
        summary: 'Create an account with email and password; sends a verification link and code',
        body: z.object({
          email: Email,
          password: Password,
          name: z.string().trim().max(100).optional(),
          locale: z.enum(LOCALES).default('en'),
          client: Client,
        }),
        response: { 201: AuthResult, ...errors },
      },
    },
    async (req, reply) => {
      const b = req.body;
      const user = await auth.createUser(db, {
        email: b.email,
        password: b.password,
        name: b.name,
        locale: b.locale,
      });
      await sendVerification('email_verify', user.email, b.locale);
      reply.code(201);
      return startSession(req, reply, user, b.client);
    },
  );

  r.post(
    '/auth/login',
    {
      config: strict,
      schema: {
        tags: ['auth'],
        operationId: 'login',
        summary: 'Sign in with email and password',
        body: z.object({ email: Email, password: z.string().max(200), client: Client }),
        response: { 200: AuthResult, ...errors },
      },
    },
    async (req, reply) => {
      const user = await auth.checkLogin(db, req.body.email, req.body.password);
      if (!user) throw new ApiError(401, 'unauthorized', 'Email or password is incorrect');
      return startSession(req, reply, user, req.body.client);
    },
  );

  r.post(
    '/auth/logout',
    {
      schema: {
        tags: ['auth'],
        operationId: 'logout',
        summary: 'End this session (cookie, or the Bearer token and its refresh token)',
        body: z.object({ allDevices: z.boolean().default(false) }).optional(),
        response: { 200: Ok, ...errors },
      },
    },
    async (req, reply) => {
      if (req.user) {
        if (req.body?.allDevices) await auth.revokeAllSessions(db, req.user.id);
        else await auth.revokeSession(db, req.user.sessionId);
      }
      if (req.cookies[SESSION_COOKIE]) clearSessionCookie(reply, env);
      return { ok: true as const };
    },
  );

  r.post(
    '/auth/refresh',
    {
      config: strict,
      schema: {
        tags: ['auth'],
        operationId: 'refreshTokens',
        summary:
          'Native clients: exchange a refresh token for a new token pair (rotates the refresh token)',
        body: z.object({ refreshToken: z.string().min(20).max(200) }),
        response: { 200: Tokens, ...errors },
      },
    },
    async (req) => {
      const t = await auth.rotateRefresh(db, env.AUTH_SECRET, req.body.refreshToken, meta(req));
      if (!t) throw new ApiError(401, 'unauthorized', 'Refresh token is invalid or expired');
      return t;
    },
  );

  r.post(
    '/auth/verify-email',
    {
      config: strict,
      schema: {
        tags: ['auth'],
        operationId: 'verifyEmail',
        summary: 'Confirm an email with the link token, or ask for a new link and code (`resend`)',
        body: z.union([
          z.object({ token: z.string().min(20).max(200) }),
          z.object({ resend: z.literal(true), locale: z.enum(LOCALES).default('en') }),
        ]),
        response: { 200: Ok, ...errors },
      },
    },
    async (req) => {
      const b = req.body;
      if ('resend' in b) {
        const u = requireUser(req);
        if (!u.emailVerified) await sendVerification('email_verify', u.email, b.locale);
        return { ok: true as const };
      }
      const email = await auth.consumeLink(db, 'email_verify', b.token);
      if (!email) throw new ApiError(400, 'bad_request', 'This link is invalid or has expired');
      await auth.markVerified(db, email);
      return { ok: true as const };
    },
  );

  r.post(
    '/auth/forgot-password',
    {
      config: strict,
      schema: {
        tags: ['auth'],
        operationId: 'forgotPassword',
        summary:
          'Email a reset link and a 6-digit code. Always answers 202, so emails cannot be probed',
        body: z.object({ email: Email, locale: z.enum(LOCALES).default('en') }),
        response: { 202: Ok, ...errors },
      },
    },
    async (req, reply) => {
      const u = await auth.userByEmail(db, req.body.email);
      if (u && !u.disabled_at)
        await sendVerification(
          'password_reset',
          u.email,
          isLocale(u.locale) ? u.locale : req.body.locale,
        );
      reply.code(202);
      return { ok: true as const };
    },
  );

  r.post(
    '/auth/otp/verify',
    {
      config: strict,
      schema: {
        tags: ['auth'],
        operationId: 'verifyOtp',
        summary:
          'Check a 6-digit code. For password_reset it returns a reset token for /auth/reset-password',
        description: 'Codes last 10 minutes and lock after 5 wrong tries; ask for a new one then.',
        body: z.object({
          email: Email,
          code: z.string().trim().max(10),
          purpose: z.enum(['email_verify', 'password_reset']),
        }),
        response: {
          200: z
            .object({ ok: z.literal(true), resetToken: z.string().optional() })
            .meta({ id: 'OtpResult' }),
          ...errors,
        },
      },
    },
    async (req) => {
      const { email, code, purpose } = req.body;
      const res = await auth.verifyOtp(db, env.AUTH_SECRET, purpose, email, code);
      if (res !== 'ok')
        throw new ApiError(
          400,
          'bad_request',
          res === 'locked'
            ? 'Too many wrong codes; ask for a new one'
            : res === 'expired'
              ? 'This code has expired'
              : 'This code is not correct',
          {
            reason: res,
          },
        );
      if (purpose === 'email_verify') {
        await auth.markVerified(db, email);
        return { ok: true as const };
      }
      return { ok: true as const, resetToken: await auth.mintResetToken(db, email) };
    },
  );

  r.post(
    '/auth/reset-password',
    {
      config: strict,
      schema: {
        tags: ['auth'],
        operationId: 'resetPassword',
        summary:
          'Set a new password with a reset token (from the email link or /auth/otp/verify). Signs out every device',
        body: z.object({ token: z.string().min(20).max(200), password: Password }),
        response: { 200: Ok, ...errors },
      },
    },
    async (req) => {
      const email = await auth.consumeLink(db, 'password_reset', req.body.token);
      if (!email || !(await auth.setPassword(db, email, req.body.password)))
        throw new ApiError(400, 'bad_request', 'This link is invalid or has expired');
      return { ok: true as const };
    },
  );

  // ---- Google OAuth (or its labelled dev stand-in) ----
  const STATE_COOKIE = 'hl_oauth';
  const signState = (nonce: string, redirect: string) => {
    const body = Buffer.from(JSON.stringify({ n: nonce, r: redirect })).toString('base64url');
    return `${body}.${hmac(env.AUTH_SECRET, `state.${body}`)}`;
  };
  const readState = (state: string) => {
    const [body, sig] = state.split('.');
    if (!body || !sig || !safeEqual(sig, hmac(env.AUTH_SECRET, `state.${body}`))) return null;
    return JSON.parse(Buffer.from(body, 'base64url').toString()) as { n: string; r: string };
  };

  r.get(
    '/auth/providers',
    {
      schema: {
        tags: ['auth'],
        operationId: 'authProviders',
        summary:
          'Which sign-in methods work here. google: "configured" (real), "dev" (local stand-in, development only) or "off"',
        response: {
          200: z.object({
            password: z.literal(true),
            google: z.enum(['configured', 'dev', 'off']),
          }),
        },
      },
    },
    async () => ({
      password: true as const,
      google: !google
        ? ('off' as const)
        : env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
          ? ('configured' as const)
          : ('dev' as const),
    }),
  );

  r.get(
    '/auth/google',
    {
      schema: {
        tags: ['auth'],
        operationId: 'googleStart',
        summary: 'Start Google sign-in (redirects). `redirect` is the web path to return to',
        querystring: z.object({ redirect: z.string().max(300).optional() }),
        response: { 302: z.null(), 404: ErrorBody },
      },
    },
    async (req, reply) => {
      if (!google) throw new ApiError(404, 'not_found', 'Google sign-in is not configured');
      const nonce = newToken();
      // Path / so the cookie reaches the callback both directly and through the web app's /api proxy.
      reply.setCookie(STATE_COOKIE, nonce, {
        httpOnly: true,
        sameSite: 'lax',
        secure: env.NODE_ENV === 'production',
        path: '/',
        maxAge: 600,
      });
      return reply.redirect(
        google.authUrl(signState(nonce, safeRedirect(req.query.redirect))),
        302,
      );
    },
  );

  r.get(
    '/auth/google/callback',
    {
      schema: {
        tags: ['auth'],
        operationId: 'googleCallback',
        summary: 'Google redirects here; signs in and returns to the web app',
        querystring: z.object({
          code: z.string().max(4000).optional(),
          state: z.string().max(1000),
          error: z.string().optional(),
        }),
        response: { 302: z.null(), 400: ErrorBody, 404: ErrorBody },
      },
    },
    async (req, reply) => {
      if (!google) throw new ApiError(404, 'not_found', 'Google sign-in is not configured');
      const st = readState(req.query.state);
      const nonce = req.cookies[STATE_COOKIE];
      reply.clearCookie(STATE_COOKIE, { path: '/' });
      if (!st || !nonce || !safeEqual(st.n, nonce))
        throw new ApiError(400, 'bad_request', 'Sign-in state did not match; please try again');
      if (req.query.error || !req.query.code)
        return reply.redirect(
          `${web}${st.r}${st.r.includes('?') ? '&' : '?'}auth_error=google`,
          302,
        );
      const profile = await google.exchange(req.query.code);
      const user = await auth.googleUser(db, profile);
      if (user.disabled_at) throw new ApiError(403, 'forbidden', 'This account is disabled');
      await startSession(req, reply, user, 'web');
      return reply.redirect(`${web}${st.r}`, 302);
    },
  );

  if (google?.kind === 'dev') {
    // DEV FALLBACK page standing in for Google's consent screen. Never registered in production.
    r.get(
      '/auth/google/dev',
      { schema: { hide: true, querystring: z.object({ state: z.string().max(1000) }) } },
      async (req, reply) => {
        const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
        // form-action also governs the redirect the callback makes back to the web app.
        reply
          .type('text/html')
          .header(
            'content-security-policy',
            `default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${web}; script-src 'unsafe-inline'`,
          );
        return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>DEV Google sign-in</title>
<body style="font:16px system-ui;max-width:420px;margin:48px auto;padding:0 16px">
<p style="background:#fde68a;padding:12px;border-radius:8px"><b>DEV FALLBACK</b> — this is not Google. GOOGLE_CLIENT_ID is not set, so this form stands in for Google's consent screen.</p>
<form method="get" action="/v1/auth/google/callback" onsubmit="this.code.value='dev:'+btoa(JSON.stringify({email:this.email.value,name:this.name_.value})).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'')">
<input type="hidden" name="state" value="${esc(req.query.state)}"><input type="hidden" name="code">
<p><label>Email<br><input name="email" type="email" required style="width:100%;padding:8px"></label></p>
<p><label>Name<br><input name="name_" style="width:100%;padding:8px"></label></p>
<button style="padding:10px 16px">Continue</button></form>`;
      },
    );
  }
};
