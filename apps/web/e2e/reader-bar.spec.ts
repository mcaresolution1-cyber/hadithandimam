import { expect, test, type Page } from '@playwright/test';

/** The reader's tools: in the top bar on wide screens, in the bottom toolbar on phones. */
const readerTools = (page: Page) =>
  page.locator('.reader-bar__tools:visible, .reader-toolbar:visible');

/*
 * The reader bar: where you are, how far you have read, the contents drawer, scroll memory per
 * chapter and the per-language text sizes. Hadith 1500 is the third of six in its chapter.
 */
test.describe('reader bar', () => {
  test('a hadith shows its place in the chapter and its progress', async ({ page }) => {
    await page.goto('/en/hadith/1500');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hadith 3');
    await expect(page.locator('.reader-bar__status')).toHaveText('Hadith 3 of 6');
    await expect(page.getByRole('progressbar', { name: 'Reading progress' })).toHaveAttribute(
      'aria-valuenow',
      '50',
    );
    await page.getByRole('link', { name: 'Read the whole chapter' }).click();
    await expect(page).toHaveURL(/\/en\/book\/al-kafi\/2\/\d+\/\d+#h-3$/);
    await expect(page.locator('.reader-bar__status')).toHaveText('6 hadith');
  });

  test('the contents drawer lists chapters, filters, and opens one', async ({ page }) => {
    await page.goto('/en/hadith/1500');
    await readerTools(page).getByRole('button', { name: 'Contents' }).click();
    const drawer = page.getByRole('dialog', { name: 'Contents' });
    await expect(drawer.locator('[aria-current="page"]')).toContainText('Purely Sincere');
    await drawer.getByRole('searchbox').fill('clay');
    const first = drawer.locator('.jump__item').first();
    const name = (await first.locator('span').first().innerText()).trim();
    expect(name.toLowerCase()).toContain('clay');
    await first.click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    await expect(drawer).toBeHidden();
  });

  test('a chapter remembers where you were', async ({ page }) => {
    await page.goto('/en/book/al-kafi/1/2/1');
    await expect(page.locator('main .hl-hadith-card').nth(3)).toBeVisible();
    await page.evaluate(() => window.scrollTo({ top: 1500 }));
    await page.waitForTimeout(400);
    await page.goto('/en/library');
    await page.goto('/en/book/al-kafi/1/2/1');
    await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBeGreaterThan(1000);
  });

  test('text sizes per language and line spacing apply at once', async ({ page }) => {
    await page.goto('/en/hadith/1500');
    await readerTools(page).getByRole('button', { name: 'View' }).click();
    await page.getByText('Size per language, line spacing').click();
    // iOS-style sliders: keyboard steps of 0.05 from the minimum.
    const setTo = async (name: string, steps: number) => {
      const s = page.getByRole('slider', { name, exact: true });
      await s.focus();
      await s.press('Home');
      for (let i = 0; i < steps; i++) await s.press('ArrowRight');
    };
    await setTo('English', 14); // 0.7 → 1.4
    await setTo('Line spacing', 9); // 0.85 → 1.3
    const vars = await page.evaluate(() => {
      const s = document.documentElement.style;
      return [s.getPropertyValue('--hl-scale-en'), s.getPropertyValue('--hl-leading')];
    });
    expect(vars).toEqual(['1.4', '1.3']);
    // Kept across pages (cookie), without a reload.
    await page.keyboard.press('Escape');
    await page.goto('/en/hadith/1501');
    expect(
      await page.evaluate(() => document.documentElement.style.getPropertyValue('--hl-scale-en')),
    ).toBe('1.4');
  });
});
