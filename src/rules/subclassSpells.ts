import { CLASS_SPELLS, SUBCLASS_SPELLS } from '../data/spell-lists';
import { SPELL_DB } from '../data/spells';
import { S } from '../store/state';
import type { Spell } from '../types';
import { spellIsClass } from './casting';
import { charClasses, classDef, className } from './classes';
import { cardRow } from './library';
import { spellFromIndex } from './spells';

// ---------- Class spell lists, and the spells a subclass adds ----------
// A domain, an oath or a circle gives spells that are always prepared; some Ranger and Sorcerer subclasses
// give spells that are always known; a warlock's patron only widens the list to choose from. A spell added
// this way carries `always` (the subclass's library group): it needs no preparing and isn't counted.
// They are filled in with the class features (S.autoGrant); otherwise the Spells tab offers them.

interface Due {
  g: string;
  cls: string;
  name: string;
  kind: 'always' | 'known';
}
const groupOf = (classId: string, sub: string) => (sub ? `${classDef(classId)?.name || ''} — ${sub}` : '');
/** The variant decided on a card (Circle of the Land: which land), '' while undecided. */
function variantOf(pick: [string, string]) {
  return S.features.find(f => f.title === pick[0])?.chosen?.[pick[1]]?.[0] || '';
}
/** Everything the character's subclasses give at their levels. */
export function subclassSpellsDue(): Due[] {
  const out: Due[] = [];
  for (const c of charClasses()) {
    const g = groupOf(c.classId, c.subclass);
    const def = SUBCLASS_SPELLS[g];
    if (!def || def.kind === 'list') continue;
    const v = def.pick ? variantOf(def.pick) : '';
    for (const [lv, ...names] of [...(def.lists[''] || []), ...(v ? def.lists[v] || [] : [])])
      if (lv <= c.level) for (const name of names) out.push({ g, cls: c.classId, name, kind: def.kind });
  }
  return out;
}
/** The decision still missing before a subclass can give its spells: [card, question]. */
export function subclassSpellsAsk(): [string, string] | null {
  for (const c of charClasses()) {
    const def = SUBCLASS_SPELLS[groupOf(c.classId, c.subclass)];
    if (def?.pick && def.kind !== 'list' && !variantOf(def.pick)) return def.pick;
  }
  return null;
}
const levelOf = (name: string) => SPELL_DB[name.toLowerCase()]?.lv ?? 1;
const find = (d: Due) =>
  S.spellLevels[levelOf(d.name)].spells.find(sp => (sp.name || '').trim() === d.name && spellIsClass(sp, d.cls));
/** Of those, what isn't on the sheet. A subclass may let a spell be swapped for another of its level (Clockwork
 *  Magic): a level that already holds as many of the subclass's spells as it gives is complete. */
export function subclassSpellsMissing(): Due[] {
  const due = subclassSpellsDue();
  const full = (d: Due) => {
    const L = levelOf(d.name);
    const have = S.spellLevels[L].spells.filter(sp => sp.always === d.g).length;
    return have >= due.filter(x => x.g === d.g && levelOf(x.name) === L).length;
  };
  return due.filter(d => !find(d)?.always && !full(d));
}
/** Add what is missing; a spell already on the sheet is marked instead of doubled. */
export function addSubclassSpells(list = subclassSpellsMissing()): string[] {
  const added: string[] = [];
  for (const d of list) {
    const have = find(d);
    if (have) {
      have.always = d.g;
      continue;
    }
    const mine: Spell = { name: d.name, prep: false, ...spellFromIndex(d.name), always: d.g, grant: d.g };
    if (!spellIsClass(mine, d.cls)) mine.cls = d.cls;
    S.spellLevels[levelOf(d.name)].spells.push(mine);
    added.push(d.name);
  }
  return added;
}
/** Take back what no longer applies: another subclass, a lower level, another land. The player's own stay, unmarked. */
function dropOldSubclassSpells() {
  const due = subclassSpellsDue();
  const groups = new Set(charClasses().map(c => groupOf(c.classId, c.subclass)));
  for (const row of S.spellLevels) {
    const gone = (sp: Spell) => {
      const def = sp.always && SUBCLASS_SPELLS[sp.always];
      if (!def) return false;
      if (!groups.has(sp.always!)) return true;
      // A spell swapped in by the player isn't in the table at all, and stays.
      const inTable = Object.values(def.lists).some(t => t.some(r => r.includes(sp.name)));
      return inTable && !due.some(d => d.g === sp.always && d.name === sp.name);
    };
    if (!row.spells.some(gone)) continue;
    const keep = row.spells.filter(sp => !gone(sp) || sp.grant !== sp.always);
    for (const sp of keep) if (gone(sp)) delete sp.always;
    row.spells = keep;
  }
}
/** Runs with every change of the build. */
export function syncSubclassSpells() {
  dropOldSubclassSpells();
  if (S.autoGrant) addSubclassSpells();
}

// ---------- Is a spell on the class's list? ----------
/** Subclasses that learn from another class's list, or from one more. */
const BORROWS: Record<string, string[]> = {
  'Fighter — Eldritch Knight': ['wizard'],
  'Rogue — Arcane Trickster': ['wizard'],
  'Blood Hunter — Order of the Profane Soul': ['warlock'],
  'Sorcerer — Divine Soul': ['sorcerer', 'cleric'],
};
/** All the spells a class (with its subclass) can learn, or null when that isn't known (a custom class). */
export function classSpellList(classId: string, sub = ''): Set<string> | null {
  const g = groupOf(classId, sub);
  const from = BORROWS[g] || [classId];
  if (!from.some(id => CLASS_SPELLS[id])) return null;
  const out = new Set(from.flatMap(id => [...(CLASS_SPELLS[id] || [])]));
  const def = SUBCLASS_SPELLS[g];
  if (def) {
    const v = def.pick ? variantOf(def.pick) : '';
    for (const [k, rows] of Object.entries(def.lists))
      if (!k || !v || k === v) for (const [, ...names] of rows) for (const n of names) out.add(n);
  }
  for (const f of S.features) for (const n of cardRow(f)?.adds || []) out.add(n);
  return out;
}
/** "Not on the Cleric list", or '' when it is, or when nothing can be said. */
export function offListNote(name: string, classId: string, sub = '', list = classSpellList(classId, sub)) {
  if (!list || !SPELL_DB[name.trim().toLowerCase()] || list.has(name.trim())) return '';
  return `Not on the ${className(classId)} list`;
}
