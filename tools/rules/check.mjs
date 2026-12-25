// Compares the game data with the Wikidot pages saved word for word in wikidot-cache/ (no network).
//
//   npm run rules            every group; exits 1 on a difference that isn't explained in known.mjs
//   npm run rules -- races   one group
//
// It checks what a script can: names, levels, and numbers in tables. What a rule *says* is read by people.
import fs from 'node:fs';
import { KNOWN } from './known.mjs';
import { inRoot, nameKey as key, load, subclassPage } from './lib.mjs';

const D = await load(
  '/src/data/spells.ts',
  '/src/data/classes-races.ts',
  '/src/data/libraries.ts',
  '/src/data/backgrounds.ts',
  '/src/data/equipment.ts',
);
const read = p => {
  const text = fs.readFileSync(inRoot('wikidot-cache', p), 'utf8').split('\n# Earlier notes\n')[0];
  return text.slice(text.indexOf('verbatim, not a summary).') + 25).trim();
};
const has = p => fs.existsSync(inRoot('wikidot-cache', p));
const files = dir => fs.readdirSync(inRoot('wikidot-cache', dir)).filter(f => f.endsWith('.md'));
const cells = line =>
  line
    .split('|')
    .slice(1, -1)
    .map(c => c.trim());

const groups = {};
const diff = (group, id, text) => {
  (groups[group] ||= []).push({ id: `${group}: ${id}`, text });
};

// ---------- Spells: every field of the master table ----------
function spells() {
  const site = new Map();
  let lv = -1;
  for (const l of read('spells/spells-index.md').split('\n')) {
    if (l.startsWith('## Table')) lv++;
    if (!l.startsWith('| ') || /^\| Spell Name/.test(l)) continue;
    const [n, school, time, range, dur, comp] = cells(l);
    if (/\((UA|HB)\)/.test(n)) continue;
    site.set(key(n), { n, lv, school: school.replace(/ .*/, ''), time, range, dur, comp });
  }
  const norm = s =>
    String(s ?? '')
      .toLowerCase()
      .replace(/concentration|conc\.?/g, 'c')
      .replace(/up to/g, '')
      .replace(/minutes?|mins?/g, 'm')
      .replace(/hours?|hrs?/g, 'h')
      .replace(/feet|foot|ft\.?/g, '')
      .replace(/[^a-z0-9]/g, '')
      .replace(/^1(action|bonusaction|reaction)/, '$1');
  const mine = new Map(Object.values(D.SPELL_DB).map(s => [key(s.n), s]));
  for (const [k, s] of site) {
    const m = mine.get(k);
    if (!m) {
      diff('spells', s.n, `missing (level ${s.lv})`);
      continue;
    }
    const ritual = m.t.endsWith('r');
    const range = s.range.replace(/ \((.*?)[- ](foot|mile)[- ]?(.*?)\)/, (_, a) => ` ${a}ft`);
    const pairs = [
      ['level', m.lv, s.lv],
      ['school', D.SP_SCHOOL[m.sc], s.school],
      ['time', D.SP_TIME[ritual ? m.t.slice(0, -1) : m.t], s.time.replace(/ [RT]+$/, '')],
      ['ritual', ritual, / R\b/.test(s.time)],
      ['duration', D.SP_DUR[m.du] ?? m.du, s.dur],
      ['components', m.cp, s.comp],
      // The shape (cone, line…) is the app's own addition.
      ['range', /^\d+$/.test(m.rg) ? `${m.rg}ft` : m.rg.replace(/ (cone|line|cube|dome)$/, ''), range],
    ];
    for (const [what, a, b] of pairs)
      if (norm(a) !== norm(b)) diff('spells', `${s.n} ${what}`, `app "${a}", site "${b}"`);
  }
  for (const [k, m] of mine) if (!site.has(k)) diff('spells', m.n, 'not in the site’s table');
}

// ---------- Class features against the level table ----------
const PLAIN = s => key(s.replace(/\s*\((Optional|x\d+|[^)]*d\d+[^)]*|\d+\/rest|\w+ use[^)]*|CR [^)]*)\)/gi, ''));
/** A row's name without the class or level the library adds: "Expertise (Bard)", "Font of Magic (…)". */
const rowName = n => key(n.replace(/\s*\([^)]*\)\s*$/, ''));
function classes() {
  for (const c of Object.values(D.CLASSES)) {
    const file = `classes/${key(c.name).replace(/ /g, '-')}.md`;
    if (!has(file)) continue;
    const rows = D.FEATURE_LIB.filter(e => e.g === c.name);
    let at = -1;
    const seen = new Set();
    for (const l of read(file).split('\n')) {
      if (/^\| Level \|/.test(l)) {
        if (at >= 0) break;
        at = cells(l).indexOf('Features');
      }
      const lv = /^\| (\d+)(st|nd|rd|th) \|/.exec(l);
      if (at < 0 || !lv) continue;
      for (const raw of (cells(l)[at] || '').split(/,\s*(?![^(]*\))/)) {
        const n = PLAIN(raw);
        if (!n || n === 'ability score improvement' || /( feature| improvements?)$/.test(n) || seen.has(n)) continue;
        seen.add(n);
        const row = rows.find(e => rowName(e.n) === n || key(e.n) === n);
        if (!row) diff('classes', `${c.name} ${raw}`, `no row (level ${lv[1]})`);
        else if (num(row.l) !== +lv[1]) diff('classes', `${c.name} ${raw}`, `row at level ${row.l}, site ${lv[1]}`);
      }
    }
    if (at < 0) diff('classes', c.name, 'no level table found on the page');
  }
}
const num = v => Number.parseInt(v, 10) || 0;

// ---------- Subclass features against each subclass page ----------
function subclasses() {
  const groupsOf = [...new Set(D.FEATURE_LIB.map(e => e.g).filter(g => / — /.test(g)))];
  for (const g of groupsOf) {
    const page = subclassPage(g);
    if (!page) {
      diff('subclasses', g, 'no page');
      continue;
    }
    const rows = D.FEATURE_LIB.filter(e => e.g === g);
    const parts = `\n${page.text}`.split(/\n#+ /).slice(1);
    for (const p of parts) {
      const [title] = p.split('\n');
      const lv = /\b(\d+)(?:st|nd|rd|th)[- ]level/i.exec(p.slice(title.length));
      const n = key(title.replace(/\s*\([^)]*\)/g, '').replace(/^Channel Divinity: /, ''));
      if (!lv || / (spells|maneuvers)$/.test(n)) continue;
      const row = rows.find(e => rowName(e.n) === n || key(e.n) === n) || rows.find(e => key(e.n).includes(n));
      if (!row) diff('subclasses', `${g} / ${title}`, `no row (level ${lv[1]})`);
      else if (num(row.l) !== +lv[1])
        diff('subclasses', `${g} / ${title}`, `row at level ${row.l}, page says ${lv[1]}`);
    }
  }
}

// ---------- Races: speed and darkvision ----------
// The table plays by the site: where a page gives more than one printing, the first is the race's own.
const RACE_PAGES = { elfastral: 'elf-astral', custom: 'custom' };
function races() {
  const pages = new Set(Object.entries(D.RACES).map(([id, r]) => RACE_PAGES[id] || key(r.name).replace(/ /g, '-')));
  for (const f of files('races')) {
    const slug = f.replace('.md', '');
    if (slug !== 'lineage-index' && !pages.has(slug)) diff('races', slug, 'no lineage of that name');
  }
  for (const [id, r] of Object.entries(D.RACES)) {
    const slug = RACE_PAGES[id] || key(r.name).replace(/ /g, '-');
    if (!has(`races/${slug}.md`)) {
      diff('races', r.name, `no page "${slug}"`);
      continue;
    }
    const parts = `\n${read(`races/${slug}.md`)}`.split(/\n# /);
    const first = parts.slice(1).find(p => !/^[^\n]*Unearthed/.test(p) && /speed/i.test(p)) || parts.join('\n');
    const base = first.split(/\n## /)[0];
    const speed = /walking speed (?:is|of) (\d+)/i.exec(base)?.[1];
    if (speed && +speed !== r.speed) diff('races', `${r.name} speed`, `app ${r.speed}, site ${speed}`);
    const dark = /darkvision/i.test(base) && /within (\d+) feet/i.exec(base.slice(base.search(/darkvision/i)))?.[1];
    if (dark && +dark !== num(r.dark)) diff('races', `${r.name} darkvision`, `app ${r.dark || 'none'}, site ${dark}`);
    if (!dark && r.dark && !/darkvision/i.test(first))
      diff('races', `${r.name} darkvision`, `app ${r.dark}, site none`);
  }
}

// ---------- Armor and weapons ----------
function gear() {
  const armor = new Map();
  let kind = '';
  for (const l of read('items/armor.md').split('\n')) {
    if (l.startsWith('## ')) kind = l.slice(3).split(' ')[0].toLowerCase();
    if (!l.startsWith('| ') || l.startsWith('| Name')) continue;
    const [n, ac, str, stealth] = cells(l);
    armor.set(key(n), { n, kind, base: num(ac), str: num(str.replace(/\D+/, '')), sd: /disadv/i.test(stealth) });
  }
  for (const a of Object.values(D.ARMORS)) {
    const n = key(a.n.replace(/ \(.*/, ''));
    if (n === 'no armor') continue;
    const s =
      armor.get(n) || armor.get(n.replace(/ mail$/, '')) || armor.get(n.replace(/ /g, '')) || armor.get(`${n} mail`);
    if (!s) diff('gear', a.n, 'not in the site’s table');
    else if (s.base !== a.base || s.str !== num(a.str) || s.sd !== !!a.sd || !a.n.includes(s.kind))
      diff('gear', a.n, `app ${a.base}/${num(a.str)}/${!!a.sd}, site ${s.base}/${s.str}/${s.sd} ${s.kind}`);
  }
  const weapons = new Map();
  for (const l of read('items/weapons.md').split('\n')) {
    if (!l.startsWith('| ') || l.startsWith('| Name')) continue;
    const c = cells(l);
    if (c.length >= 5 && /\d/.test(c[2]))
      weapons.set(key(c[0]), { dmg: c[2], props: c.slice(3).join(' ').toLowerCase() });
  }
  for (const w of Object.values(D.WEAPONS)) {
    // "Light Crossbow" is "Crossbow, light" in the table.
    const s = weapons.get(key(w.n)) || weapons.get(key(w.n).split(' ').reverse().join(' '));
    if (!s) {
      diff('gear', w.n, 'not in the site’s weapon table');
      continue;
    }
    const die = /\d*d?\d+/.exec(s.dmg)[0];
    if (die !== String(w.d)) diff('gear', `${w.n} damage`, `app ${w.d}, site ${s.dmg}`);
    if (w.ty && !s.dmg.toLowerCase().includes(String(w.ty).toLowerCase()))
      diff('gear', `${w.n} type`, `app ${w.ty}, site ${s.dmg}`);
    const ver = /versatile \((\d+d\d+)\)/.exec(s.props)?.[1];
    if ((ver || '') !== (w.ver || '')) diff('gear', `${w.n} versatile`, `app ${w.ver || '-'}, site ${ver || '-'}`);
    if (/finesse/.test(s.props) !== !!w.fin) diff('gear', `${w.n} finesse`, `app ${!!w.fin}`);
  }
}

// ---------- Feats and backgrounds: is every published one there? ----------
function lists() {
  const title = f => key(f.replace(/\.md$/, '').replace(/-/g, ' '));
  const feats = new Set(
    [
      ...D.FEATS.map(f => (typeof f === 'string' ? f : f.n)),
      ...D.FEATURE_LIB.filter(e => e.g === 'Feats').map(e => e.n),
    ].map(key),
  );
  for (const f of files('feats')) if (!feats.has(title(f))) diff('feats', title(f), 'no feat of that name');
  const rows = new Set(D.FEATURE_LIB.filter(e => e.g === 'Feats').map(e => key(e.n)));
  for (const f of feats) if (!rows.has(f)) diff('feats', f, 'named, but has no rules text');
  const bgs = new Map(Object.values(D.BACKGROUNDS).map(b => [key(b.name), b]));
  const skillName = new Map(D.SKILLS.map(([k, n]) => [k, n]));
  for (const f of files('backgrounds')) {
    const b = bgs.get(title(f));
    if (!b) {
      diff('backgrounds', title(f), 'no background of that name');
      continue;
    }
    // What is fixed on the page must be the app's, and the app must have nothing the line doesn't name.
    const page = read(`backgrounds/${f}`);
    const line = /Skill Proficiencies: ?(.+)/.exec(page)?.[1] || '';
    const named = [...skillName].filter(([, n]) => line.includes(n)).map(([k]) => k);
    const free = /choice|choose|choosing|one of|two of|from among/i.test(line);
    if ((!b.skillNote && b.skills.some(k => !named.includes(k))) || (!free && named.length !== b.skills.length))
      diff('backgrounds', `${b.name} skills`, `app ${b.skills.join(', ')}, site: ${line}`);
    if (free && !b.skillNote) diff('backgrounds', `${b.name} skills`, `a choice the app doesn't mention: ${line}`);
    const gp = [
      ...(/Equipment:(.+)/.exec(page)?.[1] || '').matchAll(/(?:containing|with|and|of) (\d+) ?(?:gp|gold)/gi),
    ].pop()?.[1];
    if (gp && +gp !== b.gold) diff('backgrounds', `${b.name} gold`, `app ${b.gold}, site ${gp}`);
  }
}

const ALL = { spells, classes, subclasses, races, gear, lists };
const only = process.argv.slice(2).filter(a => !a.startsWith('-'));
const unknown = only.filter(n => !(n in ALL));
if (unknown.length) {
  console.error(
    `No such group: ${unknown.join(', ')}. Groups: ${Object.keys(ALL).join(', ')} (lists = feats and backgrounds)`,
  );
  process.exit(2);
}
for (const [name, run] of Object.entries(ALL)) if (!only.length || only.includes(name)) run();

let open = 0;
const used = new Set();
for (const [g, list] of Object.entries(groups)) {
  const left = list.filter(d => {
    const hit = KNOWN.find(k => (typeof k.id === 'string' ? k.id === d.id : k.id.test(d.id)));
    if (hit) used.add(hit);
    return !hit;
  });
  open += left.length;
  console.log(
    `${g}: ${left.length ? `${left.length} difference(s)` : 'ok'}${list.length - left.length ? `, ${list.length - left.length} explained` : ''}`,
  );
  for (const d of left) console.log(`  ${d.id.slice(g.length + 2)}: ${d.text}`);
}
if (!only.length) for (const k of KNOWN) if (!used.has(k)) console.log(`known.mjs: nothing matches ${k.id} any more`);
if (!open) console.log('The data agrees with the cached pages.');
process.exit(open ? 1 : 0);
