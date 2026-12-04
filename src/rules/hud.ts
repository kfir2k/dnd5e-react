import { ARMORS } from '../data/equipment';
import { S } from '../store/state';
import { fmt, num } from '../util';
import { computedBaseAC } from './attacks';
import { hdCount } from './build';
import { spellDCAtk } from './cockpit';
import { activeSpeedNotes } from './conditions';
import { allFx, amod, effSkill, fxAcBase, fxAmount, fxStat, fxStatRems, fxVal } from './effects';
import { passiveOf, tmEdge, tmFlat, tmFor } from './tempMods';
// Derived numbers and the always-visible breakdown line under each one.
//
// Two kinds of feature contribution, and they are NOT the same thing: an effect of type 'stat' is
// unconditional and already inside the number shown, so it joins the base line like any other term.
// A 'statnote' is situational (Dread Ambusher's "+2 at the start of the fight") and deliberately left OUT
// of the total, so its amount becomes a big "+N" beside the value and its source/condition a line below.

/** Value for one [data-calc]-style readout. */
export function calc(key: string): string | number {
  switch (key) {
    case 'initiative':
      return fmt(amod('dex') + num(S.initiativeMisc) + fxStat('init'));
    case 'passive':
      return passiveOf('perception', fxStat('passive'));
    case 'passiveInv':
      return passiveOf('investigation');
    case 'passiveIns':
      return passiveOf('insight');
    case 'prof':
      return fmt(num(S.profBonus));
    case 'hd': {
      const h = hdCount();
      return h.n ? `${Math.max(0, h.n - num(S.hdUsed))}/${h.n}${h.die}` : '—';
    }
    case 'spellDC':
      return spellDCAtk().dc ?? '—';
    case 'spellAtk': {
      const { atk } = spellDCAtk();
      return atk != null ? fmt(atk) : '—';
    }
    case 'spellAbilityMod':
      return S.spellAbility ? fmt(amod(S.spellAbility)) : '—';
  }
  return '';
}

const alwaysText = (k: string) =>
  allFx()
    .filter(x => x.t === 'stat' && x.stat === k)
    .map(x => `${x.src} ${fmt(fxVal(x))}`);

/** Comma-separated, not "+"-joined: "10, Wis +2, trained +3" has an unambiguous boundary around each term. */
export function hudBase(k: string): string {
  const eq = S.equip;
  switch (k) {
    case 'ac': {
      const a = ARMORS[eq.armor] || ARMORS.none;
      const dexB = Math.min(amod('dex'), a.dex === 99 ? 999 : a.dex);
      const ud = !eq.armor || eq.armor === 'none' ? fxAcBase() : null;
      // Unarmored Defense (10 + DEX + CON) replaces the plain 10 + DEX when it's higher.
      const parts =
        ud && ud.v > a.base + dexB ? [`${ud.src} ${ud.v}`] : [`${a.n.split(' (')[0]} ${a.base}`, `Dex ${fmt(dexB)}`];
      if (num(eq.armorMagic)) parts.push(`magic ${fmt(num(eq.armorMagic))}`);
      if (eq.shield) parts.push(`shield +${2 + num(eq.shieldMagic)}`);
      parts.push(...alwaysText('ac'));
      // AC is a manually typed field, so the formula's own total can legitimately differ from the number
      // above it — spell that out instead of implying they match.
      const total = computedBaseAC() + fxStat('ac');
      return parts.join(', ') + (total === num(S.ac) ? '' : ` = ${total}`);
    }
    case 'init':
      return [
        `Dex ${fmt(amod('dex'))}`,
        ...(num(S.initiativeMisc) ? [`misc ${fmt(num(S.initiativeMisc))}`] : []),
        ...alwaysText('init'),
      ].join(', ');
    case 'prof':
      return `Level ${num(S.level) || 1}`;
    case 'passive': {
      const eff = effSkill('perception');
      const l = tmFor('skill', 'wis', 'perception');
      const flat = tmFlat(l);
      const edge = tmEdge(l);
      return [
        '10',
        `Wis ${fmt(amod('wis'))}`,
        ...(eff ? [`${eff === 2 ? 'expertise' : 'trained'} ${fmt(eff * num(S.profBonus))}`] : []),
        ...(flat ? [`temp ${fmt(flat)}`] : []),
        ...(edge === 'adv' ? ['advantage +5'] : edge === 'dis' ? ['disadvantage -5'] : []),
        ...alwaysText('passive'),
      ].join(', ');
    }
  }
  return alwaysText(k).join(', ');
}
// Speed and darkvision are typed fields, so a permanent bonus may already be in the number. Only a bonus
// from something switched on right now (a mutagen, a stance…) is added on top, shown as "now N ft.".
export function hudLive(k: string): string {
  if (k !== 'speed' && k !== 'vision') return '';
  const live = allFx().filter(x => x.on && x.t === 'stat' && x.stat === k);
  const typed = parseInt(String(S[k] ?? ''), 10);
  if (!live.length || Number.isNaN(typed)) return '';
  return `now ${typed + live.reduce((n, x) => n + fxVal(x), 0)} ft.`;
}

export interface HudReminder {
  amt: number | null;
  label: string;
  warn?: boolean;
}
export function hudReminders(k: string): HudReminder[] {
  if (k === 'prof') return [];
  // A switched-on feature's reminder (Reckless Attack's "attacks against you have advantage") is spelled out
  // in Combat's Active list instead, so it isn't repeated under the number.
  const list: HudReminder[] = fxStatRems(k)
    .filter(r => !r.on)
    .map(r => ({
      amt: r.n != null && String(r.n).trim() !== '' ? fxAmount(r.n) : null,
      label: r.src + (r.cond ? ` — ${r.cond}` : ''),
    }));
  // Built-in conditions (Prone, Restrained, Grappled…) aren't features and carry no effects of their own.
  if (k === 'speed') for (const label of activeSpeedNotes()) list.push({ amt: null, label, warn: true });
  return list;
}
