import type { Env } from '../env.js';

export interface GoogleProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
  picture: string | null;
}

export interface GoogleProvider {
  readonly kind: 'google' | 'dev';
  authUrl(state: string): string;
  exchange(code: string): Promise<GoogleProfile>;
}

const callbackUrl = (env: Env) => `${env.API_URL.replace(/\/$/, '')}/v1/auth/google/callback`;

/** Google OAuth 2.0 / OpenID Connect, authorization code flow. */
export function googleProvider(env: Env): GoogleProvider {
  return {
    kind: 'google',
    authUrl(state) {
      const q = new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID,
        redirect_uri: callbackUrl(env),
        response_type: 'code',
        scope: 'openid email profile',
        state,
        prompt: 'select_account',
      });
      return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
    },
    async exchange(code) {
      const tok = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: env.GOOGLE_CLIENT_ID,
          client_secret: env.GOOGLE_CLIENT_SECRET,
          redirect_uri: callbackUrl(env),
          grant_type: 'authorization_code',
        }),
      });
      if (!tok.ok) throw new Error(`Google token exchange failed (${tok.status})`);
      const { access_token } = (await tok.json()) as { access_token: string };
      const res = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { authorization: `Bearer ${access_token}` },
      });
      if (!res.ok) throw new Error(`Google userinfo failed (${res.status})`);
      const u = (await res.json()) as {
        sub: string;
        email: string;
        email_verified: boolean;
        name?: string;
        picture?: string;
      };
      return {
        sub: u.sub,
        email: u.email,
        emailVerified: !!u.email_verified,
        name: u.name ?? null,
        picture: u.picture ?? null,
      };
    },
  };
}

/**
 * DEV FALLBACK (no GOOGLE_CLIENT_ID, never in production): a local form stands in for Google's
 * consent screen and the typed email becomes the "Google" identity. Clearly labelled as such.
 */
export function devGoogleProvider(env: Env): GoogleProvider {
  return {
    kind: 'dev',
    authUrl(state) {
      return `${env.API_URL.replace(/\/$/, '')}/v1/auth/google/dev?state=${encodeURIComponent(state)}`;
    },
    async exchange(code) {
      if (!code.startsWith('dev:')) throw new Error('Invalid dev code');
      const { email, name } = JSON.parse(Buffer.from(code.slice(4), 'base64url').toString()) as {
        email: string;
        name?: string;
      };
      return {
        sub: `dev-${email.toLowerCase()}`,
        email,
        emailVerified: true,
        name: name || null,
        picture: null,
      };
    },
  };
}

export function createGoogle(env: Env): GoogleProvider | null {
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) return googleProvider(env);
  return env.NODE_ENV === 'production' ? null : devGoogleProvider(env);
}
