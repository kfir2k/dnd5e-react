import { BACKGROUND_LIB } from '../data/backgrounds';
import { CLASSES } from '../data/classes-races';
import { FEATURE_LIB, RACE_LIB } from '../data/libraries';
import { type Past, SUPERSEDED } from '../data/superseded';
import type { Feature, LibEntry } from '../types';
// ---------- Which library row a card came from, and what that row used to say ----------
// A sheet keeps its own copy of every card. When the library is corrected, the old wording and the old
// mechanics are kept in data/superseded.ts, so "the player never touched this card" can still be told
// apart from "the player wrote this", however old the copy is.
export const rowKey = (g: string, n: string) => `${g}|${n}`;

/** FNV-1a: old wordings are kept as this, not as text. Also used by tools/rules/apply.mjs. */
export function textHash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

let rows: Map<string, LibEntry> | null = null;
function byKey() {
  if (!rows) {
    rows = new Map();
    for (const e of [...FEATURE_LIB, ...RACE_LIB, ...BACKGROUND_LIB])
      if (!rows.has(rowKey(e.g, e.n))) rows.set(rowKey(e.g, e.n), e);
  }
  return rows;
}
export const libRow = (g: string, n: string) => byKey().get(rowKey(g, n));

/** Rows that were renamed: the names each used to have. */
let renamed: Map<string, string[]> | null = null;
export function oldNames(g: string, n: string): string[] {
  if (!renamed) {
    renamed = new Map();
    for (const [key, past] of Object.entries(SUPERSEDED)) {
      const to = past.find(p => p.to)?.to;
      const [g0, was] = key.split('|');
      if (to) renamed.set(rowKey(g0, to), [...(renamed.get(rowKey(g0, to)) || []), was]);
    }
  }
  return renamed.get(rowKey(g, n)) || [];
}
/** Is this the row's name, or one it had before? */
export const isLibraryName = (g: string, n: string, title: string) => title === n || oldNames(g, n).includes(title);
/** A row by the name it has now. */
function today(g: string, n: string) {
  const to = libRow(g, n) ? undefined : SUPERSEDED[rowKey(g, n)]?.find(p => p.to)?.to;
  return { g, n: to || n };
}

/** The library group and row name a card is tied to, or null for the player's own card. */
export function cardOrigin(f: Feature): { g: string; n: string } | null {
  const src = f.source;
  if (!src || src.custom) return null;
  if (src.grantKey) {
    const p = src.grantKey.split('|');
    const n = p[p.length - 1];
    if (p[0] === 'race' || p[0] === 'background') return today(p[1], n);
    // The class named in the key first; a pool pick's key can name another group than its row's.
    const cls = CLASSES[p[1]]?.name || '';
    const g = p[0] === 'sub' ? `${cls} — ${p[2]}` : cls;
    for (const x of [g, src.className || '']) if (x && (libRow(x, n) || SUPERSEDED[rowKey(x, n)])) return today(x, n);
    return null;
  }
  const g = src.kind === 'feat' ? 'Feats' : src.className || src.raceName || src.backgroundName;
  return g ? today(g, f.title) : null;
}
export function cardRow(f: Feature): LibEntry | undefined {
  const o = cardOrigin(f);
  return o ? libRow(o.g, o.n) : undefined;
}
/** What part of the turn a card takes. An older card that says nothing about it reads as its row does. */
export const actionOf = (f: Feature) => f.actionType || cardRow(f)?.actionType || '';
/** What the library said about a row before, oldest first; only changes newer than `since`. */
export function rowPast(g: string, n: string, since = 0): Past[] {
  return [n, ...oldNames(g, n)].flatMap(x => SUPERSEDED[rowKey(g, x)] || []).filter(p => p.v > since);
}
/** Is this text the library's own: today's wording of the row, or one it had before? */
export function isLibraryText(g: string, n: string, text: string): boolean {
  if (libRow(g, n)?.d === text) return true;
  const h = textHash(text);
  return rowPast(g, n).some(p => p.d?.includes(h));
}
