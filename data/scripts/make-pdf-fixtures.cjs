/*
 * Builds the PDF test fixtures from the committed Thaqalayn excerpt (Al-Kafi vol. 1, CC BY 4.0).
 * Nothing here is new content: each page is the Arabic of fixture hadith, typeset with Amiri.
 *
 *   kafi-text.pdf  born-digital, with a text layer (pipeline skips OCR)
 *   kafi-scan.pdf  the same pages as images only, like a scan (pipeline runs OCR)
 *
 * Run from the repo root (needs Playwright's Chromium and poppler's pdftoppm):
 *   NODE_PATH=$(npm root -g) node data/scripts/make-pdf-fixtures.cjs
 */
const { execFileSync } = require('node:child_process');
const { mkdtempSync, readFileSync, readdirSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { chromium } = require('playwright');

const root = resolve(__dirname, '../..');
const out = join(root, 'data/importers/__fixtures__/pdf');
const font = join(
  root,
  'apps/web/node_modules/@fontsource/amiri/files/amiri-arabic-400-normal.woff2',
);
const book = JSON.parse(
  readFileSync(join(root, 'data/importers/__fixtures__/thaqalayn/book-1.json')),
);
const hadith = book.sections[0].chapters[0].hadiths
  .filter((h) => h.content && /[\u0600-\u06FF]/.test(h.content))
  .slice(0, 4);
const pages = [hadith.slice(0, 2), hadith.slice(2, 4)];

const page = (rows, n) => `<section>
  <header>الكافي · الجزء الأول</header>
  ${rows.map((h) => `<p>${h.content.trim()}</p>`).join('\n')}
  <footer>${n}</footer>
</section>`;

const html = `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><style>
@font-face { font-family: Amiri; src: url(file://${font}) format('woff2'); }
@page { size: A5; margin: 18mm 16mm; }
body { font-family: Amiri; font-size: 15pt; line-height: 1.9; margin: 0; }
section { break-after: page; } section:last-child { break-after: auto; }
header { text-align: center; font-size: 11pt; border-bottom: 0.5pt solid #000; margin-bottom: 8mm; }
footer { text-align: center; font-size: 11pt; margin-top: 8mm; }
p { margin: 0 0 5mm; text-align: justify; }
</style><body>${pages.map((p, i) => page(p, i + 1)).join('\n')}</body></html>`;

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.setContent(html, { waitUntil: 'networkidle' });
  await p.evaluate(() => document.fonts.ready);
  const textPdf = join(out, 'kafi-text.pdf');
  writeFileSync(textPdf, await p.pdf({ format: 'A5', preferCSSPageSize: true }));

  // "Scan": rasterise at 200 dpi in grey and wrap the images in a PDF with no text.
  const tmp = mkdtempSync(join(tmpdir(), 'hl-fixture-'));
  execFileSync('pdftoppm', [
    '-r',
    '200',
    '-gray',
    '-jpeg',
    '-jpegopt',
    'quality=70',
    textPdf,
    join(tmp, 'p'),
  ]);
  const imgs = readdirSync(tmp)
    .filter((f) => f.endsWith('.jpg'))
    .sort();
  const scanHtml = `<!doctype html><style>@page { size: A5; margin: 0 } body { margin: 0 }
    img { width: 148mm; height: 210mm; display: block; break-after: page }</style>
    ${imgs.map((f) => `<img src="data:image/jpeg;base64,${readFileSync(join(tmp, f)).toString('base64')}">`).join('')}`;
  await p.setContent(scanHtml, { waitUntil: 'load' });
  writeFileSync(join(out, 'kafi-scan.pdf'), await p.pdf({ format: 'A5', preferCSSPageSize: true }));
  await b.close();
  console.log(`wrote ${pages.length}-page fixtures to ${out}`);
})();
