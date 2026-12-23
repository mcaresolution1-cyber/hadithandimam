import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import postgres from 'postgres';

/*
 * WCAG 2.2 AA audit of the screens behind sign-in: every admin screen (desktop only, as the spec
 * says) and the personal screens. A test admin marked "[E2E]" is created and removed.
 */
const ADMIN = [
  '/en/admin',
  '/en/admin/books',
  '/en/admin/pdfs',
  '/en/admin/ocr',
  '/en/admin/translations',
  '/en/admin/submissions',
  '/en/admin/requests',
  '/en/admin/glossary',
  '/en/admin/audio',
  '/en/admin/sync',
  '/en/admin/users',
  '/en/admin/audit',
  '/ar/admin/translations',
];
const PERSONAL = [
  '/en/me',
  '/en/me/bookmarks',
  '/en/me/notes',
  '/en/me/history',
  '/en/me/notifications',
  '/en/me/contributions',
  '/en/me/downloads',
  '/en/requests',
  '/ur/me',
];
const THEMES = ['light', 'sepia', 'dark'] as const;

const sql = postgres(process.env.DATABASE_URL ?? 'postgres://hl:hl@localhost:5432/hl', { max: 1 });
const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
let cookies: { name: string; value: string; domain: string; path: string }[] = [];
let userId = '';

test.describe('accessibility when signed in', () => {
  test.skip(({ isMobile }) => isMobile, 'admin is desktop-only; personal screens run on desktop');

  test.beforeAll(async ({ browser }) => {
    const ctx = await browser.newContext();
    const res = await ctx.request.post('/api/v1/auth/register', {
      data: {
        email: `e2e-a11y-${stamp}@example.org`,
        password: 'e2e password 123',
        name: 'A11y [E2E]',
      },
      headers: { 'x-hl-csrf': '1' },
    });
    expect(res.status()).toBe(201);
    userId = (await res.json()).user.id;
    await sql`update users set role = 'admin', email_verified = true where id = ${userId}`;
    cookies = (await ctx.cookies()).map(({ name, value, domain, path }) => ({
      name,
      value,
      domain,
      path,
    }));
    await ctx.close();
  });
  test.afterAll(async () => {
    if (userId) await sql`delete from users where id = ${userId}`;
    await sql.end();
  });

  for (const theme of THEMES)
    for (const path of [...ADMIN, ...PERSONAL])
      test(`${path} (${theme})`, async ({ page, context, baseURL }) => {
        await context.addCookies([
          ...cookies,
          { name: 'hl_prefs', value: encodeURIComponent(JSON.stringify({ theme })), url: baseURL! },
        ]);
        const res = await page.goto(path, { waitUntil: 'networkidle' });
        expect(res?.status()).toBeLessThan(400);
        // Signed in: the admin gate let us through (no sign-in prompt).
        await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toHaveCount(0);
        const { violations } = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze();
        const report = violations.map(
          (v) =>
            `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes
              .slice(0, 3)
              .map((n) => `${n.target.join(' ')} — ${n.failureSummary?.split('\n')[1] ?? ''}`)
              .join('\n  ')}`,
        );
        expect(report, report.join('\n')).toEqual([]);
      });
});
