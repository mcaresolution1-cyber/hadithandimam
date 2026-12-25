import { expect, test } from '@playwright/test';

test.describe('PWA', () => {
  test.skip(({ isMobile }) => isMobile, 'one run is enough: the service worker is the same');

  test('manifest, icons and service worker', async ({ page, request }) => {
    const m = await (await request.get('/ur/manifest.webmanifest')).json();
    expect(m).toMatchObject({
      lang: 'ur',
      dir: 'rtl',
      display: 'standalone',
      start_url: '/ur?source=pwa',
    });
    for (const i of m.icons) expect((await request.get(i.src)).status()).toBe(200);
    await page.goto('/en');
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
      'href',
      '/en/manifest.webmanifest',
    );
    const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
    expect(scope).toMatch(/\/$/);
  });

  test('download a volume, then read it offline', async ({ page, context }) => {
    test.setTimeout(180_000);
    await page.goto('/en/book/al-kafi');
    await page.evaluate(async () => navigator.serviceWorker.ready);
    await page.reload({ waitUntil: 'networkidle' }); // now controlled by the worker
    expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

    await page
      .getByRole('button', { name: /^Download/ })
      .first()
      .click();
    await expect(page.getByRole('button', { name: /Downloaded/ }).first()).toBeVisible({
      timeout: 90_000,
    });

    // Find a chapter and hadith deep in the pack that this browser never opened.
    const pick = await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((res, rej) => {
        const r = indexedDB.open('hadith-library');
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
      const packs = await new Promise<
        {
          data: {
            book: { volumes: { number: number; sections: { id: number; number: number }[] }[] };
            chapters: {
              sectionId: number;
              volume: number;
              number: number;
              hadith: { id: number }[];
            }[];
          };
        }[]
      >((res) => {
        const q = db.transaction('packs').objectStore('packs').get('al-kafi:1');
        q.onsuccess = () => res([q.result]);
      });
      const d = packs[0]!.data;
      const c = d.chapters.filter((x) => x.hadith.length > 0)[20]!;
      const sec = d.book.volumes
        .find((v) => v.number === c.volume)!
        .sections.find((s) => s.id === c.sectionId)!;
      return {
        path: `/en/book/al-kafi/${c.volume}/${sec.number}/${c.number}`,
        hadith: c.hadith[0]!.id,
        count: c.hadith.length,
      };
    });

    // Offline, navigate the way a link does (page.goto can resolve without navigating while
    // Playwright emulates offline with a service worker in control).
    const go = async (path: string) => {
      await page.evaluate((p) => (window.location.href = p), path);
      await page.waitForURL(`**${path}`);
      await page.waitForLoadState('load');
    };
    await context.setOffline(true);
    await go(pick.path);
    await expect(page.getByText('Reading offline')).toBeVisible();
    await expect(page.locator('.hl-hadith-card')).toHaveCount(pick.count);
    await expect(page.locator('.pwa-offline')).toContainText('Offline'); // banner
    await expect(page).not.toHaveTitle(/^Offline/);

    await go(`/en/hadith/${pick.hadith}`);
    await expect(page.locator('.hl-hadith-card')).toHaveCount(1);

    await go('/en/narrator/1');
    await expect(page.getByText("This page isn't saved on this device yet.")).toBeVisible();
    await expect(page.getByRole('link', { name: /Al-Kafi/ }).first()).toBeVisible();

    await context.setOffline(false);
    await page.goto('/en/me/downloads');
    await expect(
      page
        .getByTestId('downloads')
        .getByRole('link', { name: /Al-Kafi/ })
        .first(),
    ).toBeVisible();
    const del = page.getByRole('button', { name: /^Delete: / });
    await expect(del).toHaveCount(8); // Al-Kafi downloads volume by volume
    for (let n = 8; n > 0; n--) {
      await del.first().click();
      await expect(del).toHaveCount(n - 1);
    }
    await expect(page.getByText('No downloads')).toBeVisible();
  });
});

test('security headers on pages', async ({ request }) => {
  const res = await request.get('/en');
  const h = res.headers();
  expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(h['content-security-policy']).toContain("object-src 'none'");
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(h['x-powered-by']).toBeUndefined();
});

test('the /api proxy stays under /v1 and passes the API through', async ({ request }) => {
  const s = await request.get('/api/v1/session');
  expect(s.status()).toBe(200);
  expect(await s.json()).toEqual({ user: null });
  expect((await request.get('/api/v1/%2e%2e/health')).status()).toBe(404);
  // API errors keep their status and body.
  const missing = await request.get('/api/v1/hadith/999999999');
  expect(missing.status()).toBe(404);
  expect((await missing.json()).error).toBeTruthy();
});

test('Me has an Install app card: one tap where the browser offers it, otherwise the steps', async ({
  page,
}) => {
  await page.goto('/en/me');
  const card = page.getByTestId('install-app');
  await expect(card).toBeVisible();
  // The floating install card is not shown twice on this page.
  await expect(page.locator('.pwa-card[role=dialog]')).toHaveCount(0);
  // Headless Chromium never offers installing, so the button shows how to do it by hand.
  await card.getByRole('button', { name: 'Install' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: /Add to Home|install icon|menu/ }),
  ).toBeVisible();

  // Inside the installed app the card is hidden.
  await page.emulateMedia({ media: 'screen' });
  await page.addInitScript(() => {
    const mm = window.matchMedia.bind(window);
    window.matchMedia = (q: string) =>
      q === '(display-mode: standalone)' ? ({ ...mm(q), matches: true } as MediaQueryList) : mm(q);
  });
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByTestId('install-app')).toHaveCount(0);
});

test('Get app: one tap opens the browser install dialog where it is offered, otherwise the steps', async ({
  page,
  isMobile,
}) => {
  const id = isMobile ? 'get-app-bar' : 'get-app-side';
  await page.goto('/en');
  const button = page.getByTestId(id);
  await expect(button).toBeVisible();

  // No offer (headless Chromium never makes one): the steps open, and Escape closes them.
  await button.click();
  const steps = page
    .getByRole('dialog', { name: 'Install app' })
    .filter({ hasText: /install|Home/ });
  await expect(steps.last()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.install-pop')).toHaveCount(0);

  // With the browser's offer (as Chrome, Edge and Samsung Internet make it), the tap opens the
  // browser's own install dialog; accepting it hides the button.
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt') as Event & Record<string, unknown>;
    (window as unknown as { prompted: number }).prompted = 0;
    e.prompt = async () => {
      (window as unknown as { prompted: number }).prompted++;
    };
    e.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(e);
  });
  await button.click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { prompted: number }).prompted))
    .toBe(1);
  await expect(page.locator('.install-pop')).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await expect(page.getByTestId(id)).toHaveCount(0);
});
