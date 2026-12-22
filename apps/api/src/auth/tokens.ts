import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

/** Random opaque token (session, refresh, link). Only its SHA-256 is stored. */
export const newToken = () => randomBytes(32).toString('base64url');
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export const hmac = (secret: string, s: string) =>
  createHmac('sha256', secret).update(s).digest('base64url');

export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Six-digit one-time code. */
export const newOtp = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

export interface AccessClaims {
  /** Session id: revoking the session ends the access token too. */
  sid: string;
  uid: string;
  exp: number;
}

export const ACCESS_TTL_S = 15 * 60;

/** Compact signed access token for native clients: base64url(claims).signature. */
export function signAccess(secret: string, claims: Omit<AccessClaims, 'exp'>, ttlS = ACCESS_TTL_S) {
  const body = Buffer.from(
    JSON.stringify({ ...claims, exp: Math.floor(Date.now() / 1000) + ttlS }),
  ).toString('base64url');
  return `${body}.${hmac(secret, `access.${body}`)}`;
}

export function verifyAccess(secret: string, token: string): AccessClaims | null {
  const [body, sig] = token.split('.');
  if (!body || !sig || !safeEqual(sig, hmac(secret, `access.${body}`))) return null;
  try {
    const c = JSON.parse(Buffer.from(body, 'base64url').toString()) as AccessClaims;
    return typeof c.exp === 'number' && c.exp > Date.now() / 1000 && c.sid && c.uid ? c : null;
  } catch {
    return null;
  }
}
