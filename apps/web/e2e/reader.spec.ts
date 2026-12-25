import { expect, test } from '@playwright/test';

test.describe('reader', () => {
  test('home → library → Al-Kafi → volume → chapter → hadith', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`${page.url()}: ${e.message}`));
    await page.goto('/en');
    await expect(page.getByRole('heading', { name: 'Hadith of the day' })).toBeVisible();

    await page.goto('/en/library/hadith');
    await page
      .getByRole('link', { name: /Al-Kafi/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/en\/book\/al-kafi$/);
    await page
      .getByRole('link', { name: /Vol\. 1\b/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/en\/book\/al-kafi\/1$/);
    await page.locator('details a').first().click();
    await expect(page).toHaveURL(/\/en\/book\/al-kafi\/1\/\d+\/\d+$/);
    await page.locator('.hl-hadith-card__no').first().click();
    await expect(page).toHaveURL(/\/en\/hadith\/\d+$/);
    await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Hadith \d+$/);
    await expect(page.locator('.reader-bar__status')).toHaveText(/^Hadith \d+ of \d+$/);
    expect(errors).toEqual([]);
  });

  test('language toggles hide translations without reloading', async ({ page }) => {
    await page.goto('/en/hadith/1');
    const en = page.locator('[data-tr-lang="en"]').first();
    await expect(en).toBeVisible();
    await page.getByRole('button', { name: 'View' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'English' }).click();
    await expect(en).toBeHidden();
    await expect(page.locator('html')).not.toHaveAttribute('data-langs', /en/);
    // The choice is kept in a cookie and applied server-side on the next load.
    await page.reload();
    await expect(page.locator('[data-tr-lang="en"]').first()).toBeHidden();
  });

  test('arrow keys move between hadith, mirrored in RTL', async ({ page, isMobile }) => {
    test.skip(isMobile, 'keyboard');
    await page.goto('/en/hadith/2', { waitUntil: 'networkidle' });
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(/\/en\/hadith\/3$/);
    await page.goto('/ar/hadith/2', { waitUntil: 'networkidle' });
    await page.keyboard.press('ArrowLeft');
    await expect(page).toHaveURL(/\/ar\/hadith\/3$/);
  });

  test('bookmark is kept on the device and listed in continue reading', async ({ page }) => {
    await page.goto('/en/hadith/1');
    await page.getByRole('button', { name: 'Bookmark' }).first().click();
    await expect(page.getByRole('button', { name: 'Bookmark' }).first()).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.goto('/en');
    await expect(page.getByRole('heading', { name: 'Continue reading' })).toBeVisible();
  });

  test('Urdu and Arabic pages are right-to-left; unknown ids are 404', async ({
    page,
    request,
  }) => {
    await page.goto('/ur/quran/1');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('#ayah-7')).toBeVisible();
    expect((await request.get('/en/hadith/99999999')).status()).toBe(404);
    expect((await request.get('/en/book/no-such-book')).status()).toBe(404);
  });

  test('a text volume without a table of contents is read by page', async ({ page }) => {
    await page.goto('/en/book/kamal-al-din-text/2');
    await expect(page.getByRole('navigation', { name: 'Pages' }).getByRole('link')).not.toHaveCount(
      0,
    );
    await page.getByRole('link', { name: 'Start reading' }).click();
    await expect(page).toHaveURL(/\/en\/book\/kamal-al-din-text\/2\/page\/1$/);
    await expect(page.locator('main')).toContainText(/[\u0600-\u06FF]{3}/);
  });
});
