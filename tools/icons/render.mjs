// Renders the app icons in public/icons/ from tools/icons/icon.svg, with the Playwright Chromium
// the e2e tests already use:  node tools/icons/render.mjs
//  - icon-192 / icon-512: the rounded tile, transparent corners (manifest "any", favicon)
//  - icon-512-maskable / apple-touch-icon: a full square (the OS cuts its own shape), the
//    artwork shrunk into the central safe circle so no mask crops it.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', '..', 'public', 'icons');
const svg = readFileSync(join(here, 'icon.svg'), 'utf8');
const defs = svg.match(/<defs>[\s\S]*<\/defs>/)[0];

const tile = svg;
const square = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${defs}
  <rect width="512" height="512" fill="url(#bg)"/>
  <use href="#art" transform="translate(256 262) scale(0.78) translate(-256 -262)"/>
</svg>`;

const jobs = [
  ['icon-192.png', tile, 192],
  ['icon-512.png', tile, 512],
  ['icon-512-maskable.png', square, 512],
  ['apple-touch-icon.png', square, 180],
];

// Playwright's own Chromium if it is installed, else the system's Chrome or Edge.
let browser;
for (const channel of [undefined, 'chrome', 'msedge']) {
  try {
    browser = await chromium.launch(channel ? { channel } : {});
    break;
  } catch {}
}
if (!browser) throw new Error('No Chromium found: run "npx playwright install chromium".');
const page = await browser.newPage();
for (const [name, src, size] of jobs) {
  await page.setViewportSize({ width: size, height: size });
  const html = src.replace('<svg ', `<svg width="${size}" height="${size}" `).replace(/ width="512" height="512"/, '');
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block}</style>${html}`);
  await page.screenshot({ path: join(out, name), omitBackground: true });
  console.log(`wrote public/icons/${name} (${size}×${size})`);
}
await browser.close();
