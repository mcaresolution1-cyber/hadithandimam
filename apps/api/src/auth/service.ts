import { hash as argonHash, verify as argonVerify } from '@node-rs/argon2';
import { sql, type Db } from '@hl/db';
import { one, rows } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import { hmac, newOtp, newToken, safeEqual, sha256, signAccess, ACCESS_TTL_S } from './tokens.js';

export type Role = 'reader' | 'contributor' | 'reviewer' | 'admin';
export const ROLES: Role[] = ['reader', 'contributor', 'reviewer', 'admin'];

export interface UserRow {
  id: string;
  email: string;
  email_verified: boolean;
  password_hash: string | null;
  name: string | null;
  image: string | null;
  role: Role;
  locale: string;
  disabled_at: Date | null;
  created_at: Date;
}

export const WEB_SESSION_DAYS = 30;
export const REFRESH_DAYS = 60;
const OTP_TTL_MIN = 10;
const LINK_TTL_MIN = 60;
export const OTP_MAX_ATTEMPTS = 5;

export const hashPassword = (pw: string) => argonHash(pw, { algorithm: 2 /* argon2id */ });
export const verifyPassword = (h: string, pw: string) => argonVerify(h, pw).catch(() => false);

/** A hash checked when the email is unknown, so timing does not reveal which emails exist. */
let dummyHash: Promise<string> | null = null;
const dummy = () => (dummyHash ??= hashPassword('not-a-real-password-0'));

export const normEmail = (e: string) => e.trim().toLowerCase();

export function publicUser(u: UserRow) {
  return {
    id: u.id,
    email: u.email,
    emailVerified: u.email_verified,
    name: u.name,
    image: u.image,
    role: u.role,
    locale: u.locale,
    hasPassword: !!u.password_hash,
    createdAt: new Date(u.created_at).toISOString(),
  };
}

export async function userByEmail(db: Db, email: string) {
  return one<UserRow>(db, sql`select * from users where lower(email) = ${normEmail(email)}`);
}
export async function userById(db: Db, id: string) {
  return one<UserRow>(db, sql`select * from users where id = ${id}`);
}

export async function createUser(
  db: Db,
  p: {
    email: string;
    password?: string;
    name?: string | null;
    locale?: string;
    emailVerified?: boolean;
    image?: string | null;
  },
) {
  const passwordHash = p.password ? await hashPassword(p.password) : null;
  const u = await one<UserRow>(
    db,
    sql`insert into users (email, password_hash, name, locale, email_verified, image)
        values (${p.email.trim()}, ${passwordHash}, ${p.name ?? null}, ${p.locale ?? 'en'}, ${p.emailVerified ?? false}, ${p.image ?? null})
        on conflict do nothing returning *`,
  );
  if (!u) throw new ApiError(409, 'conflict', 'An account with this email already exists');
  await db.execute(
    sql`insert into settings (user_id, ui_locale) values (${u.id}, ${u.locale}) on conflict do nothing`,
  );
  return u;
}

export async function checkLogin(db: Db, email: string, password: string) {
  const u = await userByEmail(db, email);
  if (!u?.password_hash) {
    await verifyPassword(await dummy(), password);
    return null;
  }
  if (!(await verifyPassword(u.password_hash, password)) || u.disabled_at) return null;
  return u;
}

// ---------------------------------------------------------------- sessions

export interface SessionInfo {
  token: string;
  sessionId: string;
  expiresAt: Date;
}

export async function createSession(
  db: Db,
  userId: string,
  client: 'web' | 'native',
  meta: { ip?: string; userAgent?: string },
): Promise<SessionInfo> {
  const token = newToken();
  const days = client === 'web' ? WEB_SESSION_DAYS : REFRESH_DAYS;
  const s = await one<{ id: string; expires_at: Date }>(
    db,
    sql`insert into sessions (user_id, token_hash, client, expires_at, ip, user_agent)
        values (${userId}, ${sha256(token)}, ${client}, now() + make_interval(days => ${days}), ${meta.ip ?? null}, ${meta.userAgent?.slice(0, 300) ?? null})
        returning id, expires_at`,
  );
  return { token, sessionId: s!.id, expiresAt: new Date(s!.expires_at) };
}

export interface AuthUser {
  id: string;
  email: string;
  role: Role;
  emailVerified: boolean;
  sessionId: string;
}

/** Resolves a session by its token (cookie or refresh token). Updates last use at most once a minute. */
export async function sessionByToken(db: Db, token: string, client?: 'web' | 'native') {
  const r = await one<{
    sid: string;
    client: string;
    user_id: string;
    email: string;
    role: Role;
    email_verified: boolean;
  }>(
    db,
    sql`update sessions s set last_used_at = now()
        from users u
        where s.token_hash = ${sha256(token)} and u.id = s.user_id and s.revoked_at is null
          and s.expires_at > now() and u.disabled_at is null
          ${client ? sql`and s.client = ${client}` : sql``}
        returning s.id as sid, s.client, u.id as user_id, u.email, u.role, u.email_verified`,
  );
  return r
    ? ({
        id: r.user_id,
        email: r.email,
        role: r.role,
        emailVerified: r.email_verified,
        sessionId: r.sid,
      } satisfies AuthUser)
    : null;
}

export async function sessionById(db: Db, sid: string, uid: string) {
  const r = await one<{ user_id: string; email: string; role: Role; email_verified: boolean }>(
    db,
    sql`select u.id as user_id, u.email, u.role, u.email_verified from sessions s join users u on u.id = s.user_id
        where s.id = ${sid} and s.user_id = ${uid} and s.revoked_at is null and s.expires_at > now() and u.disabled_at is null`,
  );
  return r
    ? ({
        id: r.user_id,
        email: r.email,
        role: r.role,
        emailVerified: r.email_verified,
        sessionId: sid,
      } satisfies AuthUser)
    : null;
}

export async function revokeSession(db: Db, sid: string) {
  await db.execute(
    sql`update sessions set revoked_at = now() where id = ${sid} and revoked_at is null`,
  );
}

export async function revokeAllSessions(db: Db, userId: string, except?: string) {
  await db.execute(
    sql`update sessions set revoked_at = now() where user_id = ${userId} and revoked_at is null ${except ? sql`and id <> ${except}` : sql``}`,
  );
}

/** Native token pair: short access token plus a rotating refresh token (the session token). */
export function tokenPair(secret: string, s: SessionInfo, userId: string) {
  return {
    accessToken: signAccess(secret, { sid: s.sessionId, uid: userId }),
    refreshToken: s.token,
    tokenType: 'Bearer' as const,
    expiresIn: ACCESS_TTL_S,
    refreshExpiresAt: s.expiresAt.toISOString(),
  };
}

/** Exchanges a refresh token for a new pair; the old refresh token stops working. */
export async function rotateRefresh(
  db: Db,
  secret: string,
  refreshToken: string,
  meta: { ip?: string; userAgent?: string },
) {
  const user = await sessionByToken(db, refreshToken, 'native');
  if (!user) return null;
  await revokeSession(db, user.sessionId);
  const s = await createSession(db, user.id, 'native', meta);
  return tokenPair(secret, s, user.id);
}

// ---------------------------------------------------------------- verification codes and links

export type Purpose = 'email_verify' | 'password_reset';

/** OTPs are keyed by purpose and email; the stored hash is bound to both and to the server secret. */
const otpHash = (secret: string, purpose: Purpose, email: string, code: string) =>
  hmac(secret, `otp:${purpose}:${normEmail(email)}:${code}`);

/** Issues a link token and a 6-digit code for the same purpose. Earlier unused ones stop working. */
export async function issueVerification(db: Db, secret: string, purpose: Purpose, email: string) {
  const id = normEmail(email);
  await db.execute(
    sql`update verification_tokens set consumed_at = now()
        where consumed_at is null and ((identifier = ${id} and type = ${purpose}) or (identifier = ${`${purpose}:${id}`} and type = 'otp'))`,
  );
  const link = newToken();
  const code = newOtp();
  await db.execute(
    sql`insert into verification_tokens (identifier, token_hash, type, expires_at) values
        (${id}, ${sha256(link)}, ${purpose}, now() + make_interval(mins => ${LINK_TTL_MIN})),
        (${`${purpose}:${id}`}, ${otpHash(secret, purpose, id, code)}, 'otp', now() + make_interval(mins => ${OTP_TTL_MIN}))`,
  );
  return { link, code, linkTtlMin: LINK_TTL_MIN, otpTtlMin: OTP_TTL_MIN };
}

/** Consumes a link token. Returns the email it was issued for. */
export async function consumeLink(db: Db, purpose: Purpose, token: string) {
  const r = await one<{ identifier: string }>(
    db,
    sql`update verification_tokens set consumed_at = now()
        where token_hash = ${sha256(token)} and type = ${purpose} and consumed_at is null and expires_at > now()
        returning identifier`,
  );
  return r?.identifier ?? null;
}

export type OtpResult = 'ok' | 'invalid' | 'expired' | 'locked';

/** Checks a code against the latest live code; every wrong try counts, and 5 lock the code. */
export async function verifyOtp(
  db: Db,
  secret: string,
  purpose: Purpose,
  email: string,
  code: string,
): Promise<OtpResult> {
  const id = `${purpose}:${normEmail(email)}`;
  const t = await one<{ id: string; token_hash: string; attempts: number; expired: boolean }>(
    db,
    sql`select id, token_hash, attempts, expires_at <= now() as expired from verification_tokens
        where identifier = ${id} and type = 'otp' and consumed_at is null order by created_at desc limit 1`,
  );
  if (!t) return 'invalid';
  if (t.expired) return 'expired';
  if (t.attempts >= OTP_MAX_ATTEMPTS) return 'locked';
  if (!/^\d{6}$/.test(code) || !safeEqual(t.token_hash, otpHash(secret, purpose, email, code))) {
    const r = await one<{ attempts: number }>(
      db,
      sql`update verification_tokens set attempts = attempts + 1 where id = ${t.id} returning attempts`,
    );
    return r!.attempts >= OTP_MAX_ATTEMPTS ? 'locked' : 'invalid';
  }
  await db.execute(sql`update verification_tokens set consumed_at = now() where id = ${t.id}`);
  return 'ok';
}

/** A short-lived reset link token minted after a correct OTP, so both paths end at /reset-password. */
export async function mintResetToken(db: Db, email: string) {
  const link = newToken();
  await db.execute(
    sql`insert into verification_tokens (identifier, token_hash, type, expires_at)
        values (${normEmail(email)}, ${sha256(link)}, 'password_reset', now() + interval '15 minutes')`,
  );
  return link;
}

export async function markVerified(db: Db, email: string) {
  await db.execute(
    sql`update users set email_verified = true where lower(email) = ${normEmail(email)}`,
  );
  await db.execute(
    sql`update verification_tokens set consumed_at = now() where consumed_at is null
        and (identifier = ${normEmail(email)} and type = 'email_verify' or identifier = ${`email_verify:${normEmail(email)}`})`,
  );
}

export async function setPassword(db: Db, email: string, password: string) {
  const u = await one<{ id: string }>(
    db,
    sql`update users set password_hash = ${await hashPassword(password)}, updated_at = now() where lower(email) = ${normEmail(email)} returning id`,
  );
  if (u) {
    await revokeAllSessions(db, u.id);
    // Anyone who can reset by email has proved they own it.
    await db.execute(sql`update users set email_verified = true where id = ${u.id}`);
  }
  return u?.id ?? null;
}

/** Google sign-in: existing link, else link by verified email, else a new verified account. */
export async function googleUser(
  db: Db,
  p: {
    sub: string;
    email: string;
    emailVerified: boolean;
    name: string | null;
    picture: string | null;
  },
) {
  const linked = await one<UserRow>(
    db,
    sql`select u.* from accounts a join users u on u.id = a.user_id where a.provider = 'google' and a.provider_account_id = ${p.sub}`,
  );
  if (linked) return linked;
  if (!p.emailVerified)
    throw new ApiError(403, 'forbidden', 'Google account email is not verified');
  let u = await userByEmail(db, p.email);
  if (!u)
    u = await createUser(db, {
      email: p.email,
      name: p.name,
      emailVerified: true,
      image: p.picture,
    });
  else if (!u.email_verified) await markVerified(db, p.email);
  await db.execute(
    sql`insert into accounts (user_id, provider, provider_account_id) values (${u.id}, 'google', ${p.sub}) on conflict do nothing`,
  );
  return u;
}

export async function listUserSessions(db: Db, userId: string) {
  return rows<{
    id: string;
    client: string;
    created_at: Date;
    last_used_at: Date | null;
    user_agent: string | null;
    ip: string | null;
  }>(
    db,
    sql`select id, client, created_at, last_used_at, user_agent, ip from sessions
        where user_id = ${userId} and revoked_at is null and expires_at > now() order by coalesce(last_used_at, created_at) desc`,
  );
}
