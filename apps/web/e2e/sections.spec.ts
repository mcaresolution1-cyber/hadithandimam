import { expect, test } from '@playwright/test';

/*
 * Sections the QA pass found empty or missing: duas (seeded from Zad al-Maad), the PDF library
 * and the narrators directory, reached from Explore and from a hadith's chain.
 */
test.describe('duas, PDFs and narrators', () => {
  test('duas list in book order and a dua opens with its source', async ({ page }) => {
    await page.goto('/en/duas');
    const rows = page.locator('main .hl-row');
    expect(await rows.count()).toBeGreaterThan(30);
    await page.getByRole('link', { name: /Dua al-Sabah/ }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dua al-Sabah');
    await expect(page.locator('main p[lang="ar"]').first()).toContainText('دعاء الصباح');
    await expect(page.getByText(/MIT/)).toBeVisible();
    await page.getByRole('link', { name: /Zad al-Maad · page 382/ }).click();
    await expect(page).toHaveURL(/\/en\/book\/zad-al-maad\/1\/page\/382/);
  });

  test('ziyarat filter', async ({ page }) => {
    await page.goto('/en/duas?category=ziyarat');
    await expect(page.getByRole('link', { name: /Ziyarat al-Jamiʿa al-Saghira/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /Dua al-Sabah/ })).toHaveCount(0);
  });

  test('the PDF library lists PDFs that open in the reader', async ({ page }) => {
    await page.goto('/en/pdfs');
    const first = page.locator('main .hl-row a, main a.hl-row').first();
    await expect(first).toBeVisible();
    await first.click();
    await expect(page).toHaveURL(/\/en\/pdf\/\d+/);
  });

  test('narrators: search a name, open its hadith, and arrive from a chain', async ({ page }) => {
    await page.goto('/en/narrators');
    await expect(page.getByText(/not yet identified/)).toBeVisible();
    const box = page.getByRole('searchbox', { name: /Search a name/ });
    await box.fill('زرارة');
    await box.press('Enter');
    await expect(page).toHaveURL(/q=/);
    await page
      .getByRole('link', { name: /^زرارة/ })
      .first()
      .click();
    await expect(page.getByText(/In the chains of [\d,]+ hadith/)).toBeVisible();
    await page.locator('main .hl-row a, main a.hl-row').first().click();
    await expect(page).toHaveURL(/\/en\/hadith\/\d+/);

    // A chain name links to the directory; chain words such as عنه do not.
    await page.goto('/en/hadith/2');
    const chip = page.locator('main ol a.hl-chip').first();
    await chip.click();
    await expect(page).toHaveURL(/\/en\/narrators\?name=/);
    await expect(page.getByText(/In the chains of [\d,]+ hadith/)).toBeVisible();
  });
});
