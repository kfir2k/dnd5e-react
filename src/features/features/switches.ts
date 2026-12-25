import { featureLevel } from '../../rules/classes';
import { fxAmount, withLevel } from '../../rules/effects';
import { costSource, isMutagen, refundFor, spendFor, stepUse } from '../../rules/features';
import { enterForm, inForm, revertForm } from '../../rules/forms';
import {
  burnSlot,
  createSlot,
  pointsLeft,
  recoverSlots,
  restoreSlots,
  slotDiceAt,
  slotLevelOf,
  slotsSnapshot,
  spendSlot,
} from '../../rules/slots';
import { ordinalLevel } from '../../rules/spells';
import { S } from '../../store/state';
import { type CkUndo, ui } from '../../store/ui';
import type { BeastForm } from '../../types';
import { num } from '../../util';
import { featureStarted } from '../combat/encounter';
// ---------- Switching a feature on and off ----------
// One path for every switch — the Features tab, a Combat card and the ◉ chip all land here — so a
// feature behaves the same wherever it is flipped:
//   • modes    → the mode picker opens first (Starry Form: Archer / Chalice / Dragon);
//   • form     → the beast picker opens first (Wild Shape);
//   • cost / costFrom → a use is spent (Rage spends a rage, Starry Form a Wild Shape use) — never
//     refused, only flagged when none were left; Undo on Combat gives it back;
//   • onTempHp → temp HP are granted (they don't stack: the higher amount stays).

/** Flip feature i. Switching on may first open a picker; the picker then calls activateFeature. */
export function switchFeature(i: number) {
  const f = S.features[i];
  if (!f) return;
  if (f.on) {
    deactivateFeature(i);
    return;
  }
  if (f.form) {
    ui.formPick = i;
    return;
  }
  if (f.modes?.length) {
    ui.modePick = i;
    return;
  }
  activateFeature(i);
}
export function deactivateFeature(i: number) {
  const f = S.features[i];
  if (!f) return;
  f.on = false;
  if (f.form && inForm() && S.shape?.by === f.title) revertForm();
}
export function activateFeature(i: number, opts: { mode?: string; form?: BeastForm } = {}) {
  const f = S.features[i];
  if (!f) return;
  if (opts.mode) f.mode = opts.mode;
  f.on = true;
  featureStarted(f);
  // Switching a mutagen on straight from its card means it was crafted and drunk: count the vial.
  if (isMutagen(f)) f.brewed = true;
  if (opts.form) enterForm(opts.form, f.title);
  const prevTemp = num(S.hpTemp);
  if (f.onTempHp)
    S.hpTemp = Math.max(
      prevTemp,
      Math.max(
        0,
        withLevel(featureLevel(f), () => fxAmount(f.onTempHp)),
      ),
    );
  const spent = spendFor(f);
  if (spent) {
    const left = Math.max(0, num(spent.src.usesMax) - num(spent.src.usesUsed));
    const what = spent.src === f ? f.title : `${spent.src.title} use`;
    ui.ckUndo = {
      msg: spent.short
        ? `${f.title} — no ${what} left to spend (switched on anyway).`
        : `${f.title} — spent ${spent.n} ${what}${spent.n === 1 ? '' : 's'}, ${left} left.`,
      featSrc: S.features.indexOf(spent.src),
      featN: spent.short ? 0 : spent.n,
      featOn: i,
      prevTemp: f.onTempHp ? prevTemp : undefined,
    };
  }
}
/** A feature that spends uses without being a switch (Wild Companion spends a Wild Shape use). A cost
 *  chosen each time (Focused Aim) or a slot to spend (Divine Smite) opens a picker first; the picker then
 *  calls back with `n` / useWithSlot. */
export function useFeature(i: number, n?: number) {
  const f = S.features[i];
  if (!f) return;
  if (n == null && (f.costOpts?.length || 0) > 1) {
    ui.spendPick = { i, kind: 'cost' };
    return;
  }
  if (f.slotDice) {
    ui.spendPick = { i, kind: 'slot' };
    return;
  }
  const spent = spendFor(f, n ?? f.costOpts?.[0]);
  if (f.step) stepUse(f);
  if (!spent) return;
  const left = Math.max(0, num(spent.src.usesMax) - num(spent.src.usesUsed));
  // Limited itself as well (Harness Divine Power: so often a day, and a Channel Divinity each time).
  const own = spent.src !== f && num(f.usesMax) > 0 ? num(f.usesUsed) : null;
  if (own != null) f.usesUsed = Math.min(num(f.usesMax), own + 1);
  ui.ckUndo = {
    ...(own != null ? { restore: { feats: [[i, own]] as [number, number][] } } : {}),
    msg: spent.short
      ? `${f.title} — no ${spent.src.title} uses left.`
      : `${f.title} — spent ${spent.n} ${spent.src.title} use${spent.n === 1 ? '' : 's'}, ${left} left.`,
    featSrc: S.features.indexOf(spent.src),
    featN: spent.short ? 0 : spent.n,
  };
}
/** Divine Smite: spend a slot (a level, or PACT_SLOT); the message names the dice to roll. */
export function useWithSlot(i: number, ref: number) {
  const f = S.features[i];
  if (!f?.slotDice) return;
  const L = slotLevelOf(ref);
  const prevUsed = spendSlot(ref);
  const sd = f.slotDice;
  const vs = sd.vs ? ` (${slotDiceAt(sd, L, true)} vs ${sd.vs})` : '';
  ui.ckUndo = {
    msg: `${f.title} — ${ordinalLevel(L)}-level slot: roll ${slotDiceAt(sd, L)}${sd.type ? ` ${sd.type}` : ''}${vs}.`,
    slot: ref,
    prevUsed,
    prevConc: S.concentration,
  };
}
/** Arcane Recovery & co.: give back the picked slots and spend the feature's use (and what it costs). */
export function recoverWith(i: number, pick: Record<number, number>) {
  const f = S.features[i];
  if (!f?.slotRecover) return;
  const slots = slotsSnapshot();
  const src = costSource(f);
  const feats: [number, number][] = [[i, num(f.usesUsed)]];
  if (src && src !== f) feats.push([S.features.indexOf(src), num(src.usesUsed)]);
  recoverSlots(pick);
  if (num(f.usesMax) > 0) f.usesUsed = Math.min(num(f.usesMax), num(f.usesUsed) + 1);
  if (src && src !== f) spendFor(f);
  const n = Object.values(pick).reduce((a, b) => a + b, 0);
  ui.ckUndo = { msg: `${f.title} — ${n} slot${n === 1 ? '' : 's'} recovered.`, restore: { slots, feats } };
}
/** Flexible Casting: points → a slot of level L, or a slot of level L → points. */
export function convertSlot(i: number, L: number, toSlot: boolean) {
  const f = S.features[i];
  if (!f?.slotConvert) return;
  const slots = slotsSnapshot();
  const feats: [number, number][] = [[i, num(f.usesUsed)]];
  const ok = toSlot ? createSlot(f, L) : burnSlot(f, L);
  if (!ok) return;
  ui.ckUndo = {
    msg: toSlot
      ? `${f.title} — ${f.slotConvert[L - 1]} spent for a ${ordinalLevel(L)}-level slot.`
      : `${f.title} — ${ordinalLevel(L)}-level slot turned into ${L}, ${pointsLeft(f)} now.`,
    restore: { slots, feats },
  };
}
/** Undo for the ones above: give the use back and switch the feature off again. */
export function undoFeatureSpend(u: CkUndo) {
  const src = u.featSrc != null ? S.features[u.featSrc] : null;
  if (src && u.featN) refundFor(src, u.featN);
  if (u.featOn != null) deactivateFeature(u.featOn);
  if (u.prevTemp != null) S.hpTemp = u.prevTemp;
  if (u.restore?.slots) restoreSlots(u.restore.slots);
  for (const [k, used] of u.restore?.feats || []) if (S.features[k]) S.features[k].usesUsed = used;
}
