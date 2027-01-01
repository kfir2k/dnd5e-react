import { ABILITIES, RACES, SKILLS } from '../data/classes-races';
import { ARMORS } from '../data/equipment';
import { S } from '../store/state';
import type { Effect, Feature, LibChoice, LiveEffect, RaceDef, SubraceDef } from '../types';
import { fmt, mod, num } from '../util';
import { bovHas } from './build';
import { earnedAsiKeys, featureLevel } from './classes';
import { condActive } from './conditions';
// ----- Racial bonus helpers -----
// Ability total = base score you typed + racial bonus. Bonuses are never
// written into the base score, so changing race can't double-apply them.
export function raceInfo() {
  const r = RACES[S.raceId];
  if (!r) return null;
  const sub = r.subs ? r.subs[S.subraceId] : null;
  return {
    r,
    sub,
  };
}
/** What each free pick of a heritage is worth. `three` = a MotM lineage taken as +1/+1/+1 instead of +2/+1. */
export function raceFlexAmounts(r?: RaceDef | null, sub?: SubraceDef | null, three = false): number[] {
  if (!r) return [];
  const own = sub?.own;
  if (sub?.flexBy) return sub.flexBy;
  if (sub?.motm || (r.motm && !own)) return three ? [1, 1, 1] : [2, 1];
  if (r.flexBy && !own) return r.flexBy;
  return Array(sub?.flex || (own ? 0 : r.flex) || 0).fill(1);
}
/** The fixed part of a heritage's bonus to one ability. */
export const raceFixedBonus = (r: RaceDef, sub: SubraceDef | null | undefined, k: string) =>
  (sub?.own ? 0 : r.bonus?.[k] || 0) + (sub?.bonus?.[k] || 0);
/** May this heritage take three +1s instead of a +2 and a +1? */
export const flexThree = () => {
  const ri = raceInfo();
  return !!ri && (!!ri.sub?.motm || (!!ri.r.motm && !ri.sub?.own));
};
export function flexAmounts() {
  const ri = raceInfo();
  return raceFlexAmounts(ri?.r, ri?.sub, S.flexBonus.length === 3);
}
export const flexCount = () => flexAmounts().length;
// What the lineage data itself grants.
export function racialBonusRules(k: string) {
  const ri = raceInfo();
  if (!ri) return 0;
  // The same ability picked twice counts once, as the first (bigger) pick.
  const i = S.flexBonus.indexOf(k);
  return raceFixedBonus(ri.r, ri.sub, k) + ((i >= 0 && flexAmounts()[i]) || 0);
}
// What actually applies: the whole spread is one overridable field. Take it over in Build ▸ Customize and
// type what your lineage or DM actually gave you. Same override rule as every other build-derived value.
export function racialBonus(k: string) {
  const ov = bovHas('raceBonus') && S.buildOverride.raceBonus;
  return ov ? num(ov[k]) : racialBonusRules(k);
}
// Bonuses from Ability Score Improvements chosen at ASI levels, plus any DM-granted bonus picks
// (S.asiExtra — outside the normal level progression, so they always count regardless of level).
export function asiBonus(k: string) {
  let b = 0;
  for (const key of earnedAsiKeys()) {
    const e = S.asi[key];
    if (e && e.choice === 'asi') {
      if (e.a === k) b += 1;
      if (e.b === k) b += 1;
    }
  }
  (S.asiExtra || []).forEach(e => {
    if (e.choice === 'asi') {
      if (e.a === k) b += 1;
      if (e.b === k) b += 1;
    }
  });
  return b;
}
export function tempAbilityDelta(k: string) {
  return num((S.tempAbility || {})[k]);
}
/** The score a character grows into: without a magic or temporary bonus. `up` = an increase being picked now. */
export const grownScore = (k: string, up = 0) => (Number(S.abilities[k]) || 0) + racialBonus(k) + asiBonus(k) + up;
/** Growing past 20 takes something special; said beside the choice, never prevented. */
export function overMaxNote(up: (k: string) => number = () => 0): string[] {
  return ABILITIES.filter(([k]) => grownScore(k, up(k)) > 20).map(
    ([k, name]) => `${name} ${grownScore(k, up(k))}: 20 is usually the maximum`,
  );
}
export function score(k: string): number {
  return (Number(S.abilities[k]) || 0) + racialBonus(k) + asiBonus(k) + tempAbilityDelta(k) + fxAbility(k);
}
export function amod(k: string): number {
  return mod(score(k));
}
// Uses-scale: ties a feature's max uses to a live stat instead of a fixed number that goes
// stale the moment you level up or bump an ability score. 'prof' = proficiency bonus; any
// ABILITIES key = that ability's modifier (Bardic Inspiration, Rabbit Hop, etc.). usesScaleBonus
// adds a flat amount on top for the handful of features phrased "1 + mod" (Divine Sense).
// Always floored at 1 so a scaled feature never silently shows "0 uses" from a bad modifier.
// Anything else is read as a formula in the effect mini-language (Lay on Hands: '5*LVL').
export function usesScaleBase(scale: string | undefined) {
  if (scale === 'prof') return num(S.profBonus);
  if (scale === 'level') return ctxLevel();
  if (ABILITIES.some(([k]) => k === scale)) return amod(scale!);
  return fxFormula(scale);
}
export function usesScaleIsFormula(scale: string | undefined) {
  return !!scale && scale !== 'prof' && scale !== 'level' && !ABILITIES.some(([k]) => k === scale);
}
// `f` = the feature (or library row) the uses belong to, so "level" and LVL read its class's level.
export function usesScaleValue(scale: string | undefined, bonus?: number | undefined, f?: any) {
  const base = withLevel(f ? featureLevel(f) : null, () => usesScaleBase(scale));
  return base == null ? null : Math.max(1, base + num(bonus));
}
// ----- Level context -----
// LVL, usesScale:'level' and level tables read the level of the class the feature belongs to — on a
// Barbarian 3 / Fighter 5, Rage's uses follow barbarian level 3, not character level 8. withLevel()
// sets that level while one feature's numbers are worked out; outside it they read the character
// level, as they always did (on a single-class sheet the two are the same number).
let lvCtx: number | null = null;
export function withLevel<T>(L: number | null | undefined, fn: () => T): T {
  const was = lvCtx;
  lvCtx = L ?? lvCtx;
  try {
    return fn();
  } finally {
    lvCtx = was;
  }
}
function ctxLevel() {
  return lvCtx ?? num(S.level);
}
// A level table [[fromLevel, value], …] read at the current level (or `at`): the last row reached.
export function lvAt<T>(tbl: T[][] | undefined, at?: number): T | undefined {
  if (!Array.isArray(tbl)) return undefined;
  const L = at ?? (ctxLevel() || 1);
  let v: T | undefined;
  for (const row of tbl) if (L >= Number(row[0])) v = row[1];
  return v;
}
// Uses that step up at set levels (Rages 2/3/4/5/6/unlimited, Wild Shape 2/unlimited, Superiority
// dice 4/5/6) — f.usesLv. -1 means unlimited; null = the feature has no such table.
export const USES_UNLIMITED = -1;
export function usesLvValue(f: { usesLv?: number[][] }): number | null {
  if (!Array.isArray(f.usesLv) || !f.usesLv.length) return null;
  const v = lvAt(f.usesLv, featureLevel(f));
  return v == null ? 0 : v;
}
export function usesUnlimited(f: { usesLv?: number[][] }) {
  return usesLvValue(f) === USES_UNLIMITED;
}
export function usesScaleLabel(scale: string | undefined) {
  if (scale === 'prof') return 'your proficiency bonus';
  if (scale === 'level') return 'your character level';
  const ab = ABILITIES.find(([k]) => k === scale);
  if (ab) return `your ${ab[1]} modifier`;
  return usesScaleIsFormula(scale) ? String(scale).toUpperCase() : '';
}
// The better of STR and DEX (Martial Arts lets a monk use either).
export function bestAb(ab: string | undefined) {
  if (ab === 'best') return amod('dex') > amod('str') ? 'dex' : 'str';
  return ab || 'str';
}
// ----- Feature effects -----
// Each feature can carry effects: {t:'stat',stat,n} flat bonus,
// {t:'skill',skills:[...],grant} proficiency/expertise on one or more skills,
// {t:'save',ab} save proficiency,
// {t:'savenote',ab,cond} = ★ conditional advantage-on-save reminder shown on that save's tile
//   (Skills tab & Overview, which share the same tiles) — same idea as {t:'note'} below, but for
//   saving throws (e.g. Rage: advantage on STR saves while raging).
// {t:'statformula',n,label} = a free-form formula (same PROF/LVL/ability-mod mini-language as a
//   {t:'stat'} bonus's n) shown as its own tile in Combat's Custom Stats panel — e.g. "8+PROF+STR"
//   for a Battle Master's Maneuver DC, "4+LVL" for a homebrew resource pool. Not tied to any one
//   ability field the way {t:'save'}/{t:'savenote'} are; the whole formula is player-written.
// {t:'note',skills:[...],kind,cond} = ★ conditional reminder shown on each affected skill's row,
// {t:'statnote',stat,n?,cond} = ★ conditional reminder shown next to that stat on the Overview.
// (skills:[...] is the current format; skill:'x' — a single string — is still read for old saved data.)
export function xSkills(x: Effect) {
  return x.skills || (x.skill ? [x.skill] : []);
}
// Switchable features (f.toggle): a mutagen, Hybrid Transformation, a rite — anything that is only
// "on" some of the time. While switched off, none of its effects count anywhere. An effect marked
// side:true is the feature's drawback (a mutagen's side effect); f.sideOff suppresses just those
// (Strange Metabolism). Effects of a switched-on feature carry on:true so their ★ reminders light
// up as "applies right now" without needing a matching Condition.
export function featIsOn(f: Feature) {
  return !f.toggle || !!f.on;
}
export function featHasSide(f: Feature) {
  return (f.fx || []).some(x => x.side);
}
// A switchable feature with modes (Starry Form: Archer / Chalice / Dragon) also counts the chosen
// mode's effects, on top of its own.
export function featMode(f: Feature) {
  return f.modes && f.mode ? f.modes.find(m => m.n === f.mode) || null : null;
}
export function featFx(f: Feature): Effect[] {
  const m = featMode(f);
  const own = m ? [...(f.fx || []), ...(m.fx || [])] : f.fx || [];
  return f.choices?.length ? [...own, ...choiceFx(f)] : own;
}
// ----- Choices made on a card -----
// Resilient asks for an ability, Skilled for three skills: the card carries the question (choices) and what
// was picked (chosen, by the question's label), and each pick adds its effects with `$` filled in.
/** The questions a card asks at the level it is at. */
export function openChoices(f: Feature): LibChoice[] {
  return (f.choices || []).filter(c => !c.from || featureLevel(f) >= c.from);
}
export const picksOf = (f: Feature, c: LibChoice) => (f.chosen?.[c.label] || []).slice(0, c.n || 1);
export const choicesLeft = (f: Feature) =>
  openChoices(f).reduce((n, c) => n + (c.n || 1) - picksOf(f, c).filter(Boolean).length, 0);
const fill = (v: any, pick: string): any =>
  typeof v === 'string'
    ? v.replaceAll('$', pick)
    : Array.isArray(v)
      ? v.map(x => fill(x, pick))
      : v && typeof v === 'object'
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x, pick)]))
        : v;
export function choiceFx(f: Feature, always = false): Effect[] {
  const out: Effect[] = [];
  for (const c of openChoices(f)) {
    if (always && !c.always) continue;
    for (const p of picksOf(f, c)) {
      // "A tool" picked instead of a skill has nothing the sheet can count.
      if (!p || (c.kind === 'skill' && !SKILLS.some(s => s[0] === p))) continue;
      for (const x of c.fx || []) out.push(fill(x, p));
    }
  }
  return out;
}
/** Is what the sheet has equipped the armor an effect asks for (Effect.needs)? */
export function armorFits(needs: Effect['needs']) {
  if (!needs) return true;
  const worn = S.equip?.armor && S.equip.armor !== 'none' ? ARMORS[S.equip.armor] : null;
  if (needs === 'armor') return !!worn;
  if (needs === 'no-heavy') return !worn || !/heavy/i.test(worn.n);
  if (needs === 'light') return !worn || /light/i.test(worn.n);
  return !worn && !(needs === 'no-armor-shield' && S.equip?.shield);
}
export function allFx() {
  const out: LiveEffect[] = [];
  (S.features || []).forEach(f => {
    // Switched off, only what its picks give for good still counts (LibChoice.always).
    (featIsOn(f) ? featFx(f) : choiceFx(f, true)).forEach(x => {
      if (x.side && f.sideOff) return;
      if (!armorFits(x.needs)) return;
      out.push({
        ...x,
        src: f.title || 'Feature',
        on: !!f.toggle,
        lvl: featureLevel(f),
      });
    });
  });
  return out;
}
// Whether an effect that changes a number (extra damage, a resistance) counts right now: always,
// unless it names a condition ("while raging") — then only while that condition is active. A
// switched-off feature's effects never reach here (allFx drops them).
export function fxApplies(x: Effect) {
  return !(x.cond || '').trim() || condActive(x.cond);
}
// ----- Attack riders -----
// {t:'dmg'} adds to the damage of matching attacks (Rage +2 on STR melee); {t:'atknote'} is an
// ★ reminder on them (Reckless Attack's advantage, Brutal Critical's extra dice). melee:true limits
// either to melee weapon attacks, ab:'str' to attacks made with that ability. {t:'hit'} adds to the attack roll
// (Archery: ranged:true). onehand:true = a melee weapon in one hand (Dueling), thrown:true = one that can be thrown.
export interface AtkCtx {
  melee: boolean;
  oneHand: boolean;
  thrown: boolean;
  statKey: string;
}
export function fxFits(x: Effect, ctx: AtkCtx) {
  return (
    fxApplies(x) &&
    (!x.melee || ctx.melee) &&
    (!x.ranged || !ctx.melee) &&
    (!x.onehand || ctx.oneHand) &&
    (!x.thrown || ctx.thrown) &&
    (!x.ab || x.ab === ctx.statKey)
  );
}
export function fxAtkHit(ctx: AtkCtx) {
  return allFx().filter(x => x.t === 'hit' && fxFits(x, ctx));
}
export function fxAtkDmg(ctx: AtkCtx) {
  return allFx().filter(x => x.t === 'dmg' && fxFits(x, ctx));
}
export function fxAtkNotes(ctx: AtkCtx) {
  return allFx().filter(x => x.t === 'atknote' && fxFits(x, ctx));
}
export const isDice = (v: string) => /^\s*\d*d\d+/i.test(v);
// Dice an effect adds ('1d6'): its dice field, or a level table of dice ([[1,'1d4'],[11,'1d6']]).
export function fxDice(x: Effect & { lvl?: number }): string {
  if (Array.isArray(x.lv)) {
    const v = lvAt(x.lv, x.lvl);
    return typeof v === 'string' && isDice(v) ? v : x.dice || '';
  }
  return x.dice || '';
}
// Damage resistances from features right now (Rage's bludgeoning/piercing/slashing).
export function fxResists() {
  const out: { types: string[]; src: string }[] = [];
  allFx().forEach(x => {
    if (x.t === 'resist' && fxApplies(x) && (x.types || []).length) out.push({ types: x.types!, src: x.src });
  });
  return out;
}
/** Damage types and conditions that can't hurt right now. */
export function fxImmunes() {
  return [...new Set(allFx().flatMap(x => (x.t === 'immune' && fxApplies(x) ? x.types || [] : [])))];
}
/** Other ways to move ({t:'move', kind:'fly', n?}); without an amount it is the walking speed. */
export function fxMoves(walk: number | null) {
  const best: Record<string, number> = {};
  for (const x of allFx())
    if (x.t === 'move' && x.kind && fxApplies(x)) {
      const v = x.n == null && !x.lv ? (walk ?? 0) : fxVal(x);
      if (v > num(best[x.kind])) best[x.kind] = v;
    }
  return best;
}
// Base AC formula used while unarmored (Unarmored Defense: 10+DEX+CON). Highest one wins.
export function fxAcBase(): { v: number; src: string } | null {
  let best: { v: number; src: string } | null = null;
  allFx().forEach(x => {
    if (x.t !== 'acbase') return;
    const v = fxAmount(x.n);
    if (!best || v > best.v) best = { v, src: x.src };
  });
  return best;
}
// Attacks a feature grants while it is active (Form of the Beast's claws, Starry Form's Archer).
export function fxAttacks() {
  return allFx().filter(x => x.t === 'attack' && fxApplies(x) && (x.name || '').trim());
}
// ----- One-line summary of what a feature does right now -----
// "+2 melee dmg · Resist B/P/S · Adv STR saves" — shown on the ◉ chip of a switched-on feature and on its
// Combat card, so a player can see what turning it on bought without opening anything.
const AB_SHORT: Record<string, string> = { str: 'STR', dex: 'DEX', con: 'CON', int: 'INT', wis: 'WIS', cha: 'CHA' };
const DMG_SHORT: Record<string, string> = { bludgeoning: 'B', piercing: 'P', slashing: 'S' };
export function resistLabel(types: string[]) {
  const all = types.find(t => t.startsWith('all-but:'));
  if (all) return `all but ${all.slice(8)}`;
  return types.every(t => DMG_SHORT[t]) ? types.map(t => DMG_SHORT[t]).join('/') : types.join(', ');
}
// One entry per effect, each its own text node on screen (so each can be translated on its own).
export function fxSummary(f: Feature): string[] {
  const bits: string[] = [];
  const lvl = featureLevel(f);
  featFx(f)
    .map(x => ({ ...x, lvl }))
    .forEach(x => {
      if (x.side && f.sideOff) return;
      if (x.t === 'dmg') {
        const flat = x.n != null || (Array.isArray(x.lv) && typeof lvAt(x.lv, x.lvl) === 'number') ? fxVal(x) : 0;
        const dice = fxDice(x);
        const amt = [flat ? fmt(flat) : '', dice ? `+${dice}` : ''].filter(Boolean).join(' ');
        if (amt) bits.push(`${amt}${x.melee ? ' melee' : ''} dmg`);
      } else if (x.t === 'hit') bits.push(`${fmt(fxVal(x))} to hit`);
      else if (x.t === 'resist' && (x.types || []).length) bits.push(`Resist ${resistLabel(x.types!)}`);
      else if (x.t === 'immune' && (x.types || []).length) bits.push(`Immune: ${x.types!.join(', ')}`);
      else if (x.t === 'savebonus' && fxVal(x))
        bits.push(x.ab ? `${fmt(fxVal(x))} ${AB_SHORT[x.ab] || x.ab} saves` : `${fmt(fxVal(x))} saves`);
      else if (x.t === 'move' && x.kind) bits.push(x.n == null && !x.lv ? x.kind : `${x.kind} ${fxVal(x)} ft.`);
      else if (x.t === 'stat' && x.stat && !x.side) {
        const v = fxVal(x);
        if (v)
          bits.push(
            `${fmt(v)} ${x.stat === 'ac' ? 'AC' : x.stat === 'speed' ? 'speed' : x.stat.startsWith('ab-') ? AB_SHORT[x.stat.slice(3)] : x.stat}`,
          );
      } else if (x.t === 'savenote' && x.ab)
        bits.push(`${x.kind === 'dis' ? 'Dis' : 'Adv'} ${AB_SHORT[x.ab] || x.ab} saves`);
      else if (x.t === 'atknote' && x.kind === 'adv') bits.push(`Adv on${x.melee ? ' melee' : ''} attacks`);
      else if (x.t === 'attack' && x.name) bits.push(x.name);
    });
  return bits;
}
// ----- What a switched-on feature does, in full sentences -----
// The Combat "Active now" list spells each effect out, so a player knows exactly what turning it on
// changed: "+2 damage on melee weapon attacks made with Strength", "Resistance to bludgeoning, piercing
// and slashing damage". One sentence per effect, each its own text node (translated on its own);
// `side` marks the feature's drawback.
const AB_LONG: Record<string, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};
const STAT_LONG: Record<string, string> = {
  ac: 'AC',
  speed: 'speed',
  init: 'initiative',
  passive: 'passive Perception',
  hpmax: 'hit point maximum',
  vision: 'darkvision',
};
export const MOVE_LONG: Record<string, string> = {
  fly: 'Flying',
  swim: 'Swimming',
  climb: 'Climbing',
  burrow: 'Burrowing',
};
const DMG_TYPES = new Set(
  'acid bludgeoning cold fire force lightning necrotic piercing poison psychic radiant slashing thunder'.split(' '),
);
const SKILL_LONG: Record<string, string> = Object.fromEntries(SKILLS.map(s => [s[0], s[1]]));
function andList(xs: string[]) {
  return xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
}
function atkScope(x: Effect) {
  const what = x.onehand
    ? 'attacks with a one-handed melee weapon'
    : x.thrown
      ? 'thrown weapon attacks'
      : x.ranged
        ? 'ranged weapon attacks'
        : x.melee
          ? 'melee weapon attacks'
          : 'attacks';
  return x.ab ? `${what} made with ${AB_LONG[x.ab] || x.ab}` : what;
}
export function fxDescribe(f: Feature): { text: string; side: boolean }[] {
  const out: { text: string; side: boolean }[] = [];
  const push = (text: string, x: Effect) => text && out.push({ text, side: !!x.side });
  const lvl = featureLevel(f);
  featFx(f)
    .map(x => ({ ...x, lvl }))
    .forEach(x => {
      if (x.side && f.sideOff) return;
      // "(while raging)" goes without saying on Rage itself: a condition naming the feature's own state is left out.
      const c = (x.cond || '').trim();
      const own = !!f.state && c.toLowerCase().includes(f.state.toLowerCase());
      const when = c && !own ? ` (${c})` : '';
      if (x.t === 'dmg') {
        const flat = x.n != null || (Array.isArray(x.lv) && typeof lvAt(x.lv, x.lvl) === 'number') ? fxVal(x) : 0;
        const dice = fxDice(x);
        const amt = [flat ? fmt(flat) : '', dice ? `+${dice}` : ''].filter(Boolean).join(' ');
        if (amt)
          push(
            `${amt}${x.type ? ` ${x.type}` : ''} damage on ${atkScope(x)}${x.once ? ', once per turn' : ''}${when}`,
            x,
          );
      } else if (x.t === 'hit') {
        const v = fxVal(x);
        if (v) push(`${fmt(v)} to hit on ${atkScope(x)}${when}`, x);
      } else if (x.t === 'resist' && (x.types || []).length) {
        const all = x.types!.find(t => t.startsWith('all-but:'));
        push(
          `${all ? `Resistance to all damage except ${all.slice(8)}` : `Resistance to ${andList(x.types!)} damage`}${when}`,
          x,
        );
      } else if (x.t === 'immune') {
        const dmg = (x.types || []).filter(t => DMG_TYPES.has(t));
        const cond = (x.types || []).filter(t => !DMG_TYPES.has(t));
        if (dmg.length) push(`Immunity to ${andList(dmg)} damage${when}`, x);
        if (cond.length) push(`Immune to: ${cond.join(', ')}${when}`, x);
      } else if (x.t === 'savebonus') {
        const v = fxVal(x);
        if (v) push(`${fmt(v)} to ${x.ab ? `${AB_LONG[x.ab]} saving throws` : 'all saving throws'}${when}`, x);
      } else if (x.t === 'halfprof') {
        const on = x.abs?.length ? `${andList(x.abs.map(a => AB_LONG[a] || a))} checks` : 'ability checks';
        push(`Half your proficiency bonus on ${on} without proficiency`, x);
      } else if (x.t === 'move' && x.kind) {
        const own = x.n == null && !x.lv;
        push(
          own
            ? `${MOVE_LONG[x.kind]} speed equal to your walking speed${when}`
            : `${MOVE_LONG[x.kind]} speed ${fxVal(x)} ft.${when}`,
          x,
        );
      } else if (x.t === 'stat' && x.stat) {
        const v = fxVal(x);
        if (!v) return;
        if (x.stat.startsWith('ab-')) push(`${fmt(v)} to your ${AB_LONG[x.stat.slice(3)]} score`, x);
        else if (x.stat === 'speed' || x.stat === 'vision') push(`${fmt(v)} ft. ${STAT_LONG[x.stat]}`, x);
        else push(`${fmt(v)} ${STAT_LONG[x.stat] || x.stat}`, x);
      } else if (x.t === 'savenote' && x.ab)
        push(`${x.kind === 'dis' ? 'Disadvantage' : 'Advantage'} on ${AB_LONG[x.ab]} saving throws${when}`, x);
      else if (x.t === 'note') {
        const sk = andList(xSkills(x).map(k => SKILL_LONG[k] || k));
        if (!sk) return;
        if (x.kind === 'adv' || x.kind === 'dis')
          push(`${x.kind === 'dis' ? 'Disadvantage' : 'Advantage'} on ${sk} checks${when}`, x);
        else if (x.kind === 'flat') push(`${x.dice ? `+${x.dice}` : fmtAmount(x.n)} to ${sk} checks${when}`, x);
        else push(`Proficiency boost on ${sk} checks${when}`, x);
      } else if (x.t === 'atknote') {
        if (x.kind === 'crit') {
          const n = fxVal(x);
          if (n) push(`On a critical hit, roll ${n} extra weapon damage ${n === 1 ? 'die' : 'dice'}`, x);
        } else push(`${x.kind === 'dis' ? 'Disadvantage' : 'Advantage'} on ${atkScope(x)}${when}`, x);
      } else if (x.t === 'statnote' && x.stat) {
        const amt = String(x.n ?? '').trim() ? `${fmtAmount(x.n)} ` : '';
        if (c) push(`${amt}${STAT_LONG[x.stat] || x.stat}: ${c}`, x);
      } else if (x.t === 'attack' && x.name) {
        const dice = fxDice(x);
        push(`Grants an attack: ${x.name}${dice ? ` (${dice}${x.type ? ` ${x.type}` : ''})` : ''}`, x);
      } else if (x.t === 'acbase' && x.n != null) push(`Unarmored AC = ${String(x.n).toUpperCase()}`, x);
    });
  return out;
}
// A reminder is "live" when its feature is switched on, or its condition matches an active state.
export function fxLive(x: Effect & { on?: boolean }) {
  return !!x.on || condActive(x.cond);
}
// An effect's amount: n (number or formula), or lv — a level table [[fromLevel,amount],…] for
// bonuses that step up at set levels (a mutagen's +3, +4 at 11th, +5 at 18th).
export function fxVal(x: Effect & { lvl?: number }): number {
  const v = effectAmount(x);
  return x.min == null ? v : Math.max(x.min, v);
}
function effectAmount(x: Effect & { lvl?: number }): number {
  return withLevel(x.lvl, () => {
    if (Array.isArray(x.lv)) {
      const v = lvAt(x.lv);
      if (v == null) return 0;
      // A table of dice ([[1,'1d4'],…]) has no flat amount; a table of formulas resolves each one.
      return typeof v === 'number' ? v : isDice(v) ? 0 : fxAmount(v);
    }
    return fxAmount(x.n);
  });
}
export function fxValLabel(x: Effect) {
  return Array.isArray(x.lv) ? fmt(fxVal(x)) : fmtAmount(x.n);
}
// An effect amount can be a plain number or a mini-formula using PROF, LVL, and ability
// modifiers (STR DEX CON INT WIS CHA) — e.g. "PROF", "DEX+1", "2*PROF". Resolved live against
// the sheet, so these bonuses keep up with level-ups the same way "= PROF" uses do.
export function fxAmount(n: any): number {
  if (typeof n === 'number') return n;
  return fxFormula(n) ?? 0;
}
/** A formula's value, or null when it is empty or has tokens the mini-language doesn't know. */
export function fxFormula(n: any): number | null {
  if (typeof n === 'number') return n;
  const s = String(n ?? '').trim();
  if (!s) return null;
  if (/^[+-]?\d+$/.test(s)) return +s;
  const expr = s
    .toLowerCase()
    .replace(/prof/g, `(${num(S.profBonus)})`)
    .replace(/lvl|level/g, `(${ctxLevel()})`)
    .replace(/str|dex|con|int|wis|cha/g, m => `(${amod(m)})`);
  if (!/^[\d+\-*/() ]+$/.test(expr)) return null; // unknown tokens — refuse rather than guess
  try {
    return Math.floor(Number(Function('"use strict";return(' + expr + ')')()) || 0);
  } catch {
    return null;
  }
}
// Chip/badge display for an amount: plain numbers as "+2"; formulas as "PROF (+3)" so the rule
// and today's number both stay visible.
export function fmtAmount(n: any) {
  const s = String(n ?? '').trim();
  return typeof n === 'number' || /^[+-]?\d*$/.test(s) ? fmt(fxAmount(n)) : `${s.toUpperCase()} (${fmt(fxAmount(n))})`;
}
export function fxStat(stat: string): number {
  return allFx()
    .filter(x => x.t === 'stat' && x.stat === stat)
    .reduce((n, x) => n + fxVal(x), 0);
}
// Ability-score effects ({t:'stat',stat:'ab-str',…}) feed score() itself. The guard stops a formula
// that mentions an ability (which resolves through score()) from looping back in here.
export let fxAbBusy = false;
export function fxAbility(k: string): number {
  if (fxAbBusy) return 0;
  fxAbBusy = true;
  try {
    return fxStat('ab-' + k);
  } finally {
    fxAbBusy = false;
  }
}
export function fxStatRems(stat: string) {
  return allFx().filter(x => x.t === 'statnote' && x.stat === stat);
}
export function fxSkillGrant(k: string) {
  let g = 0;
  allFx().forEach(x => {
    if (x.t === 'skill' && xSkills(x).includes(k)) g = Math.max(g, x.grant === 'exp' ? 2 : 1);
  });
  return g;
}
/** What Jack of All Trades or Remarkable Athlete adds to a check with this ability that has no proficiency in it. */
export function halfProf(ab: string) {
  const P = num(S.profBonus) / 2;
  return allFx().reduce(
    (n, x) =>
      x.t === 'halfprof' && (!x.abs?.length || x.abs.includes(ab))
        ? Math.max(n, x.up ? Math.ceil(P) : Math.floor(P))
        : n,
    0,
  );
}
/** The proficiency part of a skill's total: full, doubled, half, or none. */
export function skillProf(k: string, ab: string) {
  const eff = effSkill(k);
  return eff ? eff * num(S.profBonus) : halfProf(ab);
}
/** Initiative is a Dexterity check, so half proficiency counts there too. */
export const initTotal = () => amod('dex') + num(S.initiativeMisc) + fxStat('init') + halfProf('dex');
/** Flat bonuses to a save that count right now (Aura of Protection). */
export function fxSaveBonuses(k: string) {
  return allFx().filter(x => x.t === 'savebonus' && (!x.ab || x.ab === k) && fxApplies(x) && fxVal(x));
}
export function effSkill(k: string) {
  return Math.max(S.skills[k] || 0, fxSkillGrant(k));
}
export function fxSaveProf(k: string) {
  return allFx().some(x => x.t === 'save' && x.ab === k);
}
export function fxSaveNotes(k: string) {
  return allFx().filter(x => x.t === 'savenote' && x.ab === k);
}
export function fxStatFormulas() {
  return allFx().filter(x => x.t === 'statformula');
}
export function fxNotes(k: string) {
  return allFx().filter(x => x.t === 'note' && xSkills(x).includes(k));
}
// Compute what a conditional reminder means in actual numbers for this skill.
// 'dprof' (and the older 'prof' alias) is a single adaptive rule: it grants proficiency
// if you don't have it, or doubles it if you already do — so it always shows one real number.
export function noteMath(k: string, ab: string, x: Effect) {
  const P = num(S.profBonus),
    eff = effSkill(k);
  const base = amod(ab) + skillProf(k, ab);
  const kind = x.kind === 'prof' ? 'dprof' : x.kind;
  if (kind === 'adv') return 'roll with advantage';
  if (kind === 'dis') return 'roll with disadvantage';
  if (kind === 'dprof')
    return eff >= 2
      ? `already ${fmt(base)} (expertise — no change)`
      : eff >= 1
        ? `roll ${fmt(amod(ab) + 2 * P)} instead of ${fmt(base)} (proficiency doubled)`
        : `roll ${fmt(amod(ab) + 1 * P)} instead of ${fmt(base)} (situational proficiency, +${fmt(P)})`;
  if (kind === 'flat' && x.dice) return `roll ${fmt(base)} + ${x.dice}`;
  if (kind === 'flat') return `roll ${fmt(base + fxAmount(x.n))} instead of ${fmt(base)}`;
  return x.text || ''; // old free-text reminders
}
// Terse version for the inline badge on the skill row: just the resulting number (or short word),
// nothing to show if the effect wouldn't actually change anything (e.g. already at expertise).
// noteMath() above still computes the full sentence, used as this badge's hover tooltip.
export function noteBadge(k: string, ab: string, x: Effect) {
  const P = num(S.profBonus),
    eff = effSkill(k);
  const kind = x.kind === 'prof' ? 'dprof' : x.kind;
  if (kind === 'adv') return 'adv';
  if (kind === 'dis') return 'dis';
  if (kind === 'dprof') return eff >= 2 ? null : fmt(amod(ab) + (eff >= 1 ? 2 : 1) * P);
  if (kind === 'flat') return x.dice ? `+${x.dice}` : fmt(amod(ab) + skillProf(k, ab) + fxAmount(x.n));
  return x.text || null;
}
