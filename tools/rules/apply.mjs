// Applies reviewed corrections to the rules library, and records what each row said before so that the
// cards already on players' sheets follow (src/data/superseded.ts, src/rules/libUpdate.ts).
//
//   node tools/rules/apply.mjs [--same] [--dry] patch.json …
//
// A patch file is an array of:
//   {g, n, set:{d, l, actionType, …}, unset:['fx', …], quote:'…the site, word for word…'}   change a row
//   {op:'add', lib:'FEATURE_LIB', after:'<name of a row in the group>', row:{n, g, l, d, …}, quote}
//   {op:'remove', g, n, quote}   {op:'rename', g, n, to, quote}
// --same keeps the library version (LIB_V): for a batch that belongs with corrections not yet released.
import fs from 'node:fs';
import { inRoot, LIB_FILES, load, parseRow, readRows, rowKey, show } from './lib.mjs';

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const files = args.filter(a => !a.startsWith('--'));
const { LIB_V, SUPERSEDED, textHash, SKILLS, SPELL_DB, CLASS_SPELLS } = await load(
  '/src/data/superseded.ts',
  '/src/rules/library.ts',
  '/src/data/classes-races.ts',
  '/src/data/spells.ts',
  '/src/data/spell-lists.ts',
);
const version = args.includes('--same') ? LIB_V : LIB_V + 1;

const USES = ['usesMax', 'usesPer', 'usesScale', 'usesScaleBonus', 'usesLv'];
/** What a card copies from its row; everything else is read from the library itself. */
const ON_CARD =
  'combat actionType toggle ends fx cost costFrom state modes step form onTempHp usesPerLv dieLv costOpts slotDice slotConvert slotRecover rounds choices fills'.split(
    ' ',
  );
const KEYS = new Set([
  'n',
  'g',
  'l',
  'd',
  'spells',
  'pool',
  'poolLabel',
  'pickCap',
  'req',
  'optional',
  'fills',
  'spellUses',
  'adds',
  ...USES,
  ...ON_CARD,
]);
const ORDER = ['n', 'g', 'l', 'd', 'pool', 'poolLabel', 'pickCap', 'req', 'optional', 'combat', 'actionType'];
const FX =
  'stat skill save savenote savebonus halfprof statformula note statnote dmg atknote resist immune attack acbase move hit'.split(
    ' ',
  );
const FX_KEYS = new Set(
  't stat n skills grant ab kind cond label text needs min abs up side lv dice type melee ranged onehand thrown once types name hit reach'.split(
    ' ',
  ),
);
const ABS = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const STATS = new Set([
  ...['ac', 'speed', 'init', 'passive', 'passiveinv', 'hpmax', 'vision', 'attune', 'ab-$'],
  ...ABS.map(a => `ab-${a}`),
]);
const SKILL_KEYS = new Set(SKILLS.map(s => s[0]));
const CHOICE_KEYS = {
  ab: ['of', 'cast'],
  skill: ['of', 'opts'],
  opt: ['opts'],
  spell: ['of', 'lv', 'lists', 'listFrom', 'schools', 'ritual', 'attack', 'give'],
  row: ['pool', 'of'],
};
const problems = [];
const check = (row, where) => {
  const bad = m => problems.push(`${where}: ${m}`);
  for (const k of Object.keys(row)) if (!KEYS.has(k)) bad(`unknown field "${k}"`);
  if (!row.n || !row.g || !row.d) bad('needs n, g and d');
  if (row.actionType && !['action', 'bonus', 'reaction', 'other'].includes(row.actionType))
    bad(`actionType "${row.actionType}"`);
  if (row.usesPer && !['short', 'long'].includes(row.usesPer)) bad(`usesPer "${row.usesPer}"`);
  if ((row.usesMax || row.usesScale || row.usesLv) && !row.usesPer && !row.usesPerLv) bad('uses without usesPer');
  if (row.usesLv && !row.usesLv.every(r => r.length === 2 && r.every(Number.isInteger)))
    bad('usesLv must be [[level, uses], …]');
  const all = [row, ...(row.modes || []), ...(row.choices || [])].flatMap(m => m.fx || []);
  for (const x of all) {
    if (!FX.includes(x.t)) bad(`effect kind "${x.t}"`);
    for (const k of Object.keys(x)) if (!FX_KEYS.has(k)) bad(`effect field "${k}"`);
    if (x.ab && !['best', '$', ...ABS].includes(x.ab)) bad(`ability "${x.ab}"`);
    if (x.needs && !['armor', 'no-armor', 'no-armor-shield', 'no-heavy', 'light'].includes(x.needs))
      bad(`needs "${x.needs}"`);
    for (const s of x.skills || []) if (s !== '$' && !SKILL_KEYS.has(s)) bad(`skill "${s}"`);
    if (['stat', 'statnote'].includes(x.t) && !STATS.has(x.stat)) bad(`stat "${x.stat}"`);
    if (x.t === 'move' && !['fly', 'swim', 'climb', 'burrow'].includes(x.kind)) bad(`move "${x.kind}"`);
  }
  const labels = (row.choices || []).map(c => c.label);
  if (new Set(labels).size !== labels.length) bad('two choices with one label');
  for (const c of row.choices || []) {
    if (!c.label || !['ab', 'skill', 'opt', 'spell', 'row'].includes(c.kind)) bad(`choice ${JSON.stringify(c)}`);
    if (c.kind === 'opt' && !c.opts?.length) bad(`choice "${c.label}" offers nothing`);
    for (const k of Object.keys(c))
      if (!CHOICE_KEYS[c.kind]?.includes(k) && !['label', 'kind', 'n', 'from', 'fx', 'always'].includes(k))
        bad(`choice field "${k}"`);
    const known = {
      ab: k => ABS.includes(k),
      skill: k => SKILL_KEYS.has(k),
      spell: k => SPELL_DB[k.toLowerCase()]?.n === k,
      row: k => !!find('Feats', k),
    };
    for (const k of c.of || []) if (!known[c.kind]?.(k)) bad(`choice of "${k}"`);
    if (c.kind === 'spell' && !c.of && !Number.isInteger(c.lv)) bad(`choice "${c.label}" needs a spell level`);
    if (c.listFrom && !row.choices.some(x => x.label === c.listFrom && x.kind === 'opt'))
      bad(`no choice "${c.listFrom}"`);
    for (const id of c.lists || []) if (!CLASS_SPELLS[id]) bad(`spell list "${id}"`);
    if (c.give && Object.keys(c.give).some(k => !['lv', 'n', 'per', 'ab', 'noSlot'].includes(k)))
      bad(`choice "${c.label}" gives`);
  }
  for (const s of row.adds || []) if (SPELL_DB[s.toLowerCase()]?.n !== s) bad(`adds "${s}"`);
  if (row.optional && row.pool) bad('optional and from a pool');
  if (/[“”]|\s\s/.test(row.d || '')) bad('curly double quotes or double spaces in the text');
};
const ordered = row => {
  const out = {};
  for (const k of [...ORDER.filter(k => k in row), ...Object.keys(row).filter(k => !ORDER.includes(k))])
    out[k] = row[k];
  return out;
};

const libs = LIB_FILES.map(file => ({ file, ...readRows(file) }));
const find = (g, n) => {
  for (const lib of libs) {
    const hit = lib.rows.find(r => r.row && r.array !== 'PROFICIENCIES' && r.row.g === g && r.row.n === n);
    if (hit) return { lib, hit };
  }
  return null;
};
const usesOf = row => {
  const u = Object.fromEntries(USES.filter(k => row[k] != null).map(k => [k, row[k]]));
  return u.usesMax || u.usesScale || u.usesLv ? u : null;
};
const eq = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** Note the released value of whatever changes; a second change within one version has nothing to add. */
function record(key, change) {
  const list = (SUPERSEDED[key] ||= []);
  let p = list.find(x => x.v === version);
  if (!p) list.push((p = { v: version }));
  if (change.d && !p.d) p.d = [change.d];
  for (const [k, v] of Object.entries(change.m || {})) if (!(k in (p.m ||= {}))) p.m[k] = [v];
  if (change.gone) p.gone = true;
  if (change.to) p.to = change.to;
}

let changed = 0;
const added = new Set();
for (const file of files)
  for (const p of JSON.parse(fs.readFileSync(file, 'utf8'))) {
    const where = `${file.split(/[\\/]/).pop()} ${p.g || p.row?.g} / ${p.n || p.row?.n}`;
    if (!p.quote) problems.push(`${where}: no quote from the site`);
    if (p.op === 'add') {
      check(p.row, where);
      if (find(p.row.g, p.row.n)) {
        problems.push(`${where}: already there`);
        continue;
      }
      const lib = libs.find(l => l.rows.some(r => r.array === p.lib));
      if (!lib) {
        problems.push(`${where}: lib "${p.lib}"`);
        continue;
      }
      const group = lib.rows.filter(r => r.row && r.array === p.lib && r.row.g === p.row.g);
      const at =
        group.find(r => r.row.n === p.after) ||
        group[group.length - 1] ||
        lib.rows.filter(r => r.array === p.lib).pop();
      const row = ordered(p.row);
      // After a row that is itself new: it waits with the one that has a line of its own, right behind it.
      const host = at.host || at;
      const extra = (host.extra ||= []);
      extra.splice(at.host ? extra.indexOf(at.row) + 1 : extra.length, 0, row);
      lib.rows.push({ line: host.line, row, array: p.lib, file: lib.file, added: true, host });
      added.add(rowKey(row));
      changed++;
      continue;
    }
    const f = find(p.g, p.n);
    if (!f) {
      problems.push(`${where}: no such row`);
      continue;
    }
    const { hit } = f;
    const key = rowKey(hit.row);
    if (p.op === 'remove') {
      record(key, { d: textHash(hit.row.d), gone: true });
      hit.gone = true;
      hit.row = null;
      changed++;
      continue;
    }
    if (p.op === 'rename') {
      record(key, { to: p.to });
      hit.row = { ...hit.row, n: p.to };
      hit.dirty = true;
      changed++;
      continue;
    }
    const next = { ...hit.row, ...(p.set || {}) };
    for (const k of p.unset || []) delete next[k];
    check(next, where);
    if (next.n !== hit.row.n || next.g !== hit.row.g) problems.push(`${where}: use rename`);
    if (eq(next, hit.row)) continue;
    if (!added.has(key)) {
      const m = {};
      for (const k of ON_CARD) if (!eq(hit.row[k], next[k])) m[k] = hit.row[k] ?? null;
      if (!eq(usesOf(hit.row), usesOf(next))) m.uses = usesOf(hit.row);
      const d = next.d !== hit.row.d ? textHash(hit.row.d) : null;
      if (d || Object.keys(m).length) record(key, { d, m });
    } else {
      // Added by an earlier patch of this run: its line is still waiting in `extra`.
      for (const l of libs) for (const r of l.rows) r.extra = r.extra?.map(x => (x === hit.row ? ordered(next) : x));
    }
    hit.row = ordered(next);
    hit.dirty = true;
    changed++;
  }

if (problems.length) {
  console.error(`${problems.length} problem(s), nothing written:\n${problems.join('\n')}`);
  process.exit(1);
}
if (!dry) {
  for (const lib of libs) {
    const out = lib.lines.slice();
    for (const r of lib.rows) {
      if (r.added) continue;
      const pad = /^\s*/.exec(lib.lines[r.line])[0];
      if (r.gone) out[r.line] = null;
      else if (r.dirty) out[r.line] = `${pad}${show(r.row)},`;
      else if (r.extra && !/,\s*$/.test(out[r.line])) out[r.line] += ',';
      if (r.extra)
        out[r.line] = [out[r.line], ...r.extra.map(x => `${pad}${show(x)},`)].filter(x => x != null).join('\n');
    }
    const text = out.filter(l => l != null).join('\n');
    for (const l of text.split('\n')) if (/^\s*\{n:['"]/.test(l)) parseRow(l);
    fs.writeFileSync(inRoot(lib.file), text);
  }
  const past = inRoot('src/data/superseded.ts');
  const head = fs.readFileSync(past, 'utf8').split('export const LIB_V')[0];
  const rows = Object.keys(SUPERSEDED)
    .sort()
    .map(
      k =>
        `${show(k)}:${show(SUPERSEDED[k].map(p => Object.fromEntries(Object.entries(p).filter(([, v]) => v != null))))},`,
    );
  fs.writeFileSync(
    past,
    `${head}export const LIB_V = ${version};\nexport const SUPERSEDED: Record<string, Past[]> = {\n${rows.join('\n')}\n};\n`,
  );
}
console.log(
  `${changed} change(s) from ${files.length} file(s)${dry ? ' (not written)' : `, library version ${version}`}`,
);
