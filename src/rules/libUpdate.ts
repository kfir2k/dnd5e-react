import { observable, runInAction, toJS } from 'mobx';
import { LIB_V } from '../data/superseded';
import { S } from '../store/state';
import type { Feature, LibEntry } from '../types';
import { num } from '../util';
import { changedBy, unlikeRow } from './cardEdits';
import { NEW_FX } from './features';
import { syncGrantedFeatures } from './grants';
import { cardOrigin, libRow, rowPast } from './library';
import { dropSeenNews, newsKind, undoRule } from './ruleNews';
import { addSubclassSpells } from './subclassSpells';
// ---------- Corrections to the rules library, offered on the cards already on a sheet ----------
// Every card is the sheet's own copy, and it stays exactly as it is: opening a sheet never rewrites a card and never
// takes one away, whether or not anybody edited it. A card whose row was corrected since (data/superseded.ts) offers
// the correction instead: `Feature.news` names the fields, components/RuleNews.tsx shows both side by side, and the
// player decides. S.libV remembers the version a sheet has been offered, so each correction comes once.

/** What the last load found, for the notice above the page. Never saved. */
export const LIB_NOTE = observable({
  /** Cards that now offer a correction. */
  offers: [] as string[],
  added: [] as string[],
});
let before: { features: unknown; spellLevels: unknown } | null = null;

// ----- What cards made before the library knew a mechanic lack -----
// Only looked at on sheets from before corrections were counted (no libV). `mechV` on a card is the version of the
// mechanics it was made with: a field that version already had and the card lacks was removed by the player.
/** Card fields, and the version that introduced them. */
const MECH_KEYS = [
  ...(['cost', 'costFrom', 'state', 'modes', 'step', 'form', 'onTempHp'] as const).map(k => [k, 1] as const),
  ...(['usesPerLv', 'dieLv', 'costOpts', 'slotDice', 'slotConvert', 'slotRecover'] as const).map(k => [k, 2] as const),
  ['rounds', 3] as const,
];
function olderCardLacks(f: Feature, row: LibEntry): string[] {
  const was = num(f.mechV);
  const out: string[] = MECH_KEYS.filter(([k, v]) => was < v && row[k] != null && f[k] == null).map(([k]) => k);
  if (was < 1 && row.toggle && !f.toggle) out.push('toggle', ...(row.ends ? ['ends'] : []));
  // A use count set by hand is the player's; one the library's own table would give only stopped growing.
  const n = num(f.usesMax);
  const plain = !f.usesLv && !f.usesScale;
  if (plain && was < 1 && row.usesLv && (!n || row.usesLv.some(r => r[1] === n))) out.push('uses');
  if (plain && was < 2 && row.usesScale && (!n || n === num(row.usesMax))) out.push('uses');
  const newer = (row.fx || []).some(x => {
    if (num(NEW_FX[x.t]) > was && !f.fx.some(y => y.t === x.t)) return true;
    // An amount that follows the level, written down as the number it was on the day the card was added.
    const own = f.fx.find(y => y.t === 'stat' && y.stat === x.stat && !y.lv && typeof y.n === 'number');
    if (x.t !== 'stat' || !own || was >= 2) return false;
    if (Array.isArray(x.lv)) return num(own.n) === num(x.lv[0]?.[1]);
    const each = parseInt(String(x.n), 10) || 1;
    return /LVL/.test(String(x.n)) && num(own.n) % each === 0 && num(own.n) <= each * num(S.level);
  });
  if (newer) out.push('fx');
  return out;
}

/** Run on every load; does nothing once the sheet has been offered everything the library has. */
export function updateLibraryCards() {
  const since = num(S.libV);
  clearLibNote();
  // Cards replaced by themselves in an earlier version of this: back to what they were, as an offer.
  for (const f of S.features) if ((f.news as { auto?: boolean } | undefined)?.auto) undoRule(f);
  dropSeenNews();
  if (since >= LIB_V) return;
  const offers: string[] = [];
  for (const f of S.features) {
    const o = cardOrigin(f);
    if (!o) continue;
    const row = libRow(o.g, o.n);
    const key = f.source!.grantKey;
    if (!row) {
      // The row was taken out of the library: the card stays, as a plain one.
      if (key) delete f.source!.grantKey;
      continue;
    }
    // The link follows a renamed row, so the build doesn't add the card a second time.
    if (key && !key.endsWith(`|${o.n}`)) f.source!.grantKey = [...key.split('|').slice(0, -1), o.n].join('|');
    const past = rowPast(o.g, o.n, since);
    const corrected = [...changedBy(past), ...(past.some(p => p.to) ? ['title'] : [])];
    const unlike = unlikeRow(f, row);
    const left = [...(f.news?.left || []), ...corrected, ...(since ? [] : olderCardLacks(f, row))];
    f.news = { left: [...new Set(left)].filter(k => unlike.includes(k)), was: {} };
    if (newsKind(f)) offers.push(f.title);
    else delete f.news;
  }
  const snap = { features: toJS(S.features), spellLevels: toJS(S.spellLevels) };
  const names = () => S.features.map(f => f.title).filter(Boolean);
  const had = names();
  // Rows the library gained reach a sheet that keeps its class features filled in by itself. A sheet without cards
  // yet has nothing to bring up to date.
  if (had.length) syncGrantedFeatures(true);
  const spells = had.length && S.autoGrant ? addSubclassSpells() : [];
  const added = [...names().filter(n => !had.includes(n)), ...spells];
  S.libV = LIB_V;
  Object.assign(LIB_NOTE, { offers, added });
  if (added.length) before = snap;
}

export const canPutBack = () => !!before;
/** Without what was added on opening: the features and spells as they were. */
export function putBackLibraryCards() {
  if (!before) return;
  const was = before;
  runInAction(() => {
    S.features = was.features as Feature[];
    S.spellLevels = was.spellLevels as typeof S.spellLevels;
    clearLibNote();
  });
}
export function clearLibNote() {
  before = null;
  Object.assign(LIB_NOTE, { offers: [], added: [] });
}
