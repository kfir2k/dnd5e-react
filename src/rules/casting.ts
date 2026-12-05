import { FULL_SLOTS, pactSlots, SPELLCASTING, THIRD_CASTERS } from '../data/classes-races';
import { S } from '../store/state';
import type { FreeCast, Spell } from '../types';
import {
  type CasterKind,
  type CharClass,
  casterKind,
  charClasses,
  classCastAbility,
  classDef,
  className,
  isMulticlass,
} from './classes';
import { amod } from './effects';

// ---------- Spellcasting across classes (wikidot-cache/rules/multiclassing.md) ----------
// "Once you have the Spellcasting feature from more than one class": slots come from the Multiclass
// Spellcaster table (the full-caster table) at a combined caster level — full casters count whole,
// Paladin/Ranger half rounded down, Artificer half rounded up, Eldritch Knight / Arcane Trickster a third
// rounded down. With Spellcasting from only one class, that class's own table applies. Pact Magic is
// never part of either: it is its own pool (S.pact), recharging on a short rest.
//
// Known / prepared spells, the spellcasting ability, the save DC and attack bonus are per class: each
// spell on the sheet belongs to one class (Spell.cls; untagged = the main caster).

const nine = (s: number[] = []) => Array.from({ length: 9 }, (_, i) => s[i] || 0);
interface Caster extends CharClass {
  kind: CasterKind;
}
/** Classes with the Spellcasting feature at their current level (Paladin/Ranger from 2nd, EK/AT from 3rd). */
function spellcasters(cl: CharClass[]): Caster[] {
  return cl
    .map(c => ({ ...c, kind: casterKind(c.classId, c.subclass) }))
    .filter(c => c.kind && c.kind !== 'pact' && c.level >= (c.kind === 'half' ? 2 : c.kind === 'third' ? 3 : 1));
}
/** A single class's own slot table. */
function ownSlots(kind: CasterKind, L: number) {
  if (kind === 'full') return FULL_SLOTS[Math.min(20, L)];
  if (kind === 'halfUp' || kind === 'half') return FULL_SLOTS[Math.ceil(L / 2)];
  if (kind === 'third') return FULL_SLOTS[Math.ceil(L / 3)];
  return [];
}
/** The combined caster level for the Multiclass Spellcaster table. */
export function multiclassCasterLevel(cl: CharClass[] = charClasses()) {
  return spellcasters(cl).reduce(
    (n, c) =>
      n +
      (c.kind === 'full'
        ? c.level
        : c.kind === 'halfUp'
          ? Math.ceil(c.level / 2)
          : c.kind === 'half'
            ? Math.floor(c.level / 2)
            : Math.floor(c.level / 3)),
    0,
  );
}
/** Spell slots 1st–9th from Spellcasting (never Pact Magic), for these class levels. */
export function slotsFor(cl: CharClass[] = charClasses()): number[] {
  const casters = spellcasters(cl);
  if (!casters.length) return nine();
  if (casters.length === 1) return nine(ownSlots(casters[0].kind, casters[0].level));
  return nine(FULL_SLOTS[Math.min(20, multiclassCasterLevel(cl))]);
}
/** Whether the slot table is the Multiclass Spellcaster one (two or more classes with Spellcasting). */
export function usesMulticlassTable(cl: CharClass[] = charClasses()) {
  return spellcasters(cl).length > 1;
}
/** Pact Magic slots from the Warlock level: { total, lv }, or null without Warlock levels. */
export function pactFor(cl: CharClass[] = charClasses()) {
  const w = cl.find(c => casterKind(c.classId) === 'pact' && c.level > 0);
  if (!w) return null;
  const a = pactSlots(w.level);
  const i = a.findIndex(Boolean);
  return i < 0 ? null : { total: a[i], lv: i + 1 };
}
/** "1/LR", "2/SR", "At will" — how often a spell can be cast without a slot. */
export function freeLabel(free: FreeCast) {
  if (free.per === 'will') return 'At will';
  return `${Number(free.n) || 1}/${free.per === 'short' ? 'SR' : 'LR'}`;
}
// ---------- Whose spell is it ----------
/** The class whose spells an untagged spell counts as: the first class that casts (Spellcasting or Pact Magic). */
export function mainCaster(cl: CharClass[] = charClasses()) {
  return cl.find(c => casterKind(c.classId, c.subclass))?.classId || '';
}
/** Every class on the sheet that casts, in sheet order. */
export function castingClasses(cl: CharClass[] = charClasses()) {
  return cl.filter(c => casterKind(c.classId, c.subclass));
}
/** Whether a spell belongs to this class: tagged with it, or untagged while it is the main caster. */
export function spellIsClass(sp: Spell, classId: string) {
  return sp.cls ? sp.cls === classId : classId === mainCaster();
}
/** The class a spell belongs to ('' = not a class's: race, feat or item magic, or no casting class). */
export function spellClassOf(sp: Spell) {
  if (sp.cls) return classDef(sp.cls) ? sp.cls : '';
  return mainCaster();
}
/** The DC / attack bonus key a spell counts under: its class, or 'other' for racial / feat / item magic. */
export function spellModKey(sp: Spell) {
  return spellClassOf(sp) || 'other';
}
/** The flat bonuses a casting class's spells get (S.spellMods). */
export function spellMod(key: string) {
  const m = S.spellMods?.[key] || {};
  return { dc: Number(m.dc) || 0, atk: Number(m.atk) || 0 };
}
/** The ability a spell is cast with: its own, else its class's, else the sheet's spellcasting ability. */
export function spellAbilityOf(sp?: Spell | null) {
  if (!sp) return S.spellAbility || '';
  if (sp.ab) return sp.ab;
  const id = spellClassOf(sp);
  // The main caster's ability is the sheet's own field (Build ▸ Customize can take it over).
  if (!id || id === mainCaster()) return S.spellAbility || '';
  return classCastAbility(id) || S.spellAbility || '';
}
/** Whether a spell is only castable once prepared — so the Combat grid may hide it while unprepared.
 *  Slot-free magic never needs preparing; on a multiclass sheet neither does a spell of a class that
 *  knows its spells (a Sorcerer's, beside a Cleric's prepared list) or race/feat/item magic. */
export function spellNeedsPrep(sp: Spell) {
  if (sp.free) return false;
  if (!isMulticlass()) return true;
  const id = spellClassOf(sp);
  return !!id && !!SPELLCASTING[id]?.prep;
}
// ---------- Known / prepared, per class (shown, never enforced) ----------
export interface CastingInfo {
  classId: string;
  name: string;
  ab: string;
  level: number;
  cantrips: number;
  known: number;
  prep: number;
  book: number;
}
/** What a class at `level` knows or prepares — the class's own table, as if single-classed. */
export function castingInfo(classId: string, level: number, subclass = ''): CastingInfo | null {
  const kind = casterKind(classId, subclass);
  if (!kind) return null;
  const L = Math.max(1, Math.min(20, level));
  const third = kind === 'third' && THIRD_CASTERS[classId] ? THIRD_CASTERS[classId] : null;
  const sc = third ? { cantrips: third.cantrips, known: third.known } : SPELLCASTING[classId] || {};
  const ab = classCastAbility(classId, subclass);
  const prep =
    'prep' in sc && sc.prep ? Math.max(1, (ab ? amod(ab) : 0) + (sc.prep === 'full' ? L : Math.floor(L / 2))) : 0;
  return {
    classId,
    name: className(classId),
    ab,
    level: L,
    cantrips: sc.cantrips ? sc.cantrips[L - 1] || 0 : 0,
    known: sc.known ? sc.known[L - 1] || 0 : 0,
    prep,
    book: 'book' in sc ? sc.book || 0 : 0,
  };
}
// ---------- Why a number is what it is (the explanation under each casting line) ----------
const AB_FULL: Record<string, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};
const signed = (n: number) => (n < 0 ? `− ${-n}` : `+ ${n}`);
/** "DC 16 = 8 + 3 proficiency + 4 Wisdom + 1 bonus" and "Attack +8 = 3 proficiency + 4 Wisdom" for an ability. */
export function spellMathWhy(ab: string, key: string, prof: number): string[] {
  if (!ab) return ['No spellcasting ability — pick one to work out the save DC and attack.'];
  const m = amod(ab);
  const b = spellMod(key);
  const abTxt = `${signed(m)} ${AB_FULL[ab]}`;
  const dc = 8 + prof + m + b.dc,
    atk = prof + m + b.atk;
  return [
    `Save DC ${dc} = 8 + ${prof} proficiency ${abTxt}${b.dc ? ` ${signed(b.dc)} bonus` : ''}`,
    `Attack ${atk < 0 ? atk : `+${atk}`} = ${prof} proficiency ${abTxt}${b.atk ? ` ${signed(b.atk)} bonus` : ''}`,
  ];
}
/** "Prepared 12 = 4 Wisdom + 8 Cleric levels" — how a preparing class's count is reached. */
export function preparedWhy(classId: string, level: number, subclass = ''): string {
  const info = castingInfo(classId, level, subclass);
  const sc = SPELLCASTING[classId];
  if (!info?.prep || !sc?.prep || !info.ab) return '';
  const half = sc.prep === 'half';
  const lv = half ? Math.floor(info.level / 2) : info.level;
  return `Prepared ${info.prep} = ${amod(info.ab)} ${AB_FULL[info.ab]} + ${lv} ${half ? `(half of ${info.name} ${info.level})` : `${info.name} level${lv === 1 ? '' : 's'}`}${info.prep === 1 ? ' (at least 1)' : ''}`;
}
/** Where the spell slots come from, in one line. */
export function slotsWhy(cl: CharClass[] = charClasses()): string {
  const casters = spellcasters(cl);
  const pact = pactFor(cl);
  const parts: string[] = [];
  if (casters.length === 1) parts.push(`Spell slots: ${className(casters[0].classId)} ${casters[0].level}'s own table`);
  else if (casters.length > 1) {
    const bits = casters.map(c => {
      const n = className(c.classId);
      if (c.kind === 'full') return `${n} ${c.level}`;
      if (c.kind === 'halfUp') return `half of ${n} ${c.level}, rounded up`;
      if (c.kind === 'half') return `half of ${n} ${c.level}`;
      return `a third of ${n} ${c.level}`;
    });
    parts.push(`Spell slots: multiclass caster level ${multiclassCasterLevel(cl)} = ${bits.join(' + ')}`);
  }
  if (pact)
    parts.push(
      `Pact slots: ${pact.total} of ${ordinal(pact.lv)} level, from Warlock ${cl.find(c => casterKind(c.classId) === 'pact')?.level || ''}`,
    );
  return parts.join(' · ');
}
const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
/** How many of a class's spells are on the sheet: cantrips, spells of 1st+ level, and prepared ones. */
export function castingHave(classId: string) {
  let cantrips = 0,
    leveled = 0,
    prepared = 0;
  S.spellLevels.forEach((lv, L) =>
    lv.spells.forEach(sp => {
      if (!(sp.name || '').trim() || !spellIsClass(sp, classId)) return;
      if (L === 0) cantrips++;
      else {
        leveled++;
        if (sp.prep) prepared++;
      }
    }),
  );
  return { cantrips, leveled, prepared };
}
