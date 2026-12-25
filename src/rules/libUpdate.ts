import { observable, runInAction, toJS } from 'mobx';
import { LIB_V, type Past } from '../data/superseded';
import { S } from '../store/state';
import type { Feature, LibEntry } from '../types';
import { num } from '../util';
import { cardEdits, changedBy, followed, freshCard, rowValue, says, setField, unlikeRow } from './cardEdits';
import { upgradeLibMechanics } from './features';
import { syncGrantedFeatures } from './grants';
import { cardOrigin, libRow, rowPast } from './library';
import { dropSeenNews } from './ruleNews';
import { addSubclassSpells } from './subclassSpells';
// ---------- Corrections to the rules library, brought to the cards already on a sheet ----------
// Every card is the sheet's own copy. When a library row is corrected, its earlier wording and mechanics are
// recorded in data/superseded.ts; on load a card nobody touched follows the correction. A card the player changed in
// any way (cardEdits.ts) is left exactly as it is, and offers the new rule instead: `Feature.news` holds what is
// offered and what was replaced, and components/RuleNews.tsx shows it on the card. Uses spent, switches and links
// stay as they are. S.libV remembers the version a sheet was brought up to, so each correction comes once: a player
// who then goes back to the old value keeps it.

/** What the last load changed, for the notice above the page. Never saved. */
export const LIB_NOTE = observable({
  updated: [] as string[],
  added: [] as string[],
  removed: [] as string[],
  /** Cards the player changed, whose rule has changed since: left alone, with an offer on the card. */
  kept: [] as string[],
});
let before: { features: unknown; spellLevels: unknown; moved: number[] } | null = null;

/** Bring an untouched card up to its row. */
function followRow(f: Feature, row: LibEntry, past: Past[]) {
  const fresh = freshCard(f, row);
  const old = toJS(f);
  for (const k of changedBy(past)) {
    if (says(f, k, k === 'd' ? row.d : rowValue(row, k))) continue;
    // Only over a value the library itself had: a mechanic it always had and the card lacks stays away.
    if (k === 'd' || past.some(p => p.m?.[k]?.some(o => says(f, k, o)))) setField(f, k, fresh);
  }
  followed(f, old);
}

/** Run on every load; does nothing once the sheet is at the library's version. */
export function updateLibraryCards() {
  const since = num(S.libV);
  before = null;
  Object.assign(LIB_NOTE, { updated: [], added: [], removed: [], kept: [] });
  dropSeenNews();
  if (since >= LIB_V) {
    upgradeLibMechanics();
    return;
  }
  const snap = { features: toJS(S.features), spellLevels: toJS(S.spellLevels), moved: [] as number[] };
  const updated: string[] = [];
  const kept: string[] = [];
  // The newer mechanics first, then corrections to what the library already said.
  upgradeLibMechanics();
  for (const [i, f] of S.features.entries()) {
    let o = cardOrigin(f);
    if (!o) continue;
    let renamed = false;
    const past = rowPast(o.g, o.n, since);
    const to = past.find(p => p.to)?.to;
    if (to) {
      const named = f.title;
      const own = named !== o.n;
      const key = f.source!.grantKey;
      if (key) f.source!.grantKey = [...key.split('|').slice(0, -1), to].join('|');
      o = { g: o.g, n: to };
      past.push(...rowPast(o.g, to, since));
      f.title = to;
      renamed = !own && !f.ownRule && !cardEdits(f).length;
      if (!renamed) f.title = named;
    }
    const row = libRow(o.g, o.n);
    if (!row) continue;
    if (f.ownRule || cardEdits(f).length) {
      // The player's own: nothing on it moves. The card offers what the rule changed, for them to decide.
      const unlike = unlikeRow(f, row);
      const left = [...new Set([...(f.news?.left || []), ...changedBy(past).filter(k => unlike.includes(k))])];
      if (left.length) {
        f.news = { left, was: toJS(f.news?.was) || {} };
        kept.push(f.title);
      }
      continue;
    }
    if (past.length) followRow(f, row, past);
    if (!renamed && !f.news) continue;
    updated.push(f.title);
    snap.moved.push(i);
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
    // Going back is a decision about these cards: later corrections ask first.
    for (const i of was.moved) S.features[i].ownRule = true;
    clearLibNote();
  });
}
export function clearLibNote() {
  before = null;
  Object.assign(LIB_NOTE, { updated: [], added: [], removed: [], kept: [] });
}
