// Every look a cast spell can have (board/cast/recipes.ts), at five moments, on one sheet to judge by eye.
// Usage: after a build, with `npx vite preview --port 4173` running: node tools/cast-sheet.mjs [look,look…]
//        THEME=slate  SIZE=390x844  LANG_=he  FPS=1 (prints frame times as well)  CPU=4 (slows the processor down)
//        Writes tools/review/cast-<theme>-<size>.png
import fs from 'node:fs';
import { chromium } from '@playwright/test';

const src = fs.readFileSync('src/features/combat/board/cast/recipes.ts', 'utf8');
const all = [...src.matchAll(/^ {2}(\w+): row\(/gm)].map(m => m[1]);
const looks = process.argv[2] ? process.argv[2].split(',') : all;
const theme = process.env.THEME || 'slate';
const [width, height] = (process.env.SIZE || '1180x820').split('x').map(Number);
const TIMES = [300, 650, 950, 1200, 1500];
const SCHOOL = {
  abjuration: 'Banishment',
  conjuration: 'Fog Cloud',
  divination: 'Detect Magic',
  enchantment: 'Bless',
  evocation: 'Light',
  illusion: 'Mirror Image',
  necromancy: 'Bestow Curse',
  transmutation: 'Haste',
  arcane: 'My Own Spell',
};
const spell = k => ({
  name: SCHOOL[k] || `Test ${k}`,
  meta: '1 Action · 60 ft · Instantaneous',
  desc: 'A burst of magic fills the place (Dex half).',
  prep: true,
  castTag: 'action',
  dmg: SCHOOL[k] ? '' : k === 'heal' ? '3d8 Healing' : '8d6',
  dmgType: SCHOOL[k] ? '' : k === 'physical' ? 'slashing' : k,
});
const hero = {
  charName: 'Mira',
  classId: 'wizard',
  level: 9,
  spellAbility: 'int',
  hpMax: 30,
  hpCurrent: 30,
  spellLevels: Array.from({ length: 10 }, (_, L) => ({
    total: L === 3 ? 30 : 0,
    used: 0,
    spells: L === 3 ? looks.map(spell) : [],
  })),
};
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width, height } });
page.on('pageerror', e => console.error('page:', e.message));
page.on('console', m => ['error', 'warning'].includes(m.type()) && console.error('console:', m.text()));
await page.addInitScript(
  ([h, t, l]) => {
    localStorage.setItem('dnd5e-binder-look-v1', JSON.stringify({ design: 'new', theme: t }));
    localStorage.setItem('dnd5e-binder-lang-v1', l);
    localStorage.setItem('dnd5e-binder-char-t1', JSON.stringify(h));
    localStorage.setItem('dnd5e-binder-roster-v1', '{"list":["t1"],"active":"t1","meta":{"t1":{"t":0}}}');
  },
  [hero, theme, process.env.LANG_ || 'en'],
);
await page.goto('http://localhost:4173/');
await page.click('#tab-combat');
await page.waitForSelector('.cast-stage', { state: 'attached' });
await page.waitForTimeout(500);
if (process.env.CPU) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: +process.env.CPU });
}
// The clock the stage reads is held still for each picture: a screenshot takes longer than the moment it shows.
const draw = async i => {
  await page.evaluate(() => document.querySelector('.dc-x')?.click());
  await page.evaluate(
    n => [...document.querySelectorAll('.lane.ln-action .brow')].filter(b => b.offsetParent)[n].click(),
    i,
  );
  await page.waitForTimeout(550);
};
const names = await page.evaluate(() =>
  [...document.querySelectorAll('.lane.ln-action .brow')]
    .filter(b => b.offsetParent)
    .map(b => b.querySelector('.bn').textContent),
);
const shots = [];
for (const k of looks) {
  const i = names.findIndex(n => n.includes(spell(k).name));
  if (i < 0) {
    console.error('not on the board:', k, names);
    continue;
  }
  await draw(i);
  const fps =
    process.env.FPS &&
    (await page.evaluate(
      () =>
        new Promise(done => {
          const gaps = [];
          let was = performance.now();
          const t0 = was;
          const f = now => {
            gaps.push(now - was);
            was = now;
            if (now - t0 < 2100) requestAnimationFrame(f);
            else {
              gaps.sort((a, b) => a - b);
              done(
                `median ${gaps[gaps.length >> 1].toFixed(1)} ms, 95% ${gaps[Math.floor(gaps.length * 0.95)].toFixed(1)} ms, worst ${gaps.at(-1).toFixed(0)} ms`,
              );
            }
          };
          document.querySelector('#drawnCard .bkey.go').click();
          requestAnimationFrame(f);
        }),
    ));
  if (fps) {
    console.log(k.padEnd(14), fps);
    await draw(i);
  }
  await page.evaluate(() => {
    const real = performance.now.bind(performance);
    window.__at = real();
    window.__real = real;
    performance.now = () => window.__at;
    window.__t0 = window.__at;
    document.querySelector('#drawnCard .bkey.go').click();
  });
  const row = [];
  for (const t of TIMES) {
    await page.evaluate(
      ms =>
        new Promise(ok => {
          window.__at = window.__t0 + ms;
          requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(ok)));
        }),
      t,
    );
    row.push((await page.screenshot({ type: 'jpeg', quality: 80 })).toString('base64'));
  }
  await page.evaluate(() => {
    window.__at = window.__t0 + 5000;
    return new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok))).then(() => {
      performance.now = window.__real;
    });
  });
  shots.push([k, row]);
}
const w = width > height ? 380 : 190;
const sheet = await browser.newPage({ viewport: { width: w * TIMES.length + 20, height: 800 } });
await sheet.setContent(
  `<body style="margin:0;background:#222;color:#fff;font:14px sans-serif">${shots
    .map(
      ([k, r]) =>
        `<div>${k}</div><div style="display:flex;gap:4px">${r.map(b => `<img width=${w} src="data:image/jpeg;base64,${b}">`).join('')}</div>`,
    )
    .join('')}`,
);
fs.mkdirSync('tools/review', { recursive: true });
const file = `tools/review/cast-${theme}-${width}x${height}${process.env.LANG_ ? `-${process.env.LANG_}` : ''}${process.argv[2] ? '-some' : ''}.png`;
await sheet.screenshot({ path: file, fullPage: true });
console.log(file);
await browser.close();
