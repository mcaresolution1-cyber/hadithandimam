import { expect, test } from '@playwright/test';

test.describe('first run', () => {
  test('welcome slides, choose a language, set preferences, then home', async ({ page }) => {
    await page.goto('/en');
    await page.getByRole('link', { name: 'New here? Set up your reading' }).click();
    await expect(page).toHaveURL(/\/en\/welcome$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'The hadith of the Ahl al-Bayt, in one place.',
    );
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('heading', { name: 'Choose your language' })).toBeFocused();

    // Choosing Urdu switches the interface (right-to-left) and goes on to preferences.
    await page.locator('#main').getByRole('link', { name: 'اردو' }).click();
    await expect(page).toHaveURL(/\/ur\/welcome\?step=4$/);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.getByRole('heading', { name: 'مطالعے کی ترجیحات' })).toBeVisible();
    await page.getByRole('button', { name: 'پڑھنا شروع کریں' }).click();
    await expect(page).toHaveURL(/\/ur$/);
    // Done: the home page stops offering it.
    await expect(page.getByRole('link', { name: /نئے ہیں/ })).toHaveCount(0);
  });

  test('skip ends onboarding; a guest sees how to get notifications', async ({ page }) => {
    await page.goto('/en/welcome');
    await page.getByRole('button', { name: 'Skip' }).click();
    await expect(page).toHaveURL(/\/en$/);
    await expect(page.getByRole('link', { name: 'New here? Set up your reading' })).toHaveCount(0);
    await page.goto('/en/me/notifications');
    await expect(page.getByText('Sign in to see your notifications')).toBeVisible();
  });
});
