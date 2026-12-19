// Builds src/data/monsters.ts (the DM Screen's searchable monsters) from SRD 5.1 records: every monster in the SRD.
//
//   node tools/monsters/build.mjs            rebuild from tools/monsters/srd-5.1.json
//   node tools/monsters/build.mjs --check    also compare every number with a second copy of the SRD (api.open5e.com)
//   node tools/monsters/build.mjs --fetch    first fetch the records again from the 5e-bits SRD database
//
// The records are kept here, so a build needs no network and the source can be reviewed. A stat block that contradicts
// itself stops the build: look the monster up, and put the correction in FIXES with its reason. Pictures that are missing
// are made the same way (art.mjs): check the face that was cut out, and set HEAD in faces.mjs if it missed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeArt, stripAt } from './art.mjs';
import { FIXES, KNOWN, OPTIONAL, SAME } from './fixes.mjs';

const FULL = 'https://raw.githubusercontent.com/5e-bits/5e-database/main/src/2014/en/5e-SRD-Monsters.json';
const SECOND = 'https://api.open5e.com/v1/monsters/?document__slug=wotc-srd&limit=500&format=json';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SOURCE = path.join(HERE, 'srd-5.1.json');
const OUT = path.join(HERE, '../../src/data/monsters.ts');
const ART = path.join(HERE, '../../public/monster-art');
const AB = ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'];
const AB3 = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const has = flag => process.argv.includes(flag);

if (has('--fetch') || !fs.existsSync(SOURCE)) {
  const all = await (await fetch(FULL)).json();
  // One record per line, without the links into the API: small, and a change shows up as the line it is on.
  const slim = JSON.stringify(all, (k, v) => (k === 'url' || k === 'updated_at' ? undefined : v));
  fs.writeFileSync(
    SOURCE,
    `[\n${JSON.parse(slim)
      .map(m => JSON.stringify(m))
      .join(',\n')}\n]\n`,
  );
}
const records = JSON.parse(fs.readFileSync(SOURCE, 'utf8')).sort((a, b) => a.name.localeCompare(b.name, 'en'));
if (!has('--no-art')) await makeArt(records, ART);

/** Average of "2d6+3", rounded down, as stat blocks print it. */
const avg = s =>
  Math.floor(
    s.match(/[+-]?[^+-]+/g).reduce((n, part) => {
      const x = /([+-]?\d+)d(\d+)/.exec(part);
      return n + (x ? (Number(x[1]) * (Number(x[2]) + 1)) / 2 : Number(part));
    }, 0),
  );
const TYPES = 'acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder';
/**
 * Damage, read from the attack's own text ("10 (2d6 + 3) piercing damage", or a flat "1 piercing damage"): the records leave
 * out what comes after a saving throw. `alt` = instead of the first (two hands, at range); `save` = only after that save.
 */
const dmg = text =>
  [
    ...text.matchAll(
      new RegExp(
        `(\\bor )?\\b(\\d+)(?: \\((\\d+d\\d+(?: ?[+-] ?\\d+)?)\\))? (?:magical )?(${TYPES}) damage((?:(?! or | plus )[^.,])*)`,
        'g',
      ),
    ),
  ].map(m => ({
    d: (m[3] ?? m[2]).replace(/ /g, ''),
    t: m[4],
    ...(m[1] ? { alt: m[5].replace(/^ if used /, '').trim() || true } : {}),
    ...(/to hit/.test(text) && /saving throw/.test(text.slice(0, m.index)) ? { save: true } : {}),
  }));
const usage = u =>
  u?.type === 'recharge on roll'
    ? `Recharge ${u.min_value}${u.min_value < 6 ? '–6' : ''}`
    : u?.type === 'per day'
      ? `${u.times}/Day`
      : u?.type === 'recharge after rest'
        ? 'Recharges after a rest'
        : undefined;
/** The records carry a little markup; the app shows plain text. */
const plain = s =>
  s
    .replace(/\*\*\*|\*\*/g, '')
    .replace(/’/g, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
const act = a => {
  const d = plain(a.desc);
  // "Fire Breath (Recharge 5-6)": the app shows the limit as a tag of its own.
  const u = usage(a.usage);
  const out = { n: u ? a.name.replace(/ \((?:Recharge|Recharges|\d+\/Day)[^)]*\)$/i, '') : a.name, d };
  if (a.attack_bonus != null && /to hit/.test(d)) out.hit = a.attack_bonus;
  const list = dmg(d);
  if (list.length && /to hit|saving throw|takes? /.test(d)) out.dmg = list;
  if (a.dc?.dc_value && a.dc.dc_type) out.dc = [a.dc.dc_value, a.dc.dc_type.index];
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
  const m = { ...raw, ...FIXES[raw.index]?.(raw) };
  // Armor Class as it fights: the best of what it has on (a shield over natural armor). What a spell or a condition would
  // make of it is said in words.
  const worn = m.armor_class.filter(a => a.type !== 'spell' && a.type !== 'condition');
  const ac = worn.reduce((a, b) => (b.value > a.value ? b : a));
  const extra = m.armor_class
    .filter(a => !worn.includes(a))
    .map(a => (a.spell ? `${a.value} with ${a.spell.name}` : `${a.value} while ${a.condition.name.toLowerCase()}`));
  const acNote = [
    ...(worn.some(a => a.type === 'natural') ? ['natural armor'] : []),
    ...new Set(worn.flatMap(a => a.armor || []).map(a => a.name.toLowerCase())),
    ...extra,
  ].join(', ');
  const senses = Object.entries(m.senses).map(([k, v]) =>
    k === 'passive_perception' ? `passive Perception ${v}` : `${k.replace('_', ' ')} ${v}`,
  );
  const swarm = /^swarm of \w+ (\w+?)s$/.exec(m.type);
  const out = {
    id: m.index,
    n: m.name,
    size: m.size,
    type: swarm ? swarm[1] : m.type,
    ...(swarm ? { sub: m.type } : m.subtype ? { sub: m.subtype } : {}),
    ...(fs.existsSync(path.join(ART, `${m.index}.webp`))
      ? { art: m.index, ...(stripAt(m.index) ? { artY: stripAt(m.index) } : {}) }
      : {}),
    align: m.alignment,
    cr: m.challenge_rating,
    ac: ac.value,
    ...(acNote ? { acNote } : {}),
    hp: m.hit_points,
    hpDice: m.hit_points_roll.replace(/\s/g, ''),
    speed: Object.entries(m.speed)
      .filter(([k]) => k !== 'hover')
      .map(([k, v]) => `${k === 'walk' ? '' : `${k} `}${v}${k === 'fly' && m.speed.hover ? ' (hover)' : ''}`)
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
  out.actions = (m.actions || []).map(act);
  if (some(m.reactions)) out.reactions = m.reactions.map(act);
  if (some(m.legendary_actions)) out.legendary = m.legendary_actions.map(act);
  return out;
}
const list = records.map(convert);

// Every stat block must agree with itself before it is written.
const wrong = [];
for (const m of list) {
  const say = (what, why) => {
    if (!KNOWN[`${m.id}: ${what}`]) wrong.push(`${m.id}: ${what}   (${why})`);
  };
  if (avg(m.hpDice) !== m.hp) say('hp', `${m.hpDice} averages ${avg(m.hpDice)}, not ${m.hp}`);
  const n = Number.parseInt(m.hpDice, 10);
  const con = Math.floor((m.ab[2] - 10) / 2) * n;
  const flat = Number(/[+-]\d+$/.exec(m.hpDice)?.[0] ?? 0);
  if (flat !== con) say('hit dice', `${m.hpDice} with Constitution ${m.ab[2]} should add ${con}`);
  for (const a of [...m.actions, ...(m.traits || []), ...(m.reactions || []), ...(m.legendary || [])]) {
    const hit = /Attack: ([+-]\d+) to hit/.exec(a.d);
    if (hit && Number(hit[1]) !== a.hit) say(`${a.n} to hit`, `text ${hit[1]}, data ${a.hit}`);
    for (const t of a.d.matchAll(/(\d+) \((\d+d\d+(?: ?[+-] ?\d+)?)\)/g))
      if (avg(t[2].replace(/ /g, '')) !== Number(t[1]))
        say(`${a.n} ${t[0]}`, `averages ${avg(t[2].replace(/ /g, ''))}`);
    if (/Hit: \d/.test(a.d) && !a.dmg) say(`${a.n} damage`, 'none found in its text');
    const dc = a.dc && /DC (\d+)/.exec(a.d);
    if (dc && !a.d.includes(`DC ${a.dc[0]}`)) say(`${a.n} DC`, `text ${dc[1]}, data ${a.dc[0]}`);
  }
}

if (has('--check')) {
  // The other copy of the SRD, transcribed by other people: where the two differ, one of them has a mistake.
  const theirs = new Map((await (await fetch(SECOND)).json()).results.map(r => [r.slug, r]));
  const nums = s => (String(s ?? '').match(/\d+d\d+|\d+/g) || []).join(' ');
  const sorted = s => nums(s).split(' ').sort().join(' ');
  let n = 0;
  for (const m of list) {
    const r = theirs.get(SAME[m.id] ?? m.id);
    if (!r) {
      console.log(`${m.id}: not in the second source`);
      continue;
    }
    n++;
    const eq = (what, a, b) => {
      if (String(a ?? '') !== String(b ?? '') && !KNOWN[`${m.id}: ${what}`])
        wrong.push(`${m.id}: ${what}   (ours ${a}, Open5e ${b})`);
    };
    // A shapechanger is one entry there and one per form here: what differs between its forms can't be compared.
    const form = m.id in SAME;
    if (!form) eq('ac', m.ac, r.armor_class);
    eq('hp', m.hp, r.hit_points);
    eq('hit dice', m.hpDice, r.hit_dice.replace(/\s/g, ''));
    eq('cr', m.cr, r.cr);
    if (!form) eq('size', m.size, r.size);
    AB.forEach((a, i) => eq(a, m.ab[i], r[a]));
    AB.forEach((a, i) => eq(`${a} save`, m.saves?.[AB3[i]], r[`${a}_save`]));
    if (!form)
      eq(
        'speed',
        sorted(m.speed),
        sorted(
          Object.values(r.speed)
            .filter(v => typeof v === 'number')
            .join(' '),
        ),
      );
    for (const [k, v] of Object.entries(r.skills))
      eq(`skill ${k}`, m.skills?.[k.toLowerCase().replace(/[ _]/g, '-')], v);
    for (const k of Object.keys(m.skills ?? {}))
      if (!Object.keys(r.skills).some(x => x.toLowerCase().replace(/[ _]/g, '-') === k))
        eq(`skill ${k}`, m.skills[k], '');
    eq('senses', sorted(m.senses), sorted(r.senses));
    for (const key of ['traits', 'actions', 'reactions', 'legendary']) {
      const other =
        { traits: r.special_abilities, actions: r.actions, reactions: r.reactions, legendary: r.legendary_actions }[
          key
        ] || [];
      const name = s =>
        s
          .split(' (')[0]
          .toLowerCase()
          .replace(/[^a-z]/g, '');
      for (const a of m[key] || []) {
        const b = other.find(x => name(x.name) === name(a.n));
        if (!b) eq(`${key}: ${a.n}`, 'here', 'missing');
        else eq(`${a.n} numbers`, nums(a.d), nums(plain(b.desc)));
      }
      if (!form)
        for (const b of other)
          if (!OPTIONAL.test(b.name) && !(m[key] || []).some(a => name(a.n) === name(b.name)))
            eq(`${key}: ${b.name}`, 'missing', 'there');
    }
  }
  console.log(`${n} compared with the second source`);
}
if (wrong.length) {
  console.log(`${wrong.length} to look at (correct them in fixes.mjs):\n${wrong.join('\n')}`);
  process.exitCode = 1;
} else {
  fs.writeFileSync(
    OUT,
    `import type { Monster } from '../types';
// ---------- Monsters for the DM Screen ----------
// GENERATED by tools/monsters/build.mjs — change monsters there, not here. Loaded on its own, when the list is opened.
// From the System Reference Document 5.1 (SRD 5.1) by Wizards of the Coast LLC, licensed under the Creative Commons
// Attribution 4.0 International License (https://creativecommons.org/licenses/by/4.0/legalcode). Records from the 5e-bits
// SRD database (github.com/5e-bits/5e-database, MIT), kept in tools/monsters/srd-5.1.json; the numbers are compared
// with a second copy of the SRD (open5e.com) by \`--check\`, and corrected in tools/monsters/fixes.mjs.
export const MONSTERS: Monster[] = [
${list.map(m => `  ${JSON.stringify(m)},`).join('\n')}
];
`,
  );
  console.log(`${list.length} monsters written`);
}
