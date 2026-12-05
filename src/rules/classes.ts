import { ABILITIES, asiLevels, CLASSES, MC_PREREQ, THIRD_CASTERS } from '../data/classes-races';
import { S } from '../store/state';
import type { ClassDef, ClassEntry, ClassOverrides } from '../types';
import { num } from '../util';
// ---------- Multiclassing: which classes, at which levels ----------
// The first class stays where it always was (classId / subclass / subclassClassId), and S.level is the
// TOTAL character level — so a sheet that never multiclasses reads exactly as before, and an older
// binder opening a multiclass file still sees a sane "first class at total level". Classes beyond the
// first live in S.multiclass (written only once one is added); the first class's own level is whatever
// the total leaves over.
//
// Rule of thumb for a reader of S.level: the proficiency bonus, XP, race traits and "Level N" are
// CHARACTER level (S.level); a class feature's uses, dice and level tables are THAT CLASS's level
// (featureLevel). On a single-class sheet the two are the same number.

export interface CharClass {
  classId: string;
  level: number;
  subclass: string;
  primary: boolean;
}
// ---------- Custom classes and class overrides ----------
// Any class row can take over its defaults (name, hit die, caster type, spellcasting ability, saves it adds)
// in Build ▸ Multiclass ▸ Customize — the player's DM may have done something special. A custom class
// (classId 'custom-…') isn't in CLASSES at all: it is exactly what its row says. The first class's own
// overrides are the ordinary Build ▸ Customize fields (castType among them).
export const isCustomClass = (id: string) => /^custom-/.test(id || '');
/** The first class's caster type, if taken over in Build ▸ Customize. */
function primaryCastOv(): ClassOverrides['cast'] {
  return S.buildOverride && 'castType' in S.buildOverride ? S.buildOverride.castType || undefined : undefined;
}
/** A class row's overrides (none for a class the character doesn't have). */
export function classOv(classId: string): ClassOverrides {
  if (classId === S.classId) return { cast: primaryCastOv() };
  return extraEntry(classId)?.ov || {};
}
/** A class as this character has it: the built-in definition with the row's overrides on top, or a custom class. */
export function classDef(classId: string): ClassDef | undefined {
  const base = CLASSES[classId];
  const row = classId === S.classId ? undefined : extraEntry(classId);
  if (!base && !(row && isCustomClass(classId))) return undefined;
  const ov = row?.ov || {};
  return {
    name: ov.name?.trim() || base?.name || 'Custom class',
    hd: num(ov.hd) || base?.hd || 8,
    saves: base?.saves || [],
    cast: base?.cast,
    halfUp: base?.halfUp,
    ab: ov.ab || base?.ab,
  };
}
export function className(classId: string) {
  return classDef(classId)?.name || CLASSES[classId]?.name || '';
}
/** Classes beyond the first, as stored. Rows for an unknown class or a copy of the first are ignored. */
export function extraClasses(): ClassEntry[] {
  return (S.multiclass || []).filter(
    e => e && e.classId !== S.classId && (CLASSES[e.classId] || isCustomClass(e.classId)),
  );
}
export function extraLevels() {
  return extraClasses().reduce((n, e) => n + Math.max(0, num(e.level)), 0);
}
export function isMulticlass() {
  return extraClasses().length > 0;
}
/** The first class's own level: the total minus everything else. */
export function primaryLevel() {
  const total = num(S.level) || 1;
  return isMulticlass() ? Math.max(1, total - extraLevels()) : total;
}
/** Every class on the sheet, first class first. Empty when no class is chosen. */
export function charClasses(): CharClass[] {
  if (!CLASSES[S.classId]) return [];
  return [
    { classId: S.classId, level: primaryLevel(), subclass: S.subclass || '', primary: true },
    ...extraClasses().map(e => ({
      classId: e.classId,
      level: Math.max(0, num(e.level)),
      subclass: e.subclass || '',
      primary: false,
    })),
  ];
}
/** That class's level on this sheet (0 = the character doesn't have it). */
export function classLevel(classId: string) {
  return charClasses().find(c => c.classId === classId)?.level || 0;
}
export function hasClass(classId: string) {
  return classLevel(classId) > 0;
}
export function subclassOf(classId: string) {
  return charClasses().find(c => c.classId === classId)?.subclass || '';
}
/** The stored row of an extra class (to edit it), or undefined for the first class / one not taken. */
export function extraEntry(classId: string) {
  return (S.multiclass || []).find(e => e.classId === classId && classId !== S.classId);
}
/** "Fighter 5 / Wizard 3" — or "Fighter 5" for a single class. */
export function classLine() {
  return charClasses()
    .map(c => `${className(c.classId)} ${c.level}`)
    .join(' / ');
}
// A preview of the class levels after one more level in `cls` (Level Up shows what a level will
// bring before it's sealed). A class not yet taken joins at 1st level. `sub` = a subclass picked during
// Level Up for a class that has none yet (a new Cleric's Domain is chosen before the class row exists).
export function classesAfterLevel(cls: string, sub = ''): CharClass[] {
  const now = charClasses();
  if (!classDef(cls)) return now;
  if (now.some(c => c.classId === cls))
    return now.map(c => (c.classId === cls ? { ...c, level: c.level + 1, subclass: c.subclass || sub } : c));
  return [...now, { classId: cls, level: 1, subclass: sub, primary: !now.length }];
}
export function classIdByName(name: string) {
  const n = String(name || '')
    .split(' — ')[0]
    .trim()
    .toLowerCase();
  return n ? Object.keys(CLASSES).find(id => CLASSES[id].name.toLowerCase() === n) || '' : '';
}
// Which class a feature card or library row belongs to: a granted card's own classId, else the
// class named in its byline ("Fighter — Battle Master") or its library group. '' = not a class's
// (race, feat, background, hand-written).
export function featureClassId(f: any): string {
  if (!f) return '';
  const s = f.source || {};
  if (['race', 'background', 'feat'].includes(s.kind)) return '';
  return s.classId || classIdByName(s.className || '') || classIdByName(f.g || '');
}
// The level a feature's level-scaled numbers read: its class's level when the character has that
// class, otherwise the character level (race traits, feats, and a class feature borrowed by hand).
export function featureLevel(f: any): number {
  const id = featureClassId(f);
  const L = id ? classLevel(id) : 0;
  return L > 0 ? L : num(S.level) || 1;
}
// ---------- Ability Score Improvements ----------
// ASIs come from CLASS levels (a Fighter 4 / Wizard 4 has two). S.asi is keyed by level for the first
// class, as it always was ('4'), and '<classId>:<level>' for another ('wizard:4').
export function asiKey(classId: string, L: number) {
  return classId === S.classId ? String(L) : `${classId}:${L}`;
}
export function earnedAsiKeys(): string[] {
  return charClasses().flatMap(c =>
    asiLevels(c.classId)
      .filter(L => L <= c.level)
      .map(L => asiKey(c.classId, L)),
  );
}
// ---------- Multiclass prerequisites (shown, never enforced) ----------
const AB_NAME = Object.fromEntries(ABILITIES);
/** Unmet groups of a class's prerequisite, worded "Strength 13 or Dexterity 13". Empty = met (or none listed). */
export function prereqUnmet(classId: string, scoreOf: (k: string) => number): string[] {
  return (MC_PREREQ[classId] || [])
    .filter(group => !group.some(([k, min]) => scoreOf(k) >= min))
    .map(group => group.map(([k, min]) => `${AB_NAME[k]} ${min}`).join(' or '));
}
/** Multiclassing into `cls`: the unmet prerequisites of every class involved (the new one and each one
 *  already taken), worded "Wizard: Intelligence 13". */
export function multiclassUnmet(cls: string, scoreOf: (k: string) => number): string[] {
  const ids = [...new Set([...charClasses().map(c => c.classId), cls])];
  return ids.flatMap(id => prereqUnmet(id, scoreOf).map(u => `${className(id)}: ${u}`));
}
export function prereqText(classId: string) {
  const g = MC_PREREQ[classId];
  return g ? g.map(group => group.map(([k, min]) => `${AB_NAME[k]} ${min}`).join(' or ')).join(' and ') : '';
}
// ---------- Caster kind ----------
export type CasterKind = 'full' | 'half' | 'halfUp' | 'third' | 'pact' | '';
/** How a class (with its subclass) casts: an Eldritch Knight is a one-third caster, a plain Fighter isn't.
 *  A caster type the player took over wins (a DM's caster Fighter, a custom class). */
export function casterKind(classId: string, subclass = ''): CasterKind {
  const ov = classOv(classId).cast;
  if (ov) return ov === 'none' ? '' : ov === 'half' && CLASSES[classId]?.halfUp ? 'halfUp' : ov;
  return baseCasterKind(classId, subclass);
}
/** The class's own caster type, before any override. */
export function baseCasterKind(classId: string, subclass = ''): CasterKind {
  const c = CLASSES[classId];
  if (!c) return '';
  if (c.cast === 'full' || c.cast === 'pact') return c.cast;
  if (c.cast === 'half') return c.halfUp ? 'halfUp' : 'half';
  const t = THIRD_CASTERS[classId];
  return t && subclass && subclass.toLowerCase() === t.sub.toLowerCase() ? 'third' : '';
}
/** The spellcasting ability of a class as this character has it ('' = it doesn't cast). */
export function classCastAbility(classId: string, subclass = subclassOf(classId)) {
  const k = casterKind(classId, subclass);
  if (!k) return '';
  const own = classId === S.classId ? '' : extraEntry(classId)?.ov?.ab;
  if (own) return own;
  if (k === 'third' && baseCasterKind(classId, subclass) === 'third') return THIRD_CASTERS[classId].ab;
  return CLASSES[classId]?.ab || 'int';
}
