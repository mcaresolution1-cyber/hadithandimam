import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import * as ui from './index.js';
import {
  BookCover,
  Button,
  GradingBadge,
  HadithCard,
  contrast,
  coverPalette,
  THEMES,
  tokensCss,
} from './index.js';
import { Segmented as ClientSegmented } from './components/interactive.js';

describe('tokens', () => {
  it('the committed tokens.css matches tokens.ts (run `pnpm --filter @hl/ui tokens`)', () => {
    expect(readFileSync(new URL('./styles/tokens.css', import.meta.url), 'utf8')).toBe(tokensCss());
  });

  for (const [name, c] of Object.entries(THEMES)) {
    it(`${name}: body text reaches AAA and UI text AA`, () => {
      expect(contrast(c.ink, c.paper)).toBeGreaterThanOrEqual(7);
      expect(contrast(c.ink, c.surface)).toBeGreaterThanOrEqual(7);
      expect(contrast(c.inkMuted, c.paper)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c.inkMuted, c.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c.primary, c.paper)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c.onPrimary, c.primary)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c.lapis, c.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c.madder, c.surface)).toBeGreaterThanOrEqual(4.5);
      for (const [g, gc] of Object.entries(c.grade))
        expect(contrast(gc.fg, gc.bg), g).toBeGreaterThanOrEqual(4.5);
      // Focus ring must stand out against the page (WCAG 2.2 non-text contrast).
      expect(contrast(c.focus, c.paper)).toBeGreaterThanOrEqual(3);
    });
  }
});

describe('components', () => {
  it('grading badges carry a text label, not colour alone', () => {
    const html = renderToStaticMarkup(<GradingBadge code="sahih" label="Sahih" />);
    expect(html).toContain('hl-badge--grade-sahih');
    expect(html).toContain('Sahih');
  });

  it('hadith card marks Arabic and Urdu as RTL and collapses the isnad', () => {
    const html = renderToStaticMarkup(
      <HadithCard
        number="#1"
        isnadAr="عن أبي عبد الله"
        matnAr="قال"
        showChainLabel="Show chain"
        translations={[
          { lang: 'ur', text: 'فرمایا' },
          { lang: 'en', text: 'He said' },
        ]}
      />,
    );
    expect(html).toMatch(/<details class="hl-isnad"><summary>Show chain<\/summary>/);
    expect(html).toContain('<p class="hl-ar" lang="ar" dir="rtl">قال</p>');
    expect(html).toContain('lang="ur" dir="rtl"');
    expect(html).toContain('lang="en" dir="ltr"');
  });

  it('single view hides translations', () => {
    const html = renderToStaticMarkup(
      <HadithCard
        number="#1"
        matnAr="قال"
        showChainLabel="x"
        layout="single"
        translations={[{ lang: 'en', text: 'He said' }]}
      />,
    );
    expect(html).not.toContain('He said');
  });

  it('loading buttons are disabled and announce busy', () => {
    const html = renderToStaticMarkup(
      <Button variant="primary" loading>
        Save
      </Button>,
    );
    expect(html).toContain('disabled=""');
    expect(html).toContain('aria-busy="true"');
  });

  it('generated covers are stable per book', () => {
    expect(coverPalette('al-kafi')).toEqual(coverPalette('al-kafi'));
    expect(
      renderToStaticMarkup(<BookCover slug="al-kafi" titleAr="الكافي" titleEn="Al-Kafi" />),
    ).toContain('lang="ar"');
  });

  it('segmented control exposes pressed state', () => {
    const html = renderToStaticMarkup(
      <ClientSegmented
        label="Languages"
        multiple
        value={['ar']}
        onChange={() => {}}
        options={[
          { value: 'ar', label: 'AR' },
          { value: 'ur', label: 'UR' },
        ]}
      />,
    );
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-pressed="false"');
    // Interactive components live in @hl/ui/client only.
    expect('Segmented' in ui).toBe(false);
  });
});
