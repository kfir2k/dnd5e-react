// Shared by the rules tools: the app's data files, the library rows as text, and Wikidot pages as text.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const inRoot = (...p) => path.join(ROOT, ...p);

/** Load TypeScript modules of the app ('/src/data/spells.ts') and return their exports, merged. */
export async function load(...files) {
  const vite = await createServer({
    root: ROOT,
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
    logLevel: 'error',
    optimizeDeps: { noDiscovery: true },
    cacheDir: inRoot('node_modules/.vite-rules'),
  });
  try {
    const out = {};
    for (const f of files) Object.assign(out, await vite.ssrLoadModule(f));
    return out;
  } finally {
    await vite.close();
  }
}

// ---------- Library rows ----------
// FEATURE_LIB, RACE_LIB and BACKGROUND_LIB hold one row per line, so a row can be read and rewritten on its own.
export const LIB_FILES = ['src/data/libraries.ts', 'src/data/backgrounds.ts'];
const isRow = line => /^\s*\{n:['"]/.test(line);
export const rowKey = r => `${r.g}|${r.n}`;

export function parseRow(line) {
  return new Function(`return (${line.trim().replace(/,\s*$/, '')})`)();
}
const str = s => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`;
export function show(v) {
  if (typeof v === 'string') return str(v);
  if (Array.isArray(v)) return `[${v.map(show).join(',')}]`;
  if (v && typeof v === 'object')
    return `{${Object.entries(v)
      .map(([k, x]) => `${/^[\w$]+$/.test(k) ? k : str(k)}:${show(x)}`)
      .join(',')}}`;
  return String(v);
}
/** Every library row in a data file: `[{line, row}]`, plus the lines themselves. */
export function readRows(file, text = fs.readFileSync(inRoot(file), 'utf8')) {
  const lines = text.split('\n');
  const rows = [];
  let array = '';
  lines.forEach((l, line) => {
    const start = /^export const (\w+)/.exec(l);
    if (start) array = start[1];
    if (isRow(l)) {
      const row = parseRow(l);
      if (row.g && row.d != null) rows.push({ line, row, array, file });
    }
  });
  return { lines, rows };
}

// ---------- Wikidot ----------
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”' };
Object.assign(ENT, { mdash: '—', ndash: '–', hellip: '…' });
const decode = s => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/&(\w+);/g, (m, n) => ENT[n] ?? m);
export const strip = s =>
  decode(s.replace(/<[^>]+>/g, ''))
    .replace(/\s+/g, ' ')
    .trim();
/** The whole text of a page, word for word, with headings, lists and tables marked. */
export function toText(html) {
  const title = html.indexOf('id="page-title"');
  const from = title < 0 ? html.indexOf('id="page-content"') : title;
  const info = html.indexOf('id="page-info"', from);
  const body = html
    .slice(html.indexOf('>', from) + 1, info < 0 ? html.length : info)
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '')
    .replace(/<h(\d)[^>]*>/g, (_, n) => `\n${'#'.repeat(+n)} `)
    .replace(/<tr[^>]*>([\s\S]*?)<\/tr>/g, (_, row) => {
      const cells = [...row.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map(c => strip(c[1]));
      return `\n| ${cells.join(' | ')} |\n`;
    })
    .replace(/<li[^>]*>/g, '\n- ')
    .replace(/<(p|div|ul|br|table)[^>]*>/g, '\n');
  return decode(body.replace(/<[^>]+>/g, ''))
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .split(/\n ?Help\n ?\|/)[0]
    .trim();
}

// ---------- The page of a subclass ----------
export const nameKey = s =>
  String(s ?? '')
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const subDir = 'wikidot-cache/classes/subclasses';
let subPages = null;
/** The saved page of a library group ("Cleric — Life Domain"): `{file, text}`, the site's own words only. */
export function subclassPage(g) {
  if (!subPages) {
    subPages = new Map();
    for (const file of fs.readdirSync(inRoot(subDir))) {
      if (!file.endsWith('.md')) continue;
      const all = fs.readFileSync(inRoot(subDir, file), 'utf8');
      const text = all.split('\n# Earlier notes\n')[0];
      const at = text.indexOf('verbatim, not a summary).');
      subPages.set(/wikidot\.com\/(\S+)/.exec(all)[1], { file, text: text.slice(at + 25).trim() });
    }
  }
  const [cls, sub] = g.split(' — ');
  const c = nameKey(cls).replace(/ /g, '-');
  const words = nameKey(sub)
    .split(' ')
    .filter(w => !/^(the|of|path|college|circle|way|oath|domain|school|order|patron)$/.test(w));
  const mine = [...subPages.keys()].filter(s => s.startsWith(`${c}:`));
  const partsOf = s => s.split(':')[1].split('-');
  const slug =
    mine.find(s => partsOf(s).join(' ') === nameKey(sub).replace(/ (domain|magic)$/, '')) ||
    mine.find(s => words.join('-') === s.split(':')[1].replace(/^the-/, '')) ||
    mine.find(s => words.some(w => w !== 'magic' && partsOf(s).includes(w)));
  return slug ? subPages.get(slug) : null;
}
