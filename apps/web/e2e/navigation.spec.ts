import { expect, test, type Page } from '@playwright/test';

/*
 * The app moves between pages without reloading the document: the shell (sidebar, bottom bar,
 * audio player) stays mounted. A marker on window survives only client-side navigations, and the
 * nav element is tagged so a re-created one is caught too.
 */
async function arm(page: Page) {
  await page.evaluate(() => {
    (window as unknown as { __hlMarker: number }).__hlMarker = 42;
    document.querySelectorAll('nav').forEach((n) => n.setAttribute('data-e2e-same', '1'));
  });
}
async function expectSameDocument(page: Page, where: string) {
  const marker = await page.evaluate(
    () => (window as unknown as { __hlMarker?: number }).__hlMarker,
  );
  expect(marker, `document reloaded at ${where}`).toBe(42);
  const navs = await page.locator('nav[data-e2e-same="1"]').count();
  expect(navs, `navigation re-created at ${where}`).toBeGreaterThan(0);
}

test('desktop: Home → Library → book → … → Settings without a reload', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'the sidebar path is desktop; the phone path is below');
  test.setTimeout(90_000);
  let loads = 0;
  page.on('load', () => loads++);
  await page.goto('/en');
  await arm(page);
  const side = page.getByRole('navigation', { name: 'Main' }).first();
  const step = async (name: string, click: () => Promise<void>, url: RegExp) => {
    await click();
    await expect(page).toHaveURL(url);
    await expectSameDocument(page, name);
  };
  await step(
    'library',
    () => side.getByRole('link', { name: 'Library' }).click(),
    /\/en\/library$/,
  );
  await step(
    'book',
    () => page.locator('a.hl-book[href="/en/book/al-kafi"]').first().click(),
    /\/en\/book\/al-kafi$/,
  );
  await step(
    'volume',
    () => page.locator('a[href="/en/book/al-kafi/1"]').first().click(),
    /\/en\/book\/al-kafi\/1$/,
  );
  await step(
    'chapter',
    () => page.locator('a.hl-row[href^="/en/book/al-kafi/1/"]').first().click(),
    /\/en\/book\/al-kafi\/1\/\d+\/\d+$/,
  );
  await step(
    'hadith',
    () => page.locator('a.hl-hadith-card__no').first().click(),
    /\/en\/hadith\/\d+$/,
  );
  const first = page.url();
  await page.getByRole('link', { name: /next/i }).first().click();
  await page.waitForURL((u) => u.href !== first && /\/en\/hadith\/\d+$/.test(u.pathname));
  await expectSameDocument(page, 'next hadith');
  await step('quran', () => side.getByRole('link', { name: 'Quran' }).click(), /\/en\/quran$/);
  await step('search', () => side.getByRole('link', { name: 'Search' }).click(), /\/en\/search$/);
  await step('ask', () => side.getByRole('link', { name: 'Ask' }).click(), /\/en\/ask$/);
  await step(
    'explore',
    () => side.getByRole('link', { name: 'Explore' }).click(),
    /\/en\/explore$/,
  );
  await step(
    'dictionary',
    () =>
      page
        .getByRole('link', { name: /Dictionary/ })
        .first()
        .click(),
    /\/en\/dictionary$/,
  );
  await step('profile', () => side.getByRole('link', { name: 'Profile' }).click(), /\/en\/me$/);
  await step(
    'settings',
    () => side.getByRole('link', { name: 'Settings' }).click(),
    /\/en\/settings$/,
  );
  // The search form submits client-side too.
  await side.getByRole('link', { name: 'Search' }).click();
  await page.getByRole('searchbox').first().fill('prayer');
  await page.getByRole('searchbox').first().press('Enter');
  await expect(page).toHaveURL(/\/en\/search\?q=prayer/);
  await expectSameDocument(page, 'search submit');
  // Switching language keeps the page.
  await side.getByRole('group', { name: 'Language' }).getByRole('link', { name: 'اردو' }).click();
  await expect(page).toHaveURL(/\/ur\/search\?/);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  expect(loads).toBe(1);
});

test('phone: bottom bar and top bar navigate without a reload', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone layout');
  await page.goto('/en');
  await arm(page);
  const bottom = page.getByRole('navigation', { name: 'Main' }).last();
  for (const [name, url] of [
    ['Library', /\/en\/library$/],
    ['Search', /\/en\/search$/],
    ['Ask', /\/en\/ask$/],
    ['Profile', /\/en\/me$/],
    ['Home', /\/en$/],
  ] as const) {
    await bottom.getByRole('link', { name }).click();
    await expect(page).toHaveURL(url);
    await expectSameDocument(page, name);
  }
  await page.getByRole('banner').getByRole('link', { name: 'Explore' }).click();
  await expect(page).toHaveURL(/\/en\/explore$/);
  await page.getByRole('banner').getByRole('link', { name: 'Settings' }).click();
  await expect(page).toHaveURL(/\/en\/settings$/);
  await expectSameDocument(page, 'settings');
});

test('changing the Quran script re-renders without a reload', async ({ page }) => {
  await page.goto('/en/quran/1');
  await arm(page);
  await page
    .getByRole('button', { name: /view|reading/i })
    .first()
    .click();
  const indopak = page
    .getByRole('button', { name: /Indo-Pak/i })
    .or(page.getByRole('radio', { name: /Indo-Pak/i }));
  await indopak.first().click();
  await expect.poll(() => page.evaluate(() => document.cookie.includes('indopak'))).toBe(true);
  await page.waitForLoadState('networkidle');
  await expectSameDocument(page, 'quran script');
});

test('/me/settings goes to Settings', async ({ page }) => {
  await page.goto('/en/me/settings');
  await expect(page).toHaveURL(/\/en\/settings$/);
});
