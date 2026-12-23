# apps/mobile (v3 placeholder)

The Android app ships in v3 and talks to the **same `/v1` API and database** as the web app,
with no schema changes.

Plan:

1. **First Play Store listing: TWA** (Bubblewrap / PWABuilder) wrapping the installed PWA.
   The web app serves `/.well-known/assetlinks.json` (Digital Asset Links) once
   `ANDROID_PACKAGE` and `ANDROID_CERT_SHA256` are set (404 until then). The manifest already
   meets the TWA requirements; see `docs/mobile-ux.md`.
2. **v3 proper: Capacitor** around the same web build, adding push notifications,
   background audio and native share. Uses `packages/api-client` with Bearer + refresh tokens.
3. **Flutter** only if native performance becomes a blocker.

Play Console has a one-time US$25 registration fee.
