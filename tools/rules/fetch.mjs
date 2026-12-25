// Saves pages of dnd5e.wikidot.com into wikidot-cache/, word for word.
//
//   node tools/rules/fetch.mjs [--force] fighter fighter:battle-master feat:tough lineage:elf …
//   node tools/rules/fetch.mjs --from <folder of saved .html> [slug …]     (no network)
//
// The text is taken from the page itself by script, never summarised, so a quote from the cache is a quote
// from the site. A page already cached that way is skipped without --force; an older hand-made summary is
// replaced, with its text kept at the end under "Earlier notes".
import fs from 'node:fs';
import path from 'node:path';
import { inRoot, toText } from './lib.mjs';

const SITE = 'https://dnd5e.wikidot.com/';
const MARK = 'extracted by script';
const args = process.argv.slice(2);
const force = args.includes('--force');
const at = args.indexOf('--from');
const from = at < 0 ? '' : args[at + 1];
const named = args.filter((a, i) => !a.startsWith('--') && (at < 0 || i !== at + 1));
const slugs = named.length
  ? named
  : fs
      .readdirSync(from || '.')
      .filter(f => f.endsWith('.html'))
      .map(f => f.slice(0, -5).replaceAll('__', ':'));

const CLASSES =
  'artificer barbarian bard blood-hunter cleric druid fighter monk paladin ranger rogue sorcerer warlock wizard'.split(
    ' ',
  );
const SPECIAL = {
  'artificer:infusions': 'classes/artificer-infusions',
  'warlock:eldritch-invocations': 'classes/eldritch-invocations',
  lineage: 'races/lineage-index',
  spells: 'spells/spells-index',
};
/** Where a page is kept, without '.md'. An existing file under an older name is reused. */
function placeOf(slug) {
  if (SPECIAL[slug]) return SPECIAL[slug];
  const [a, b, c] = slug.split(':');
  if (a === 'feat') return `feats/${b}`;
  if (a === 'background') return `backgrounds/${b}`;
  if (a === 'lineage') return `races/${b}`;
  if (a === 'spell') return `spells/${b}`;
  if (a === 'spells') return `spells/spells-${b}`;
  if (CLASSES.includes(a)) {
    if (!b) return `classes/${a}`;
    if (c) return `classes/subclasses/${a}-${b}-${c}`; // a subclass's own option list (fighter:battle-master:maneuvers)
    const s = b.replace(/^the-/, '');
    const old = [`${a}-${b}`, `${a}-${s}`, `${a}-the-${s}`, b, `${a}-${b}-domain`].find(n =>
      fs.existsSync(inRoot('wikidot-cache/classes/subclasses', `${n}.md`)),
    );
    return `classes/subclasses/${old || `${a}-${b}`}`;
  }
  if (['adventuring-gear', 'armor', 'weapons', 'tools', 'wondrous-items'].includes(a)) return `items/${a}`;
  return `rules/${slug.replace(':', '-')}`;
}
async function page(slug) {
  if (from) {
    const file = path.join(from, `${slug.replaceAll(':', '__')}.html`);
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  }
  const res = await fetch(SITE + slug, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; rules-cache)' } });
  await new Promise(done => setTimeout(done, 250));
  return res.ok ? res.text() : null;
}

const count = { saved: 0, replaced: 0, skipped: 0, playtest: 0 };
const failed = [];
const queue = slugs.slice();
await Promise.all(
  [0, 1, 2, 3].map(async () => {
    while (queue.length) {
      const slug = queue.shift();
      const file = inRoot('wikidot-cache', `${placeOf(slug)}.md`);
      const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      if (old.slice(0, 400).includes(MARK) && !force) {
        count.skipped++;
        continue;
      }
      const html = await page(slug).catch(() => null);
      const text = html && toText(html);
      if (!text || text.length < 60) {
        failed.push(slug);
        continue;
      }
      // A class or lineage page mixes sources; a feat, background or subclass page is all from one.
      const oneSource = slug.includes(':') && !slug.startsWith('lineage:');
      const playtest = oneSource && /Unearthed Arcana/.test(/Source: ?([^\n]+)/.exec(text)?.[1] || '');
      if (playtest || /-(ua|hb)$|-ua-/.test(slug)) {
        count.playtest++;
        continue;
      }
      const notes =
        old && !old.slice(0, 400).includes(MARK) ? old : /\n# Earlier notes\n([\s\S]*)$/.exec(old)?.[1] || '';
      const head = `# ${SITE}${slug}\n\nSource: ${SITE}${slug}\nFetched: ${new Date().toISOString().slice(0, 10)}. Complete page text, ${MARK} from the page's HTML (verbatim, not a summary).\n\n`;
      const tail = notes
        ? `\n\n# Earlier notes\n\nWritten by hand or by a summary before this page was saved word for word. Where they differ, the text above is the site.\n\n${notes.trim()}\n`
        : '\n';
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, head + text + tail);
      count[old ? 'replaced' : 'saved']++;
    }
  }),
);
console.log(count, failed.length ? `not found: ${failed.join(', ')}` : '');
