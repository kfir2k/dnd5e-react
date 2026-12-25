import { toJS } from 'mobx';
import { S } from '../store/state';
import type { Feature } from '../types';
import { fieldsOf, freshCard, keepField, MECHANICS, setField, unlikeRow } from './cardEdits';
import { cardRow } from './library';

// ---------- A card whose rule was corrected (Feature.news) ----------
// Set on load by libUpdate.ts, drawn by components/RuleNews.tsx in both designs: one line, one button.

/** What is still offered: fields where the card and today's rule really differ. */
function newsLeft(f: Feature): string[] {
  const row = f.news?.left.length ? cardRow(f) : undefined;
  if (!row) return [];
  const unlike = unlikeRow(f, row);
  return f.news!.left.filter(k => unlike.includes(k));
}
/** 'offer' = the player's own card, whose rule has changed; 'updated' = the card has the new rule. */
export function newsKind(f: Feature): 'offer' | 'updated' | null {
  if (!f.news) return null;
  if (newsLeft(f).length) return 'offer';
  return Object.keys(f.news.was).length ? 'updated' : null;
}
/** The player says yes: take what the correction changed. What they had is kept for Undo. */
export function takeRule(f: Feature) {
  const row = cardRow(f);
  if (!row) return;
  const fresh = freshCard(f, row);
  const was: Record<string, unknown> = {};
  for (const k of newsLeft(f)) {
    Object.assign(was, keepField(f, k));
    setField(f, k, fresh);
  }
  f.news = { left: [], was };
  delete f.ownRule;
}
/** Undo: the card is again what it was, and is the player's: later corrections ask as well. */
export function undoRule(f: Feature) {
  const was = toJS(f.news?.was) || {};
  for (const k of ['d', ...MECHANICS]) if (fieldsOf(k).some(x => x in was)) setField(f, k, was);
  delete f.news;
  f.ownRule = true;
}
/** "Updated" is said until the sheet is next opened; an offer stays until it is taken. */
export function dropSeenNews() {
  for (const f of S.features) if (f.news && newsKind(f) !== 'offer') delete f.news;
}
