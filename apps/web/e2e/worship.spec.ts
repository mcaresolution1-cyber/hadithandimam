import { expect, test } from '@playwright/test';

/*
 * The worship tools from the mobile blueprint: Today, prayer times (Ja'fari, on the device),
 * Qibla, the Hijri calendar, tasbih and amaal; and the reader's isnad setting and end card.
 */
const KARACHI = { name: 'Karachi', lat: 24.8607, lng: 67.0011, tz: 'Asia/Karachi' };

test.describe('worship tools', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript((place) => {
      if (!localStorage.getItem('hl:worship'))
        localStorage.setItem(
          'hl:worship',
          JSON.stringify({ place, method: 'leva', hijriOffset: 0 }),
        );
    }, KARACHI);
  });

  test('Today shows the Hijri date, next prayer and the daily tools', async ({ page }) => {
    await page.goto('/en');
    await expect(page.locator('.today__hijri')).toHaveText(/\d+ \w+ 14\d\d AH/);
    await expect(page.locator('.today-card--prayer')).toContainText('Karachi');
    for (const name of ['Prayer', 'Qibla', 'Calendar', 'Tasbih'])
      await expect(
        page.getByRole('navigation', { name: 'Daily tools' }).getByRole('link', { name }),
      ).toBeVisible();
  });

  test('prayer times list six times with a countdown, and switch method', async ({ page }) => {
    await page.goto('/en/prayer');
    const rows = page.locator('.prayer-list .prayer-row');
    await expect(rows).toHaveCount(6);
    const fajr = await rows.first().locator('.prayer-row__time').textContent();
    await expect(page.locator('.prayer-hero')).toContainText(/\d{2}:\d{2}:\d{2}/);
    await page.getByRole('button', { name: 'Prayer settings' }).click();
    await page.getByRole('option', { name: /University of Tehran/ }).click();
    await expect(rows.first().locator('.prayer-row__time')).not.toHaveText(fajr!);
  });

  test('a place can be chosen from the city list', async ({ page }) => {
    await page.addInitScript(() => localStorage.removeItem('hl:worship'));
    await page.goto('/en/qibla');
    // With no place yet, the city list is on the page itself.
    const main = page.locator('#main');
    await main.getByRole('searchbox', { name: 'City' }).fill('Luck');
    await main.getByRole('option', { name: /Lucknow/ }).click();
    await expect(page.getByRole('button', { name: 'City: Lucknow' })).toBeVisible();
    await expect(page.locator('.qibla-deg')).toHaveText(/° from true north/);
    await expect(page.getByText('Imam Husayn, Karbala')).toBeVisible();
  });

  test('calendar shows the month with occasions and moves between months', async ({ page }) => {
    await page.goto('/en/calendar');
    await expect(page.locator('.cal-day[aria-current="date"]')).toHaveCount(1);
    const title = await page.locator('.cal-head h2').textContent();
    await page.getByRole('button', { name: 'Next month' }).click();
    await expect(page.locator('.cal-head h2')).not.toHaveText(title!);
    await expect(page.locator('.occasion-row').first()).toBeVisible();
  });

  test('tasbih of Sayyida Zahra moves from takbir to tahmid after 34', async ({ page }) => {
    await page.goto('/en/tasbih');
    await expect(page.locator('.tasbih-source')).toContainText('thirty-four');
    await page.getByRole('button', { name: 'Reset' }).click();
    for (let i = 0; i < 34; i++) await page.locator('.tasbih-pad').click();
    await expect(page.locator('.tasbih-pad__ar')).toHaveText('الْحَمْدُ لِلّٰه');
    await expect(page.locator('.tasbih-pad__total')).toHaveText('34 of 100');
  });

  test('amaal links each month to its Zad al-Maad chapter', async ({ page }) => {
    await page.goto('/en/amaal');
    await expect(page.locator('.amaal-month')).toHaveCount(13);
    await expect(page.locator('.amaal-now')).toHaveCount(1);
    await page.locator('#month-9').getByRole('link').first().click();
    await expect(page).toHaveURL(/\/en\/book\/zad-al-maad\/1\/1\/6$/);
  });
});

test.describe('reader', () => {
  test('isnad can be hidden, and a chapter ends with the next chapter', async ({ page }) => {
    await page.goto('/en/book/al-kafi/1/2/1');
    await expect(page.locator('details.hl-isnad').first()).toBeVisible();
    await page
      .locator('.reader-bar__tools:visible, .reader-toolbar:visible')
      .getByRole('button', { name: 'View' })
      .click();
    await page.getByRole('button', { name: 'Hide', exact: true }).click();
    await expect(page.locator('details.hl-isnad').first()).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(page.locator('.next-card')).toContainText('Next chapter');
  });

  test('tapping a translation hides the bars, tapping again brings them back', async ({ page }) => {
    await page.goto('/en/book/al-kafi/1/2/1');
    const tr = page.locator('.hl-hadith-card [lang="en"]').first();
    const html = page.locator('html');
    // Bring it into view first: scrolling down hides the bars on its own.
    await tr.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const hidden = () => html.evaluate((h) => h.hasAttribute('data-immersive'));
    const before = await hidden();
    await tr.click();
    await expect.poll(hidden).toBe(!before);
    await tr.click();
    await expect.poll(hidden).toBe(before);
  });

  test('Quran: go to an ayah', async ({ page }) => {
    await page.goto('/en/quran/2');
    await page.getByLabel('Ayah number').fill('255');
    await page.getByRole('button', { name: 'Go' }).click();
    await expect(page).toHaveURL(/#ayah-255$/);
    await expect(page.locator('#ayah-255')).toBeInViewport();
  });
});
