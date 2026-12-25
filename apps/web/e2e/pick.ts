import type { Locator, Page } from '@playwright/test';

/** Opens the picker labelled `label` and taps `option` in its sheet. */
export async function pick(scope: Page | Locator, label: string, option: string | RegExp) {
  await scope.getByRole('button', { name: new RegExp(`^${label}:`) }).click();
  const page = 'page' in scope ? scope.page() : scope;
  await page
    .getByRole('dialog', { name: label })
    .getByRole('option', { name: option, exact: typeof option === 'string' })
    .click();
}
