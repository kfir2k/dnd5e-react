import { observable, toJS, when } from 'mobx';
import { ITEM_TYPES } from '../../../data/items';
import { atkSummary } from '../../../rules/attacks';
import { ckPlan, ckRef, cockpitCards } from '../../../rules/cockpit';
import { isPassiveCard } from '../../../rules/describe';
import { costSource, usesLeft } from '../../../rules/features';
import { PACT_SLOT } from '../../../rules/slots';
import { ordinalLevel } from '../../../rules/spells';
import { S } from '../../../store/state';
import { ui } from '../../../store/ui';
import type { CockpitCard, Feature, Item, Spell } from '../../../types';
import { num, srch } from '../../../util';
import { concStarted } from '../encounter';

// ---------- The battle board (the new design's Combat) ----------
// Ordered by what a turn asks, not by where a thing comes from: what can I do with my action, my bonus action, my
// reaction? A thing that fits two of them stands in both lanes. Everything here reads the same cards as the old cockpit
// (rules/cockpit.ts); nothing new is saved.

/** The three things a turn gives. Each has a stone over its lane: whole while it is still yours, shattered once used. */
export const LANES = ['action', 'bonus', 'reaction'] as const;
export type LaneId = (typeof LANES)[number];
export const isLane = (t: string): t is LaneId => (LANES as readonly string[]).includes(t);

export interface Row {
  card: CockpitCard;
  /** How many of exactly this the hero carries (two identical shortswords are one row). */
  n: number;
}
export interface Group {
  id: string;
  label: string;
  /** A spell level, whose slots are shown beside its name. */
  L?: number;
  rows: Row[];
}
export interface Board {
  lanes: Record<LaneId, Group[]>;
  items: Group[];
  other: Group[];
  /** Features that are simply true: nothing to press, so they never stand among the actions. */
  always: CockpitCard[];
  total: number;
}

function isPassive(c: CockpitCard) {
  if (c.kind !== 'ft' || c.types.some(t => t !== 'other')) return false;
  const f: Feature = ckRef(c.key);
  return isPassiveCard(f);
}
/** Two weapons are one row only when nothing on them differs. */
function twinKey(c: CockpitCard) {
  if (c.kind !== 'atk') return c.key;
  const a = S.attacks[c.i];
  const s = atkSummary(a);
  return JSON.stringify([
    c.name.trim().toLowerCase(),
    s.bonus,
    s.dmg,
    c.types,
    c.cond,
    a.note || '',
    toJS(a.buffs) || [],
  ]);
}
const byName = (a: CockpitCard, b: CockpitCard) => (a.cond ? 1 : 0) - (b.cond ? 1 : 0) || a.name.localeCompare(b.name);

function groups(cards: CockpitCard[]): Group[] {
  const out: Group[] = [];
  const add = (id: string, label: string, list: CockpitCard[], L?: number) => {
    if (!list.length) return;
    const rows = new Map<string, Row>();
    for (const card of [...list].sort(byName)) {
      const k = twinKey(card);
      const twin = rows.get(k);
      if (twin) twin.n++;
      else rows.set(k, { card, n: 1 });
    }
    out.push({ id, label, L, rows: [...rows.values()] });
  };
  add(
    'pin',
    'Pinned',
    cards.filter(c => c.pin),
  );
  const rest = cards.filter(c => !c.pin);
  const zone = (z: string) => rest.filter(c => c.zone === z);
  add('weap', 'Weapons', zone('weap'));
  add('feat', 'Features & Feats', zone('feat'));
  const spells = zone('spell');
  for (const L of [...new Set(spells.map(c => c.L))].sort((a, b) => a - b))
    add(
      `sp${L}`,
      L ? `${ordinalLevel(L)} Level` : 'Cantrips',
      spells.filter(c => c.L === L),
      L,
    );
  add('item', 'Items & Notes', zone('item'));
  return out;
}

export function board(query = ''): Board {
  const q = query.trim().toLowerCase();
  const all = cockpitCards().filter(c => !q || srch(c.name).includes(q));
  const live = all.filter(c => !isPassive(c));
  const of = (t: string) => groups(live.filter(c => c.types.includes(t)));
  return {
    lanes: { action: of('action'), bonus: of('bonus'), reaction: of('reaction') },
    items: of('item'),
    other: of('other'),
    always: all.filter(isPassive),
    total: all.length,
  };
}
/** The bag by what a thing is, in the Inventory's own order: what is pinned first, what gets used up next. */
export function itemKinds(list: Group[]): Group[] {
  const out = new Map<string, Group>();
  const put = (id: string, label: string, row: Row) => {
    if (!out.has(id)) out.set(id, { id, label, rows: [] });
    out.get(id)!.rows.push(row);
  };
  for (const g of list)
    for (const row of g.rows) {
      const type = row.card.kind === 'it' && g.id !== 'pin' ? (ckRef(row.card.key) as Item).type : '';
      if (type) put(type, ITEM_TYPES[type]?.[1] || ITEM_TYPES.G[1], row);
      else put(g.id, g.label, row);
    }
  const order = ['pin', ...Object.keys(ITEM_TYPES)];
  const at = (g: Group) => (order.includes(g.id) ? order.indexOf(g.id) : order.length);
  return [...out.values()].sort((a, b) => at(a) - at(b));
}
export const countRows = (g: Group[]) => g.reduce((n, x) => n + x.rows.length, 0);

/** Every slot this spell can be cast with: its own level or higher, then the pact slots if they reach it. */
export function slotsFor(card: CockpitCard): number[] {
  const sp: Spell | undefined = ckRef(card.key);
  if (!sp || !card.L || sp.free?.noSlot) return [];
  const out = S.spellLevels.flatMap((lv, k) => (k >= card.L && lv.total > lv.used ? [k] : []));
  if (S.pact && num(S.pact.lv) >= card.L && num(S.pact.total) > num(S.pact.used)) out.push(PACT_SLOT);
  return out;
}
/** Nothing left to do it with: no slot, no use, none in the bag. Shown quietly, never refused. */
export function isDry(card: CockpitCard): boolean {
  if (card.out) return true;
  const o = ckRef(card.key);
  if (!o) return false;
  if (card.kind === 'sp') {
    const free = (o as Spell).free;
    if (!card.L || (free && (free.per === 'will' || num(free.used) < num(free.n)))) return false;
    return !slotsFor(card).length;
  }
  if (card.kind === 'ft') {
    const f = o as Feature;
    if (f.toggle && f.on) return false;
    const src = costSource(f);
    if (src) return usesLeft(src) <= 0;
    return num(f.usesMax) > 0 && usesLeft(f) <= 0;
  }
  if (card.kind === 'cc') return num(o.usesMax) > 0 && num(o.usesUsed) >= num(o.usesMax);
  return false;
}
/** How many of them there is still something to do with. */
export const countReady = (g: Group[]) => g.reduce((n, x) => n + x.rows.filter(r => !isDry(r.card)).length, 0);

// ----- What is on the table right now (view only, never saved) -----
export const HAND = observable({
  /** The lane the open card was drawn from: what using it takes. */
  as: '',
  /** The open card is a step of the plan. */
  step: null as number | null,
  /** The plan is being made: tapping a row adds it instead of opening it. */
  planning: false,
  /** The lane whose spell is in the air: its stone breaks only once the stage is clear. Looks only, `ui.spentTurn` already knows. */
  aloft: '',
});
export const looksSpent = (t: string) => ui.spentTurn.has(t) && HAND.aloft !== t;
/** Where the card came from, so it can fly out of its own row. */
export let drawnFrom: DOMRect | null = null;

export function draw(key: string, as: string, from?: Element | null, step: number | null = null) {
  drawnFrom = from?.getBoundingClientRect() ?? null;
  HAND.as = as;
  HAND.step = step;
  ui.ckOpenKey = key;
}
/** The standard moves have cards too, though they are nowhere on the sheet. */
export const MOVE = 'mv:';

// ----- Using something takes its part of the turn -----
export function giveBack(t: string) {
  ui.spentTurn.delete(t);
}
export function spend(t: string) {
  if (!isLane(t) || ui.spentTurn.has(t)) return;
  ui.spentTurn.add(t);
  if (ui.ckUndo) ui.ckUndo.spent = t;
}
const choosing = () => ui.spendPick != null || ui.modePick != null || ui.formPick != null;
const mark = () => [ui.ckUndo, S.features.filter(f => f.on).length, S.shape?.by] as const;
/** Do it, and mark what of the turn it took. When it asks something first (a slot, a form), only once that is answered. */
export function using(t: string, fn: () => void) {
  const was = mark();
  if (ui.ckUndo) ui.ckUndo = null;
  fn();
  if (!choosing()) return spend(t);
  when(
    () => !choosing(),
    () =>
      setTimeout(() => {
        if (mark().some((x, i) => x !== (i ? was[i] : null))) spend(t);
      }),
  );
}
/** A cantrip, a move, a feature with nothing to count: only the turn (and concentration) changes. */
export function justDo(name: string, conc: boolean, verb: 'Cast' | 'Used' | 'Done') {
  const prevConc = S.concentration;
  if (conc) {
    S.concentration = { name };
    concStarted();
  }
  ui.ckUndo = { msg: verb === 'Done' ? `Done: ${name}.` : `${verb} ${name}.`, concOnly: true, prevConc };
}
/** One of a feature's own uses, when it has no cost of its own to go by. */
export function useOne(i: number) {
  const f = S.features[i];
  if (!f) return;
  const max = num(f.usesMax);
  const had = num(f.usesUsed) < max;
  if (had) f.usesUsed = num(f.usesUsed) + 1;
  const left = Math.max(0, max - num(f.usesUsed));
  ui.ckUndo = { msg: `Used ${f.title} — ${left} left.`, featSrc: i, featN: had ? 1 : 0 };
}

// ----- The plan -----
export function addStep(card: CockpitCard, as: string) {
  ckPlan().steps.push({ key: card.key, name: card.name, type: as || card.type });
}
export function moveStep(from: number, to: number) {
  const steps = ckPlan().steps;
  if (from === to || to < 0 || to >= steps.length) return;
  const [s] = steps.splice(from, 1);
  steps.splice(to, 0, s);
}
