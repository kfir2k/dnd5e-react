import { S } from '../store/state';
import type { Feature, SlotDice } from '../types';
import { num } from '../util';
import { fxAmount, lvAt } from './effects';
// ---------- Features that work with spell slots ----------
// Three shapes, all read from the feature's own data, none tied to a class:
//   slotDice    — using it spends a slot of the player's choice and deals dice by its level (Divine Smite);
//   slotConvert — its uses and spell slots trade for each other (Flexible Casting: sorcery points);
//   slotRecover — it gives back spent slots up to a budget (Arcane Recovery, Natural Recovery,
//                 Harness Divine Power).
// They change only S.spellLevels[L].used and the feature's own usesUsed, so a long rest resets them as usual.

/** Slot levels 1–9 with how many are left, for the levels the character has at all. */
export function slotLevels() {
  return S.spellLevels
    .map((lv, L) => ({ L, total: num(lv.total), used: num(lv.used), left: num(lv.total) - num(lv.used) }))
    .filter(x => x.L > 0 && x.total > 0);
}
function diceOf(s: string) {
  const m = /^(\d*)d(\d+)$/i.exec(s.trim());
  return m ? { n: num(m[1] || 1), d: num(m[2]) } : null;
}
/** Divine Smite's dice for a slot level: '2d8' at 1st, '+1d8' a level, capped (one more die vs undead/fiend). */
export function slotDiceAt(sd: SlotDice, L: number, vs = false): string {
  const base = diceOf(sd.dice),
    per = diceOf(sd.per);
  if (!base) return sd.dice;
  let n = base.n + (per ? per.n * Math.max(0, L - 1) : 0);
  n = Math.min(n, num(sd.max) || n);
  if (vs) n = Math.min(n + (per ? per.n : 1), num(sd.vsMax) || n + 1);
  return `${n}d${base.d}`;
}
/** Spend one slot of level L; returns the previous used count (for Undo). */
export function spendSlot(L: number) {
  const lv = S.spellLevels[L];
  const prev = num(lv.used);
  lv.used = Math.min(num(lv.total), prev + 1);
  return prev;
}
export function slotsSnapshot() {
  return S.spellLevels.map(lv => num(lv.used));
}
export function restoreSlots(snap: number[]) {
  snap.forEach((u, L) => {
    if (S.spellLevels[L]) S.spellLevels[L].used = u;
  });
}

// ----- Flexible Casting -----
export function pointsLeft(f: Feature) {
  return Math.max(0, num(f.usesMax) - num(f.usesUsed));
}
/** Points → a spent slot of level L back (cost from the feature's table). Created slots can't exceed the
 *  slots the character has: this refills a spent one. */
export function canCreateSlot(f: Feature, L: number) {
  const cost = (f.slotConvert || [])[L - 1];
  const lv = S.spellLevels[L];
  return !!cost && !!lv && num(lv.used) > 0 && pointsLeft(f) >= cost;
}
export function createSlot(f: Feature, L: number) {
  if (!canCreateSlot(f, L)) return false;
  f.usesUsed = num(f.usesUsed) + f.slotConvert![L - 1];
  S.spellLevels[L].used = num(S.spellLevels[L].used) - 1;
  return true;
}
/** A slot → points equal to its level; never more points than the feature's maximum. */
export function canBurnSlot(f: Feature, L: number) {
  const lv = S.spellLevels[L];
  return !!lv && num(lv.total) - num(lv.used) > 0 && num(f.usesUsed) > 0;
}
export function burnSlot(f: Feature, L: number) {
  if (!canBurnSlot(f, L)) return false;
  spendSlot(L);
  f.usesUsed = Math.max(0, num(f.usesUsed) - L);
  return true;
}

// ----- Recovering slots -----
export function recoverMaxLv(f: Feature) {
  const r = f.slotRecover;
  return r ? Math.max(0, typeof r.maxLv === 'number' ? r.maxLv : fxAmount(r.maxLv)) : 0;
}
/** What may come back: combined slot levels (budget), or a number of slots (count). */
export function recoverLimit(f: Feature): { levels: number } | { slots: number } {
  const r = f.slotRecover!;
  if (r.count) return { slots: r.count };
  return { levels: Math.max(1, fxAmount(r.budget || '(LVL+1)/2')) };
}
/** pick = how many slots of each level to recover. Within the limit and only spent slots ≤ maxLv. */
export function recoverFits(f: Feature, pick: Record<number, number>) {
  const max = recoverMaxLv(f);
  const lim = recoverLimit(f);
  let levels = 0,
    slots = 0;
  for (const [k, n] of Object.entries(pick)) {
    const L = +k;
    if (!n) continue;
    if (L > max || n > num(S.spellLevels[L]?.used)) return false;
    levels += L * n;
    slots += n;
  }
  return 'slots' in lim ? slots <= lim.slots : levels <= lim.levels;
}
export function recoverSlots(pick: Record<number, number>) {
  for (const [k, n] of Object.entries(pick)) {
    const lv = S.spellLevels[+k];
    if (lv && n) lv.used = Math.max(0, num(lv.used) - n);
  }
}
/** The die a feature's card shows at this level (Bardic Inspiration d8, Martial Arts d6). */
export function dieNow(f: Feature) {
  const v = lvAt(f.dieLv);
  return v == null ? '' : String(v);
}
