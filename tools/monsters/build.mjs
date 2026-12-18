// Builds src/data/monsters.ts (the DM Screen's searchable monsters) from SRD 5.1 records.
//
//   node tools/monsters/build.mjs            rebuild from tools/monsters/srd-5.1.json
//   node tools/monsters/build.mjs --check    also compare every number with a second copy of the SRD (api.open5e.com)
//
// To add a monster: put its slug in LIST and run it with --check. A record that isn't in srd-5.1.json yet is fetched once
// from the 5e-bits SRD database and kept there, so later builds need no network and the source can be reviewed. Its picture
// is made the same way (art.mjs): check the face that was cut out, and set HEAD there if it missed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeArt, stripAt } from './art.mjs';

const LIST = [
  'bandit',
  'bandit-captain',
  'bugbear',
  'cult-fanatic',
  'dire-wolf',
  'ghoul',
  'giant-spider',
  'goblin',
  'guard',
  'hobgoblin',
  'kobold',
  'mage',
  'ogre',
  'orc',
  'owlbear',
  'skeleton',
  'troll',
  'wight',
  'young-red-dragon',
  'zombie',
];
const FULL = 'https://raw.githubusercontent.com/5e-bits/5e-database/main/src/2014/en/5e-SRD-Monsters.json';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SOURCE = path.join(HERE, 'srd-5.1.json');
const OUT = path.join(HERE, '../../src/data/monsters.ts');
const ART = path.join(HERE, '../../public/monster-art');
const AB = ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'];
const AB3 = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

const have = fs.existsSync(SOURCE) ? JSON.parse(fs.readFileSync(SOURCE, 'utf8')) : [];
const missing = LIST.filter(s => !have.some(m => m.index === s));
if (missing.length) {
  const all = await (await fetch(FULL)).json();
  for (const s of missing) {
    const m = all.find(x => x.index === s);
    if (!m) throw new Error(`no such monster in the SRD: ${s}`);
    have.push(m);
  }
}
const records = LIST.map(s => have.find(m => m.index === s));
fs.writeFileSync(SOURCE, `${JSON.stringify(records, null, 1)}\n`);
await makeArt(records, ART);

/** Known mistakes in the source records, each with the reason it is one. */
const FIXES = {
  // Listed as 22 HP (6d8-5). With Constitution 12 its 6d8 carry +6, which averages 33 — as on 5thsrd.org.
  'cult-fanatic': { hit_points: 33, hit_points_roll: '6d8+6' },
};

/** Average of "2d6+3", rounded down, as stat blocks print it. */
const avg = s =>
  Math.floor(
    s.match(/[+-]?[^+-]+/g).reduce((n, part) => {
      const x = /([+-]?\d+)d(\d+)/.exec(part);
      return n + (x ? (Number(x[1]) * (Number(x[2]) + 1)) / 2 : Number(part));
    }, 0),
  );
/**
 * Damage, read from the attack's own text ("10 (2d6 + 3) piercing damage"): the records leave out what comes after a
 * saving throw. `alt` = instead of the first (two hands, at range); `save` = only after that saving throw.
 */
const dmg = text =>
  [...text.matchAll(/(\bor )?\d+ \((\d+d\d+(?: [+-] \d+)?)\) (\w+) damage((?:(?! or )[^.,])*)/g)].map(m => ({
    d: m[2].replace(/ /g, ''),
    t: m[3],
    ...(m[1] ? { alt: m[4].replace(/^ if used /, '').trim() || true } : {}),
    ...(/to hit/.test(text) && /saving throw/.test(text.slice(0, m.index)) ? { save: true } : {}),
  }));
const usage = u =>
  !u
    ? undefined
    : u.type === 'recharge on roll'
      ? `Recharge ${u.min_value}${u.min_value < 6 ? '–6' : ''}`
      : u.type === 'per day'
        ? `${u.times}/Day`
        : u.type === 'recharge after rest'
          ? 'Recharges after a rest'
          : undefined;
const act = a => {
  const out = { n: a.name, d: a.desc };
  if (a.attack_bonus != null) out.hit = a.attack_bonus;
  const list = dmg(a.desc);
  if (list.length) out.dmg = list;
  if (a.dc) out.dc = [a.dc.dc_value, a.dc.dc_type.index];
  const u = usage(a.usage);
  if (u) out.use = u;
  return out;
};
const profs = (m, kind) =>
  Object.fromEntries(
    m.proficiencies
      .filter(p => p.proficiency.index.startsWith(kind))
      .map(p => [p.proficiency.index.slice(kind.length), p.value]),
  );
const some = v => (Array.isArray(v) ? v.length : v && Object.keys(v).length) || undefined;
function convert(raw) {
  const m = { ...raw, ...FIXES[raw.index] };
  // Armor Class: what it wears all the time. A spell that raises it (Mage Armor) is said in words.
  const ac = m.armor_class.find(a => a.type !== 'spell' && a.type !== 'condition');
  const extra = m.armor_class.filter(a => a !== ac).map(a => `${a.value} with ${(a.spell || a.condition).name}`);
  const worn = (ac.armor || []).map(a => a.name.toLowerCase());
  const acNote = [...(ac.type === 'natural' ? ['natural armor'] : worn), ...extra].join(', ');
  const senses = Object.entries(m.senses).map(([k, v]) =>
    k === 'passive_perception' ? `passive Perception ${v}` : `${k.replace('_', ' ')} ${v}`,
  );
  const out = {
    id: m.index,
    n: m.name,
    size: m.size,
    type: m.type,
    ...(m.subtype ? { sub: m.subtype } : {}),
    ...(fs.existsSync(path.join(ART, `${m.index}.webp`))
      ? { art: m.index, ...(stripAt(m.index) ? { artY: stripAt(m.index) } : {}) }
      : {}),
    align: m.alignment,
    cr: m.challenge_rating,
    ac: ac.value,
    ...(acNote ? { acNote } : {}),
    hp: m.hit_points,
    hpDice: m.hit_points_roll,
    speed: Object.entries(m.speed)
      .map(([k, v]) => (k === 'walk' ? v : `${k} ${v}`))
      .join(', '),
    ab: AB.map(a => m[a]),
  };
  const saves = profs(m, 'saving-throw-');
  const skills = profs(m, 'skill-');
  if (some(saves)) out.saves = saves;
  if (some(skills)) out.skills = skills;
  if (some(m.damage_vulnerabilities)) out.vuln = m.damage_vulnerabilities.join('; ');
  if (some(m.damage_resistances)) out.resist = m.damage_resistances.join('; ');
  if (some(m.damage_immunities)) out.immune = m.damage_immunities.join('; ');
  if (some(m.condition_immunities)) out.condImmune = m.condition_immunities.map(c => c.name.toLowerCase()).join(', ');
  out.senses = senses.join(', ');
  if (m.languages) out.lang = m.languages;
  if (some(m.special_abilities)) out.traits = m.special_abilities.map(act);
  out.actions = m.actions.map(act);
  if (some(m.reactions)) out.reactions = m.reactions.map(act);
  if (some(m.legendary_actions)) out.legendary = m.legendary_actions.map(act);
  return out;
}
const list = records.map(convert);

// Every stat block must agree with itself before it is written.
const wrong = [];
for (const m of list) {
  if (avg(m.hpDice) !== m.hp) wrong.push(`${m.n}: ${m.hpDice} averages ${avg(m.hpDice)}, not ${m.hp}`);
  const con = Math.floor((m.ab[2] - 10) / 2) * Number.parseInt(m.hpDice, 10);
  if (avg(m.hpDice.replace(/[+-]\d+$/, '')) + con !== m.hp)
    wrong.push(`${m.n}: hit dice don't fit Constitution ${m.ab[2]}`);
  for (const a of [...m.actions, ...(m.traits || [])]) {
    const hit = /([+-]\d+) to hit,/.exec(a.d);
    if (hit && Number(hit[1]) !== a.hit) wrong.push(`${m.n}, ${a.n}: to hit`);
    for (const t of a.d.matchAll(/(\d+) \((\d+d\d+(?: [+-] \d+)?)\)/g))
      if (avg(t[2].replace(/ /g, '')) !== Number(t[1])) wrong.push(`${m.n}, ${a.n}: ${t[0]}`);
    if (/Hit: \d/.test(a.d) && !a.dmg) wrong.push(`${m.n}, ${a.n}: no damage found in its text`);
  }
}
if (wrong.length) throw new Error(`These don't add up:\n${wrong.join('\n')}`);
fs.writeFileSync(
  OUT,
  `import type { Monster } from '../types';
// ---------- Monsters for the DM Screen ----------
// GENERATED by tools/monsters/build.mjs — add or change monsters there, not here.
// From the System Reference Document 5.1 (SRD 5.1) by Wizards of the Coast LLC, licensed under the Creative Commons
// Attribution 4.0 International License (https://creativecommons.org/licenses/by/4.0/legalcode). Records from the 5e-bits
// SRD database (github.com/5e-bits/5e-database, MIT), kept in tools/monsters/srd-5.1.json; the numbers are compared
// with a second copy of the SRD (open5e.com) by \`--check\`.
export const MONSTERS: Monster[] = [
${list.map(m => `  ${JSON.stringify(m)},`).join('\n')}
];
`,
);
console.log(`${list.length} monsters written`);

if (process.argv.includes('--check')) {
  let bad = 0;
  const say = (m, what, a, b) => {
    bad++;
    console.log(`${m.n} · ${what}: ours ${a}, Open5e ${b}`);
  };
  const nums = s => (String(s).match(/\d+d\d+|\d+/g) || []).join(' ');
  await Promise.all(
    list.map(async m => {
      const r = await (await fetch(`https://api.open5e.com/v1/monsters/${m.id}/?format=json`)).json();
      const eq = (what, a, b) => String(a ?? '') !== String(b ?? '') && say(m, what, a, b);
      eq('AC', m.ac, r.armor_class);
      eq('HP', m.hp, r.hit_points);
      eq('HP dice', m.hpDice, r.hit_dice.replace(/\s/g, ''));
      eq('CR', m.cr, r.cr);
      eq('type', m.type, r.type.toLowerCase());
      eq('size', m.size, r.size);
      AB.forEach((a, i) => eq(a, m.ab[i], r[a]));
      AB.forEach((a, i) => eq(`${a} save`, m.saves?.[AB3[i]], r[`${a}_save`]));
      eq(
        'speed',
        nums(m.speed),
        Object.values(r.speed)
          .filter(v => typeof v === 'number')
          .join(' '),
      );
      for (const [k, v] of Object.entries(r.skills)) eq(`skill ${k}`, m.skills?.[k.toLowerCase()], v);
      eq('senses', nums(m.senses), nums(r.senses));
      for (const [key, theirs] of [
        ['traits', r.special_abilities],
        ['actions', r.actions],
        ['reactions', r.reactions],
      ]) {
        const mine = m[key] || [];
        eq(`number of ${key}`, mine.length, (theirs || []).length);
        for (const a of mine) {
          const b = (theirs || []).find(x => x.name.split(' (')[0].toLowerCase() === a.n.split(' (')[0].toLowerCase());
          if (!b) say(m, key, a.n, 'missing');
          else eq(`numbers in ${a.n}`, nums(a.d), nums(b.desc));
        }
      }
    }),
  );
  console.log(bad ? `${bad} differences to look at` : 'every number matches the second source');
}
