// Adds reviewed backgrounds, lineages and variants of a lineage: the tables (BACKGROUNDS, RACES, RACE_IMG). Their rows are
// ordinary "add" patches: this writes them to <file>.patch.json for apply.mjs.
//
//   node tools/rules/entries.mjs [--patch-only] batch.json …
//
// {backgrounds:{id:BackgroundDef}, races:{id:{…RaceDef, img}}, subs:{raceId:{id:SubraceDef}}, rows:[{lib, row, quote}]}
import fs from 'node:fs';
import { inRoot, load, show } from './lib.mjs';

const files = process.argv.slice(2).filter(a => !a.startsWith('--'));
const { BACKGROUNDS, RACES, RACE_LIB, BACKGROUND_LIB, RACE_IMG, SKILLS } = await load(
  '/src/data/backgrounds.ts',
  '/src/data/classes-races.ts',
  '/src/data/libraries.ts',
);
const problems = [];
const BG = 'name skills skillNote tools languages languageNote gold silver equipment featureName flavor'.split(' ');
const SUB = 'name bonus speed dark flex own flexBy motm move drops'.split(' ');
const RACE = 'name group speed bonus dark subs flex flexBy motm move img'.split(' ');
const ABS = new Set(['str', 'dex', 'con', 'int', 'wis', 'cha']);
const skills = new Set(SKILLS.map(s => s[0]));
const keys = (o, ok, at) => {
  for (const k of Object.keys(o)) if (!ok.includes(k)) problems.push(`${at}: unknown field "${k}"`);
  for (const k of Object.keys(o.bonus || {})) if (!ABS.has(k)) problems.push(`${at}: ability "${k}"`);
};
const RPATH = inRoot('src/data/classes-races.ts');
const BPATH = inRoot('src/data/backgrounds.ts');
let races = fs.readFileSync(RPATH, 'utf8');
let bgs = fs.readFileSync(BPATH, 'utf8');
/** Put lines at the end of `export const <name> … };` */
const append = (text, name, lines) => {
  const from = text.indexOf(`export const ${name}`);
  const end = text.indexOf('\n};', from);
  const head = text.slice(0, end).replace(/([}'"])\s*$/, '$1,');
  return `${head}\n${lines.join(',\n')}${text.slice(end)}`;
};
for (const file of files) {
  const b = JSON.parse(fs.readFileSync(file, 'utf8'));
  const names = new Set((b.rows || []).map(r => `${r.row.g}|${r.row.n}`));
  const rowsOf = lib => lib.map(e => `${e.g}|${e.n}`);
  const raceRows = new Set([...rowsOf(RACE_LIB), ...names]);
  const bgRows = new Set([...rowsOf(BACKGROUND_LIB), ...names]);
  const out = [];
  for (const [id, d] of Object.entries(b.backgrounds || {})) {
    if (BACKGROUNDS[id]) continue;
    keys(d, BG, id);
    for (const s of d.skills) if (!skills.has(s)) problems.push(`${id}: skill "${s}"`);
    for (const n of [d.featureName, `Skill Proficiencies (${d.name})`])
      if (!bgRows.has(`${d.name}|${n}`)) problems.push(`${id}: no row "${n}" in group "${d.name}"`);
    out.push(` ${/^\w+$/.test(id) ? id : show(id)}:${show(d)}`);
  }
  if (out.length) bgs = append(bgs, 'BACKGROUNDS', out);
  const rows = [];
  const imgs = [];
  for (const [id, { img, ...d }] of Object.entries(b.races || {})) {
    if (RACES[id]) continue;
    keys(d, RACE, id);
    for (const [k, s] of Object.entries(d.subs || {})) keys(s, SUB, `${id}.${k}`);
    if (!Object.values(RACE_IMG).includes(img)) problems.push(`${id}: img "${img}"`);
    if (![...raceRows].some(k => k.startsWith(`${d.name}|`))) problems.push(`${id}: no rows`);
    rows.push(`  ${id}:${show(d)}`);
    imgs.push(`  ${id}:${show(img)}`);
  }
  if (rows.length) races = append(append(races, 'RACES', rows), 'RACE_IMG', imgs);
  for (const [id, subs] of Object.entries(b.subs || {})) {
    const r = RACES[id];
    if (!r) {
      problems.push(`no race "${id}"`);
      continue;
    }
    for (const [k, s] of Object.entries(subs)) {
      keys(s, SUB, `${id}.${k}`);
      for (const n of s.drops || []) if (!raceRows.has(`${r.name}|${n}`)) problems.push(`${id}.${k}: drops "${n}"`);
    }
    const lines = Object.entries(subs)
      .filter(([k]) => !r.subs?.[k])
      .map(([k, s]) => `    ${/^\w+$/.test(k) ? k : show(k)}:${show(s)}`);
    if (!lines.length) continue;
    // The race's own row: from "  id:{" to the "}" that closes it at the end of a line.
    const from = races.search(new RegExp(`^  ${id}:\\{`, 'm'));
    const next = races.slice(from + 1).search(/^( {2}\w+:\{| {2}\/\/|\};)/m) + from + 1;
    const own = races.slice(from, next);
    const body = own.replace(
      r.subs ? /\}\}(,?)\s*$/ : /\}(,?)\s*$/,
      (_, c) => `${r.subs ? ',' : `,subs:{\n    '':{name:${show(r.name)}},`}\n${lines.join(',\n')}}}${c}\n`,
    );
    races = races.slice(0, from) + body + races.slice(next);
  }
  fs.writeFileSync(
    file.replace(/\.json$/, '.patch.json'),
    JSON.stringify(
      (b.rows || []).map(r => ({ op: 'add', ...r })),
      null,
      1,
    ),
  );
}
if (problems.length) {
  console.log(problems.join('\n'));
  process.exit(1);
}
fs.writeFileSync(RPATH, races);
fs.writeFileSync(BPATH, bgs);
console.log(`${files.length} batch(es) added to the tables; rows in *.patch.json`);
