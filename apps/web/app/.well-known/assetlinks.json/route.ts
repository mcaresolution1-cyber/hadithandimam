/*
 * Digital Asset Links for the v3 Android app (TWA or Capacitor): lets the Play Store app open
 * this site's links and run it full screen without the browser bar. Set ANDROID_PACKAGE and
 * ANDROID_CERT_SHA256 (comma-separated signing-certificate fingerprints, from Play Console →
 * App integrity) to publish it; until then the file does not exist. See docs/deployment.md.
 */
export const dynamic = 'force-dynamic';

export function GET() {
  const pkg = process.env.ANDROID_PACKAGE?.trim();
  const certs = (process.env.ANDROID_CERT_SHA256 ?? '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter((s) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
  if (!pkg || !/^[a-zA-Z][\w]*(\.[a-zA-Z][\w]*)+$/.test(pkg) || !certs.length)
    return new Response('Not found', { status: 404 });
  return Response.json(
    [
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: { namespace: 'android_app', package_name: pkg, sha256_cert_fingerprints: certs },
      },
    ],
    { headers: { 'cache-control': 'public, max-age=3600' } },
  );
}
