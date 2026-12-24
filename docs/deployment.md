# Deployment

Production follows the spec's cost-saving layout (about $15.60 a month):

```
browser / PWA / Android app
        │
        ▼
Cloudflare Workers (OpenNext)  ── web app, ISR cache in R2
        │  API_URL (HTTPS)
        ▼
Hostinger KVM 2 VPS (Docker Compose)
  Caddy :443 ─► api :4000 ─► Postgres 16 + pgvector, Meilisearch, Redis
                workers (BullMQ: import, sync, OCR, translate, TTS, embed, reindex, backup)
        │
        ▼
Cloudflare R2  ── PDFs, page images, audio, nightly Postgres dumps
```

The browser only ever talks to the web origin. `/api/v1/*` on the web origin is proxied to the
API by a route handler (`apps/web/app/api/v1/[...path]/route.ts`), so the session cookie stays
first-party and no CORS preflight is needed. The handler reads `API_URL` on every request, so one
build serves any deployment; a Next rewrite would fix the target at build time. It forwards the
visitor's address (`CF-Connecting-IP` or `X-Forwarded-For`) for the API's guest rate limits.
Native clients call the API domain directly with Bearer and refresh tokens.

## 1. Cloudflare R2

1. In the Cloudflare dashboard, open **R2**, then create two buckets:
   - `hadith-library-files` for the API and workers (PDFs, page images, audio, backups)
   - `hadith-library-next-cache` for the web app's ISR and fetch cache
2. Create an **R2 API token** with _Object Read & Write_ on `hadith-library-files` only. Note
   the access key ID, the secret and the S3 endpoint (`https://<account-id>.r2.cloudflarestorage.com`).
3. Keep both buckets private. Files are served through the API after a licence check, never from
   a public bucket URL.
4. Optional: add a lifecycle rule on `backups/postgres/` that deletes objects after 35 days, as a
   safety net behind the worker's own retention.

## 2. The VPS (API, workers, data)

Hostinger KVM 2 (2 vCPU, 8 GB RAM, 100 GB NVMe), Ubuntu 24.04.

```bash
sudo apt-get update && sudo apt-get install -y docker.io docker-compose-v2 git ufw
```

```bash
sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw enable
```

```bash
git clone https://github.com/<owner>/<repo>.git hadith-library && cd hadith-library
```

Create `.env.production` in the repository root. It is git-ignored; never commit it.

| Variable                                                               | Value                                                                                                  |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `APP_NAME`                                                             | Display name, e.g. `Hadith Library`                                                                    |
| `WEB_URL`                                                              | `https://example.org` (the Workers domain)                                                             |
| `API_URL`                                                              | `https://api.example.org`                                                                              |
| `API_DOMAIN`                                                           | `api.example.org` (Caddy requests its TLS certificate)                                                 |
| `ACME_EMAIL`                                                           | Contact address for Let's Encrypt                                                                      |
| `CORS_ORIGINS`                                                         | Leave empty: the browser reaches the API through the web origin                                        |
| `POSTGRES_PASSWORD`                                                    | `openssl rand -hex 24`                                                                                 |
| `MEILI_MASTER_KEY`                                                     | `openssl rand -hex 24`                                                                                 |
| `AUTH_SECRET`                                                          | `openssl rand -base64 48`                                                                              |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | From step 1                                                                                            |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`        | Transactional mail for verification and reset codes                                                    |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                             | Optional; authorised redirect URI `https://api.example.org/v1/auth/google/callback`                    |
| `GEMINI_API_KEY`                                                       | Translation, Ask and embeddings. Without it those features show their labelled dev fallback            |
| `AI_DAILY_BUDGET`                                                      | US dollars per day across translate, Ask and TTS (default 1)                                           |
| `TTS_PROVIDER`                                                         | `edge` (default in production: free Microsoft Edge neural voices, no key), `gemini`, `espeak` or `off` |
| `PIPER_BIN`, `PIPER_VOICE_AR`, `PIPER_VOICE_UR`, `PIPER_VOICE_EN`      | Optional offline fallback voice (Piper binary and one `.onnx` model per language)                      |
| `BACKUP_RETENTION_DAYS`                                                | Default 30                                                                                             |
| `ADMIN_EMAIL`                                                          | The account that `pnpm seed` creates or promotes to admin                                              |

Start the stack. The `${VAR:?}` checks refuse to start if a required secret is missing.

```bash
docker compose -f infra/docker-compose.yml -f infra/docker-compose.prod.yml --env-file .env.production --profile app up -d --build
```

What the production override changes:

- Postgres, Redis and Meilisearch are not published on the host. Only Caddy listens, on 80 and 443.
- SeaweedFS is removed, because files go to R2.
- The web container is moved to the `web-on-vps` profile, because the web app runs on Workers.
- Every service restarts unless stopped.
- Postgres is tuned for 8 GB of RAM.

The `migrate` service runs the migrations before the API starts. Seed the roles, sources and
licence register once, then import the content:

```bash
alias dc='docker compose -f infra/docker-compose.yml -f infra/docker-compose.prod.yml --env-file .env.production --profile app'
```

```bash
dc run --rm migrate pnpm seed
```

```bash
dc run --rm migrate sh -c "cd /repo && pnpm turbo run build --filter=@hl/data... && pnpm import all"
```

The import takes about 20 minutes and is idempotent, so a re-run changes nothing. It fetches
from Thaqalayn, Tanzil and jsDelivr once; the live site never calls them. Afterwards the workers
reindex Meilisearch. Then build the Ask chunks and embeddings (about 3 US dollars with Gemini).
Ask works without them (keyword retrieval through Meilisearch, passages read from the hadith
tables), but semantic matching needs the embeddings:

```bash
dc exec workers node dist/cli/embed.js --chunks
```

The first admin is the `ADMIN_EMAIL` account, which `pnpm seed` creates or promotes. Sign in
with it (use **Forgot password** to set the password if seed created it), then manage other
roles in `/admin/users`.

Health: `https://api.example.org/health` checks Postgres and Redis.

```bash
dc ps
```

```bash
dc logs -f api workers
```

Logs are structured JSON, one line per event.

### Updating

```bash
git pull && dc up -d --build
```

The migrations run first, and the API restarts only after they succeed.

After an update that adds an import step, run it once against the server's database (each is
idempotent and touches only what it fills):

```bash
pnpm run import names
```

```bash
pnpm run import duas
```

```bash
pnpm run import dictionary-translit
```

```bash
pnpm run import pdf-fixtures
```

```bash
pnpm run import tidy-text
```

```bash
pnpm search:reindex
```

`tidy-text` closes the space some sources leave before an apostrophe ("Allah ’s" → "Allah’s")
in English titles and translations; new imports are cleaned as they come in.

`pdf-fixtures` adds two labelled two-page sample PDFs (typeset from the CC BY 4.0 Thaqalayn text
of Al-Kafi) so the PDF library and reader can be checked; upload real editions in the admin.

## 3. The web app on Cloudflare Workers (OpenNext)

The web app builds with `@opennextjs/cloudflare`, configured in `apps/web/open-next.config.ts`
and `apps/web/wrangler.jsonc`. Next's `standalone` output stays for the VPS fallback and the
Docker image.

1. In `apps/web/wrangler.jsonc`, set `vars.API_URL`, `vars.WEB_URL` and
   `vars.NEXT_PUBLIC_APP_NAME`. They are public settings; the web worker holds no secrets.
2. Sign in once:

   ```bash
   cd apps/web && npx wrangler login
   ```

3. Build and deploy:

   ```bash
   pnpm --filter @hl/web cf:deploy
   ```

4. In the dashboard, open **Workers → hadith-library-web → Settings → Domains** and add
   `example.org`.

Check locally before deploying. This runs the real worker in workerd against a local API:

```bash
pnpm --filter @hl/web cf:build
```

```bash
cd apps/web && npx wrangler dev --var API_URL:http://localhost:4000 --var WEB_URL:http://localhost:8787
```

This was checked for M14:

- the OpenNext build completes
- `/en`, a hadith page, an Arabic volume page, search, the `/api/v1` proxy, the Open Graph image and `/sw.js` all return 200 from workerd

Caching: API reads in server components use `revalidate: 300`. On Workers, that cache lives in
the `hadith-library-next-cache` R2 bucket (`NEXT_INC_CACHE_R2_BUCKET`).

### Security headers

`apps/web/next.config.ts` sends the following on every page:

- a Content-Security-Policy
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- a strict referrer policy
- a Permissions-Policy that turns off camera, microphone, geolocation and payment

Over HTTPS only (when `X-Forwarded-Proto: https`), the web app and the API also send HSTS and
`Cross-Origin-Opener-Policy: same-origin`. Browsers ignore both on plain HTTP and log a warning,
and HSTS sent over HTTP could never be honoured anyway.

**Serve the app over HTTPS.** Service workers (offline reading), install prompts and
`crypto.subtle` only work in a secure context: HTTPS, or `localhost`. A deployment reached by IP
over plain HTTP (e.g. `http://<ip>:8080`) runs, but cannot install or work offline. Point a
domain at the VPS and set `WEB_DOMAIN`/`API_DOMAIN`; Caddy then gets certificates automatically
(`infra/Caddyfile.prod`). For a test on a bare IP, Caddy's `tls internal` issues a local
certificate that each device must trust by hand.

The CSP names no outside hosts, because fonts are self-hosted and the API is same-origin.
`script-src` allows `'unsafe-inline'` because Next's inline bootstrap scripts need it unless every
page is rendered per request with a nonce, which would end ISR caching. `object-src`, `base-uri`,
`form-action` and `frame-ancestors` are locked down instead. The API sets its own headers through
`@fastify/helmet`.

### VPS-only fallback

If Workers is not wanted, run the web container on the VPS too:

- add `--profile web-on-vps` to the compose command
- add a second site block to `infra/Caddyfile.prod` for `example.org` → `reverse_proxy web:3000`

## 4. Backups and restore

The `backup` queue runs nightly at 02:23 UTC, scheduled by the worker process. It:

- runs `pg_dump --format=custom`
- streams the dump to R2 as `backups/postgres/hl-<timestamp>.dump`
- updates `backups/postgres/index.json`
- deletes dumps older than `BACKUP_RETENTION_DAYS`, always keeping the newest 7

The full dev database (1.5 GB, including 52,000 embedded chunks) dumps to 121 MB in about 35 s.
The job checks that `pg_dump` has the server's major version and refuses otherwise. A newer
`pg_dump` writes settings that PostgreSQL 16 rejects on restore (`SET transaction_timeout`). The
workers image ships the version-16 client. Elsewhere, set `PG_BIN` to PostgreSQL 16's `bin`
directory, e.g. `/usr/lib/postgresql/16/bin`.
Files in R2 (PDFs, page images, audio) are not copied again: R2 is their durable store.

Run a backup now, or list the dumps kept:

```bash
dc exec workers node dist/cli/backup.js
```

```bash
dc exec workers node dist/cli/backup.js --list
```

### Restore

Do a test restore every quarter: the integration test does one on every CI run, but a real dump
is the proof.

1. Download a dump:

   ```bash
   dc exec workers node dist/cli/backup.js --get backups/postgres/hl-2026-12-22T022300Z.dump --out /tmp/restore.dump
   ```

2. Stop writers so nothing changes during the restore:

   ```bash
   dc stop api workers
   ```

3. Restore into the running Postgres. `--clean --if-exists` replaces existing objects:

   ```bash
   dc cp workers:/tmp/restore.dump ./restore.dump
   ```

   ```bash
   dc exec -T postgres pg_restore --clean --if-exists --no-owner -U hl -d hl < restore.dump
   ```

4. Start again and rebuild the search indexes, since Meilisearch is derived data:

   ```bash
   dc start api workers
   ```

   ```bash
   dc run --rm migrate sh -c "cd /repo && pnpm turbo run build --filter=@hl/search... && pnpm search:reindex"
   ```

`infra/backups/pg-backup.sh` is a dependency-free alternative for a host cron job. It uses
pg_dump and the aws CLI against R2.

What is not backed up, by design:

- Redis: queues and rate-limit counters only
- Meilisearch: rebuilt from Postgres
- the R2 ISR cache bucket: rebuilt on demand

## 5. Preparing for v3 (Android: TWA first, then Capacitor)

The API is already platform-neutral:

- one versioned REST API under `/v1`
- OpenAPI at `/v1/openapi.json`, with Swagger UI at `/docs`
- the generated typed client `@hl/api-client`
- Bearer access tokens with rotating refresh tokens for native clients (`POST /v1/auth/login` with `client: "native"`, then `POST /v1/auth/refresh`)
- no response shape that assumes a browser

### TWA (first Play Store listing, cheapest)

1. Generate the project with Bubblewrap from the live manifest:

   ```bash
   npx @bubblewrap/cli init --manifest https://example.org/en/manifest.webmanifest
   ```

   The PWA already meets the TWA bar: installable, offline, `display: standalone`, maskable icons.

2. Set `ANDROID_PACKAGE` and `ANDROID_CERT_SHA256` (the Play App Signing certificate's SHA-256,
   from Play Console → App integrity) as Workers vars. `/.well-known/assetlinks.json` then serves
   the Digital Asset Links file, so the app opens full screen without the browser bar. Until both
   are set, it returns 404.
3. Play Console has a one-time US$25 fee.

### Capacitor (v3 proper)

- Wrap the same web build in `apps/mobile`; the placeholder README there has the plan.
- Use `@hl/api-client` with Bearer tokens kept in the platform keystore (Capacitor Secure
  Storage), not cookies. Call the API domain directly; `CORS_ORIGINS` must then list
  `capacitor://localhost` and `https://localhost`.
- Background audio: the Media Session integration in `AudioProvider` maps onto the native media
  controls; add `@capacitor-community/background-mode` or a native audio plugin for screen-off
  playback.
- Push notifications: the schema and `VAPID_*` settings cover web push; use FCM for Android and
  store device tokens alongside the web subscriptions.
- Offline packs: IndexedDB works in the WebView unchanged. For very large packs, move to the
  Capacitor Filesystem API behind the existing `local-db` interface.
- Deep links: the same `assetlinks.json` serves App Links for the Capacitor app.

## Free audio (no paid keys)

- **Hadith and dua narration** uses Microsoft Edge "Read aloud" neural voices (`TTS_PROVIDER=edge`):
  Arabic (Hamed, Shakir, Bassel, Zariyah), Urdu (Asad, Uzma) and English (Ryan, Guy, Sonia, Aria).
  The API server must reach `speech.platform.bing.com` (WebSocket over 443). This is the service
  the Edge browser uses; it has no published terms for server use and may change without notice,
  so every failure falls through: Edge → Piper (when configured) → `200 {fallback: "browser_tts"}`,
  and the reader's device reads the text. The endpoint never answers 500.
- Each passage is made once per language and voice and kept in storage (R2 or `STORAGE_DIR`);
  repeat requests are served from that copy (`Cache-Control: immutable`). Guests may listen;
  generation is limited to 30 requests a minute per address.
- **Quran recitation** streams in the reader's browser from EveryAyah.com, falling back to the
  Islamic Network CDN (`cdn.islamic.network`); nothing goes through the server. The CSP allows
  both in `media-src`, and the service worker leaves those requests to the browser's own cache.
