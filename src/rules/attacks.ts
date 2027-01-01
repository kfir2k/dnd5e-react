import { ARMORS, WEAPONS, weaponPropTags } from '../data/equipment';
import { MARTIAL_RANGED_W, SIMPLE_RANGED_W } from '../data/libraries';
import { S } from '../store/state';
import type { Attack } from '../types';
import { fmt, num } from '../util';
import { type AtkCtx, amod, fxAcBase, fxAtkDmg, fxAtkHit, fxAtkNotes, fxDice, fxVal } from './effects';
// AC from equipped armor + DEX (capped) + shield + magic. Feature effects (+AC) are added on top by recalc.
// With no armor on, an Unarmored Defense formula ({t:'acbase'}, 10+DEX+CON) replaces 10+DEX when higher.
export function computedBaseAC() {
  const eq = S.equip || {};
  const a = ARMORS[eq.armor] || ARMORS.none;
  const dexB = Math.min(amod('dex'), a.dex === 99 ? 999 : a.dex);
  let body = a.base + dexB;
  if (!eq.armor || eq.armor === 'none') {
    const ud = fxAcBase();
    if (ud && ud.v > body) body = ud.v;
  }
  return body + num(eq.armorMagic) + (eq.shield ? 2 + num(eq.shieldMagic) : 0);
}
const RANGED = [...SIMPLE_RANGED_W, ...MARTIAL_RANGED_W];
const weaponOf = (a: Attack) => (a.weapon && a.weapon !== 'custom' && WEAPONS[a.weapon]) || null;
function atkStat(a: Attack) {
  if (a.dmgStat && a.dmgStat !== 'auto') return a.dmgStat;
  const w = weaponOf(a);
  return w ? (w.fin ? (amod('dex') >= amod('str') ? 'dex' : 'str') : w.rng ? 'dex' : 'str') : 'str';
}
/** What a feature's effect asks about an attack. A dart is thrown, yet a ranged weapon; a custom one made with DEX counts as ranged. */
export function atkCtx(a: Attack): AtkCtx {
  const w = weaponOf(a);
  const statKey = atkStat(a);
  const melee = w ? !w.rng && !RANGED.includes(a.weapon) : statKey !== 'dex';
  return {
    melee,
    oneHand: !!w && melee && a.weapon !== 'unarmed' && !w.h2 && !(w.ver && a.die === w.ver),
    thrown: !!w?.thrown,
    statKey,
  };
}
// Compute everything about one attack row: which weapon (or custom), which ability governs it,
// the to-hit total + a plain-language breakdown, the damage formula, and — if the player has
// typed in what they rolled on the die — the actual final damage number for this swing.
export function atkSummary(a: Attack) {
  const w = weaponOf(a);
  const isCustom = !w;
  const ctx = atkCtx(a);
  const { statKey } = ctx;
  const P = num(S.profBonus);
  const abMod = statKey === 'none' ? 0 : amod(statKey);
  // Magic +N applies to both to-hit and damage (a +1 weapon works that way); Misc atk and
  // Misc dmg are separate DM-boost fields so something that only affects one side of the
  // attack (a to-hit buff that doesn't add damage, or vice versa) doesn't have to fake the other.
  const magic = num(a.magic),
    miscAtk = num(a.miscAtk),
    miscDmg = num(a.miscDmg);
  const buffs = a.buffs || [];
  const activeBuffs = buffs.filter(b => b.on);
  // A feature's bonus is skipped when the same thing is already on this weapon as a hand-added buff of that name,
  // so it never counts twice.
  const buffNames = new Set(activeBuffs.map(b => (b.name || b.n || '').toLowerCase()));
  const notBuff = (x: { src: string }) => !buffNames.has(x.src.toLowerCase());
  const fxHit = fxAtkHit(ctx)
    .filter(notBuff)
    .map(x => ({ src: x.src, n: fxVal(x) }))
    .filter(p => p.n);
  const toHit = abMod + P + magic + miscAtk + fxHit.reduce((n, p) => n + p.n, 0);
  const breakdown = [
    `d20`,
    `prof ${fmt(P)}`,
    statKey !== 'none' ? `${statKey.toUpperCase()} ${fmt(abMod)}` : '',
    magic ? `magic ${fmt(magic)}` : '',
    miscAtk ? `atk misc ${fmt(miscAtk)}` : '',
    ...fxHit.map(p => `${p.src} ${fmt(p.n)}`),
  ]
    .filter(Boolean)
    .join(' + ');
  const buffFlat = activeBuffs.reduce((n, b) => n + num(b.flat), 0);
  const rollableBuffs = activeBuffs.filter(b => (b.dice || '').trim());
  // Features that add damage (Rage +2 on STR melee, Divine Fury's 1d6).
  const fxAll = fxAtkDmg(ctx).filter(notBuff);
  // Once-per-turn riders (Divine Fury on the first hit) stay out of the per-swing total and are listed
  // after the damage instead, with their own "once/turn" tag; so does what a melee weapon gains only when thrown.
  const aside = (x: { once?: boolean; thrown?: boolean }) => !!x.once || (!!x.thrown && ctx.melee);
  const fxDmg = fxAll.filter(x => !aside(x));
  const fxOnce = fxAll.filter(aside);
  const fxFlatParts = fxDmg.map(x => ({ src: x.src, n: fxVal(x) })).filter(p => p.n);
  const fxFlat = fxFlatParts.reduce((n, p) => n + p.n, 0);
  const fxDiceParts = fxDmg.map(x => ({ src: x.src, dice: fxDice(x), type: x.type || '' })).filter(p => p.dice);
  const onceText = fxOnce
    .map(x => {
      const flat = fxVal(x);
      const dice = fxDice(x);
      const amt = `${dice ? `+${dice}` : ''}${flat ? fmt(flat) : ''}`;
      return amt ? ` ${amt}${x.type ? ' ' + x.type : ''} (${x.once ? 'once/turn' : 'thrown'})` : '';
    })
    .join('');
  const atkNotes = fxAtkNotes(ctx);
  const buffReminder =
    rollableBuffs.map(b => ` +${b.dice}${b.type ? ' ' + b.type : ''}`).join('') +
    fxDiceParts.map(p => ` +${p.dice}${p.type ? ' ' + p.type : ''}`).join('') +
    onceText;
  // Buff dice aren't rolled by the app (no RNG) — each rollable active buff gets its own roll
  // input in the Damage box, and whatever the player enters there is added straight into Final.
  const buffRolled = rollableBuffs.reduce((n, b) => {
    const r = b.rolled === '' || b.rolled == null ? null : Number(b.rolled);
    return n + (r != null && !Number.isNaN(r) ? r : 0);
  }, 0);
  const die = a.die || (w ? w.d : '1d6');
  const dmgType = w ? w.ty : a.dmgType || '';
  const dmgMod = abMod + magic + miscDmg + buffFlat + fxFlat;
  const dmgBreakdown = [
    statKey !== 'none' ? `${statKey.toUpperCase()} ${fmt(abMod)}` : '',
    magic ? `magic ${fmt(magic)}` : '',
    miscDmg ? `dmg misc ${fmt(miscDmg)}` : '',
    buffFlat ? `buffs ${fmt(buffFlat)}` : '',
    ...fxFlatParts.map(p => `${p.src} ${fmt(p.n)}`),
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
    /** ★ reminders from switched-on features that fit this attack (Reckless Attack, Brutal Critical). */
    atkNotes,
  };
}
