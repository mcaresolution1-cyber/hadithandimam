import { expect, test, type APIRequestContext, type Browser } from '@playwright/test';
import postgres from 'postgres';

/*
 * Contributions and review: a reader suggests a translation and requests a book; a reviewer
 * approves it in the admin and reviews a machine draft. Test rows are marked "[E2E]" and removed
 * afterwards. Roles are set directly in the dev database (there is no self-promotion).
 */
const sql = postgres(process.env.DATABASE_URL ?? 'postgres://hl:hl@localhost:5432/hl', { max: 1 });
const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const created: { users: string[]; translations: number[] } = { users: [], translations: [] };

async function account(browser: Browser, name: string, role?: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const email = `e2e-${name.toLowerCase()}-${stamp}@example.org`;
  const res = await page.request.post('/api/v1/auth/register', {
    data: { email, password: 'e2e password 123', name: `${name} [E2E]` },
    headers: { 'x-hl-csrf': '1' },
  });
  expect(res.status()).toBe(201);
  const id = (await res.json()).user.id as string;
  created.users.push(id);
  if (role) await sql`update users set role = ${role} where id = ${id}`;
  return { context, page, id };
}
const api = (r: APIRequestContext, path: string) => r.get(`/api/v1${path}`).then((x) => x.json());

test.describe('contributions and review', () => {
  test.skip(({ isMobile }) => isMobile, 'admin is desktop-first; one form factor is enough');
  test.afterAll(async () => {
    if (created.translations.length)
      await sql`delete from translations where id in ${sql(created.translations)}`;
    await sql`delete from translations where origin = 'community' and text like '[E2E]%'`;
    await sql`delete from book_requests where title like ${`[E2E] ${stamp}%`}`;
    if (created.users.length) await sql`delete from users where id in ${sql(created.users)}`;
    await sql.end();
  });

  test('a reader suggests, a reviewer approves; drafts are reviewed side by side', async ({
    browser,
  }) => {
    const [h] = await sql<
      { id: number }[]
    >`select h.id from hadith h join chapters c on c.id = h.chapter_id
      join sections se on se.id = c.section_id join volumes v on v.id = se.volume_id join books b on b.id = v.book_id
      where b.slug = 'al-kafi' order by h.id limit 1 offset 5`;
    const hadithId = Number(h!.id);

    // Reader: suggest an Urdu translation from the hadith page.
    const reader = await account(browser, 'Reader');
    await reader.page.goto(`/en/hadith/${hadithId}`);
    await reader.page.getByRole('button', { name: 'Suggest a correction' }).click();
    const dialog = reader.page.getByRole('dialog', { name: 'Suggest a correction' });
    await dialog.getByRole('button', { name: 'Translation', exact: true }).click();
    await dialog.getByLabel('Your translation').fill(`[E2E] ${stamp} قاری کا ترجمہ`);
    await dialog.getByRole('button', { name: 'Send for review' }).click();
    await expect(reader.page.getByText('Thank you. A reviewer will look at it.')).toBeVisible();
    await reader.page.goto('/en/me/contributions');
    await expect(reader.page.getByTestId('contributions')).toContainText('Waiting for review');

    // Reader: request a book.
    await reader.page.goto('/en/requests');
    await reader.page.getByLabel('Book title').fill(`[E2E] ${stamp} Kitab`);
    await reader.page.getByRole('button', { name: 'Request', exact: true }).click();
    const row = reader.page
      .getByTestId('requests')
      .locator('li', { hasText: `[E2E] ${stamp} Kitab` });
    await expect(row).toContainText('1 votes');
    await expect(row.getByRole('button', { name: 'Voted' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Readers cannot open the admin.
    await reader.page.goto('/en/admin');
    await expect(reader.page.getByText('This area is for reviewers and admins.')).toBeVisible();

    // Reviewer: dashboard, then approve the suggestion with an edit.
    const reviewer = await account(browser, 'Reviewer', 'reviewer');
    const p = reviewer.page;
    await p.goto('/en/admin');
    await expect(p.getByTestId('admin-stats')).toBeVisible();
    await expect(
      p.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Users' }),
    ).toHaveCount(0);
    await p
      .getByRole('navigation', { name: 'Admin' })
      .getByRole('link', { name: 'Submissions' })
      .click();
    const [sub] = await sql<{ id: string }[]>`select id from submissions
      where payload->>'text' = ${`[E2E] ${stamp} قاری کا ترجمہ`}`;
    const mine = p.getByTestId(`submission-${sub!.id}`);
    await expect(mine).toContainText('Reader [E2E]');
    await mine.getByLabel('Suggested').fill(`[E2E] ${stamp} نظرثانی شدہ`);
    await mine.getByRole('button', { name: 'Approve' }).click();
    await expect(mine).toHaveCount(0);
    const hadith = await api(p.request, `/hadith/${hadithId}?lang=ur`);
    const community = hadith.translations.find((t: { origin: string }) => t.origin === 'community');
    expect(community).toMatchObject({
      text: `[E2E] ${stamp} نظرثانی شدہ`,
      translator: 'Reader [E2E]',
      reviewedBy: { name: 'Reviewer [E2E]' },
    });

    // Reviewer: a machine draft shows beside its Arabic; approve it.
    const [draft] = await sql<
      { id: number }[]
    >`insert into translations (entity_type, entity_id, lang, text,
      translator, origin, model, glossary_version, review_status)
      values ('hadith', ${hadithId}, 'en', ${`[E2E] ${stamp} machine draft`}, ${`Machine translation (e2e-${stamp})`},
        'machine', ${`e2e-${stamp}`}, 'g-e2e', 'pending') returning id`;
    created.translations.push(Number(draft!.id));
    await p.goto('/en/admin/translations');
    await p.getByRole('button', { name: 'English' }).click();
    const review = p.getByTestId(`review-${draft!.id}`);
    await expect(review).toContainText(`e2e-${stamp}`);
    await expect(review.locator('[lang="ar"]')).not.toBeEmpty();
    await review.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(review).toHaveCount(0);
    const [after] = await sql<
      { review_status: string }[]
    >`select review_status from translations where id = ${draft!.id}`;
    expect(after!.review_status).toBe('approved');

    // The reader was told.
    const notes = await api(reader.page.request, '/me/notifications');
    expect(JSON.stringify(notes)).toContain('Your suggestion was approved');
    // …and sees it on the Notifications screen, unread until opened.
    await reader.page.goto('/en/me/notifications');
    const list = reader.page.getByRole('list', { name: 'Notifications' });
    await expect(list.getByText('Your suggestion was approved')).toBeVisible();
    await expect(list.getByRole('img', { name: 'Unread' })).toHaveCount(1);
    await expect
      .poll(async () => (await api(reader.page.request, '/me/notifications')).items[0].readAt)
      .not.toBeNull();
    await reader.context.close();
    await reviewer.context.close();
  });
});
