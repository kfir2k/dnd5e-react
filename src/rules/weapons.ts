import { DMG_COLOR, DMG_TYPES, weaponPropTags } from '../data/equipment';
import { MARTIAL_MELEE_W, MARTIAL_RANGED_W, SIMPLE_MELEE_W, SIMPLE_RANGED_W } from '../data/libraries';
import type { Attack, WeaponDef } from '../types';
import { fmt } from '../util';
import { activeLinkedBuffs } from './conditions';
import { allFx, fxApplies } from './effects';
// If a Condition linked to a buff preset (STATE_BUFF_LINKS — e.g. Raging → the Rage buff) is
// active right now but this weapon doesn't have that buff switched on yet, this is what's missing.
// Without surfacing it somewhere, toggling a condition on doesn't touch any weapon's math at all —
// the player has to remember to also flip the buff by hand on every attack it applies to.
export function atkMissingLinkedBuffs(a: Attack) {
  const links = activeLinkedBuffs();
  if (!links.length) return [];
  const have = new Set((a.buffs || []).filter(b => b.on).map(b => (b.name || b.n || '').toLowerCase()));
  // A feature that already adds this damage by itself (the Rage feature, switched on) needs no nudge.
  const byFx = new Set(
    allFx()
      .filter(x => x.t === 'dmg' && fxApplies(x))
      .map(x => x.src.toLowerCase()),
  );
  return links.filter(l => !have.has(l.buffName.toLowerCase()) && !byFx.has(l.buffName.toLowerCase()));
}
// The actual number a missing linked buff would add — "+2", "1d6", or both — so a player unsure
// what Rage even does can see the effect on the weapon itself instead of decoding a plain dot.
export function atkNudgeAmountText(p: any) {
  const bits: string[] = [];
  if (p.flat) bits.push(fmt(p.flat));
  if ((p.dice || '').trim()) bits.push(p.dice);
  return bits.join(' ') || '+0';
}
// ---------- Dynamic list renderers ----------
// Damage text color for data lines (attack cards, Do Something grid): elemental types keep their
// own DMG_COLOR; the physical three are a deliberately muted tan there (so a buff pill reads as
// "extra"), which is too dim for the headline number — they read as a clear damage red instead.
export const DMG_RED = '#ee8a76';
export const PHYS_DMG = ['bludgeoning', 'piercing', 'slashing'];
export function dmgTextColor(type: string | undefined) {
  return !type || PHYS_DMG.includes(type) ? DMG_RED : DMG_COLOR[type] || DMG_RED;
}
// Weapon-table categories for the picker's grouping + the Simple/Martial badge on a picked
// weapon — reuses the exact same category lists data/libraries.ts already built for the
// Proficiencies library (SIMPLE_MELEE_W etc.), so this grouping can't drift from that one.
export const WEAPON_CATS: [string, string[]][] = [
  ['Simple Melee', SIMPLE_MELEE_W],
  ['Simple Ranged', SIMPLE_RANGED_W],
  ['Martial Melee', MARTIAL_MELEE_W],
  ['Martial Ranged', MARTIAL_RANGED_W],
];
export function weaponCategory(id: string) {
  const hit = WEAPON_CATS.find(([, ids]) => ids.includes(id));
  return hit ? (hit[0].startsWith('Simple') ? 'Simple' : 'Martial') : '';
}
// One line of stats for a weapon-picker row: damage + every property tag, so a player can compare
// weapons at a glance instead of picking blind by name alone.
export function weaponStatLine(w: WeaponDef) {
  const dmg = w.d ? `${w.d}${w.ty ? ' ' + w.ty : ''}` : 'no damage';
  const tags = weaponPropTags(w)
    .map(t => t.label)
    .join(', ');
  return tags ? `${dmg} — ${tags}` : dmg;
}
// Damage types worth offering as a one-tap "add this element" button — every DMG_TYPES entry
// except the three physical ones, which don't make sense as a weapon "enhancement".
export const ENHANCE_TYPES = DMG_TYPES.filter(([v]) => v && !['bludgeoning', 'piercing', 'slashing'].includes(v));
