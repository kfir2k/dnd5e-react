// Shared by the parity checks: serves the original app (legacy/) and the new build (dist/) side by side.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

export function serve(dirs) {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p.endsWith('/')) p += 'index.html';
    for (const d of dirs) {
      const f = path.join(ROOT, d, p);
      if (f.startsWith(path.join(ROOT, d)) && fs.existsSync(f) && fs.statSync(f).isFile()) {
        res.writeHead(200, {
          'content-type': TYPES[path.extname(f)] || 'application/octet-stream',
          'cache-control': 'no-store',
        });
        fs.createReadStream(f).pipe(res);
        return;
      }
    }
    res.writeHead(404).end();
  });
  return new Promise(r =>
    server.listen(0, '127.0.0.1', () =>
      r({ url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() }),
    ),
  );
}

export async function start() {
  const oldApp = await serve(['legacy', 'public', 'src/assets', 'node_modules/@fontsource']);
  const newApp = await serve(['dist']);
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome' });
  return {
    oldApp,
    newApp,
    browser,
    stop: async () => {
      await browser.close();
      oldApp.close();
      newApp.close();
    },
  };
}

/** Every character export shipped with the repo (bundles and the bestiary sample excluded). */
export function characters() {
  const dir = path.join(ROOT, 'Characters');
  return fs
    .readdirSync(dir)
    .filter(f => f.endsWith('.json') && !/bestiary/i.test(f))
    .map(f => [f, JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))])
    .filter(([, d]) => !d.format);
}

/** A page with one character on the roster and nothing else in storage. Third-party requests are blocked. */
export async function openApp(browser, url, char, { lang = 'en', tab = 'overview', width = 1280, height = 900 } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    deviceScaleFactor: 1,
  });
  await ctx.addInitScript(
    ([c, l, t]) => {
      if (localStorage.getItem('seeded')) return;
      localStorage.setItem('seeded', '1');
      localStorage.setItem('dnd5e-binder-char-c1', JSON.stringify(c));
      localStorage.setItem(
        'dnd5e-binder-roster-v1',
        JSON.stringify({ list: ['c1'], active: 'c1', meta: { c1: { t: 1 } } }),
      );
      localStorage.setItem(
        'dnd5e-binder-backup-v1',
        JSON.stringify({ chars: { c1: { t: Date.now(), seen: 1 } }, iosTip: 1 }),
      );
      localStorage.setItem('dnd5e-binder-lang-v1', l);
      localStorage.setItem('dnd5e-binder-tab-v1', t);
    },
    [char, lang, tab],
  );
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
  // The original asks Google for its fonts; answer with the same files the new build bundles.
  const css = [
    ['cinzel', '500'],
    ['cinzel', '700'],
    ['crimson-pro', '400'],
    ['crimson-pro', '600'],
    ['crimson-pro', '400-italic'],
  ]
    .map(([f, w]) =>
      fs
        .readFileSync(path.join(ROOT, 'node_modules/@fontsource', f, w + '.css'), 'utf8')
        .replaceAll('./files/', url + f + '/files/'),
    )
    .join('\n');
  await ctx.route(/fonts\.googleapis\.com/, r => r.fulfill({ contentType: 'text/css', body: css }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
  page.on('console', m => {
    if (m.type() === 'error' && !/ERR_FAILED|404/.test(m.text())) errors.push(m.text().slice(0, 400));
  });
  await page.goto(url);
  await page.waitForSelector('#tabs .tab-btn');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  return { ctx, page, errors };
}
