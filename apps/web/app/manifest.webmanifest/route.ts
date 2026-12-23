import { NextResponse, type NextRequest } from 'next/server';
import { isLocale } from '@hl/shared';

/** The manifest lives per locale; this common address points at the reader's one. */
export function GET(req: NextRequest) {
  const saved = req.cookies.get('hl_locale')?.value;
  const locale = isLocale(saved) ? saved : 'en';
  return NextResponse.redirect(new URL(`/${locale}/manifest.webmanifest`, req.url), 307);
}
