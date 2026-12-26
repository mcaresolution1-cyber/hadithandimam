import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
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

test('ziyarat places: map, distance from your city, ziyarat texts and a maps link', async ({
  page,
}) => {
  await page.goto('/en/pilgrimage');
  await expect(page.getByRole('group', { name: 'Map of the holy places in Iraq' })).toBeVisible();
  const husayn = page.getByTestId('place-imam-husayn');
  await expect(husayn.getByRole('heading', { name: 'Shrine of Imam Husayn' })).toBeVisible();
  // Rawalpindi to Karbala is about 2,700 km.
  await expect(husayn).toContainText(/2,[67]\d\d km/);
  await expect(husayn.getByRole('link', { name: /Ziyarat al-Mufji/ })).toHaveAttribute(
    'href',
    '/en/duas/ziyarat-al-mufjia-of-imam-husayn',
  );
  await expect(husayn.getByRole('link', { name: 'Open in maps' })).toHaveAttribute(
    'href',
    /openstreetmap\.org\/\?mlat=32\.6163/,
  );

  await page.getByRole('button', { name: 'Iran' }).click();
  await expect(page.getByTestId('place-imam-rida')).toBeVisible();
  await expect(page.getByTestId('place-imam-husayn')).toHaveCount(0);
  // Tapping a city on the map picks its shrine.
  await page.getByRole('button', { name: 'Qom' }).click();
  await expect(page.getByTestId('place-masuma')).toHaveAttribute('data-active', 'true');
});

test('Hajj & Umrah: steps with rulings, ticks kept on the device, and the round counters', async ({
  page,
}) => {
  await page.goto('/en/pilgrimage/hajj');
  await expect(page.getByText('0 of 5 done')).toBeVisible();
  await expect(page.getByRole('link', { name: /Sistani, Hajj Rituals, rule 148/ })).toHaveAttribute(
    'href',
    'https://www.sistani.org/english/book/47/2089/',
  );
  await page.getByRole('button', { name: 'Mark “Tawaf” done' }).click();
  await expect(page.getByText('1 of 5 done')).toBeVisible();
  await page.reload();
  await expect(page.getByText('1 of 5 done')).toBeVisible();

  // Saʿy: seven laps, the first from Safa, the seventh ending at Marwah.
  await page.getByRole('button', { name: 'Count laps' }).click();
  const counter = page.getByTestId('counter-say');
  await expect(counter).toContainText('This lap: Safa to Marwah');
  const tap = counter.getByRole('button', { name: 'One lap done' });
  await tap.click();
  await expect(counter).toContainText('This lap: Marwah to Safa');
  for (let i = 0; i < 6; i++) await tap.click();
  await expect(counter).toContainText('7 of 7');
  await expect(counter).toContainText('Seven laps complete, ending at Marwah');
  await expect(tap).toBeDisabled();

  // Hajj al-Tamattuʿ: thirteen acts on their days, and the route on the map.
  await page.getByRole('button', { name: 'Hajj al-Tamattuʿ' }).click();
  await expect(page.getByText('0 of 13 done')).toBeVisible();
  await expect(page.getByTestId('step-arafat')).toContainText('9 Dhul-Hijjah');
  await page
    .getByTestId('step-arafat')
    .getByRole('button', { name: 'ʿArafat', exact: true })
    .click();
  await expect(page.locator('.places-pick')).toContainText('ʿArafat');
  await expect(page.getByRole('img', { name: 'Meqats' })).toBeVisible();
});

test('Urdu: pilgrimage screens are right to left', async ({ page }) => {
  await page.goto('/ur/pilgrimage/hajj');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { name: 'حج و زیارات' })).toBeVisible();
  await expect(page.getByTestId('step-tawaf')).toContainText('سات چکر');
});
