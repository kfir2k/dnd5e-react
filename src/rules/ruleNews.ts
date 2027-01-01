import { toJS } from 'mobx';
import { S } from '../store/state';
import type { Feature } from '../types';
import { num } from '../util';
import { atkCtx } from './attacks';
import { cardFieldName, fieldsOf, freshCard, keepField, MECHANICS, setField, unlikeRow } from './cardEdits';
import { KIND_WORD, type Kind } from './describe';
import { fxFits, fxVal, usesLvValue, usesScaleValue, usesUnlimited } from './effects';
import { costLabel, fxChipLabel } from './features';
import { cardRow } from './library';
import { setPick } from './picks';

// ---------- A card whose rule was corrected (Feature.news) ----------
// Set on load by libUpdate.ts, drawn by components/RuleNews.tsx in both designs. The card is never changed by itself:
// it offers the correction, shows both side by side, and the player replaces it or keeps their own.

const ALL = ['title', 'd', ...MECHANICS];

/** The fields still offered: where the card and today's rule really differ. */
function newsLeft(f: Feature): string[] {
  const row = f.news?.left.length ? cardRow(f) : undefined;
  if (!row) return [];
  const unlike = unlikeRow(f, row);
  // A card that doesn't say what it takes already reads as its row does (actionOf).
  return f.news!.left.filter(k => unlike.includes(k) && (k !== 'actionType' || f.actionType));
}
/** 'offer' = there is a correction to look at; 'taken' = the player has just replaced the card's rule. */
export function newsKind(f: Feature): 'offer' | 'taken' | null {
  if (!f.news) return null;
  if (Object.keys(f.news.was).length) return 'taken';
  return newsParts(f).length ? 'offer' : null;
}
/** Until a card counted its own bonus (Archery's +2), players typed it on the weapon: the same amount there now would
 *  count twice. Takes it off, and says where it was. */
type Typed = { i: number; k: 'miscAtk' | 'miscDmg'; n: number }[];
function dropTyped(f: Feature, had: Feature['fx']): Typed {
  const out: Typed = [];
  if (f.toggle) return out;
  for (const x of f.fx) {
    if ((x.t !== 'hit' && x.t !== 'dmg') || x.once || x.cond || had.some(y => y.t === x.t)) continue;
    const k = x.t === 'hit' ? 'miscAtk' : 'miscDmg';
    const n = fxVal(x);
    S.attacks.forEach((a, i) => {
      const ctx = atkCtx(a);
      if (!n || num(a[k]) !== n || !fxFits(x, ctx) || (x.thrown && ctx.melee)) return;
      a[k] = 0;
      out.push({ i, k, n });
    });
  }
  return out;
}
/** Taking the correction took a hand-typed bonus off a weapon. */
export const tookTyped = (f: Feature) => !!f.news?.was.typed;
/** The player says yes: take what the correction changed. What they had is kept for Undo. */
export function takeRule(f: Feature) {
  const row = cardRow(f);
  if (!row) return;
  const fresh = freshCard(f, row);
  const was: Record<string, unknown> = {};
  for (const k of newsLeft(f)) {
    Object.assign(was, keepField(f, k));
    if (k === 'uses') was.usesUsed = num(f.usesUsed);
    setField(f, k, fresh);
    // It can be used now, so it belongs on Combat.
    if (k !== 'd' && k !== 'title' && row.combat && !f.combat) {
      was.combat = false;
      f.combat = true;
    }
  }
  if ('fx' in was) {
    const typed = dropTyped(f, (was.fx as Feature['fx']) || []);
    if (typed.length) was.typed = typed;
  }
  f.news = { left: [], was };
}
/** Undo: the card says again what it said, and still offers the correction. */
export function undoRule(f: Feature) {
  const was = toJS(f.news?.was) || {};
  const back = ALL.filter(k => fieldsOf(k).some(x => x in was));
  if ('choices' in was) {
    // Answers to questions only the new rule asks go, with what they brought.
    const asked = ((was.choices as Feature['choices']) || []).map(c => c.label);
    for (const c of f.choices || []) {
      const picks = f.chosen?.[c.label];
      if (!picks || asked.includes(c.label)) continue;
      picks.forEach((v, i) => v && setPick(f, c, i, ''));
      delete f.chosen![c.label];
    }
  }
  for (const k of back) setField(f, k, was);
  if (was.usesUsed != null) f.usesUsed = Math.max(num(f.usesUsed), num(was.usesUsed));
  if (was.combat === false) f.combat = false;
  for (const { i, k, n } of (was.typed as Typed) || []) if (S.attacks[i] && !num(S.attacks[i][k])) S.attacks[i][k] = n;
  f.news = { left: back, was: {} };
}
/** The card is as the player wants it, their own words or the new rule: nothing more is said, and there is no Undo. */
export function keepMine(f: Feature) {
  delete f.news;
}
/** "Replaced" is said until the sheet is next opened; an offer stays until it is answered. */
export function dropSeenNews() {
  for (const f of S.features) if (f.news && newsKind(f) !== 'offer') delete f.news;
}

// ----- Side by side -----
const PARTS: { label: string; fields: string[]; say: (f: Feature) => string[] }[] = [
  { label: 'Name', fields: ['title'], say: f => [f.title] },
  { label: 'What it says', fields: ['d'], say: f => (f.desc ? [f.desc] : []) },
  {
    label: 'What it takes',
    fields: ['actionType'],
    say: f => [f.actionType === 'other' ? KIND_WORD.free : KIND_WORD[f.actionType as Kind]].filter(Boolean),
  },
  {
    label: 'Uses and cost',
    fields: [
      ...['uses', 'usesPerLv', 'cost', 'costFrom', 'costOpts', 'fills', 'step'],
      ...['slotDice', 'slotConvert', 'slotRecover', 'dieLv'],
    ],
    say: sayUses,
  },
  {
    label: 'Effects',
    fields: ['fx', 'modes', 'state', 'onTempHp', 'form'],
    say: f => [
      ...f.fx.map(fxChipLabel),
      ...(f.modes || []).map(m => m.n),
      ...(f.form ? ['Opens the beast forms'] : []),
    ],
  },
  {
    label: 'On/off switch',
    fields: ['toggle', 'ends', 'rounds'],
    say: f => [
      ...(f.toggle ? ['Can be switched on and off'] : []),
      ...(f.toggleEnds ? [f.toggleEnds === 'long' ? 'Ends on a long rest' : 'Ends on a rest'] : []),
      ...(f.rounds ? [`Lasts ${f.rounds} rounds`] : []),
    ],
  },
  { label: 'To choose', fields: ['choices'], say: f => (f.choices || []).map(c => c.label) },
];
function sayUses(f: Feature): string[] {
  const n = usesLvValue(f) ?? usesScaleValue(f.usesScale, f.usesScaleBonus, f) ?? num(f.usesMax);
  const out: string[] = [];
  if (usesUnlimited(f)) out.push('Unlimited uses');
  else if (n > 0) {
    out.push(n === 1 ? '1 use' : `${n} uses`);
    if (f.usesLv || f.usesScale) out.push('Updates by itself');
    out.push(f.usesPer === 'long' ? 'Long rest' : 'Short rest');
  }
  if (f.costFrom) out.push(`Costs ${costLabel(f)} ${f.costFrom}`);
  const dice = [...new Set((f.dieLv || []).map(r => r[1]))];
  if (dice.length) out.push(`Die: ${dice.join(', ')}`);
  if (f.slotDice || f.slotConvert) out.push('Can spend a spell slot');
  if (f.slotRecover) out.push('Gives spell slots back');
  if (f.step) out.push('Its DC climbs with every use');
  return out;
}
export interface NewsPart {
  label: string;
  /** Rules text, whose changed words can be marked. */
  text: boolean;
  mine: string[];
  rule: string[];
}
/** What the card says beside what the corrected rule says, for each part of the card they differ in. */
export function newsParts(f: Feature): NewsPart[] {
  const changed = newsLeft(f);
  const row = changed.length ? cardRow(f) : undefined;
  if (!row) return [];
  const mine = toJS(f);
  const fresh = freshCard(f, row) as any;
  const rule = { ...mine } as any;
  for (const x of changed.flatMap(k => (k === 'uses' ? fieldsOf(k) : [cardFieldName(k)]))) rule[x] = fresh[x];
  return PARTS.filter(p => p.fields.some(k => changed.includes(k)))
    .map(p => ({ label: p.label, text: p.label === 'What it says', mine: p.say(mine), rule: p.say(rule) }))
    .filter(p => p.mine.join('\n') !== p.rule.join('\n'));
}
export type Words = [text: string, changed: boolean][];
/** Two texts, each cut into runs of words the other has too and words it doesn't. Null when they have little in common. */
export function wordChanges(a: string, b: string): [Words, Words] | null {
  const x = a.match(/\S+\s*/g) || [];
  const y = b.match(/\S+\s*/g) || [];
  // A capital letter or a comma isn't a change worth marking.
  const bare = (w: string) =>
    w
      .trim()
      .toLowerCase()
      .replace(/(?<=\w)[.,;:)]+$/, '');
  const same = (i: number, j: number) => bare(x[i]) === bare(y[j]);
  const t = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1));
  for (let i = x.length - 1; i >= 0; i--)
    for (let j = y.length - 1; j >= 0; j--)
      t[i][j] = same(i, j) ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  if (t[0][0] < Math.max(x.length, y.length) * 0.4) return null;
  const out: [Words, Words] = [[], []];
  const put = (runs: Words, w: string, changed: boolean) => {
    const last = runs[runs.length - 1];
    if (last && last[1] === changed) last[0] += w;
    else runs.push([w, changed]);
  };
  let i = 0;
  let j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && same(i, j)) {
      put(out[0], x[i++], false);
      put(out[1], y[j++], false);
    } else if (j >= y.length || (i < x.length && t[i + 1][j] >= t[i][j + 1])) put(out[0], x[i++], true);
    else put(out[1], y[j++], true);
  }
  return out;
}
