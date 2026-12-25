import { FEATURE_LIB, RACE_LIB } from '../data/libraries';
import type { Feature, LibEntry } from '../types';
import { num } from '../util';
import { usesUnlimited } from './effects';
import { costLabel, costSource, usesLeft } from './features';
import { actionOf, cardRow } from './library';

// ---------- What a card says at a glance ----------
// One description of a feature for every page and both designs: what it takes to use it, how much of it is left,
// what it costs and when it comes back. The pages only draw it (components/badges.tsx).

export type Kind = 'action' | 'bonus' | 'reaction' | 'free' | 'passive';
export const KIND_WORD: Record<Kind, string> = {
  action: 'Action',
  bonus: 'Bonus Action',
  reaction: 'Reaction',
  free: 'No action',
  passive: 'Passive',
};
type Card = Feature | LibEntry;
/** Ki, Channel Divinity, Superiority Dice: a store other features draw on. What it takes is on each of those. */
const STORES = new Set([...FEATURE_LIB, ...RACE_LIB].map(e => e.costFrom).filter(Boolean));

/** Nothing to press, spend or switch: it is simply always true. */
export function isPassiveCard(f: Card): boolean {
  return !(
    f.toggle ||
    num(f.usesMax) > 0 ||
    f.usesLv?.length ||
    f.usesScale ||
    f.costFrom ||
    num(f.cost) > 0 ||
    f.costOpts?.length ||
    f.step ||
    f.slotDice ||
    f.slotRecover ||
    f.slotConvert
  );
}
/** Something to press, spend or take a turn for; the rest is simply always on. */
export const isUsable = (f: Card) => !isPassiveCard(f) || kindsOf(f).some(k => k !== 'passive');
/** What part of the turn it takes. A card the player wrote says it only once they have (nothing is guessed). */
export function kindsOf(f: Card): Kind[] {
  const types = (f as Feature).actionTypes?.length
    ? (f as Feature).actionTypes!
    : ['g' in f ? f.actionType || '' : actionOf(f as Feature)];
  const turn = types.filter((t): t is Kind => t === 'action' || t === 'bonus' || t === 'reaction');
  if (turn.length) return turn;
  const ours = 'g' in f || !!cardRow(f as Feature);
  if (!ours && !f.actionType) return [];
  if (isPassiveCard(f)) return ['passive'];
  return STORES.has('n' in f ? f.n : f.title) ? [] : ['free'];
}
const REST: Record<string, string> = { short: 'Short rest', long: 'Long rest' };
/** "2 of 3 left", "Short rest", "Costs 1 Ki": each said on its own. `counted: false` where pips already show the count. */
export function limitsOf(f: Feature, counted = true): string[] {
  const out: string[] = [];
  if (usesUnlimited(f)) out.push('Unlimited uses');
  else if (num(f.usesMax) > 0) {
    if (counted) out.push(`${usesLeft(f)} of ${num(f.usesMax)} left`);
    if (REST[f.usesPer || '']) out.push(REST[f.usesPer!]);
  }
  if (f.costFrom) out.push(`Costs ${costLabel(f)} ${costSource(f)?.title || f.costFrom}`);
  return out;
}
/** The same for a library row, which has no uses of its own yet. */
export function rowLimits(e: LibEntry): string[] {
  const out: string[] = [];
  if (e.usesLv || e.usesMax || e.usesScale) out.push(`Uses per ${e.usesPer === 'long' ? 'long' : 'short'} rest`);
  if (e.costFrom) out.push(`Costs ${e.costFrom}`);
  return out;
}
