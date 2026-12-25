import { NextResponse, type NextRequest } from 'next/server';
import { isLocale, negotiateLocale } from '@hl/shared';

/** Sends paths without a locale to the saved or browser locale: / → /ur, /library → /en/library. */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const first = pathname.split('/')[1];
  if (isLocale(first)) {
    const res = NextResponse.next();
    if (req.cookies.get('hl_locale')?.value !== first)
      res.cookies.set('hl_locale', first, { path: '/', maxAge: 31536000, sameSite: 'lax' });
    return res;
  }
  const saved = req.cookies.get('hl_locale')?.value;
  const locale = isLocale(saved) ? saved : negotiateLocale(req.headers.get('accept-language'));
  const url = req.nextUrl.clone();
  url.pathname = `/${locale}${pathname === '/' ? '' : pathname}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Everything except API-like routes, admin, Next internals and static files.
  matcher: [
    '/((?!_next|admin|health|api|sw\\.js|manifest\\.webmanifest|icons|fonts|offline|favicon|robots\\.txt|sitemap\\.xml|.*\\.[a-z0-9]+$).*)',
  ],
};
