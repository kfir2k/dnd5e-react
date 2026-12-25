import { observable, runInAction, toJS } from 'mobx';
import { LIB_V, type Past } from '../data/superseded';
import { S } from '../store/state';
import type { Feature, LibEntry } from '../types';
import { num } from '../util';
import { libEntryToFeature } from './features';
import { syncGrantedFeatures } from './grants';
import { cardOrigin, cardRow, isLibraryText, libRow, rowPast, textHash } from './library';
import { addSubclassSpells } from './subclassSpells';
// ---------- Corrections to the rules library, brought to the cards already on a sheet ----------
// Every card is the sheet's own copy. When a library row is corrected, its earlier wording and mechanics are
// recorded in data/superseded.ts; on load a card follows the correction wherever it still says exactly what
// the library used to say, and keeps whatever the player changed. Uses spent, switches and links stay as they
// are. S.libV remembers the version a sheet was brought up to, so each correction is offered once: a player
// who then goes back to the old value keeps it.

/** What the last load changed, for the notice above the page. Never saved. */
export const LIB_NOTE = observable({
  updated: [] as string[],
  added: [] as string[],
  removed: [] as string[],
  /** Cards the player wrote over, whose rule has changed since. */
  kept: [] as string[],
});
let before: { features: unknown; spellLevels: unknown } | null = null;

/** Library fields that have another name on a card. */
const CARD_FIELD: Record<string, string> = { ends: 'toggleEnds' };
const USES = ['usesMax', 'usesPer', 'usesScale', 'usesScaleBonus', 'usesLv'] as const;

/** One text per value whatever the key order; "nothing" is written many ways on older cards. */
function same(a: unknown, b: unknown): boolean {
  const flat = (v: any): any => {
    if (v == null || v === '' || v === 0 || v === false) return null;
    if (Array.isArray(v)) return v.length ? v.map(flat) : null;
    if (typeof v !== 'object') return v;
    const ks = Object.keys(v).filter(k => flat(v[k]) != null);
    return ks.length ? ks.sort().map(k => [k, flat(v[k])]) : null;
  };
  return JSON.stringify(flat(a)) === JSON.stringify(flat(b));
}
/** Effects in any order. */
const sameFx = (a: any[] | undefined, b: any[] | undefined) => {
  const left = (b || []).slice();
  return (
    (a || []).length === left.length &&
    (a || []).every(x => {
      const i = left.findIndex(y => same(x, y));
      if (i >= 0) left.splice(i, 1);
      return i >= 0;
    })
  );
};
function sameUses(f: Feature, was: any): boolean {
  if (!was) return !num(f.usesMax) && !f.usesScale && !f.usesLv;
  if (!f.usesPerLv && (f.usesPer || 'short') !== (was.usesPer || 'short')) return false;
  if (was.usesLv) return same(f.usesLv, was.usesLv);
  if (f.usesLv) return false;
  if (was.usesScale) return f.usesScale === was.usesScale && num(f.usesScaleBonus) === num(was.usesScaleBonus);
  return !f.usesScale && num(f.usesMax) === num(was.usesMax);
}

function takeField(f: any, fresh: any, k: string) {
  if (k === 'uses') {
    for (const u of USES) {
      if (fresh[u] === undefined) delete f[u];
      else f[u] = fresh[u];
    }
    f.usesUsed = Math.min(num(f.usesUsed), num(f.usesMax));
    return;
  }
  const field = CARD_FIELD[k] || k;
  if (fresh[field] === undefined) delete f[field];
  else f[field] = fresh[field];
  if (k === 'toggle') {
    if (f.toggle) f.on = !!f.on;
    else delete f.on;
  }
}
/** Bring one card up to its row. True when something on it changed. */
function followRow(f: Feature, row: LibEntry, past: Past[]): boolean {
  let changed = false;
  if (f.desc !== row.d && past.some(p => p.d?.includes(textHash(f.desc || '')))) {
    f.desc = row.d;
    changed = true;
  }
  const olds: Record<string, unknown[]> = {};
  for (const p of past) for (const k of Object.keys(p.m || {})) olds[k] = [...(olds[k] || []), ...p.m![k]];
  if (Object.keys(olds).length) {
    const fresh: any = libEntryToFeature(row, { ...toJS(f.source!) });
    for (const [k, was] of Object.entries(olds)) {
      const own = (f as any)[CARD_FIELD[k] || k];
      const match = (o: any) => (k === 'uses' ? sameUses(f, o) : k === 'fx' ? sameFx(own, o || []) : same(own, o));
      const now = k === 'uses' ? sameUses(f, fresh.usesMax || fresh.usesScale || fresh.usesLv ? fresh : null) : false;
      if (now || !was.some(match) || (k !== 'uses' && same(own, fresh[CARD_FIELD[k] || k]))) continue;
      takeField(f, fresh, k);
      changed = true;
    }
  }
  return changed;
}

/** Run on every load; does nothing once the sheet is at the library's version. */
export function updateLibraryCards() {
  const since = num(S.libV);
  before = null;
  Object.assign(LIB_NOTE, { updated: [], added: [], removed: [], kept: [] });
  if (since >= LIB_V) return;
  const snap = { features: toJS(S.features), spellLevels: toJS(S.spellLevels) };
  const updated: string[] = [];
  const kept: string[] = [];
  for (const f of S.features) {
    let o = cardOrigin(f);
    if (!o) continue;
    let changed = false;
    const past = rowPast(o.g, o.n, since);
    const to = past.find(p => p.to)?.to;
    if (to) {
      if (f.title === o.n) f.title = to;
      const key = f.source!.grantKey;
      if (key) f.source!.grantKey = [...key.split('|').slice(0, -1), to].join('|');
      o = { g: o.g, n: to };
      past.push(...rowPast(o.g, to, since));
      changed = true;
    }
    const row = libRow(o.g, o.n);
    if (!row || !past.length) continue;
    changed = followRow(f, row, past) || changed;
    if (changed) updated.push(f.title);
    if (past.some(p => p.d) && !isLibraryText(o.g, o.n, f.desc || '')) kept.push(f.title);
  }
  const names = () => S.features.map(f => f.title).filter(Boolean);
  const had = names();
  // Rows the library gained or lost reach a sheet that keeps its class features filled in by itself. A sheet
  // without cards yet has nothing to bring up to date.
  if (had.length) syncGrantedFeatures();
  const spells = had.length && S.autoGrant ? addSubclassSpells() : [];
  const has = names();
  S.libV = LIB_V;
  Object.assign(LIB_NOTE, {
    updated,
    kept,
    added: [...has.filter(n => !had.includes(n)), ...spells],
    removed: had.filter(n => !has.includes(n)),
  });
  if (updated.length || LIB_NOTE.added.length || LIB_NOTE.removed.length) before = snap;
}

export const canPutBack = () => !!before;
/** The features and spells as they were when the sheet was opened. */
export function putBackLibraryCards() {
  if (!before) return;
  const was = before;
  runInAction(() => {
    S.features = was.features as Feature[];
    S.spellLevels = was.spellLevels as typeof S.spellLevels;
    clearLibNote();
  });
}
/** One card the player had written over: take the library's words after all. */
export function useLibraryText(title: string) {
  runInAction(() => {
    const f = S.features.find(x => x.title === title);
    const row = f && cardRow(f);
    if (row) f.desc = row.d;
    LIB_NOTE.kept = LIB_NOTE.kept.filter(t => t !== title);
  });
}
export function clearLibNote() {
  before = null;
  Object.assign(LIB_NOTE, { updated: [], added: [], removed: [], kept: [] });
}
