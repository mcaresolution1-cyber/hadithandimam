import { expect, test, type Browser } from '@playwright/test';
import postgres from 'postgres';

/*
 * PDF reader and OCR review against the fixture PDFs (`pnpm run import pdf-fixtures`): a guest
 * reads and searches a scanned book, a signed-in reader machine-translates a page, and a reviewer
 * approves an OCR page. Everything the test changes is put back afterwards.
 */
const sql = postgres(process.env.DATABASE_URL ?? 'postgres://hl:hl@localhost:5432/hl', { max: 1 });
const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const users: string[] = [];
const translations: number[] = [];
const restore: (() => Promise<unknown>)[] = [];

async function account(browser: Browser, name: string, role?: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const res = await page.request.post('/api/v1/auth/register', {
    data: {
      email: `e2e-pdf-${name.toLowerCase()}-${stamp}@example.org`,
      password: 'e2e password 123',
      name: `${name} [E2E]`,
    },
    headers: { 'x-hl-csrf': '1' },
  });
  expect(res.status()).toBe(201);
  const id = (await res.json()).user.id as string;
  users.push(id);
  if (role) await sql`update users set role = ${role} where id = ${id}`;
  return { context, page };
}

test.describe('PDF reader', () => {
  let pdfId = 0;
  test.beforeAll(async () => {
    const [f] = await sql<{ id: string }[]>`
      select f.id from pdf_files f join books b on b.id = f.book_id
      where b.slug = 'al-kafi-sample-pdf' and f.has_text_layer = false order by f.id limit 1`;
    test.skip(!f, 'PDF fixtures are not imported (pnpm run import pdf-fixtures)');
    pdfId = Number(f!.id);
  });
  test.afterAll(async () => {
    if (translations.length) await sql`delete from translations where id in ${sql(translations)}`;
    for (const r of restore) await r();
    if (users.length) await sql`delete from users where id in ${sql(users)}`;
    await sql.end();
  });

  test('a guest reads, turns pages and searches inside the book', async ({ page }) => {
    await page.goto('/en/book/al-kafi-sample-pdf');
    await page.getByRole('link', { name: /scanned/ }).click();
    await expect(page).toHaveURL(new RegExp(`/en/pdf/${pdfId}`));
    const img = page.getByTestId('pdf-page-image');
    await expect(img).toBeVisible();
    await expect
      .poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth))
      .toBeGreaterThan(0);
    await expect(page.getByText('OCR · not yet reviewed').first()).toBeVisible();
    await expect(page.getByTestId('pdf-text')).toContainText('عن');

    await page.getByRole('button', { name: 'Next page' }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(page.locator('#pdf-jump')).toHaveValue('2');

    await page.getByRole('button', { name: 'Search in this book' }).click();
    await page.getByRole('searchbox', { name: 'Search in this book' }).fill('طلب العلم');
    await page.getByRole('search').getByRole('button').click();
    const hit = page.locator('.pdf-search__hits button').first();
    await expect(hit).toContainText('Page 1');
    await hit.click();
    await expect(page).toHaveURL(/page=1/);
    await expect(page.locator('mark').first()).toBeVisible();

    await page.getByRole('button', { name: 'Night' }).click();
    await expect(page.locator('.pdf-reader')).toHaveAttribute('data-paper', 'night');
  });

  test('a signed-in reader gets a labelled machine translation of a page', async ({
    browser,
    isMobile,
  }) => {
    test.skip(isMobile, 'one form factor is enough for writes');
    const { page, context } = await account(browser, 'Reader');
    await page.goto(`/en/pdf/${pdfId}?page=2`);
    const wait = page.waitForResponse(
      (r) => r.url().includes('/translate') && r.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /Translate page · Urdu/ }).click();
    const res = await wait;
    expect([200, 201]).toContain(res.status());
    const body = (await res.json()) as { cached: boolean; translation: { id: number } };
    if (!body.cached) translations.push(body.translation.id);
    const tr = page.getByTestId('pdf-translation-ur');
    await expect(tr).toBeVisible();
    await expect(tr).toContainText('Machine translated · pending review');
    await context.close();
  });

  test('a reviewer approves an OCR page beside its image', async ({ browser, isMobile }) => {
    test.skip(isMobile, 'admin is desktop-first');
    const [file] = await sql<
      { ingest_status: string }[]
    >`select ingest_status from pdf_files where id = ${pdfId}`;
    const pages = await sql<{ id: string; review_status: string }[]>`
      select id, review_status from pdf_pages where pdf_id = ${pdfId}`;
    restore.push(async () => {
      for (const p of pages)
        await sql`update pdf_pages set review_status = ${p.review_status}, reviewed_by = null, reviewed_at = null where id = ${p.id}`;
      await sql`update pdf_files set ingest_status = ${file!.ingest_status} where id = ${pdfId}`;
    });

    const { page, context } = await account(browser, 'Reviewer', 'reviewer');
    await page.goto(`/en/admin/ocr?pdf=${pdfId}`);
    await page.getByLabel('Show every unreviewed page').check();
    const card = page.getByTestId('ocr-queue').locator('li').first();
    await expect(card.locator('img')).toBeVisible();
    await expect(card.getByRole('textbox')).not.toBeEmpty();
    const testId = await card.getAttribute('data-testid');
    await card.getByRole('button', { name: 'Approve page' }).click();
    await expect(page.getByTestId(testId!)).toHaveCount(0);
    const [row] = await sql<{ review_status: string }[]>`
      select review_status from pdf_pages where id = ${testId!.replace('ocr-', '')}`;
    expect(row!.review_status).toBe('approved');
    await context.close();
  });
});
