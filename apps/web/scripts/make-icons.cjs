/*
 * Regenerates the app icons from public/icons/icon.svg (the rosette on deep lapis):
 *   node scripts/make-icons.cjs
 * PNGs are rendered by Chromium (Playwright, already a dev dependency); favicon.ico wraps 16, 32
 * and 48 px PNGs (an ICO may hold PNG images, so no extra tool is needed). The maskable icon draws
 * the mark at 80% on a full-bleed background, inside the safe zone launchers crop to.
 */
const { chromium } = require('@playwright/test');
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const dir = join(__dirname, '..', 'public');
const svg = readFileSync(join(dir, 'icons', 'icon.svg'), 'utf8');
const BG = '#1B2C5E';

async function render(page, size, { maskable = false } = {}) {
  const inner = maskable ? Math.round(size * 0.8) : size;
  const html = `<html><body style="margin:0;width:${size}px;height:${size}px;display:grid;place-items:center;background:${maskable ? BG : 'transparent'}">
    <div style="width:${inner}px;height:${inner}px">${svg.replace('<svg ', `<svg width="${inner}" height="${inner}" `)}</div></body></html>`;
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(html);
  return page.screenshot({ omitBackground: !maskable, type: 'png' });
}

function ico(pngs) {
  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2); // icon
  head.writeUInt16LE(pngs.length, 4);
  let offset = head.length;
  pngs.forEach(({ size, data }, i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(size >= 256 ? 0 : size, e);
    head.writeUInt8(size >= 256 ? 0 : size, e + 1);
    head.writeUInt8(0, e + 2); // no palette
    head.writeUInt8(0, e + 3);
    head.writeUInt16LE(1, e + 4); // colour planes
    head.writeUInt16LE(32, e + 6); // bits per pixel
    head.writeUInt32LE(data.length, e + 8);
    head.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...pngs.map((p) => p.data)]);
}

(async () => {
  const browser = await chromium.launch(
    process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  );
  const page = await browser.newPage();
  const out = {
    'icons/icon-192.png': await render(page, 192),
    'icons/icon-512.png': await render(page, 512),
    'icons/maskable-512.png': await render(page, 512, { maskable: true }),
    'icons/apple-touch-icon.png': await render(page, 180, { maskable: true }),
  };
  for (const [f, data] of Object.entries(out)) writeFileSync(join(dir, f), data);
  const small = [];
  for (const size of [16, 32, 48]) small.push({ size, data: await render(page, size) });
  writeFileSync(join(dir, 'favicon.ico'), ico(small));
  await browser.close();
  console.log(`wrote ${Object.keys(out).join(', ')}, favicon.ico`);
})();
