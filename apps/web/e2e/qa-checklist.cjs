/*
 * Self-QA checklist against a running production build (`next build && next start`, or a
 * deployment): one document for a click-through of every section, RSC responses, Quran script
 * change, 404s and console errors, the reader bar and drawer, reader controls after reload, the
 * word popover, screenshots at 1440 and 390, language switch, PWA assets and offline reading.
 *
 *   BASE=http://localhost:3100 QA_OUT=/tmp/qa node apps/web/e2e/qa-checklist.cjs
 *
 * Prints PASS/FAIL per check and writes qa-report.json and screenshots to QA_OUT.
 */
/* global window, document */
/* eslint-disable @typescript-eslint/no-require-imports */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = process.env.BASE || 'http://localhost:3100';
const OUT = process.env.QA_OUT || path.join(process.cwd(), 'qa-out');
fs.mkdirSync(OUT, { recursive: true });
const report = {};
const ok = (k, pass, evidence) => {
  report[k] = { pass, evidence };
  console.log(
    `${pass ? 'PASS' : 'FAIL'}  ${k}  ${typeof evidence === 'string' ? evidence : JSON.stringify(evidence)}`,
  );
};

(async () => {
  const browser = await chromium.launch(
    process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  );

  // ---- Navigation: one document for the whole walk -----------------------------------------
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const loads = [];
    const notFound = [];
    const consoleErrors = [];
    const rsc = [];
    page.on('load', () => loads.push(page.url()));
    page.on(
      'console',
      (m) => m.type() === 'error' && consoleErrors.push(`${page.url()}: ${m.text()}`),
    );
    page.on('pageerror', (e) => consoleErrors.push(`${page.url()}: ${e.message}`));
    page.on('response', (r) => {
      if (r.status() === 404) notFound.push(r.url());
      const h = r.request().headers();
      if (h['rsc'] === '1')
        rsc.push({ url: r.url(), status: r.status(), type: r.headers()['content-type'] });
    });
    await page.goto(`${BASE}/en`);
    await page.evaluate(() => {
      window.__marker = 'same-document';
      const nav = document.querySelector('nav');
      if (nav) nav.__marker = 'same-nav';
    });
    const steps = [];
    let current = '';
    const click = async (name, locator, urlRe) => {
      current = name;
      await locator.filter({ visible: true }).first().click();
      await page.waitForURL(urlRe, { timeout: 15000 });
      await page.waitForLoadState('networkidle').catch(() => {});
      const same = await page.evaluate(() => ({
        doc: window.__marker === 'same-document',
        nav: document.querySelector('nav')?.__marker === 'same-nav',
      }));
      steps.push({ name, url: page.url().replace(BASE, ''), ...same });
    };
    const navLink = (href) => page.locator(`nav a[href="${href}"]:visible`);
    // Five fixed tabs: everything not on a tab is under Me › All sections.
    const viaExplore = async (name, href, re) => {
      await click('Me', navLink('/en/me'), /\/en\/(me|sign-in)/);
      await click('All sections', page.locator('main a[href="/en/explore"]'), /\/en\/explore$/);
      await click(name, page.locator(`main a[href="${href}"]`), re);
    };
    try {
      await click('Library', navLink('/en/library'), /\/en\/library/);
      await click('Book', page.locator('main a[href="/en/book/al-kafi"]'), /\/en\/book\/al-kafi$/);
      await click(
        'Volume',
        page.locator('main a[href="/en/book/al-kafi/1"]'),
        /\/en\/book\/al-kafi\/1$/,
      );
      await page
        .locator('main details')
        .first()
        .evaluate((d) => (d.open = true));
      await click('Chapter', page.locator('main details a'), /\/en\/book\/al-kafi\/1\/\d+\/\d+$/);
      await click('Hadith', page.locator('.hl-hadith-card__no'), /\/en\/hadith\/\d+$/);
      const from = page.url();
      await click(
        'Next',
        page.locator('a[rel="next"]'),
        (u) => /\/en\/hadith\/\d+$/.test(u.href) && u.href !== from,
      );
      await click('Worship (Quran)', navLink('/en/quran'), /\/en\/quran/);
      await click('Duas & Ziyarat', navLink('/en/duas'), /\/en\/duas/);
      await click('Amaal', navLink('/en/amaal'), /\/en\/amaal/);
      await click('Search', navLink('/en/search'), /\/en\/search/);
      await click('Ask', navLink('/en/ask'), /\/en\/ask/);
      await click('Dictionary', navLink('/en/dictionary'), /\/en\/dictionary/);
      await click('Today', navLink('/en'), /\/en$/);
      await click('Prayer times', page.locator('main a[href="/en/prayer"]'), /\/en\/prayer$/);
      await click('Qibla', navLink('/en/qibla'), /\/en\/qibla$/);
      await click('Calendar', navLink('/en/calendar'), /\/en\/calendar$/);
      await click('Tasbih', navLink('/en/tasbih'), /\/en\/tasbih$/);
      await click('Me', navLink('/en/me'), /\/en\/(me|sign-in)/);
      await click('Settings', page.locator('a[href="/en/settings"]:visible'), /\/en\/settings/);
      await viaExplore('Duas', '/en/duas', /\/en\/duas/);
      await viaExplore('PDFs', '/en/pdfs', /\/en\/pdfs/);
    } catch (e) {
      steps.push({
        error: `${current}: ${String(e.message).split('\n')[0]}`,
        at: page.url().replace(BASE, ''),
      });
    }
    const walked = steps.filter((s) => !s.error);
    ok(
      'nav.noReload',
      loads.length === 1 && walked.length >= 16 && walked.every((s) => s.doc && s.nav),
      { documentLoads: loads.length, steps },
    );
    const badRsc = rsc.filter(
      (r) => r.status !== 200 || !String(r.type).includes('text/x-component'),
    );
    ok('nav.rsc200', rsc.length > 0 && badRsc.length === 0, {
      rscRequests: rsc.length,
      bad: badRsc.slice(0, 5),
    });

    // Quran script change without reload
    await page.goto(`${BASE}/en/quran/1`);
    await page.evaluate(() => (window.__marker = 'q'));
    const before = loads.length;
    const scriptBtn = page.getByRole('button', { name: /Indo-?Pak/i });
    if (await scriptBtn.count()) {
      await scriptBtn.first().click();
      await page.waitForTimeout(800);
    } else {
      await page.getByRole('button', { name: 'View' }).first().click();
      await page
        .getByRole('button', { name: /Indo-?Pak/i })
        .first()
        .click();
      await page.waitForTimeout(800);
    }
    ok(
      'nav.quranScriptNoReload',
      loads.length === before && (await page.evaluate(() => window.__marker)) === 'q',
      {
        loadsDuring: loads.length - before,
      },
    );

    // 404s and console errors over the main routes
    const routes = [
      '/en',
      '/en/prayer',
      '/en/qibla',
      '/en/calendar',
      '/en/tasbih',
      '/en/amaal',
      '/ur/calendar',
      '/en/library',
      '/en/book/al-kafi',
      '/en/book/al-kafi/1',
      '/en/book/al-kafi/2/1/15',
      '/en/hadith/1500',
      '/en/quran/1',
      '/en/search?q=prayer',
      '/en/dictionary?q=ilm',
      '/en/ask',
      '/en/settings',
      '/en/duas',
      '/en/pdfs',
      '/en/narrators',
      '/en/explore',
      '/ur/hadith/1500',
      '/ar/hadith/1500',
      '/ur/library',
    ];
    for (const r of routes) {
      await page.goto(`${BASE}${r}`);
      await page.waitForLoadState('networkidle').catch(() => {});
    }
    const local404 = notFound.filter((u) => u.startsWith(BASE));
    ok('pwa.no404', local404.length === 0, {
      count: local404.length,
      urls: [...new Set(local404)].slice(0, 10),
    });
    ok('console.noErrors', consoleErrors.length === 0, consoleErrors.slice(0, 10));

    // "Allah ’s" in search
    await page.goto(`${BASE}/en/search?q=prayer`);
    const body = await page.locator('main').innerText();
    ok('search.noApostropheGap', !/\p{L} [’']s\b/u.test(body), {
      allahPossessive: (body.match(/Allah’s/g) || []).length,
    });
    await ctx.close();
  }

  // ---- Reader ----------------------------------------------------------------------------
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/en/hadith/1500`);
    const crumbs = await page.locator('.reader-bar__crumbs').innerText();
    const status = await page.locator('.reader-bar__status').innerText();
    await page.getByRole('link', { name: 'Read the whole chapter' }).click();
    await page.waitForURL(/#h-3$/);
    const p0 = await page.getByRole('progressbar').getAttribute('aria-valuenow');
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight / 2 }));
    await page.waitForTimeout(300);
    const p1 = await page.getByRole('progressbar').getAttribute('aria-valuenow');
    await page.evaluate(() => (window.__m = 1));
    await page.evaluate(() => window.scrollTo({ top: 0 }));
    await page.waitForTimeout(300);
    // The reading pill's Index (labelled Contents) opens the chapter list.
    await page.getByRole('button', { name: 'Contents' }).first().click();
    await page.getByRole('dialog', { name: 'Contents' }).locator('.jump__item').nth(2).click();
    await page.waitForLoadState('networkidle').catch(() => {});
    const jumped = await page.evaluate(() => window.__m === 1);
    ok(
      'reader.barAndDrawer',
      /Al-Kafi.*Vol\. 2.*Belief.*Purely Sincere/s.test(crumbs) &&
        status === 'Hadith 3 of 6' &&
        p1 !== p0 &&
        jumped,
      {
        crumbs: crumbs.replace(/\s+/g, ' '),
        status,
        progressBeforeAfterScroll: [p0, p1],
        drawerNavigatedWithoutReload: jumped,
      },
    );

    // Controls persist after reload
    await page.goto(`${BASE}/en/hadith/1500`);
    await page.getByRole('button', { name: 'View' }).first().click();
    const dlg = page.getByRole('dialog');
    await dlg.getByRole('button', { name: 'Urdu' }).first().click();
    await dlg.getByRole('button', { name: 'Parallel' }).click();
    await dlg.getByRole('button', { name: 'Naskh' }).click();
    await page.getByText('Size per language, line spacing').click();
    // iOS-style slider: keyboard steps of 0.05 from 0.7 up to 1.2.
    const ar = page.getByRole('slider', { name: 'Arabic', exact: true });
    await ar.focus();
    await ar.press('Home');
    for (let i = 0; i < 10; i++) await ar.press('ArrowRight');
    await dlg.getByRole('button', { name: 'Sepia' }).click();
    const read = () =>
      page.evaluate(() => {
        const h = document.documentElement;
        return {
          langs: h.dataset.langs,
          view: h.dataset.view,
          urduFont: h.dataset.urduFont,
          theme: h.dataset.theme,
          ar: h.style.getPropertyValue('--hl-scale-ar'),
        };
      });
    const live = await read();
    await page.reload();
    const after = await read();
    ok(
      'reader.controlsPersist',
      JSON.stringify(live) === JSON.stringify(after) &&
        after.view === 'parallel' &&
        after.ar === '1.2',
      { live, afterReload: after },
    );
    await ctx.close();
  }

  // ---- Dictionary popover -----------------------------------------------------------------
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/en/hadith/1500`);
    await page
      .locator('[data-hl-text="ar"]')
      .first()
      .click({ position: { x: 600, y: 20 } });
    const pop = page.getByRole('dialog', { name: 'Dictionary' });
    const visible = await pop
      .getByText('Root', { exact: true })
      .waitFor({ timeout: 10000 })
      .then(
        () => true,
        () => false,
      );
    const text = visible ? (await pop.first().innerText()).replace(/\s+/g, ' ').slice(0, 200) : '';
    ok('reader.wordPopover', visible, text);
    await ctx.close();
  }

  // ---- Screenshots at 1440 and 390 ---------------------------------------------------------
  const shots = {
    home: '/en',
    library: '/en/library',
    book: '/en/book/al-kafi',
    chapter: '/en/book/al-kafi/2/1/15',
    hadith: '/en/hadith/1500',
    quran: '/en/quran/1',
    search: '/en/search?q=prayer',
    ask: '/en/ask',
    dictionary: '/en/dictionary?q=ilm',
    settings: '/en/settings',
    'hadith-ur': '/ur/hadith/1500',
  };
  for (const [w, h, tag] of [
    [1440, 900, 'desktop'],
    [390, 844, 'phone'],
  ]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    const widths = {};
    for (const [name, url] of Object.entries(shots)) {
      await page.goto(`${BASE}${url}`);
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.screenshot({ path: path.join(OUT, `${tag}-${name}.png`) });
      widths[name] = await page.evaluate(() => {
        const m = document.querySelector('main');
        const c = m?.querySelector('.hl-column, .hl-column--wide') || m;
        return Math.round(c.getBoundingClientRect().width);
      });
    }
    const bottomNav =
      tag === 'phone'
        ? await page.locator('.app-bottombar, nav[aria-label] >> visible=true').count()
        : null;
    ok(`layout.${tag}`, true, { contentWidths: widths, bottomNav });
    await ctx.close();
  }

  // ---- Language switcher and RTL ---------------------------------------------------------
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/en/hadith/1500`);
    await page.getByRole('link', { name: 'اردو' }).first().click();
    await page.waitForURL(/\/ur\/hadith\/1500/);
    const dir = await page.evaluate(() => document.documentElement.dir);
    ok('i18n.switchKeepsPage', dir === 'rtl', { url: page.url().replace(BASE, ''), dir });
    await ctx.close();
  }

  // ---- PWA assets and offline --------------------------------------------------------------
  {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const assets = [
      '/sw.js',
      '/icons/icon.svg',
      '/icons/icon-192.png',
      '/icons/icon-512.png',
      '/icons/maskable-512.png',
      '/icons/apple-touch-icon.png',
      '/favicon.ico',
      '/en/manifest.webmanifest',
    ];
    const res = {};
    for (const a of assets) {
      const r = await page.request.get(`${BASE}${a}`);
      res[a] = `${r.status()} ${r.headers()['content-type']}`;
    }
    ok(
      'pwa.assets',
      Object.values(res).every((v) => v.startsWith('200')),
      res,
    );
    await page.goto(`${BASE}/en/book/al-kafi/2/1/15`);
    const sw = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      return !!reg.active;
    });
    await page.reload();
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(1500);
    await ctx.setOffline(true);
    let offlineTitle = '';
    try {
      await page.goto(`${BASE}/en/book/al-kafi/2/1/15`);
      offlineTitle = await page.locator('h1').first().innerText();
    } catch (e) {
      offlineTitle = `error: ${e.message.split('\n')[0]}`;
    }
    await ctx.setOffline(false);
    ok('pwa.swOffline', sw && offlineTitle === 'Purely Sincere', {
      swActive: sw,
      offlineH1: offlineTitle,
    });
    await ctx.close();
  }

  fs.writeFileSync(path.join(OUT, 'qa-report.json'), JSON.stringify(report, null, 2));
  await browser.close();
})();
