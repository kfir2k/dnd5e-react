import { ARMORS, WEAPONS, weaponPropTags } from '../data/equipment';
import { S } from '../store/state';
import type { Attack } from '../types';
import { fmt, num } from '../util';
import { amod } from './effects';
// AC from equipped armor + DEX (capped) + shield + magic. Feature effects (+AC) are added on top by recalc.
export function computedBaseAC() {
  const eq = S.equip || {};
  const a = ARMORS[eq.armor] || ARMORS.none;
  const dexB = Math.min(amod('dex'), a.dex === 99 ? 999 : a.dex);
  return a.base + dexB + num(eq.armorMagic) + (eq.shield ? 2 + num(eq.shieldMagic) : 0);
}
// Compute everything about one attack row: which weapon (or custom), which ability governs it,
// the to-hit total + a plain-language breakdown, the damage formula, and — if the player has
// typed in what they rolled on the die — the actual final damage number for this swing.
export function atkSummary(a: Attack) {
  const w = a.weapon && a.weapon !== 'custom' ? WEAPONS[a.weapon] : null;
  const isCustom = !w;
  let statKey = a.dmgStat || 'auto';
  if (statKey === 'auto')
    statKey = w ? (w.fin ? (amod('dex') >= amod('str') ? 'dex' : 'str') : w.rng ? 'dex' : 'str') : 'str';
  const P = num(S.profBonus);
  const abMod = statKey === 'none' ? 0 : amod(statKey);
  // Magic +N applies to both to-hit and damage (a +1 weapon works that way); Misc atk and
  // Misc dmg are separate DM-boost fields so something that only affects one side of the
  // attack (a to-hit buff that doesn't add damage, or vice versa) doesn't have to fake the other.
  const magic = num(a.magic),
    miscAtk = num(a.miscAtk),
    miscDmg = num(a.miscDmg);
  const toHit = abMod + P + magic + miscAtk;
  const breakdown = [
    `d20`,
    `prof ${fmt(P)}`,
    statKey !== 'none' ? `${statKey.toUpperCase()} ${fmt(abMod)}` : '',
    magic ? `magic ${fmt(magic)}` : '',
    miscAtk ? `atk misc ${fmt(miscAtk)}` : '',
  ]
    .filter(Boolean)
    .join(' + ');
  const buffs = a.buffs || [];
  const activeBuffs = buffs.filter(b => b.on);
  const buffFlat = activeBuffs.reduce((n, b) => n + num(b.flat), 0);
  const rollableBuffs = activeBuffs.filter(b => (b.dice || '').trim());
  const buffReminder = rollableBuffs.map(b => ` +${b.dice}${b.type ? ' ' + b.type : ''}`).join('');
  // Buff dice aren't rolled by the app (no RNG) — each rollable active buff gets its own roll
  // input in the Damage box, and whatever the player enters there is added straight into Final.
  const buffRolled = rollableBuffs.reduce((n, b) => {
    const r = b.rolled === '' || b.rolled == null ? null : Number(b.rolled);
    return n + (r != null && !Number.isNaN(r) ? r : 0);
  }, 0);
  const die = a.die || (w ? w.d : '1d6');
  const dmgType = w ? w.ty : a.dmgType || '';
  const dmgMod = abMod + magic + miscDmg + buffFlat;
  const dmgBreakdown = [
    statKey !== 'none' ? `${statKey.toUpperCase()} ${fmt(abMod)}` : '',
    magic ? `magic ${fmt(magic)}` : '',
    miscDmg ? `dmg misc ${fmt(miscDmg)}` : '',
    buffFlat ? `buffs ${fmt(buffFlat)}` : '',
  ]
    .filter(Boolean)
    .join(' + ');
  const dmg = `${die}${dmgMod ? fmt(dmgMod) : ''}${dmgType ? ' ' + dmgType : ''}${buffReminder}`;
  const rolled = a.rolled === '' || a.rolled == null ? null : Number(a.rolled);
  const finalDamage = rolled != null && !Number.isNaN(rolled) ? rolled + dmgMod + buffRolled : null;
  // The versatile tag doubles as a one-tap toggle in the open attack card (see attackRowView/
  // data-verstoggle in app.js) since it's the one property that changes your damage die rather
  // than just describing a rule — isTwoHanded reflects whether the die currently in play matches
  // the weapon's versatile die, so the button can show its own "on" state.
  const isTwoHanded = !!(w && w.ver && a.die === w.ver);
  const propTags = weaponPropTags(w);
  return {
    bonus: fmt(toHit),
    dmg,
    toHit,
    breakdown,
    dmgBreakdown,
    statKey,
    dmgMod,
    finalDamage,
    die,
    dmgType,
    isCustom,
    w,
    propTags,
    isTwoHanded,
  };
}
