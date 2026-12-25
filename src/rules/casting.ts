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
  classLevel,
  className,
  isMulticlass,
  subclassOf,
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
/** The class level a caster type starts casting at: Paladin/Ranger 2nd, Eldritch Knight / Arcane Trickster 3rd. */
export function castingStartsAt(kind: CasterKind) {
  return kind === 'half' ? 2 : kind === 'third' ? 3 : 1;
}
/** Whether a class of this caster type casts at all at this class level. */
export function castsAt(kind: CasterKind, level: number) {
  return !!kind && level >= castingStartsAt(kind);
}
/** Classes with the Spellcasting feature at their current level (Paladin/Ranger from 2nd, EK/AT from 3rd). */
function spellcasters(cl: CharClass[]): Caster[] {
  return cl
    .map(c => ({ ...c, kind: casterKind(c.classId, c.subclass) }))
    .filter(c => c.kind !== 'pact' && castsAt(c.kind, c.level));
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
// ---------- How high each class's spells go (wikidot-cache/rules/multiclassing.md) ----------
// "You determine what spells you know and can prepare for each class individually, as if you were a
// single-classed member of that class … this table might give you spell slots of a level that is higher than
// the spells you know or can prepare. You can use those slots, but only to cast your lower-level spells."
const highest = (a: number[]) => a.reduce((hi, n, i) => (n ? i + 1 : hi), 0);
/** The highest level of spell a class can learn or prepare at this class level, as if single-classed
 *  (0 = it doesn't cast yet). A Warlock's is its pact slots' level; Mystic Arcanum is apart (arcanumLevels). */
export function maxSpellLevel(classId: string, level: number, subclass = '') {
  const kind = casterKind(classId, subclass);
  if (!castsAt(kind, level)) return 0;
  const L = Math.min(20, level);
  return highest(kind === 'pact' ? pactSlots(L) : ownSlots(kind, L));
}
/** Mystic Arcanum: the spell levels a Warlock casts once a long rest without a slot — 6th at Warlock 11,
 *  7th at 13, 8th at 15, 9th at 17 (wikidot-cache/classes/warlock.md). */
export function arcanumLevels(classId: string, level: number) {
  if (casterKind(classId) !== 'pact' || classId !== 'warlock') return [];
  return [11, 13, 15, 17].filter(n => level >= n).map((_, i) => 6 + i);
}
/** A class on this sheet: its level and subclass, read live. */
function ofClass(classId: string) {
  return { level: classLevel(classId), sub: subclassOf(classId) };
}
/** The highest spell level any casting class on the sheet can learn (0 = none casts yet). */
export function sheetMaxSpellLevel(cl: CharClass[] = charClasses()) {
  return cl.reduce((hi, c) => Math.max(hi, maxSpellLevel(c.classId, c.level, c.subclass)), 0);
}
/** A slot-free Mystic Arcanum casting for a spell of this level learned as this class, or nothing. */
export function arcanumCast(classId: string, spellLevel: number): Partial<Spell> {
  if (!classId) return {};
  return arcanumLevels(classId, ofClass(classId).level).includes(spellLevel)
    ? { free: { n: 1, per: 'long', used: 0, noSlot: true } }
    : {};
}
/** Whether a spell on the sheet sits above what its class can learn ("Too high for Sorcerer 5").
 *  Only asked on a sheet with two or more casting classes; slot-free magic (racial, feat, item, Arcanum)
 *  is never too high. Returns the class that can't learn it, or ''. */
export function spellTooHigh(sp: Spell, L: number) {
  if (!L || sp.free || castingClasses().length < 2) return '';
  const id = spellClassOf(sp);
  if (!id) return '';
  const { level, sub } = ofClass(id);
  return L > maxSpellLevel(id, level, sub) ? id : '';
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
/** The class a newly added spell belongs to unless the player picks another: the first class that casts
 *  *now*. A Paladin 1 / Cleric 3's new spells are the Cleric's (the Paladin casts from 2nd level), even though
 *  the Paladin, as the first class, stays the main caster for spells already untagged on the sheet. */
export function defaultLearnClass(cl: CharClass[] = charClasses()) {
  return cl.find(c => castsAt(casterKind(c.classId, c.subclass), c.level))?.classId || mainCaster(cl);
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
  if (sp.free || sp.always) return false;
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
  /** Whether it casts yet at this level (a Paladin 1 doesn't). */
  casts: boolean;
  /** The class level its casting starts at. */
  startsAt: number;
  /** The highest level of spell it can learn or prepare (maxSpellLevel). */
  maxLv: number;
  /** Mystic Arcanum spell levels (Warlock 11+). */
  arcanum: number[];
}
/** What a class at `level` knows or prepares — the class's own table, as if single-classed. A class that
 *  doesn't cast yet (Paladin or Ranger 1) knows and prepares nothing. */
export function castingInfo(classId: string, level: number, subclass = ''): CastingInfo | null {
  const kind = casterKind(classId, subclass);
  if (!kind) return null;
  const L = Math.max(1, Math.min(20, level));
  const casts = castsAt(kind, L);
  const third = kind === 'third' && THIRD_CASTERS[classId] ? THIRD_CASTERS[classId] : null;
  const sc = third ? { cantrips: third.cantrips, known: third.known } : SPELLCASTING[classId] || {};
  const ab = classCastAbility(classId, subclass);
  const prep =
    casts && 'prep' in sc && sc.prep
      ? Math.max(1, (ab ? amod(ab) : 0) + (sc.prep === 'full' ? L : Math.floor(L / 2)))
      : 0;
  return {
    classId,
    name: className(classId),
    ab,
    level: L,
    cantrips: casts && sc.cantrips ? sc.cantrips[L - 1] || 0 : 0,
    known: casts && sc.known ? sc.known[L - 1] || 0 : 0,
    prep,
    book: casts && 'book' in sc ? sc.book || 0 : 0,
    casts,
    startsAt: castingStartsAt(kind),
    maxLv: maxSpellLevel(classId, L, subclass),
    arcanum: arcanumLevels(classId, L),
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
/** The lines under the casting rows on the Spells tab: where the slots come from, and how they may be used. */
export function slotsWhyLines(cl: CharClass[] = charClasses()): string[] {
  const out: string[] = [];
  const src = slotsWhy(cl);
  const byHand = !!S.buildOverride && 'slots' in S.buildOverride;
  if (byHand) out.push('Spell slots set by hand (Build ▸ Customize defaults)');
  else if (src) out.push(src);
  else return out;
  if (byHand && pactFor(cl))
    out.push(
      slotsWhy(cl)
        .split(' · ')
        .filter(s => s.startsWith('Pact slots:'))[0] || '',
    );
  const casters = castingClasses(cl);
  if (casters.length < 2) return out.filter(Boolean);
  if (usesMulticlassTable(cl) && !byHand) out.push("One shared pool — any of your classes' spells can use these slots");
  if (pactFor(cl) && spellcasters(cl).length)
    out.push("Pact slots and spell slots each cast any of your classes' spells");
  // Slots of a level above every class's spells: only for casting lower spells at a higher level.
  const ceil = sheetMaxSpellLevel(cl);
  const top = highest(S.spellLevels.slice(1).map(l => Number(l.total) || 0));
  if (ceil && top > ceil)
    out.push(
      `${ordinal(ceil + 1)}-level slots${top > ceil + 1 ? ' and up' : ''}: only for casting your lower-level spells at a higher level`,
    );
  return out.filter(Boolean);
}
const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
/** How many of a class's spells are on the sheet: cantrips, spells of 1st+ level, and prepared ones. What a
 *  subclass gives on top (Spell.always) isn't counted, as its rules say. */
export function castingHave(classId: string) {
  let cantrips = 0,
    leveled = 0,
    prepared = 0;
  S.spellLevels.forEach((lv, L) =>
    lv.spells.forEach(sp => {
      if (!(sp.name || '').trim() || sp.always || !spellIsClass(sp, classId)) return;
      if (L === 0) cantrips++;
      else {
        leveled++;
        if (sp.prep) prepared++;
      }
    }),
  );
  return { cantrips, leveled, prepared };
}
