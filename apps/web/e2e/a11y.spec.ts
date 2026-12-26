import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

/*
 * WCAG 2.2 AA audit (axe-core) of the main screens in each theme and language direction. Any
 * violation fails with the rule, the element and the help link.
 */
const PAGES = [
  '/en',
  '/en/library',
  '/en/book/al-kafi',
  '/en/hadith/100',
  '/ur/hadith/100',
  '/ar/hadith/100',
  '/en/quran/1',
  '/en/search?q=knowledge',
  '/ar/search?q=%D8%B9%D9%84%D9%85',
  '/en/dictionary/%D8%B9%D9%90%D9%84%D9%92%D9%85',
  '/en/ask',
  '/en/duas',
  '/en/sources',
  '/en/settings',
  '/en/signin',
  '/en/register',
  '/en/welcome',
  '/ar/welcome?step=4',
  '/en/me/notifications',
  '/en/pilgrimage',
  '/en/pilgrimage/hajj',
  '/ur/pilgrimage/hajj',
];
const THEMES = ['light', 'sepia', 'dark'] as const;

for (const theme of THEMES)
  test.describe(`accessibility (${theme})`, () => {
    test.beforeEach(async ({ context, baseURL }) => {
      await context.addCookies([
        { name: 'hl_prefs', value: encodeURIComponent(JSON.stringify({ theme })), url: baseURL! },
      ]);
    });
    for (const path of PAGES)
      test(path, async ({ page }) => {
        const res = await page.goto(path, { waitUntil: 'networkidle' });
        expect(res?.status()).toBeLessThan(400);
        const { violations } = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze();
        const report = violations.map(
          (v) =>
            `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes
              .slice(0, 3)
              .map((n) => `${n.target.join(' ')} — ${n.failureSummary?.split('\n')[1] ?? ''}`)
              .join('\n  ')}\n  ${v.helpUrl}`,
        );
        expect(report, report.join('\n')).toEqual([]);
      });
  });
