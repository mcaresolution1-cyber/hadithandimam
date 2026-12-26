import { expect, test } from '@playwright/test';

/** Rawalpindi, as the reader would choose it, so prayer times and eclipses are for one place. */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    // Seed once: later loads keep what the test changed.
    if (localStorage.getItem('hl:worship')) return;
    localStorage.setItem(
      'hl:worship',
      JSON.stringify({
        place: { name: 'Rawalpindi', lat: 33.6, lng: 73.05, tz: 'Asia/Karachi' },
        method: 'leva',
        hijriOffset: 0,
        adhanAlerts: false,
        occasionAlerts: false,
      }),
    );
    localStorage.setItem('hl:onboarded', '1');
  });
});

test.describe('prayer record', () => {
  // Midday in Rawalpindi: Fajr and Dhuhr have begun, Maghrib has not.
  test.use({ timezoneId: 'Asia/Karachi' });

  test('ticks a prayer, shows rak’ahs for home and travel, and the time left with its ruling', async ({
    page,
  }) => {
    await page.clock.setFixedTime(new Date('2026-12-26T08:00:00Z'));
    await page.goto('/en/prayer');
    await expect(page.getByTestId('rakah-dhuhr')).toHaveText("4 rak'ahs");

    const win = page.getByTestId('prayer-window');
    await expect(win).toContainText('Time for Dhuhr');
    await expect(win).toContainText('Qadha at sunset');
    await expect(win.getByRole('link', { name: /ruling 717/ })).toHaveAttribute(
      'href',
      'https://www.sistani.org/english/book/48/2209/',
    );

    const fajr = page.getByTestId('prayed-fajr');
    await fajr.click();
    await expect(fajr).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('prayed-maghrib')).toBeDisabled();
    await expect(page.locator('.week-dots li').last().locator('i[data-on]')).toHaveCount(1);

    await page.getByRole('button', { name: 'Travelling (qaṣr)' }).click();
    await expect(page.getByTestId('rakah-dhuhr')).toHaveText("2 rak'ahs");
    await expect(page.getByTestId('rakah-maghrib')).toHaveText("3 rak'ahs");

    // Kept after a reload, on this device.
    await page.reload();
    await expect(page.getByTestId('prayed-fajr')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('rakah-isha')).toHaveText("2 rak'ahs");
    await expect(page.getByTestId('ayat-link')).toContainText('August 2, 2027');
  });
});

test('qadha: estimate a year, add it, and count one made up', async ({ page }) => {
  await page.goto('/en/qadha');
  await expect(page.getByTestId('qadha-total')).toHaveText('0');
  await page.getByLabel('Missed from').fill('2025-01-01');
  await page.getByLabel('Until').fill('2025-12-31');
  await page.getByLabel('Days excused').fill('65');
  await expect(page.getByTestId('qadha-estimate')).toHaveText('300 days · 1,500 prayers');
  await page.getByRole('button', { name: 'Add to my count' }).click();
  await expect(page.getByTestId('qadha-total')).toHaveText('1,500');
  await page.getByRole('button', { name: 'I made up one Fajr' }).click();
  await expect(page.getByTestId('qadha-fajr')).toContainText('299');
  await expect(page.getByText('1 made up today · 1 in all')).toBeVisible();
  await page.getByRole('button', { name: 'Add a missed Āyāt' }).click();
  await expect(page.getByTestId('qadha-total')).toHaveText('1,500');
});

test('Salat al-Ayat lists the next eclipse for the place and links each ruling', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-26T08:00:00Z'));
  await page.goto('/en/ayat');
  const first = page.getByTestId('eclipse').first();
  await expect(first).toContainText('Solar eclipse');
  await expect(first).toContainText('August 2, 2027');
  await expect(page.getByRole('link', { name: /ruling 1486/ })).toHaveAttribute(
    'href',
    'https://www.sistani.org/english/book/48/2274/',
  );
});

test('duas filter by kind and search by name', async ({ page }) => {
  await page.goto('/en/duas?kind=munajat');
  const rows = page.locator('.hl-list > *');
  await expect(rows.first()).toContainText('Munajat');
  for (const text of await rows.allTextContents()) expect(text).toMatch(/Munajat/);
  await page.goto('/en/duas');
  await page.getByRole('searchbox', { name: 'Search by name' }).fill('adila');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/q=adila/);
  await expect(rows).toHaveCount(2);
});

test('the Quran reads as mushaf pages with page numbers and ayah anchors', async ({ page }) => {
  await page.goto('/en/quran/2');
  await page.getByTestId('view-mushaf').click();
  await expect(page).toHaveURL(/view=mushaf/);
  const m = page.getByTestId('mushaf');
  await expect(m.locator('.mushaf__pno').first()).toHaveText('Page 2');
  await expect(m.locator('#ayah-255')).toBeAttached();
  await expect(
    m.locator('section', { has: page.locator('#ayah-255') }).locator('.mushaf__pno'),
  ).toHaveText('Page 42');
  // The basmala is shown once, above the first page.
  await expect(m.locator('.mushaf__bismillah')).toHaveCount(1);
  await expect(m.locator('#ayah-1')).not.toContainText('بِسْمِ');
});

test('prayer times can use a 12-hour clock', async ({ page }) => {
  await page.goto('/en/settings');
  await page.getByRole('button', { name: '12-hour' }).click();
  await page.goto('/en/prayer');
  await expect(page.locator('.prayer-row__time').first()).toHaveText(/(am|pm)/i);
});
