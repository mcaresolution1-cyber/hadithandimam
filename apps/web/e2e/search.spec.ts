import { expect, test } from '@playwright/test';
import { pick } from './pick';

test.describe('search', () => {
  test('search from home, open a hit, scope and filter, recent searches', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(page.url() + ' ' + e.message.slice(0, 40)));
    await page.goto('/en', { waitUntil: 'networkidle' });
    const box = page.getByRole('searchbox', { name: 'Search' });
    await box.fill('الْعَقْلُ');
    await box.press('Enter');
    await expect(page).toHaveURL(/\/en\/search\?q=/);
    await expect(page.getByRole('heading', { name: 'Hadith', level: 2 })).toBeVisible();
    const marks = page.locator('.search-hit mark');
    await expect(marks.first()).toBeVisible();

    // Scope chip keeps the query and pages through one group.
    await page.getByRole('link', { name: 'Hadith', exact: true }).click();
    await expect(page).toHaveURL(/scope=hadith/);
    await expect(page.locator('.search-hit')).toHaveCount(20);

    // Grade filter.
    await page.getByText('Filters').click();
    await pick(page, 'Grade', 'Sahih');
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page).toHaveURL(/grade=sahih/);
    const badges = page.locator('.search-hit .hl-badge');
    await expect(badges.first()).toHaveText(/Sahih/);

    // A hit opens the hadith.
    await page.locator('.search-hit__link').first().click();
    await expect(page).toHaveURL(/\/en\/hadith\/\d+$/);

    // Recent searches on this device.
    await page.goto('/en/search', { waitUntil: 'networkidle' });
    await expect(page.getByRole('link', { name: 'الْعَقْلُ' })).toBeVisible();
    await page.getByRole('button', { name: 'Clear recent searches' }).click();
    await expect(page.getByRole('link', { name: 'الْعَقْلُ' })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('no results and Urdu interface', async ({ page }) => {
    await page.goto('/en/search?q=zzqqxxnotaword');
    await expect(page.locator('.hl-empty__title:visible', { hasText: 'No results' })).toBeVisible();
    await page.goto(`/ur/search?q=${encodeURIComponent('نماز')}`);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.getByRole('heading', { name: 'قرآن', level: 2 })).toBeVisible();
  });
});
