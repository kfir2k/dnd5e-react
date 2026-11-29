import { fxAmount } from '../../rules/effects';
import { isMutagen, refundFor, spendFor, stepUse } from '../../rules/features';
import { enterForm, inForm, revertForm } from '../../rules/forms';
import { S } from '../../store/state';
import { ui } from '../../store/ui';
import type { BeastForm } from '../../types';
import { num } from '../../util';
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
  // Switching a mutagen on straight from its card means it was crafted and drunk: count the vial.
  if (isMutagen(f)) f.brewed = true;
  if (opts.form) enterForm(opts.form, f.title);
  const prevTemp = num(S.hpTemp);
  if (f.onTempHp) S.hpTemp = Math.max(prevTemp, Math.max(0, fxAmount(f.onTempHp)));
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
/** A feature that spends uses without being a switch (Wild Companion spends a Wild Shape use). */
export function useFeature(i: number) {
  const f = S.features[i];
  if (!f) return;
  const spent = spendFor(f);
  if (f.step) stepUse(f);
  if (!spent) return;
  const left = Math.max(0, num(spent.src.usesMax) - num(spent.src.usesUsed));
  ui.ckUndo = {
    msg: spent.short
      ? `${f.title} — no ${spent.src.title} uses left.`
      : `${f.title} — spent ${spent.n} ${spent.src.title} use${spent.n === 1 ? '' : 's'}, ${left} left.`,
    featSrc: S.features.indexOf(spent.src),
    featN: spent.short ? 0 : spent.n,
  };
}
/** Undo for the two above: give the use back and switch the feature off again. */
export function undoFeatureSpend(u: { featSrc?: number; featN?: number; featOn?: number; prevTemp?: number }) {
  const src = u.featSrc != null ? S.features[u.featSrc] : null;
  if (src && u.featN) refundFor(src, u.featN);
  if (u.featOn != null) deactivateFeature(u.featOn);
  if (u.prevTemp != null) S.hpTemp = u.prevTemp;
}
