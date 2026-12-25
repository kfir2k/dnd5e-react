// What a change to the rules does to real characters: loads every sheet in Characters/ with the code of another
// checkout (a git worktree of the last release) and with this one, and prints what differs.
//
//   node tools/rules/sheets.mjs <folder of the other checkout> [part of a file name]
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { runInAction } from 'mobx';
import { createServer } from 'vite';
import { inRoot, ROOT } from './lib.mjs';

const [other, only = ''] = process.argv.slice(2);
const dom = new JSDOM('', { url: 'http://localhost/' });
for (const k of ['window', 'document', 'localStorage', 'sessionStorage', 'MutationObserver', 'HTMLElement', 'Node'])
  Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true });
dom.window.matchMedia = globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });

const files = fs
  .readdirSync(inRoot('Characters'))
  .filter(f => f.endsWith('.json') && !/bestiary/i.test(f) && f.includes(only));
async function sheets(root, cache) {
  const vite = await createServer({
    root,
    configFile: false,
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
    logLevel: 'error',
    optimizeDeps: { noDiscovery: true },
    cacheDir: inRoot('node_modules', cache),
  });
  const at = f => vite.ssrLoadModule(`/src/${f}.ts`);
  const { S, defaultState, replaceState } = await at('store/state');
  const { migrateAll, startDerived } = await at('store/migrate');
  const { calc } = await at('rules/hud');
  const { fxStat, score } = await at('rules/effects');
  const { saveTotal, skillTotal } = await at('rules/tempMods');
  const { buildCard } = await at('party/card');
  startDerived();
  const out = {};
  const warn = console.warn;
  console.warn = () => {}; // MobX: changes outside an action
  for (const f of files) {
    const saved = JSON.parse(fs.readFileSync(inRoot('Characters', f), 'utf8'));
    if (saved.format) continue;
    runInAction(() => {
      replaceState(Object.assign(defaultState(), saved));
      migrateAll();
    });
    const { v: _v, t: _t, ...card } = buildCard();
    out[f] = {
      sheet: JSON.parse(JSON.stringify(S)),
      numbers: {
        card,
        init: calc('initiative'),
        passive: calc('passive'),
        investigation: calc('passiveInv'),
        hpBonus: fxStat('hpmax'),
        scores: Object.fromEntries(['str', 'dex', 'con', 'int', 'wis', 'cha'].map(k => [k, score(k)])),
        saves: Object.fromEntries(['str', 'dex', 'con', 'int', 'wis', 'cha'].map(k => [k, saveTotal(k)])),
        skills: Object.fromEntries(Object.keys(S.skills).map(k => [k, skillTotal(k)])),
      },
    };
  }
  console.warn = warn;
  await vite.close();
  return out;
}
/** Cards are matched by title, so one added in the middle isn't a change of every card after it. */
const named = v =>
  Array.isArray(v) && v[0]?.title != null ? Object.fromEntries(v.map((x, i) => [x.title || i, x])) : v;
function diff(a, b, at = '') {
  if (JSON.stringify(a) === JSON.stringify(b)) return [];
  const [x, y] = [named(a), named(b)];
  if (x && y && typeof x === 'object' && typeof y === 'object')
    return [...new Set([...Object.keys(x), ...Object.keys(y)])].flatMap(k => diff(x[k], y[k], at ? `${at} › ${k}` : k));
  const cut = v => (v === undefined ? '(none)' : JSON.stringify(v).slice(0, 160));
  return [`${at}\n      was ${cut(a)}\n      now ${cut(b)}`];
}
const was = await sheets(other, '.vite-rules-old');
const now = await sheets(ROOT, '.vite-rules');
for (const f of Object.keys(now)) {
  const d = diff(was[f], now[f]);
  console.log(`\n### ${f}: ${d.length ? `${d.length} difference(s)` : 'the same'}`);
  for (const l of d) console.log(`   ${l}`);
}
process.exit(0);
