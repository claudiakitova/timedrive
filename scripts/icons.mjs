// Renders public/favicon.svg into the PNG icons iOS and Android need.
// Run with: npm run icons
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';

const svg = readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8');
const out = (name) => new URL(`../public/${name}`, import.meta.url);

// iOS rounds the corners itself and Android masks them, so those versions
// get a square background; maskable also keeps the art in the safe middle.
const square = svg.replace('rx="112"', 'rx="0"');
const jobs = [
  { name: 'icon-192.png', size: 192, art: svg, pad: 0 },
  { name: 'icon-512.png', size: 512, art: svg, pad: 0 },
  { name: 'apple-touch-icon.png', size: 180, art: square, pad: 0 },
  { name: 'icon-maskable-512.png', size: 512, art: square, pad: 0.1 },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const { name, size, art, pad } of jobs) {
  await page.setViewportSize({ width: size, height: size });
  const inner = Math.round(size * (1 - 2 * pad));
  await page.setContent(
    `<html><body style="margin:0;background:${pad ? '#e9740f' : 'transparent'};display:grid;place-items:center;width:${size}px;height:${size}px">
     <div style="width:${inner}px;height:${inner}px">${art.replace('<svg ', `<svg width="${inner}" height="${inner}" `)}</div></body></html>`,
  );
  await page.screenshot({ path: out(name).pathname.replace(/^\/(\w:)/, '$1'), omitBackground: !pad });
  console.log('wrote', name);
}
await browser.close();
