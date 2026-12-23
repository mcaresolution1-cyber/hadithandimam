import { expect, test, type Page } from '@playwright/test';

/** Clicks the middle of the n-th Arabic word of the hadith text; returns that word. */
async function tapWord(page: Page, n: number) {
  const hit = await page.evaluate((n) => {
    const p = document.querySelector('main p[data-hl-text="ar"]')!;
    const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    let seen = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (const m of node.textContent!.matchAll(/[\u0621-\u064A\u064B-\u0652\u0670\u0671]+/g)) {
        if (seen++ < n) continue;
        const r = document.createRange();
        r.setStart(node, m.index!);
        r.setEnd(node, m.index! + m[0].length);
        const b = r.getBoundingClientRect();
        return { word: m[0], x: b.left + b.width / 2, y: b.top + b.height / 2 };
      }
    }
    return null;
  }, n);
  if (!hit) throw new Error('no Arabic word found');
  await page.mouse.click(hit.x, hit.y);
  return hit.word;
}

test.describe('dictionary', () => {
  test('tap a word in a hadith, open its entry, page through uses', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/en/hadith/100', { waitUntil: 'networkidle' });
    const word = await tapWord(page, 3);
    const sheet = page.getByRole('dialog', { name: 'Dictionary' });
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('.dict-form').first()).toHaveText(word);
    await expect(sheet.getByText('Dictionary form')).toBeVisible();
    await expect(sheet.getByText(/Edward William Lane/)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();

    // A text selection is left for annotations and copying.
    await page.locator('main p[data-hl-text="ar"]').first().dblclick();
    await expect(sheet).toBeHidden();

    // The full entry: lemma, Lane articles, uses in the hadith.
    await page.goto(`/en/dictionary/${encodeURIComponent('الْعِلْمِ')}`, { waitUntil: 'networkidle' });
    await expect(page.locator('.dict-lemma')).toHaveText('عِلْم');
    await expect(page.getByRole('heading', { name: "Lane's Lexicon" })).toBeVisible();
    const uses = page.locator('.dict-occ--full li');
    await expect(uses).toHaveCount(20);
    await page.getByRole('button', { name: 'Show more' }).click();
    await expect(uses).toHaveCount(40);
    await uses.first().getByRole('link').click();
    await expect(page).toHaveURL(/\/en\/hadith\/\d+$/);
    expect(errors).toEqual([]);
  });

  test('search words by meaning and by root', async ({ page }) => {
    await page.goto('/en/dictionary', { waitUntil: 'networkidle' });
    const box = page.getByRole('combobox', { name: /Word, root, meaning/ });
    await box.fill('knowledge');
    await box.press('Enter');
    await expect(page.locator('.dict-result__word').first()).toHaveText('عِلْم');
    await page.locator('.dict-result').first().click();
    await expect(page).toHaveURL(/\/en\/dictionary\/%D8%B9/);
    await expect(
      page.getByRole('region', { name: 'Meaning' }).getByText('knowledge; knowing'),
    ).toBeVisible();
  });

  test('finds words by transliteration, exact first, grouped by root', async ({ page }) => {
    for (const [q, word] of [
      ['ilm', 'عِلْم'],
      ['kitaab', 'كِتاب'],
      ['tawheed', 'تَوْحِيد'],
      ['salah', 'صَلاة'],
      ['namaz', 'صَلاة'],
    ] as const) {
      await page.goto(`/en/dictionary?q=${q}`);
      await expect(page.locator('.dict-result__word').first(), q).toHaveText(word);
    }
    // "salah" is not "salary": the prayer comes first, under its root.
    await expect(page.locator('.dict-group').first().locator('h2')).toContainText('ص ل و');
  });

  test('suggests words while typing; arrow keys and Enter open one', async ({ page }) => {
    await page.goto('/en/dictionary', { waitUntil: 'networkidle' });
    const box = page.getByRole('combobox', { name: /Word, root, meaning/ });
    await box.pressSequentially('tawh', { delay: 30 });
    await expect(page.getByRole('option').first()).toContainText('تَوْحِيد');
    await box.press('ArrowDown');
    await box.press('Enter');
    await expect(page).toHaveURL(/\/en\/dictionary\/%D8%AA/);
  });

  test('the keyboard path: select a word, then Alt+Shift+D or Look up', async ({ page }) => {
    await page.goto('/en/hadith/100', { waitUntil: 'networkidle' });
    // Select the third Arabic word of the text, as Shift+arrow keys would.
    const word = await page.evaluate(() => {
      const p = document.querySelector('main p[data-hl-text="ar"]')!;
      const node = [...p.childNodes].find((n) => n.nodeType === Node.TEXT_NODE)!;
      const m = [...node.textContent!.matchAll(/[\u0621-\u064A\u064B-\u0652\u0670\u0671]+/g)][2]!;
      const r = document.createRange();
      r.setStart(node, m.index!);
      r.setEnd(node, m.index! + m[0].length);
      const sel = window.getSelection()!;
      sel.removeAllRanges();
      sel.addRange(r);
      return m[0];
    });
    await page.keyboard.press('Alt+Shift+KeyD');
    const sheet = page.getByRole('dialog', { name: 'Dictionary' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText(word, { exact: true }).first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);

    // The button does the same, and says what to do without a selection.
    await page.evaluate(() => window.getSelection()!.removeAllRanges());
    await page.getByRole('button', { name: 'Look up' }).click();
    await expect(page.getByText('Select an Arabic word first')).toBeVisible();
  });

  test('Urdu text is not looked up as Arabic', async ({ page }) => {
    await page.goto('/ur/dictionary', { waitUntil: 'networkidle' });
    await page.locator('h1').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});
