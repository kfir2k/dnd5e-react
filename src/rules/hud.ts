import { ARMORS } from '../data/equipment';
import { S } from '../store/state';
import { fmt, num } from '../util';
import { computedBaseAC } from './attacks';
import { bovHas, hdReadout } from './build';
import { spellDCAtk } from './cockpit';
import { activeSpeedNotes } from './conditions';
import {
  allFx,
  amod,
  effSkill,
  fxAcBase,
  fxAmount,
  fxMoves,
  fxStat,
  fxStatRems,
  fxVal,
  halfProf,
  initTotal,
} from './effects';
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
      return fmt(initTotal());
    case 'passive':
      return passiveOf('perception', fxStat('passive'));
    case 'passiveInv':
      return passiveOf('investigation', fxStat('passiveinv'));
    case 'passiveIns':
      return passiveOf('insight');
    case 'prof':
      return fmt(num(S.profBonus));
    case 'hd':
      // Per die size on a multiclass sheet: "3/5d10 · 2/3d6".
      return hdReadout() || '—';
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
        ...(halfProf('dex') ? [`half proficiency ${fmt(halfProf('dex'))}`] : []),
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
        ...(!eff && halfProf('wis') ? [`half proficiency ${fmt(halfProf('wis'))}`] : []),
        ...(flat ? [`temp ${fmt(flat)}`] : []),
        ...(edge === 'adv' ? ['advantage +5'] : edge === 'dis' ? ['disadvantage -5'] : []),
        ...alwaysText('passive'),
      ].join(', ');
    }
  }
  const parts = alwaysText(k);
  // The race's own speed first, so the line adds up to the number above it.
  if (k === 'speed' && parts.length && !bovHas('speed')) parts.unshift(String(parseInt(String(S.speed), 10) || 0));
  if (k === 'speed') for (const [kind, ft] of extraMoves()) parts.push(`${kind} ${ft} ft.`);
  return parts.join(', ');
}
/** Ways to move that features give and the Speed field doesn't already mention. */
function extraMoves() {
  return Object.entries(fxMoves(speedNow())).filter(([kind]) => !new RegExp(kind, 'i').test(String(S.speed || '')));
}
// ----- Speed -----
// The Speed field holds the race's speed, or whatever the player typed over it. A speed typed by hand may
// already have a permanent bonus in it (Unarmored Movement), so on top of that only something switched on
// right now is added; over the race's own speed, every bonus is.
export function speedNow(): number | null {
  const base = parseInt(String(S.speed ?? ''), 10);
  if (Number.isNaN(base)) return null;
  const typed = bovHas('speed');
  return allFx()
    .filter(x => x.t === 'stat' && x.stat === 'speed' && (x.on || !typed))
    .reduce((n, x) => n + fxVal(x), base);
}
/** The Speed field's text with its first number brought up to date ("30 ft., fly 60 ft." → "40 ft., fly 60 ft."). */
export function speedText(): string {
  const now = speedNow();
  const own = String(S.speed || '')
    .trim()
    .replace(/^\d+/, m => (now == null ? m : String(now)));
  return [own, ...extraMoves().map(([kind, ft]) => `${kind} ${ft} ft.`)].filter(Boolean).join(', ');
}
// Darkvision is a typed field too: only a bonus from something switched on right now (a mutagen) is added on
// top, shown as "now N ft.".
export function hudLive(k: string): string {
  if (k === 'speed') {
    const now = speedNow();
    return now == null || now === parseInt(String(S.speed), 10) ? '' : `now ${now} ft.`;
  }
  if (k !== 'vision') return '';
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
