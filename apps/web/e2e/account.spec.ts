import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/*
 * Account flows against the dev API, which logs mail instead of sending it (dev fallback).
 * E2E_API_LOG points at the API's log so the test can read the emailed code.
 */
const apiLog = process.env.E2E_API_LOG;
const unique = () => `e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.org`;

function lastCodeFor(email: string): string | null {
  if (!apiLog) return null;
  const lines = readFileSync(apiLog, 'utf8')
    .split('\n')
    .filter((l) => l.includes('DEV MAIL') && l.includes(email));
  const m = /:\s*(\d{6})\b/.exec(JSON.parse(lines.at(-1) ?? '{"msg":""}').msg as string);
  return m?.[1] ?? null;
}

async function registerVia(page: Page, email: string) {
  await page.goto('/en/register');
  await page.getByLabel('Name').fill('E2E Reader');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel(/^Password/).fill('e2e password 123');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
}

test.describe('accounts', () => {
  test.skip(({ isMobile }) => isMobile, 'one form factor is enough for account flows');

  test('guest bookmark merges into a new account, verifies by code, syncs to another device', async ({
    page,
    browser,
  }) => {
    const email = unique();
    // As a guest, bookmark a hadith.
    await page.goto('/en/hadith/1');
    await page.getByRole('button', { name: 'Bookmark' }).first().click();
    await expect(page.getByRole('button', { name: 'Bookmark' }).first()).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await registerVia(page, email);
    const code = lastCodeFor(email);
    if (code) {
      await page.getByLabel('Enter the 6-digit code').fill(code);
      await page.getByRole('button', { name: 'Verify' }).click();
      await expect(page).toHaveURL(/\/en\/me$/);
      await expect(page.getByText('Your email is not verified yet.')).toHaveCount(0);
    } else {
      await page.goto('/en/me');
    }
    await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();
    // The guest bookmark reached the account.
    await expect(page.getByText(/Synced/)).toBeVisible({ timeout: 10_000 });

    // A second device signs in and sees it.
    const other = await browser.newContext();
    const p2 = await other.newPage();
    await p2.goto('/en/signin');
    await p2.getByLabel('Email').fill(email);
    await p2.getByLabel('Password').fill('e2e password 123');
    await p2.getByRole('button', { name: 'Sign in' }).click();
    await expect(p2).toHaveURL(/\/en\/me$/);
    await p2.goto('/en/me/bookmarks');
    await expect(p2.getByRole('link', { name: /Al-Kafi/ })).toBeVisible({ timeout: 10_000 });
    await other.close();

    // Signing out clears the account's copy from this device.
    await page.goto('/en/me');
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page).toHaveURL(/\/en$/);
    await page.goto('/en/me/bookmarks');
    await expect(page.getByText('No bookmarks')).toBeVisible();
  });

  test('wrong password shows one message; forgot password resets with the code', async ({
    page,
  }) => {
    const email = unique();
    await registerVia(page, email);
    await page.context().clearCookies();

    await page.goto('/en/signin');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill('not my password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText('Wrong email or password')).toBeVisible();

    test.skip(!apiLog, 'needs E2E_API_LOG to read the emailed code');
    await page.goto('/en/forgot');
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Send link' }).click();
    await expect(page.getByLabel('Enter the 6-digit code')).toBeVisible();
    await expect.poll(() => lastCodeFor(email) !== null).toBe(true);
    await page.getByLabel('Enter the 6-digit code').fill(lastCodeFor(email)!);
    await page.getByRole('button', { name: 'Verify' }).click();
    await page.getByLabel(/^New password/).fill('a fresh password 9');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Password changed. Sign in with the new one.')).toBeVisible();
    await page.getByRole('link', { name: 'Sign in' }).first().click();
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill('a fresh password 9');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/en\/me$/);
  });

  test('Google sign-in through the labelled dev stand-in', async ({ page }) => {
    const email = unique();
    await page.goto('/en/signin');
    await page.getByRole('link', { name: 'Continue with Google' }).click();
    await expect(page.getByText('DEV FALLBACK')).toBeVisible();
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page).toHaveURL(/\/en\/me$/);
    await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();
  });

  test('highlight and note on a hadith', async ({ page }) => {
    await page.goto('/en/hadith/1', { waitUntil: 'networkidle' });
    const para = page.locator('[data-hl-text="en"]').first();
    await para.evaluate((el) => {
      const r = document.createRange();
      r.setStart(el.firstChild!, 0);
      r.setEnd(el.firstChild!, 20);
      getSelection()!.removeAllRanges();
      getSelection()!.addRange(r);
    });
    await page.getByRole('button', { name: 'Highlights: gold' }).click();
    await expect(page.locator('.hl-chip[data-color="gold"]')).toHaveCount(1);
    await page.getByRole('button', { name: 'Add note' }).click();
    await page.getByRole('dialog').getByRole('textbox').fill('Remember this one');
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('.hl-note')).toHaveText('Remember this one');
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('.hl-chip[data-color="gold"]')).toHaveCount(1);
    await expect(page.locator('.hl-note')).toHaveText('Remember this one');
  });
});
