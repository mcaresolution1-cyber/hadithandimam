import { expect, test } from '@playwright/test';
import postgres from 'postgres';

/*
 * Ask against the imported library (chunks embedded with `pnpm embed`): an answer with citation
 * chips that open the source, the "no source" state, "Ask about this" from a hadith, and history
 * for a signed-in reader. Accounts the test makes are removed afterwards.
 */
const sql = postgres(process.env.DATABASE_URL ?? 'postgres://hl:hl@localhost:5432/hl', { max: 1 });
const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const users: string[] = [];

test.describe('ask', () => {
  test.beforeAll(async () => {
    const [r] = await sql<{ n: number }[]>`select count(embedding)::int as n from chunks`;
    test.skip(!r?.n, 'No embedded chunks (pnpm run import chunks && pnpm embed)');
  });
  test.afterAll(async () => {
    if (users.length) await sql`delete from users where id in ${sql(users)}`;
    await sql.end();
  });

  test('finds sources for prayer in English, transliteration, Arabic and Urdu', async ({
    request,
  }) => {
    // The questions the QA pass found returning "no source" on a server without an AI key.
    for (const question of [
      'What is the importance of prayer?',
      'prayer',
      'importance of salah',
      'What did Imam Ali say about knowledge?',
      'الصلاة',
      'نماز کی اہمیت',
    ]) {
      const res = await request.post('/api/v1/ask', { data: { question } });
      expect(res.status(), question).toBe(200);
      const a = await res.json();
      expect(a.noSource, question).toBe(false);
      expect(a.citations.length, question).toBeGreaterThan(0);
    }
  });

  test('a cited answer, the no-source state and a tap through to the source', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/en/ask', { waitUntil: 'networkidle' });
    await expect(page.getByText('Answers come only from the library, not a fatwa.')).toBeVisible();
    await page.getByLabel('Your question').fill('What is the reward of seeking knowledge?');
    await page.getByLabel('Your question').press('Enter');
    const answer = page.locator('.ask-answer').first();
    await expect(answer).toBeVisible({ timeout: 20_000 });
    const chips = answer.getByRole('list', { name: 'Sources cited' }).getByRole('link');
    expect(await chips.count()).toBeGreaterThan(0);

    await page.getByLabel('Your question').fill('Who won the football world cup?');
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    await expect(page.getByText('No source found')).toBeVisible({ timeout: 20_000 });

    const href = await chips.first().getAttribute('href');
    expect(href).toMatch(/^\/en\/hadith\/\d+$/);
    await chips.first().click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    expect(errors).toEqual([]);
  });

  test('ask about a hadith, then find it in history', async ({ page }, info) => {
    const res = await page.request.post('/api/v1/auth/register', {
      data: {
        email: `e2e-ask-${info.project.name}-${stamp}@example.org`,
        password: 'e2e password 123',
        name: 'Asker [E2E]',
      },
      headers: { 'x-hl-csrf': '1' },
    });
    expect(res.status()).toBe(201);
    users.push((await res.json()).user.id);

    await page.goto('/en/hadith/100', { waitUntil: 'networkidle' });
    await page.getByRole('link', { name: 'Ask about this' }).click();
    await expect(page.getByText('About hadith #100')).toBeVisible();
    await page.getByLabel('Your question').fill('What does this hadith teach?');
    await page.getByLabel('Your question').press('Enter');
    const answer = page.locator('.ask-answer').first();
    await expect(answer).toBeVisible({ timeout: 20_000 });
    await answer.getByText(/Passages read/).click();
    await expect(answer.locator('.ask-sources li').first().getByRole('link')).toHaveAttribute(
      'href',
      '/en/hadith/100',
    );

    await page.getByRole('button', { name: 'New' }).click();
    await page.getByRole('button', { name: 'History' }).click();
    const sheet = page.getByRole('dialog', { name: 'History' });
    await sheet.getByRole('button', { name: /What does this hadith teach/ }).click();
    await expect(page.locator('.ask-q')).toHaveText(['What does this hadith teach?']);
  });
});
