import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import postgres from 'postgres';

/*
 * Book covers: an admin uploads a cover with a permission note, the library shows it, and removing
 * it brings back the generated cover. The image is a TEST FIXTURE (a plain 120×180 PNG); rows
 * are marked "[E2E]" and removed afterwards.
 */
const sql = postgres(process.env.DATABASE_URL ?? 'postgres://hl:hl@localhost:5432/hl', { max: 1 });
const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const users: string[] = [];
const SLUG = 'al-kafi';

test.describe('book covers', () => {
  test.skip(({ isMobile }) => isMobile, 'admin is desktop-first; one form factor is enough');
  test.use({ serviceWorkers: 'block' });
  test.afterAll(async () => {
    await sql`update books set cover_r2_key = null, cover_permission = null
      where slug = ${SLUG} and cover_permission like '%[E2E]%'`;
    if (users.length) await sql`delete from users where id in ${sql(users)}`;
    await sql.end();
  });

  test('an admin uploads a cover with a permission note; the library shows it', async ({
    page,
  }) => {
    const res = await page.request.post('/api/v1/auth/register', {
      data: {
        email: `e2e-cover-${stamp}@example.org`,
        password: 'e2e password 123',
        name: 'Cover [E2E]',
      },
      headers: { 'x-hl-csrf': '1' },
    });
    expect(res.status()).toBe(201);
    const id = (await res.json()).user.id as string;
    users.push(id);
    await sql`update users set role = 'admin' where id = ${id}`;

    await page.goto('/en/admin/books');
    const cell = page.getByTestId(`cover-${SLUG}`);
    await expect(cell).toBeVisible();
    await expect(cell.locator('img')).toHaveCount(0);
    await cell.getByRole('button', { name: /^Add cover/ }).click();
    await cell
      .locator('input[type=file]')
      .setInputFiles(join(__dirname, 'fixtures/cover-test.png'));
    await cell.getByRole('textbox').fill('Test image, our own [E2E]');
    await cell.getByRole('button', { name: 'Upload' }).click();
    await expect(page.getByText('Cover saved')).toBeVisible();
    const thumb = cell.locator('img');
    await expect(thumb).toHaveAttribute(
      'src',
      new RegExp(`^/api/v1/covers/${SLUG}-[0-9a-f]{16}\\.png$`),
    );
    await expect(cell).toContainText('Test image, our own [E2E]');

    // The library API names it at once (the web's pages refresh their data within five
    // minutes), and the image loads through the web origin.
    const src = (await thumb.getAttribute('src'))!;
    const book = await (await page.request.get(`/api/v1/books/${SLUG}`)).json();
    expect(`/api${book.coverUrl}`).toBe(src);
    const width = (u: string) =>
      page.evaluate(
        (x) =>
          new Promise<number>((done) => {
            const img = new Image();
            img.onload = () => done(img.naturalWidth);
            img.onerror = () => done(0);
            img.src = x;
          }),
        u,
      );
    expect(await width(src)).toBe(120);

    // Removing it brings back the generated cover.
    await page.goto('/en/admin/books');
    await page
      .getByTestId(`cover-${SLUG}`)
      .getByRole('button', { name: /^Remove/ })
      .click();
    await expect(page.getByText('Cover removed')).toBeVisible();
    await expect(page.getByTestId(`cover-${SLUG}`).locator('img')).toHaveCount(0);
    expect((await (await page.request.get(`/api/v1/books/${SLUG}`)).json()).coverUrl).toBeNull();
    expect((await page.request.get(src)).status()).toBe(404);
  });
});
