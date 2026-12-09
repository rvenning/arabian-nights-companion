// Render the PWA icons from public/icons/icon.svg with Playwright's Chromium.
import { chromium } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Local Windows setup keeps browsers on D: (CI uses the default cache).
if (existsSync('D:/dev/.playwright-browsers')) process.env.PLAYWRIGHT_BROWSERS_PATH ??= 'D:/dev/.playwright-browsers';
const svg = readFileSync(resolve('public/icons/icon.svg'), 'utf8');
const targets = [
  { file: 'icon-192.png', size: 192, pad: 0 },
  { file: 'icon-512.png', size: 512, pad: 0 },
  { file: 'apple-touch-icon.png', size: 180, pad: 0 },
  // Maskable: keep the art inside the 80% safe zone.
  { file: 'icon-maskable-512.png', size: 512, pad: 0.12 },
];
const browser = await chromium.launch();
const page = await browser.newPage();
for (const t of targets) {
  const inner = Math.round(t.size * (1 - 2 * t.pad));
  await page.setViewportSize({ width: t.size, height: t.size });
  await page.setContent(`<html><body style="margin:0;background:#0b0a22;display:grid;place-items:center;width:${t.size}px;height:${t.size}px">
    <div style="width:${inner}px;height:${inner}px">${svg.replace('<svg ', `<svg width="${inner}" height="${inner}" `)}</div></body></html>`);
  await page.screenshot({ path: resolve('public/icons', t.file), omitBackground: false });
  console.log('wrote', t.file);
}
await browser.close();
