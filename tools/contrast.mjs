// Can every word be read in every theme? Opens the built app (npm run build, then npx vite preview --port 4173), walks the
// tabs and the main windows in each theme, and compares the colour of every piece of text with the pixels really behind it.
// Usage: node tools/contrast.mjs [theme,theme…]     Text needs 4.5:1, large text 3:1 (WCAG AA). Exits 1 on a miss.
//        AA=7 asks for that instead of 4.5 (and 4.5 of large text): what the high contrast themes promise.
//        SIZE=820x1180  another screen;  CHAR="Din Karter.json"  another sheet;  VIEWS=combat,dm  only some views.
import fs from 'node:fs';
import { chromium } from '@playwright/test';
import { PNG } from 'pngjs';

const THEMES = [...fs.readFileSync('src/app/themes.ts', 'utf8').matchAll(/id: '(\w+)',\s+name: '[^']+',\s+note/g)].map(
  m => m[1],
);
const themes = process.argv[2] ? process.argv[2].split(',') : THEMES;
const unknown = themes.filter(t => !THEMES.includes(t));
if (unknown.length) {
  console.error(`No such theme: ${unknown.join(', ')}. There are ${THEMES.join(', ')}`);
  process.exit(2);
}
const AA = +(process.env.AA || 4.5);
const [width, height] = (process.env.SIZE || '1366x900').split('x').map(Number);
const hero = JSON.parse(fs.readFileSync(`Characters/${process.env.CHAR || 'Cassian Starfall.json'}`, 'utf8'));
hero.hpCurrent = Math.ceil(hero.hpMax * 0.6);
hero.states = [
  { id: 's1', name: 'Poisoned', key: 'poisoned', dur: null },
  { id: 's2', name: 'Raging', key: 'raging', dur: 2 },
];
hero.concentration = { name: 'Bless' };

const tab = id => p => p.evaluate(i => document.getElementById(`tab-${i}`).click(), id);
const press = sel => p => p.evaluate(s => document.querySelector(s).click(), sel);
/** Presses the tab's Edit switch, unless what it brings is there already. */
const edit = (lock, sel) => p =>
  p.evaluate(([l, s]) => document.querySelector(s)?.offsetParent || document.querySelector(l).click(), [lock, sel]);
const VIEWS = {
  overview: [tab('overview')],
  'an ability': [tab('overview'), press('.bn.ab-dex')],
  build: [tab('build')],
  combat: [tab('combat')],
  skills: [tab('skills')],
  spells: [tab('spells')],
  'spells editing': [tab('spells'), edit('#spellsLockBtn', '.sc-del')],
  'spell deck': [tab('spells'), press('#spellsViewToggle button:last-child')],
  'a deck card': [tab('spells'), press('#spellsViewToggle button:last-child'), press('.dk-open')],
  inventory: [tab('inventory')],
  'pack table': [tab('inventory'), press('#packViewToggle .fv-as-table'), press('#equipList .ft-line')],
  features: [tab('features')],
  'features table': [tab('features'), press('#featuresViewToggle .fv-as-table'), press('#featureList .ft-line')],
  'features editing': [tab('features'), press('#featuresLockBtn')],
  character: [tab('character')],
  notes: [tab('notes')],
  bestiary: [tab('bestiary')],
  conditions: [tab('combat'), press('#ckAddConditionBtn, .hero [title="Add a condition"]')],
  settings: [press('#settingsBtn')],
  appearance: [press('#lookBtn')],
  characters: [press('#charsBtn')],
  'level up': [press('#levelUpBtn')],
  search: [p => p.keyboard.press('/')],
  // (only where the hero is a bar: SIZE=820x1180)
  'hero menu': [
    p =>
      p.evaluate(() => {
        document.querySelector('#heroMore')?.click();
      }),
    p =>
      p.evaluate(() => {
        for (const key of document.querySelectorAll('#quickRefToggles button:not(.on)')) key.click();
      }),
  ],
  'damage pad': [press('#heroDmg')],
  'a spell': [tab('spells'), press('#page-spells .spell-card')],
  'a question': [press('#settingsBtn'), press('#resetBtn')],
  rest: [press('#longRestBtn, #restBtn')],
  'spell library': [tab('spells'), edit('#spellsLockBtn', '#spellAddBtn'), p => p.click('#spellAddBtn')],
  'feature library': [tab('features'), edit('#featuresLockBtn', '#featureAddBtn'), p => p.click('#featureAddBtn')],
  'item index': [tab('inventory'), press('#eqIndexBtn')],
  'packing list': [tab('inventory'), press('#eqPackBtn')],
  'new item': [tab('inventory'), press('#eqNewItemBtn')],
  'roll helper': [tab('combat'), press('#ckPlanWizard')],
  'an action': [tab('combat'), press('.brow, .ck-card')],
  'a spell card': [tab('combat'), press('.g-sp1 .brow, .ck-card.z-spell')],
  'a used turn': [tab('combat'), press('.ln-action .lane-h'), press('.ln-reaction .lane-h')],
  'making a plan': [tab('combat'), press('#ckPlanEdit'), press('.brow')],
  'a fight': [tab('combat'), press('#encGo'), press('#encRoll'), press('#encTurn')],
  wizard: [press('#charsBtn'), p => p.click('.wiz-entry')],
  map: [press('#mapBtn')],
  dm: [press('#dmBtn')],
  'dm fight': [press('#dmBtn'), fight],
  // Last: these leave a table and a map behind them.
  'the DM’s map': [shownMap, press('#mapBtn'), p => p.waitForSelector('#lmFeed')],
  'live map': [press('#dmBtn'), liveMap],
  'map tools': [press('#dmBtn'), mapTools],
};
/** Two heroes against a monster with a full stat block, the first of them acting. */
async function fight(p) {
  await p.click('#dmNew');
  await p.click('#dmByName');
  for (const [n, i] of [
    ['Mira', '19'],
    ['Tobin', '12'],
  ]) {
    await p.fill('#dmName', n);
    await p.fill('#dmInit', i);
    await p.press('#dmInit', 'Enter');
  }
  await p.click('#dmByMonster');
  await p.fill('#dmMq', 'lich');
  await p.click('[data-mon=lich]');
  await p.click('#dmMons [data-plus=lich]');
  await p.click('#dmStart');
}
/** What a player was shown last, as this device would have kept it. */
async function shownMap(p) {
  await p.addInitScript(() => {
    const map = { id: 'm1', name: 'The Valley', w: 1600, h: 900, rev: 1, pins: [] };
    const feed = [
      { at: 1, k: 'map', text: 'The Valley' },
      { at: 2, k: 'msg', text: 'The wheel is still turning.' },
    ];
    localStorage.setItem('dnd5e-binder-live-map-v1', JSON.stringify({ code: 'K7FQ2M', map, feed }));
  });
  await p.reload();
  await p.waitForSelector('.tab-page.active');
}
/** The DM, live, with the panel open. A second visit finds the table and the first map still on show. */
async function liveMap(p) {
  await p.click('#dmMapBtn');
  await p.setInputFiles('#mapImageFile', 'public/class-art/artificer-hero.jpg');
  await p.click('#lmPins');
  await p.click('.map-pintool');
  await p.locator('#mapStage').click({ position: { x: 300, y: 200 } });
  await p.fill('#mapSelLabel', 'Old Mill');
  if (await p.locator('#lmGo').count()) await p.click('#lmGo');
  else await p.click('#lmLive');
  await p.fill('#lmMsg', 'The wheel is still turning.');
  await p.press('#lmMsg', 'Enter');
}
/** The same map with the panel put away: the tools, the pins and their list. */
async function mapTools(p) {
  await liveMap(p);
  await p.keyboard.press('Escape');
  await press('#lmPins')(p);
  await press('#mapPinsBtn')(p);
  await press('.map-pinrow')(p);
  await press('#lmTool-reveal')(p);
  await p.waitForSelector('#lmShape-32');
  await press('#lmPins')(p);
}
const views = process.env.VIEWS ? process.env.VIEWS.split(',') : Object.keys(VIEWS);

/** In the page: every visible run of text, with its colour (opacity included) and where it stands. */
function texts() {
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = c => {
    cv.clearRect(0, 0, 1, 1);
    cv.fillStyle = c;
    cv.fillRect(0, 0, 1, 1);
    return [...cv.getImageData(0, 0, 1, 1).data];
  };
  const out = [];
  const put = (el, r, text) => {
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || r.width < 3 || r.height < 6 || r.top < 0 || r.left < 0) return;
    if (r.bottom > innerHeight || r.right > innerWidth) return;
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!top || !(el === top || el.contains(top) || top.contains(el))) return; // something lies over it
    let o = 1;
    const y = r.top + r.height / 2;
    for (let e = el; e; e = e.parentElement) {
      if (e !== el && getComputedStyle(e).overflowY !== 'visible') {
        const box = e.getBoundingClientRect();
        if (y > box.bottom || y < box.top) return; // scrolled out of its list
      }
      o *= +getComputedStyle(e).opacity;
      if (e.matches('[aria-hidden=true],:disabled')) return;
    }
    if (o < 0.05) return;
    const c = rgba(cs.webkitTextFillColor || cs.color);
    if (c[3] < 10) return;
    const px = parseFloat(cs.fontSize);
    out.push({
      c: [c[0], c[1], c[2], (c[3] / 255) * o],
      r: [r.left, r.top, r.width, r.height],
      big: px >= 24 || (px >= 18.6 && +cs.fontWeight >= 700),
      who: `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}.${[...el.classList].slice(0, 2).join('.')}`,
      text: text.trim().slice(0, 24),
    });
  };
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (!n.data.trim() || /^[^\p{L}\p{N}]+$/u.test(n.data)) continue; // words and numbers, not ornaments
    range.selectNodeContents(n);
    put(n.parentElement, range.getClientRects()[0] || new DOMRect(), n.data);
  }
  for (const f of document.querySelectorAll('input:not([type=checkbox],[type=radio],[type=file]),select,textarea'))
    if (f.value) put(f, f.getBoundingClientRect(), f.value);
  return out;
}
const lum = c => {
  const [r, g, b] = c.map(v => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

const browser = await chromium.launch({ channel: process.env.CI ? undefined : 'chrome' });
async function check(theme) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  await ctx.addInitScript(
    ([h, t]) => {
      sessionStorage.clear(); // every view starts from the sheet, not from where the last one was left
      localStorage.setItem('dnd5e-binder-look-v1', JSON.stringify({ design: 'new', theme: t, motion: false }));
      localStorage.setItem('dnd5e-binder-char-t1', JSON.stringify(h));
      localStorage.setItem('dnd5e-binder-roster-v1', '{"list":["t1"],"active":"t1","meta":{"t1":{"t":0}}}');
      localStorage.setItem('dnd5e-binder-party-local', '1');
    },
    [hero, theme],
  );
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const bad = new Map();
  let n = 0;
  for (const v of views) {
    await page.goto('http://localhost:4173/');
    await page.waitForSelector('.tab-page.active');
    for (const step of VIEWS[v]) await step(page);
    await page.waitForTimeout(700);
    for (let k = 0; k < 6; k++) {
      // A screenful at a time, to the end of the page.
      const more =
        k === 0 ||
        (await page.evaluate(() => {
          const from = scrollY;
          scrollBy(0, innerHeight * 0.75);
          return scrollY > from + 20;
        }));
      if (!more) break;
      const found = await page.evaluate(texts);
      const css = await page.addStyleTag({
        content:
          '*,*::before,*::after,*::placeholder{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;caret-color:transparent!important;transition:none!important}',
      });
      const shot = PNG.sync.read(await page.screenshot());
      await css.evaluate(e => e.remove());
      for (const t of found) {
        n++;
        // The middle value of a grid of points behind the words: a border or an icon in the way doesn't decide it.
        const pts = [];
        for (let i = 1; i < 8; i++)
          for (const y of [0.25, 0.5, 0.75]) {
            const at = (Math.floor(t.r[1] + t.r[3] * y) * width + Math.floor(t.r[0] + (t.r[2] * i) / 8)) * 4;
            pts.push([shot.data[at], shot.data[at + 1], shot.data[at + 2]]);
          }
        pts.sort((a, b) => lum(a) - lum(b));
        const bg = pts[pts.length >> 1];
        const fg = [0, 1, 2].map(i => t.c[i] * t.c[3] + bg[i] * (1 - t.c[3]));
        const r = ratio(fg, bg);
        if (r >= (t.big ? (AA > 4.5 ? 4.5 : 3) : AA)) continue;
        const key = `${t.who}`;
        const was = bad.get(key);
        if (!was || r < was.r) bad.set(key, { r, v, text: t.text, times: (was?.times || 0) + 1 });
        else was.times++;
      }
    }
  }
  await ctx.close();
  const list = [...bad].sort((a, b) => a[1].r - b[1].r);
  console.log(`\n${theme}: ${n} pieces of text, ${list.length} kinds below AA`);
  for (const [k, b] of list)
    console.log(`  ${b.r.toFixed(2)}  ${k}  "${b.text}"  (${b.v}${b.times > 1 ? `, ×${b.times}` : ''})`);
  return list.length;
}
// Three at a time: quick without starving the machine.
let left = 0;
const queue = [...themes];
await Promise.all(
  Array.from({ length: 3 }, async () => {
    while (queue.length) {
      // Not `left += await …`: that reads `left` before waiting, and what the others found meanwhile is lost.
      const missed = await check(queue.shift());
      left += missed;
    }
  }),
);
await browser.close();
process.exit(left ? 1 : 0);
