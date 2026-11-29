// Structural parity: for every shipped character and every tab, the visible page of the new build must have the same
// elements, classes and text as the original, at the same place and size.
// Usage: node tools/parity/dom.mjs [character-substring] [tab]
// Environment: PARITY_LANG=he, PARITY_SIZE=390x844, GEO=0 (skip the geometry).
import { characters, openApp, start } from './lib.mjs';

const TABS = [
  'overview',
  'build',
  'combat',
  'skills',
  'spells',
  'inventory',
  'features',
  'character',
  'notes',
  'bestiary',
];
const only = process.argv[2];
const onlyTab = process.argv[3];
const GEO = process.env.GEO !== '0';
const lang = process.env.PARITY_LANG || 'en';
const [width, height] = (process.env.PARITY_SIZE || '1280x900').split('x').map(Number);

/** Runs in the page: one line per element/text node. Hidden subtrees are skipped — only what the player can see counts. */
function dump([sel, geo]) {
  const out = [];
  const keepAttr = ['type', 'placeholder', 'title', 'dir', 'href', 'aria-label'];
  const walk = (n, depth) => {
    if (n.nodeType === 3) {
      const t = n.nodeValue.replace(/\s+/g, ' ').trim();
      if (t) out.push('  '.repeat(depth) + '"' + t + '"');
      return;
    }
    if (n.nodeType !== 1) return;
    const cs = getComputedStyle(n);
    if (cs.display === 'none') return;
    if (cs.display === 'contents') {
      for (const c of n.childNodes) walk(c, depth);
      return;
    }
    let line = '  '.repeat(depth) + n.tagName.toLowerCase();
    const cls = [...n.classList]
      .filter(c => !['visible', 'on-load'].includes(c))
      .sort()
      .join('.');
    if (cls) line += '.' + cls;
    for (const a of keepAttr) {
      const v = n.getAttribute(a);
      if (v) line += ` ${a}="${v.replace(/\s+/g, ' ')}"`;
    }
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName))
      line += ` value=${JSON.stringify(n.type === 'checkbox' ? n.checked : n.value)}`;
    if (n.classList.contains('bFlash')) {
      out.push(line);
      return;
    }
    if (n.disabled) line += ' disabled';
    const st = n.getAttribute('style');
    if (st) {
      const vars = [...n.style]
        .filter(p => p.startsWith('--') && !/gi-url|art/.test(p))
        .map(p => `${p}:${n.style.getPropertyValue(p).trim()}`)
        .sort()
        .join(';');
      if (vars) line += ` {${vars}}`;
      if (n.style.width) line += ` w=${parseFloat(n.style.width).toFixed(1)}`;
    }
    if (geo) {
      const r = n.getBoundingClientRect();
      line += ` @${Math.round(r.x)},${Math.round(r.y + scrollY)} ${Math.round(r.width)}x${Math.round(r.height)}`;
    }
    out.push(line);
    if (/^(TEXTAREA|SELECT|svg)$/.test(n.tagName)) return;
    for (const c of n.childNodes) walk(c, depth + 1);
  };
  const root = document.querySelector(sel);
  if (root) walk(root, 0);
  // a number of adjacent text nodes is a difference too (the Hebrew overlay matches whole nodes), so they are NOT merged
  return out;
}

const env = await start();
let bad = 0;
let checked = 0;
for (const [file, char] of characters()) {
  if (only && !file.includes(only)) continue;
  const a = await openApp(env.browser, env.oldApp.url, char, { lang, width, height });
  const b = await openApp(env.browser, env.newApp.url, char, { lang, width, height });
  for (const tab of TABS) {
    if (onlyTab && tab !== onlyTab) continue;
    for (const p of [a.page, b.page]) {
      await p.click(`#tab-${tab}`);
      await p.waitForTimeout(250);
      // Chrome can keep a dropdown as wide as its options were before they were translated.
      await p.evaluate(() => {
        for (const e of document.querySelectorAll('select')) {
          const was = e.style.display;
          e.style.display = 'none';
          void e.offsetWidth;
          e.style.display = was;
        }
      });
    }
    const parts = tab === 'overview' ? ['header', '#tabs', `#page-${tab}`] : [`#page-${tab}`];
    for (const sel of parts) {
      const x = await a.page.evaluate(dump, [sel, GEO]);
      const y = await b.page.evaluate(dump, [sel, GEO]);
      checked += x.length;
      const diffs = diff(x, y);
      if (diffs.length) {
        bad += diffs.length;
        console.log(`\n### ${file} · ${sel}: ${diffs.length} differing lines`);
        for (const d of diffs.slice(0, 24)) console.log(d.slice(0, 230));
      }
    }
  }
  for (const [n, p] of [
    ['old', a],
    ['new', b],
  ])
    if (p.errors.length) console.log(`!! ${file} ${n} console:`, [...new Set(p.errors)].slice(0, 6));
  await a.ctx.close();
  await b.ctx.close();
}
console.log(`\n${checked} lines compared, ${bad} differences`);
await env.stop();
process.exit(bad ? 1 : 0);

/** Minimal LCS-free diff: good enough to point at the spot, resynchronises within a window. */
function diff(x, y) {
  const out = [];
  let i = 0;
  let j = 0;
  while (i < x.length || j < y.length) {
    if (same(x[i], y[j])) {
      i++;
      j++;
      continue;
    }
    let found = false;
    for (let k = 1; k < 40 && !found; k++)
      for (let q = 0; q <= k; q++) {
        if (x[i + q] !== undefined && same(x[i + q], y[j + k - q])) {
          for (let z = 0; z < q; z++) out.push('- ' + x[i + z]);
          for (let z = 0; z < k - q; z++) out.push('+ ' + y[j + z]);
          i += q;
          j += k - q;
          found = true;
          break;
        }
      }
    if (!found) {
      if (i < x.length) out.push('- ' + x[i++]);
      if (j < y.length) out.push('+ ' + y[j++]);
    }
  }
  return out;
}

/** Equal, give or take a pixel of rounding. */
function same(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  const [pa, ga] = a.split(' @');
  const [pb, gb] = b.split(' @');
  if (pa !== pb || !ga || !gb) return false;
  const na = ga.split(/[ ,x]/).map(Number);
  const nb = gb.split(/[ ,x]/).map(Number);
  return na.every((v, i) => Math.abs(v - nb[i]) <= 1);
}
