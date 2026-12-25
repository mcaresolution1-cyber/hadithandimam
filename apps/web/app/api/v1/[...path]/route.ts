/*
 * Same-origin proxy from the browser to the API: /api/v1/* → ${API_URL}/v1/*. It keeps the
 * session cookie first-party and needs no CORS preflight. It reads API_URL when each request
 * arrives, so one build serves any deployment (a Next rewrite would fix the target at build
 * time). It streams both ways (PDF uploads, audio with Range requests) and passes redirects
 * (Google sign-in) and every Set-Cookie header through unchanged.
 */
export const dynamic = 'force-dynamic';

const HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  'content-length',
]);

function apiBase() {
  return (process.env.API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
}

async function proxy(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  // Only paths under /v1: a decoded "." or ".." segment could otherwise step out of it.
  if (path.some((p) => p === '.' || p === '..' || p === ''))
    return Response.json({ error: { code: 'not_found', message: 'Not found' } }, { status: 404 });
  const url = new URL(req.url);
  const target = `${apiBase()}/v1/${path.map(encodeURIComponent).join('/')}${url.search}`;

  const headers = new Headers();
  req.headers.forEach((v, k) => {
    if (!HOP.has(k)) headers.set(k, v);
  });
  // The API rate-limits guests by address: pass the visitor's, not this server's.
  const client =
    req.headers.get('cf-connecting-ip') ??
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    req.headers.get('x-real-ip');
  if (client) headers.set('x-forwarded-for', client);
  // Keep what the edge proxy (Caddy, Cloudflare) saw; this server itself is reached over HTTP.
  headers.set('x-forwarded-host', req.headers.get('x-forwarded-host') ?? url.host);
  headers.set(
    'x-forwarded-proto',
    req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ?? url.protocol.replace(':', ''),
  );
  // Ask for an unencoded body: fetch would decode it but keep Content-Encoding.
  headers.set('accept-encoding', 'identity');

  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  let res: Response;
  try {
    res = await fetch(target, {
      method: req.method,
      headers,
      body: hasBody ? req.body : undefined,
      redirect: 'manual',
      cache: 'no-store',
      ...(hasBody ? { duplex: 'half' } : {}),
    } as RequestInit);
  } catch {
    return Response.json(
      { error: { code: 'upstream_unavailable', message: 'The library service is not reachable' } },
      { status: 502 },
    );
  }

  const out = new Headers();
  res.headers.forEach((v, k) => {
    if (!HOP.has(k) && k !== 'set-cookie' && k !== 'content-encoding') out.set(k, v);
  });
  if (res.headers.has('content-length') && !res.headers.has('content-encoding'))
    out.set('content-length', res.headers.get('content-length')!);
  for (const c of res.headers.getSetCookie()) out.append('set-cookie', c);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: out });
}

export {
  proxy as GET,
  proxy as HEAD,
  proxy as POST,
  proxy as PUT,
  proxy as PATCH,
  proxy as DELETE,
  proxy as OPTIONS,
};
