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

test('desktop: Today → Library → book → … → Settings without a reload', async ({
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
  // Five fixed tabs; tabs with more than one screen switch with the section tabs.
  const sections = page.getByRole('navigation', { name: 'Sections' });
  await step('worship', () => side.getByRole('link', { name: 'Worship' }).click(), /\/en\/quran$/);
  await step(
    'duas',
    () => sections.getByRole('link', { name: 'Duas & Ziyarat' }).click(),
    /\/en\/duas$/,
  );
  await step('amaal', () => sections.getByRole('link', { name: 'Amaal' }).click(), /\/en\/amaal$/);
  await step('search', () => side.getByRole('link', { name: 'Search' }).click(), /\/en\/search$/);
  await step('ask', () => sections.getByRole('link', { name: 'Ask' }).click(), /\/en\/ask$/);
  await step(
    'dictionary',
    () => sections.getByRole('link', { name: 'Dictionary' }).click(),
    /\/en\/dictionary$/,
  );
  await step('today', () => side.getByRole('link', { name: 'Today' }).click(), /\/en$/);
  await step(
    'prayer',
    () => page.getByRole('link', { name: 'Prayer', exact: true }).first().click(),
    /\/en\/prayer$/,
  );
  await step(
    'tasbih',
    () =>
      page
        .getByRole('navigation', { name: 'Sections' })
        .getByRole('link', { name: 'Tasbih' })
        .click(),
    /\/en\/tasbih$/,
  );
  await step('me', () => side.getByRole('link', { name: 'Me' }).click(), /\/en\/me$/);
  await step(
    'settings',
    () => side.getByRole('link', { name: 'Settings' }).click(),
    /\/en\/settings$/,
  );
  // The search form submits client-side too.
  await side.getByRole('link', { name: 'Search' }).click();
  // The search page streams in after its skeleton: type into its own box once it is there.
  const box = page.locator('main').getByRole('searchbox').first();
  await box.fill('prayer');
  await box.press('Enter');
  await expect(page).toHaveURL(/\/en\/search\?q=prayer/);
  await expectSameDocument(page, 'search submit');
  // Switching language keeps the page.
  await side.getByRole('group', { name: 'Language' }).getByRole('link', { name: 'اردو' }).click();
  await expect(page).toHaveURL(/\/ur\/search\?/);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  expect(loads).toBe(1);
});

test('phone: the five tabs navigate without a reload', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone layout');
  await page.goto('/en');
  await arm(page);
  const bottom = page.getByRole('navigation', { name: 'Main' }).last();
  // The tab bar holds exactly the five tabs.
  await expect(bottom.getByRole('link')).toHaveText([
    'Today',
    'Library',
    'Worship',
    'Search',
    'Me',
  ]);
  for (const [name, url] of [
    ['Library', /\/en\/library$/],
    ['Worship', /\/en\/quran$/],
    ['Search', /\/en\/search$/],
    ['Me', /\/en\/me$/],
    ['Today', /\/en$/],
  ] as const) {
    await bottom.getByRole('link', { name }).click();
    await expect(page).toHaveURL(url);
    await expectSameDocument(page, name);
  }
  // Language stays within reach in the top bar, and everything else is under Me.
  await expect(page.getByRole('banner').getByRole('link', { name: 'اردو' })).toBeVisible();
  await bottom.getByRole('link', { name: 'Me' }).click();
  await page.locator('#main').getByRole('link', { name: 'All sections' }).click();
  await expect(page).toHaveURL(/\/en\/explore$/);
  await expectSameDocument(page, 'explore');
  // While on a screen that belongs to Me, the Me tab stays selected.
  await expect(bottom.getByRole('link', { name: 'Me' })).toHaveAttribute('aria-current', 'page');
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
