import { toJS } from 'mobx';
import { BEAST_FORMS } from '../data/beasts';
import { S } from '../store/state';
import type { BeastForm, Feature, ShapeState } from '../types';
import { num } from '../util';
import { classLevel, subclassOf } from './classes';
// ---------- Wild Shape: taking a beast's form ----------
// S.shape holds the form the character is in right now — a copy of the stat block plus the form's own
// hit points. While it's set, Combat shows the form card, the beast's attacks join Do Something, and
// damage comes off the form's hit points first (rules: wikidot-cache/classes/druid.md, "Wild Shape").

// Both fields are optional on the sheet (a character that never shape-shifts saves without them), so
// they are created by the first handler that needs them — never while rendering.
export function blankShape(): ShapeState {
  return { form: null, hp: 0, by: '' };
}
export function inForm() {
  return !!S.shape?.form;
}
/** Circle of the Moon's Circle Forms: CR 1 from 2nd level, druid level ÷ 3 (rounded down) from 6th. */
export function hasCircleForms() {
  return (S.features || []).some(f => f.title === 'Circle Forms') || /moon/i.test(subclassOf('druid'));
}
// The Beast Shapes table: 2nd — CR 1/4, no flying or swimming speed; 4th — CR 1/2, no flying speed;
// 8th — CR 1. Circle Forms replaces only the CR column; the movement limits still apply.
export function wildShapeLimits() {
  const L = classLevel('druid') || num(S.level) || 1;
  const lim =
    L >= 8
      ? { cr: 1, noSwim: false, noFly: false }
      : L >= 4
        ? { cr: 0.5, noSwim: false, noFly: true }
        : { cr: 0.25, noSwim: true, noFly: true };
  if (hasCircleForms()) lim.cr = L >= 6 ? Math.floor(L / 3) : 1;
  return lim;
}
/** Why a form is beyond the current limits ('' when it fits). Shown on the picker, never enforced. */
export function formLimitNote(b: BeastForm) {
  const lim = wildShapeLimits();
  if (b.cr > lim.cr) return `CR ${crLabel(b.cr)} — above your limit (CR ${crLabel(lim.cr)})`;
  if (lim.noFly && num(b.speed.fly) > 0) return 'Has a flying speed — not yet (8th level)';
  if (lim.noSwim && num(b.speed.swim) > 0) return 'Has a swimming speed — not yet (4th level)';
  return '';
}
export function crLabel(cr: number) {
  if (cr === 0.125) return '1/8';
  if (cr === 0.25) return '1/4';
  if (cr === 0.5) return '1/2';
  return String(cr);
}
export function speedLabel(sp: BeastForm['speed']) {
  const out: string[] = [];
  if (sp.walk) out.push(`${sp.walk} ft.`);
  if (sp.climb) out.push(`climb ${sp.climb} ft.`);
  if (sp.swim) out.push(`swim ${sp.swim} ft.`);
  if (sp.fly) out.push(`fly ${sp.fly} ft.`);
  return out.join(', ');
}
/** Built-in SRD beasts first, then the player's own forms. */
export function allForms(): BeastForm[] {
  return [...BEAST_FORMS, ...(S.forms || [])];
}
export function formFeature(): Feature | null {
  const by = S.shape?.by;
  return by ? (S.features || []).find(f => f.title === by) || null : null;
}
export function enterForm(b: BeastForm, by: string) {
  S.shape = { form: toJS(b), hp: num(b.hp), by };
}
/** Back to normal form: the form ends and the feature that started it switches off. */
export function revertForm() {
  const f = formFeature();
  if (f?.toggle) f.on = false;
  S.shape = blankShape();
}
/** A rest that switched the form's feature off also ends the form. */
export function shapeAfterRest() {
  if (!inForm()) return;
  const f = formFeature();
  if (!f || !f.on) S.shape = blankShape();
}
/**
 * Damage taken while in a form comes off the form's hit points. At 0 the character reverts, and the
 * damage left over carries to the normal form — returned here for the caller to apply.
 */
export function formTakeDamage(dmg: number): number {
  const sh = S.shape;
  if (!sh?.form) return dmg;
  const left = num(sh.hp) - dmg;
  if (left > 0) {
    sh.hp = left;
    return 0;
  }
  revertForm();
  return -left;
}
export function formHeal(n: number) {
  const sh = S.shape;
  if (!sh?.form) return;
  sh.hp = Math.min(num(sh.form.hp), num(sh.hp) + n);
}
