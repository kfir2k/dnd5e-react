import { toJS } from 'mobx';
import type { Past } from '../data/superseded';
import type { Feature, LibEntry } from '../types';
import { num } from '../util';
import { libEntryToFeature } from './features';
import { cardOrigin, isLibraryText, libRow, rowPast } from './library';

// ---------- Has the player touched this card? ----------
// A card is a copy of its library row, so "touched" means: something on it is neither what the row says now nor
// anything it said before (data/superseded.ts). A touched card is the player's: nothing changes it or takes it away
// unless they ask for that.

const USES = ['usesMax', 'usesPer', 'usesScale', 'usesScaleBonus', 'usesLv'] as const;
/** Library fields that have another name on a card. */
const CARD_FIELD: Record<string, string> = { d: 'desc', ends: 'toggleEnds' };
/** What a card copies from its row. 'uses' is all the use fields together. */
export const MECHANICS = [
  ...['uses', 'usesPerLv', 'cost', 'costFrom', 'costOpts', 'fills', 'step', 'slotDice', 'slotConvert', 'slotRecover'],
  ...['actionType', 'fx', 'modes', 'state', 'onTempHp', 'dieLv', 'toggle', 'ends', 'rounds', 'form', 'choices'],
];
export const cardFieldName = (k: string) => CARD_FIELD[k] || k;

/** One text per value whatever the key order; "nothing" is written many ways on older cards. */
function flat(v: any): any {
  if (v == null || v === '' || v === 0 || v === false) return null;
  if (Array.isArray(v)) return v.length ? v.map(flat) : null;
  if (typeof v !== 'object') return v;
  const ks = Object.keys(v).filter(k => flat(v[k]) != null);
  return ks.length ? ks.sort().map(k => [k, flat(v[k])]) : null;
}
export const sameValue = (a: unknown, b: unknown) => JSON.stringify(flat(a)) === JSON.stringify(flat(b));
/** Effects in any order. */
function sameFx(a: any[] | undefined, b: any[] | undefined) {
  const left = (b || []).slice();
  return (
    (a || []).length === left.length &&
    (a || []).every(x => {
      const i = left.findIndex(y => sameValue(x, y));
      if (i >= 0) left.splice(i, 1);
      return i >= 0;
    })
  );
}
const hasUses = (o: any) => !!(num(o?.usesMax) || o?.usesScale || o?.usesLv);
function sameUses(f: Feature, was: any): boolean {
  if (!was || !hasUses(was)) return !hasUses(f);
  if (!f.usesPerLv && (f.usesPer || 'short') !== (was.usesPer || 'short')) return false;
  if (was.usesLv) return sameValue(f.usesLv, was.usesLv);
  if (f.usesLv) return false;
  if (was.usesScale) return f.usesScale === was.usesScale && num(f.usesScaleBonus) === num(was.usesScaleBonus);
  return !f.usesScale && num(f.usesMax) === num(was.usesMax);
}
/** Does the card say `v` for this field (`v` as a row, or a record of an earlier row, has it)? */
export function says(f: Feature, k: string, v: any): boolean {
  if (k === 'uses') return sameUses(f, v);
  const own = (f as any)[cardFieldName(k)];
  return k === 'fx' ? sameFx(own, v || []) : sameValue(own, v);
}
/** The row's own value of a field, as `says` takes it. */
export const rowValue = (row: LibEntry, k: string) => (k === 'uses' ? row : (row as any)[k]);

/** Everything on the card that differs from what its row says today. */
export function unlikeRow(f: Feature, row: LibEntry): string[] {
  return [
    ...(f.desc === row.d ? [] : ['d']),
    ...MECHANICS.filter(k => (k === 'form' ? !!f.form !== !!row.form : !says(f, k, rowValue(row, k)))),
  ];
}
/** What the player changed on a card from the library; empty = still the library's, in this wording or an earlier one.
 *  A mechanic the card simply lacks isn't an edit: older cards were made before the library had it. */
export function cardEdits(f: Feature): string[] {
  const o = cardOrigin(f);
  const row = o && libRow(o.g, o.n);
  if (!o || !row) return [];
  const past = rowPast(o.g, o.n);
  const out = unlikeRow(f, row).filter(k => {
    if (k === 'd') return !isLibraryText(o.g, o.n, f.desc || '');
    if (k === 'uses' ? !hasUses(f) : flat((f as any)[cardFieldName(k)]) == null) return false;
    return !past.some(p => p.m?.[k]?.some(was => says(f, k, was)));
  });
  if (f.title !== o.n) out.push('title');
  return out;
}

/** The fields a set of corrections changed. */
export const changedBy = (past: Past[]) => [
  ...new Set(past.flatMap(p => [...(p.d ? ['d'] : []), ...Object.keys(p.m || {})])),
];
export const fieldsOf = (k: string): string[] => (k === 'uses' ? [...USES] : [cardFieldName(k)]);
/** The card's own value of a field, to put back later. */
export function keepField(f: Feature, k: string): Record<string, unknown> {
  const own = toJS(f) as any;
  return Object.fromEntries(fieldsOf(k).map(x => [x, own[x] ?? null]));
}
export function setField(f: any, k: string, from: any) {
  for (const x of fieldsOf(k)) {
    if (from[x] == null) delete f[x];
    else f[x] = from[x];
  }
  // What is spent stays spent, up to the new number.
  if (k === 'uses') f.usesUsed = Math.min(num(f.usesUsed), num(f.usesMax));
  if (k === 'd') f.desc = f.desc || '';
  if (k === 'fx') f.fx = f.fx || [];
  if (k === 'toggle') {
    if (f.toggle) f.on = !!f.on;
    else delete f.on;
  }
}
/** The card as the row would make it today. */
export const freshCard = (f: Feature, row: LibEntry) => libEntryToFeature(row, { ...toJS(f.source!) });
/** An untouched card has just followed its row: it says so, and keeps what it said before (Feature.news). */
export function followed(f: Feature, old: Feature) {
  const was: Record<string, unknown> = {};
  for (const k of ['d', ...MECHANICS])
    if (!says(f, k, k === 'uses' ? old : (old as any)[cardFieldName(k)]))
      for (const x of fieldsOf(k)) was[x] = (old as any)[x] ?? null;
  // What it said before an earlier correction not seen yet is the older one.
  if (Object.keys(was).length) f.news = { left: [], was: { ...was, ...toJS(f.news?.was) }, auto: true };
}
