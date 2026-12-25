import fp from 'fastify-plugin';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from '@hl/db';
import type { Env } from '../env.js';
import { ApiError } from '../lib/errors.js';
import { sessionById, sessionByToken, type AuthUser, type Role, ROLES } from './service.js';
import { verifyAccess } from './tokens.js';

export const SESSION_COOKIE = 'hl_session';
export const CSRF_HEADER = 'x-hl-csrf';

declare module 'fastify' {
  interface FastifyRequest {
    user: AuthUser | null;
    /** How the request was authenticated. */
    authVia: 'cookie' | 'bearer' | null;
  }
}

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Resolves the caller from `Authorization: Bearer <access token>` (native) or the session cookie
 * (web). Cookie-authenticated writes must also pass the CSRF check: a same-site Origin, or the
 * custom header that browsers only send from our own pages (CORS blocks it cross-origin).
 */
export const authPlugin = fp<{ db: Db; env: Env; origins: string[] }>(
  async (app, { db, env, origins }) => {
    app.decorateRequest('user', null);
    app.decorateRequest('authVia', null);
    const allowed = new Set(origins.map((o) => o.replace(/\/$/, '')));
    app.addHook('preHandler', async (req) => {
      const auth = req.headers.authorization;
      if (auth?.startsWith('Bearer ')) {
        const claims = verifyAccess(env.AUTH_SECRET, auth.slice(7).trim());
        if (!claims) throw new ApiError(401, 'unauthorized', 'Invalid or expired access token');
        req.user = await sessionById(db, claims.sid, claims.uid);
        if (!req.user) throw new ApiError(401, 'unauthorized', 'Session has ended');
        req.authVia = 'bearer';
        return;
      }
      const cookie = req.cookies[SESSION_COOKIE];
      if (!cookie) return;
      req.user = await sessionByToken(db, cookie, 'web');
      req.authVia = req.user ? 'cookie' : null;
      if (req.user && UNSAFE.has(req.method)) {
        const origin = req.headers.origin?.replace(/\/$/, '');
        const ok = origin ? allowed.has(origin) : req.headers[CSRF_HEADER] === '1';
        if (!ok) throw new ApiError(403, 'forbidden', 'Cross-site request refused');
      }
    });
  },
);

export function requireUser(req: FastifyRequest): AuthUser {
  if (!req.user) throw new ApiError(401, 'unauthorized', 'Sign in required');
  return req.user;
}

/** Role check: each role includes the ones below it (admin > reviewer > contributor > reader). */
export function requireRole(req: FastifyRequest, role: Role): AuthUser {
  const u = requireUser(req);
  if (ROLES.indexOf(u.role) < ROLES.indexOf(role))
    throw new ApiError(403, 'forbidden', `Requires the ${role} role`);
  return u;
}

export function setSessionCookie(reply: FastifyReply, env: Env, token: string, expires: Date) {
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires,
  });
}

export function clearSessionCookie(reply: FastifyReply, env: Env) {
  reply.clearCookie(SESSION_COOKIE, {
    path: '/',
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
  });
}
