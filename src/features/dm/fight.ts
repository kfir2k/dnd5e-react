import { runInAction, toJS } from 'mobx';
import type { PartyCard } from '../../party/card';
import type { Monster } from '../../types';
import { genId } from '../../util';
import { type Ask, concentrating, dropConcentration, type Fx, leaveEffects, passBack, passForward } from './effects';
import { DM } from './store';

// ---------- The fight: who is in it, whose turn it is, and what was done to them ----------
// One array holds the turn order. Everything else (whose turn it is, who is being looked at) refers to a combatant by
// id, never by position, so reordering, late arrivals and removals can't move the turn by accident.
//
// Two kinds of change, kept apart on purpose: passing the turn (nextTurn / prevTurn, which undo each other) and edits
// (damage, names, order…), which all go through edit(): it writes the private log and an Undo step. Undoing an edit never
// moves the turn, unless the edit itself did (removing whoever was acting).

export type Side = 'pc' | 'guest' | 'ally' | 'neutral' | 'enemy';
export const SIDES: [Side, string][] = [
  ['pc', 'Player'],
  ['guest', 'Guest'],
  ['ally', 'Ally'],
  ['neutral', 'Neutral'],
  ['enemy', 'Enemy'],
];

export interface Combatant {
  id: string;
  name: string;
  /** Tells same-named creatures apart: "A", "B"… ('' while the name is the only one of its kind). Never reshuffled. */
  tag: string;
  side: Side;
  /** The initiative total; null until it is rolled (0 and below are ordinary totals). */
  init: number | null;
  /** The initiative modifier, for rolling on the DM's behalf; null = not given, rolled as +0. */
  mod: number | null;
  /** Creatures sharing one initiative roll share this id ('' = on their own). */
  group: string;
  ac: number | null;
  hp: number | null;
  hpMax: number | null;
  temp: number;
  /** Damage dealt while the HP is still unknown; subtracted once an HP is entered. */
  taken: number;
  /** Out of the fight: keeps its place in the list, but its turn is skipped. */
  out: boolean;
  notes: string;
  /** Has a portrait, stored in MEDIA under dmPicKey(id). */
  pic: boolean;
  /** Not yet known to the players. The DM sees it as usual; nothing that is ever shared may mention it. */
  hidden: boolean;
  /** Its stat block: a key of Fight.stats ('' = none). Creatures of one kind share it until one is changed. */
  stat: string;
  /** Linked to a player at the Party Table: their member id. Their numbers then follow `card` and can't be edited here. */
  member: string;
  /** What that player shared last; kept (and shown as out of date) while they are disconnected. */
  card: PartyCard | null;
  /** Death saves of a player character tracked here: successes, failures. Three successes = stable. */
  death: [number, number];
}

export type LogKind =
  | 'start'
  | 'add'
  | 'remove'
  | 'damage'
  | 'heal'
  | 'temp'
  | 'roll'
  | 'init'
  | 'edit'
  | 'move'
  | 'out'
  | 'back'
  /** Effects, saves and reminders: `field` is the UI words, `what` the effect's name. */
  | 'fx'
  /** An attack or check rolled here: `what` is its name, `n` the damage. */
  | 'attack';
export interface LogEntry {
  id: string;
  round: number;
  /** Who was acting when it happened ('' before the fight starts). */
  turn: string;
  kind: LogKind;
  /** Who it happened to, named as they were at the time. */
  who: string;
  /** Amount of damage / healing / temporary HP, or the number of creatures added. */
  n?: number;
  /** For an edit: which value changed (a fixed UI word). */
  field?: string;
  from?: number | string | null;
  to?: number | string | null;
  tempFrom?: number;
  tempTo?: number;
  /** A roll: the die and the modifier; `to` is the total. */
  die?: number;
  mod?: number;
  /** The DM's or the stat block's own words: an effect, an attack. */
  what?: string;
  /** An effect that ran out as the turn passed: the moment it did, so going back can take it back. */
  key?: string;
  undone?: boolean;
}

export interface Turn {
  active: string | null;
  round: number;
}
/** How rows with ids were before an edit: changed fields, rows it removed, rows it added. */
export interface RowDiff<T> {
  fields: Record<string, Partial<T>>;
  gone: T[];
  added: string[];
}
export interface UndoStep {
  logs: string[];
  /** The order before the edit. */
  order: string[];
  /** Per combatant, the previous value of each field the edit changed (and only those). */
  fields: Record<string, Partial<Combatant>>;
  /** Combatants the edit removed. */
  gone: Combatant[];
  /** Only when the edit itself moved the turn. */
  turn?: { from: Turn; to: Turn };
  fx?: RowDiff<Fx>;
  asks?: RowDiff<Ask>;
}

export interface Fight {
  id: string;
  name: string;
  started: boolean;
  round: number;
  active: string | null;
  list: Combatant[];
  log: LogEntry[];
  undo: UndoStep[];
  /** Stat blocks as they were when the creatures were added, so later changes to the library don't reach a fight. */
  stats: Record<string, Monster>;
  /** Effects and reminders, ended ones included (going back a turn may revive them). */
  fx: Fx[];
  /** Questions for the DM: saves, ongoing damage, reminders. */
  asks: Ask[];
  /** Moments gone back over, and which effects they had not counted for (see passBack). */
  back: Record<string, string[]>;
  /** What the party is trying to do, and how the enemies fight. Both private. */
  goal: string;
  tactics: string;
  /** The saved encounter this came from ('' = none). */
  tpl: string;
}

const LOG_MAX = 600;
const UNDO_MAX = 60;

export const newFight = (): Fight => ({
  id: genId('f'),
  name: '',
  started: false,
  round: 1,
  active: null,
  list: [],
  log: [],
  undo: [],
  stats: {},
  fx: [],
  asks: [],
  back: {},
  goal: '',
  tactics: '',
  tpl: '',
});

export const blank = (over: Partial<Combatant> = {}): Combatant => ({
  id: genId('m'),
  name: '',
  tag: '',
  side: 'enemy',
  init: null,
  mod: null,
  group: '',
  ac: null,
  hp: null,
  hpMax: null,
  temp: 0,
  taken: 0,
  out: false,
  notes: '',
  pic: false,
  hidden: false,
  stat: '',
  member: '',
  card: null,
  death: [0, 0],
  ...over,
});

export const label = (c: Pick<Combatant, 'name' | 'tag'>) => `${c.name}${c.tag ? ` ${c.tag}` : ''}`;
export const byId = (id: string | null) => (id && DM.fight?.list.find(c => c.id === id)) || null;
/** Player characters (a visitor's included): at 0 HP they are down, not out, and their own roll is never made for them. */
export const isPlayer = (c: Combatant) => c.side === 'pc' || c.side === 'guest';
export const isDown = (c: Combatant) => c.hp === 0 && !c.out;

/** A whole number, or null for an empty or unreadable box. Accepts a typed minus sign (−) too. */
export function parseNum(v: string): number | null {
  const t = String(v).trim().replace(/−/g, '-');
  return /^[+-]?\d{1,5}$/.test(t) ? Number(t) : null;
}

// ---------- Whose turn ----------
const canAct = (c: Combatant) => !c.out;

/** The next one to act after `from`, and the round that will be in; null when nobody is left to act. */
export function turnAfter(f: Fight, from: string | null, without: string[] = []): Turn | null {
  const n = f.list.length;
  const at = f.list.findIndex(c => c.id === from);
  for (let k = 1; k <= n; k++) {
    const i = at + k;
    const c = f.list[i % n];
    if (canAct(c) && !without.includes(c.id)) return { active: c.id, round: f.round + (at >= 0 && i >= n ? 1 : 0) };
  }
  return null;
}
export function turnBefore(f: Fight, from: string | null): Turn | null {
  const n = f.list.length;
  const at = f.list.findIndex(c => c.id === from);
  if (at < 0) return null;
  for (let k = 1; k <= n; k++) {
    const i = at - k;
    const c = f.list[(i + n) % n];
    const round = f.round - (i < 0 ? 1 : 0);
    if (round < 1) return null;
    if (canAct(c)) return { active: c.id, round };
  }
  return null;
}
function go(f: Fight, t: Turn | null): boolean {
  if (!t) return false;
  f.active = t.active;
  f.round = t.round;
  return true;
}

/** False when nobody can act. */
export function nextTurn(): boolean {
  const f = DM.fight;
  if (!f?.started) return false;
  return runInAction(() => {
    const to = turnAfter(f, f.active);
    if (to) passForward(f, { active: f.active, round: f.round }, to);
    return go(f, to);
  });
}
/** False at the first turn of the fight. */
export function prevTurn(): boolean {
  const f = DM.fight;
  if (!f?.started) return false;
  return runInAction(() => {
    const to = turnBefore(f, f.active);
    if (to) passBack(f, to, { active: f.active, round: f.round });
    return go(f, to);
  });
}

// ---------- Edits ----------
export type Draft = Partial<LogEntry> & { kind: LogKind; who: string };

const same = (a: unknown, b: unknown) =>
  a === b || (typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b));
function changedFields<T extends object>(was: T, now: T): Partial<T> | null {
  const out: Partial<T> = {};
  let any = false;
  for (const k of Object.keys(was) as (keyof T)[])
    if (!same(was[k], now[k])) {
      out[k] = was[k];
      any = true;
    }
  return any ? out : null;
}
function diffRows<T extends { id: string }>(before: T[], now: T[]): RowDiff<T> | undefined {
  const after = new Map(now.map(r => [r.id, r]));
  const had = new Set(before.map(r => r.id));
  const d: RowDiff<T> = { fields: {}, gone: [], added: now.filter(r => !had.has(r.id)).map(r => r.id) };
  for (const was of before) {
    const r = after.get(was.id);
    const fields = r && changedFields(was, r);
    if (!r) d.gone.push(was);
    else if (fields) d.fields[was.id] = fields;
  }
  return d.added.length || d.gone.length || Object.keys(d.fields).length ? d : undefined;
}
/** Puts rows back, leaving alone what has changed about them since for other reasons (a turn passing). */
function restoreRows<T extends { id: string }>(now: T[], d: RowDiff<T>): T[] {
  for (const r of now) if (d.fields[r.id]) Object.assign(r, toJS(d.fields[r.id]));
  return [...now.filter(r => !d.added.includes(r.id)), ...d.gone];
}

/**
 * Runs one change to the combatants as one Undo step. `fn` returns what to write in the log. Nothing is recorded
 * when nothing changed. Returns whether something did.
 */
export function edit(fn: (f: Fight) => Draft | Draft[] | null): boolean {
  const f = DM.fight;
  if (!f) return false;
  return runInAction(() => {
    const before = toJS(f.list);
    const fxBefore = toJS(f.fx);
    const asksBefore = toJS(f.asks);
    const from: Turn = { active: f.active, round: f.round };
    const turn = byId(f.active);
    const turnName = f.started && turn ? label(turn) : '';
    const drafts = [fn(f) ?? []].flat();
    // Someone has to be acting as soon as there is someone who can.
    if (f.started && !byId(f.active)) f.active = f.list.find(canAct)?.id ?? null;

    const after = new Map(f.list.map(c => [c.id, c]));
    const step: UndoStep = { logs: [], order: before.map(c => c.id), fields: {}, gone: [] };
    let changed = before.length !== f.list.length || before.some((c, i) => c.id !== f.list[i].id);
    for (const was of before) {
      const now = after.get(was.id);
      if (!now) {
        step.gone.push(was);
        continue;
      }
      const diff = changedFields(was, now);
      if (diff) {
        step.fields[was.id] = diff;
        changed = true;
      }
    }
    step.fx = diffRows(fxBefore, f.fx);
    step.asks = diffRows(asksBefore, f.asks);
    if (!changed && !step.fx && !step.asks) return false;
    if (f.active !== from.active || f.round !== from.round)
      step.turn = { from, to: { active: f.active, round: f.round } };
    for (const d of drafts) {
      const e: LogEntry = { ...d, id: genId('l'), round: f.started ? from.round : 0, turn: turnName };
      f.log.push(e);
      step.logs.push(e.id);
    }
    if (f.log.length > LOG_MAX) f.log.splice(0, f.log.length - LOG_MAX);
    f.undo.push(step);
    if (f.undo.length > UNDO_MAX) f.undo.shift();
    return true;
  });
}

/** The log entry the next Undo would take back. */
export function undoTarget(f: Fight): LogEntry | null {
  const step = f.undo.at(-1);
  return (step && f.log.find(e => e.id === step.logs[0])) || null;
}

export function undo(): boolean {
  const f = DM.fight;
  const step = f?.undo.at(-1);
  if (!f || !step) return false;
  runInAction(() => {
    f.undo.pop();
    const cur = new Map(f.list.map(c => [c.id, c]));
    const gone = new Map(step.gone.map(c => [c.id, c]));
    for (const [id, was] of Object.entries(step.fields)) Object.assign(cur.get(id) ?? {}, toJS(was));
    const sameTurn = step.turn && f.active === step.turn.to.active && f.round === step.turn.to.round;
    // An arrival being taken back may be the one acting by now: the turn passes on first.
    const leaving = f.list.map(c => c.id).filter(id => !step.order.includes(id));
    if (!sameTurn && f.active && leaving.includes(f.active)) {
      const to = turnAfter(f, f.active, leaving);
      if (to) passForward(f, { active: f.active, round: f.round }, to);
      if (!go(f, to)) f.active = null;
    }
    if (step.fx) f.fx = restoreRows(f.fx, step.fx);
    if (step.asks) f.asks = restoreRows(f.asks, step.asks);
    f.list = step.order.map(id => cur.get(id) ?? gone.get(id)).filter(c => !!c);
    if (step.turn && sameTurn) go(f, step.turn.from);
    for (const e of f.log) if (step.logs.includes(e.id)) e.undone = true;
  });
  return true;
}

// ---------- Names ----------
const key = (s: string) => s.trim().toLowerCase();
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const toTag = (n: number): string => (n < 26 ? LETTERS[n] : toTag(Math.floor(n / 26) - 1) + LETTERS[n % 26]);
const fromTag = (t: string) => [...t].reduce((n, ch) => n * 26 + LETTERS.indexOf(ch) + 1, 0) - 1;

/** Gives `c` a letter if its name is already taken, and the first holder of that name one too. */
function assignTag(f: Fight, c: Combatant) {
  c.tag = '';
  const twins = f.list.filter(x => x.id !== c.id && key(x.name) === key(c.name));
  if (!twins.length) return;
  const next = () => toTag(Math.max(-1, ...twins.map(x => (x.tag ? fromTag(x.tag) : -1))) + 1);
  for (const x of twins) if (!x.tag) x.tag = next();
  c.tag = next();
}

// ---------- Order ----------
/** Puts `c` where its initiative belongs: after everyone with the same total, before everyone lower or not yet rolled. */
function place(f: Fight, c: Combatant) {
  const at = f.list.findIndex(x => x.id === c.id);
  const item = at >= 0 ? f.list.splice(at, 1)[0] : c;
  const i = c.init == null ? -1 : f.list.findIndex(x => x.init == null || x.init < (c.init as number));
  f.list.splice(i < 0 ? f.list.length : i, 0, item);
}
const groupOf = (f: Fight, c: Combatant) => (c.group ? f.list.filter(x => x.group === c.group) : [c]);

export interface NewCombatant {
  name: string;
  side: Side;
  init?: number | null;
  mod?: number | null;
  ac?: number | null;
  hp?: number | null;
  count?: number;
  /** Several at once: one initiative for all of them. */
  grouped?: boolean;
  hidden?: boolean;
  /** With a stat block: AC, HP and the initiative modifier come from it. */
  monster?: Monster;
  /** Linked to this player at the Party Table. */
  member?: string;
}

const dexMod = (m: Monster) => Math.floor((m.ab[1] - 10) / 2);
/** Adds one or several. Works before the fight and in the middle of a round. Returns the new ids. */
export function addCombatants(o: NewCombatant): string[] {
  const name = o.name.trim();
  if (!name) return [];
  const count = Math.min(30, Math.max(1, o.count || 1));
  const group = count > 1 && o.grouped ? genId('g') : '';
  const ids: string[] = [];
  if (!DM.fight) runInAction(() => (DM.fight = newFight()));
  edit(f => {
    const m = o.monster;
    // One kept copy per kind. A different version under the same id (an edited custom creature) gets its own.
    let stat = m?.id ?? '';
    if (m && f.stats[stat] && !same(toJS(f.stats[stat]), toJS(m))) stat = `${m.id}#${genId('s')}`;
    if (m && !f.stats[stat]) f.stats[stat] = toJS(m);
    for (let i = 0; i < count; i++) {
      const c = blank({
        name,
        side: o.side,
        init: o.init ?? null,
        mod: o.mod ?? (m ? dexMod(m) : null),
        ac: o.ac ?? m?.ac ?? null,
        hp: o.hp ?? m?.hp ?? null,
        hpMax: o.hp ?? m?.hp ?? null,
        group,
        hidden: !!o.hidden,
        stat,
        member: o.member ?? '',
      });
      assignTag(f, c);
      place(f, c);
      ids.push(c.id);
    }
    return { kind: 'add', who: name, n: count, to: o.init ?? null };
  });
  return ids;
}

export function removeCombatant(id: string) {
  edit(f => {
    const c = f.list.find(x => x.id === id);
    if (!c) return null;
    if (f.active === id) {
      const to = turnAfter(f, id, [id]);
      if (to) passForward(f, { active: id, round: f.round }, to);
      if (!go(f, to)) f.active = null;
    }
    f.list = f.list.filter(x => x.id !== id);
    leaveEffects(f, id);
    return { kind: 'remove', who: label(c) };
  });
}

/** To another place in the order (0 = first). The turn stays with whoever has it, and so does each initiative total. */
export function moveTo(id: string, to: number) {
  edit(f => {
    const i = f.list.findIndex(c => c.id === id);
    if (i < 0 || to === i || to < 0 || to >= f.list.length) return null;
    const [c] = f.list.splice(i, 1);
    f.list.splice(to, 0, c);
    return { kind: 'move', who: label(c), from: i + 1, to: to + 1 };
  });
}
/** One step earlier (-1) or later (+1). */
export function moveCombatant(id: string, by: -1 | 1) {
  const i = DM.fight?.list.findIndex(c => c.id === id) ?? -1;
  if (i >= 0) moveTo(id, i + by);
}

/** Two neighbours with the same total: the DM decides who goes first. */
export const tiedWith = (f: Fight, i: number, by: -1 | 1) => {
  const a = f.list[i];
  const b = f.list[i + by];
  return !!a && !!b && a.init != null && a.init === b.init && !(a.group && a.group === b.group);
};

/** A typed total. A group moves together; null puts them back among the unrolled. */
export function setInit(id: string, v: number | null) {
  edit(f => {
    const c = f.list.find(x => x.id === id);
    if (!c || c.init === v) return null;
    const from = c.init;
    const all = groupOf(f, c);
    for (const x of all) x.init = v;
    for (const x of all) place(f, x);
    return { kind: 'init', who: all.map(label).join(', '), from, to: v };
  });
}

/** Whose total the DM can roll: not a player's, and not already rolled. */
export const missingRolls = (f: Fight) => f.list.filter(c => c.init == null && !isPlayer(c));

export const d20 = () => 1 + Math.floor(Math.random() * 20);
/** Rolls d20 + modifier for every non-player without a total. Existing totals are never touched; a group rolls once. */
export function rollMissing(only?: string, die: () => number = d20) {
  edit(f => {
    const out: Draft[] = [];
    const todo = only ? f.list.filter(c => c.id === only && c.init == null) : missingRolls(f);
    for (const c of todo) {
      if (c.init != null) continue; // filled by its group a moment ago
      const all = groupOf(f, c).filter(x => x.init == null);
      const known = groupOf(f, c).find(x => x.init != null);
      const mod = c.mod ?? 0;
      const face = known ? undefined : die();
      const total = known ? (known.init as number) : (face as number) + mod;
      for (const x of all) x.init = total;
      for (const x of all) place(f, x);
      out.push({
        kind: known ? 'init' : 'roll',
        who: all.map(label).join(', '),
        die: face,
        mod: known ? undefined : mod,
        from: null,
        to: total,
      });
    }
    return out;
  });
}

/** Every creature of this name and side, which could share one roll. */
export const kin = (f: Fight, c: Combatant) => f.list.filter(x => x.side === c.side && key(x.name) === key(c.name));
export function setGrouped(id: string, on: boolean) {
  edit(f => {
    const c = f.list.find(x => x.id === id);
    if (!c) return null;
    const all = on ? kin(f, c) : groupOf(f, c);
    const group = on ? genId('g') : '';
    const init = c.init ?? all.find(x => x.init != null)?.init ?? null;
    for (const x of all) {
      x.group = group;
      if (on) x.init = init;
    }
    if (on) for (const x of all) place(f, x);
    return {
      kind: 'edit',
      who: all.map(label).join(', '),
      field: on ? 'now share one initiative' : 'no longer share initiative',
    };
  });
}

export function startFight(): boolean {
  const f = DM.fight;
  if (!f || f.started || !f.list.some(canAct)) return false;
  runInAction(() => {
    f.started = true;
    f.round = 1;
    f.log.push({ id: genId('l'), round: 1, turn: '', kind: 'start', who: '' });
    const first = { active: f.list.find(canAct)?.id ?? null, round: 1 };
    passForward(f, { active: null, round: 1 }, first);
    f.active = first.active;
    // Undo inside the fight must not unpick the preparation.
    f.undo = [];
  });
  return true;
}

/**
 * Ends the fight. The party (players and guests) stays listed for the next one with its HP and notes and no initiative;
 * everyone else goes. Returns the ids that left, so their portraits can be deleted.
 */
export function endFight(): string[] {
  const f = DM.fight;
  if (!f) return [];
  return runInAction(() => {
    const stay = f.list.filter(isPlayer);
    const left = [...f.list, ...f.undo.flatMap(u => u.gone)].filter(c => !stay.includes(c)).map(c => c.id);
    const next = newFight();
    next.list = toJS(stay).map(c => ({ ...c, init: null, group: '', stat: '' }));
    DM.fight = next.list.length ? next : null;
    return left;
  });
}
/** Throws the whole list away. Returns every id, for their portraits. */
export function clearFight(): string[] {
  const f = DM.fight;
  if (!f) return [];
  const ids = [...f.list, ...f.undo.flatMap(u => u.gone)].map(c => c.id);
  runInAction(() => {
    DM.fight = null;
  });
  return ids;
}

// ---------- Hit points ----------
/** 0 HP puts a creature out of the fight, but a player character only goes down. Back above 0, it fights on. */
function afterHp(f: Fight, c: Combatant, was: number | null): Draft[] {
  if (c.hp === 0 && was !== 0) {
    if (!isPlayer(c)) c.out = true;
    return dropConcentration(f, c);
  }
  if (c.hp && was === 0) {
    c.out = false;
    c.death = [0, 0];
  }
  return [];
}
const hpView = (c: Combatant) => (c.hp == null ? -c.taken : c.hp);

/** Temporary HP go first, then HP, never below 0. With no known HP the damage is counted up instead. */
export function damage(id: string, n: number, what?: string) {
  edit(f => {
    const c = f.list.find(x => x.id === id);
    return c ? hurt(f, c, n, what) : null;
  });
}
/** A player at the Party Table keeps their own HP: nothing here may change it. */
export const readOnly = (c: Combatant) => !!c.member;

/** The damage itself, inside an edit: also asks for the concentration save and counts a failed death save. */
export function hurt(f: Fight, c: Combatant, n: number, what?: string): Draft[] {
  const amount = Math.floor(n);
  if (!(amount > 0) || readOnly(c)) return [];
  const [from, tempFrom, was] = [hpView(c), c.temp, c.hp];
  const soaked = Math.min(c.temp, amount);
  c.temp -= soaked;
  if (c.hp == null) c.taken += amount - soaked;
  else c.hp = Math.max(0, c.hp - (amount - soaked));
  const out: Draft[] = [
    {
      kind: 'damage',
      who: label(c),
      n: amount,
      from,
      to: hpView(c),
      tempFrom,
      tempTo: c.temp,
      ...(what ? { what } : {}),
    },
  ];
  out.push(...afterHp(f, c, was));
  if (was === 0 && isPlayer(c) && !c.out) out.push(...deathSave(c, 0, 1));
  if (c.hp !== 0) concentrating(f, c, amount);
  return out;
}
/** Adds to the death saves of someone at 0 HP. Three failures and they are out; three successes and they are stable. */
export function deathSave(c: Combatant, ok: number, bad: number): Draft[] {
  c.death = [Math.min(3, c.death[0] + ok), Math.min(3, c.death[1] + bad)];
  if (c.death[1] >= 3) c.out = true;
  const word =
    c.death[1] >= 3 ? 'died' : c.death[0] >= 3 ? 'is stable' : ok ? 'death save: success' : 'death save: failure';
  return [{ kind: 'fx', who: label(c), field: word }];
}
/** Sets one of the two counts by hand. */
export function setDeath(id: string, which: 0 | 1, n: number) {
  edit(f => {
    const c = f.list.find(x => x.id === id);
    if (!c || readOnly(c)) return null;
    const v = c.death[which] === n ? n - 1 : n;
    c.death = which ? [c.death[0], v] : [v, c.death[1]];
    if (c.death[1] >= 3) c.out = true;
    return { kind: 'edit', who: label(c), field: 'Death saves', from: null, to: `${c.death[0]} ✓ ${c.death[1]} ✗` };
  });
}
/** Never above the maximum, when there is one. */
export function heal(id: string, n: number) {
  const amount = Math.floor(n);
  if (!(amount > 0)) return;
  edit(f => {
    const c = f.list.find(x => x.id === id);
    if (!c || readOnly(c)) return null;
    const [from, was] = [hpView(c), c.hp];
    if (c.hp == null) c.taken = Math.max(0, c.taken - amount);
    else c.hp = Math.min(c.hpMax ?? Number.POSITIVE_INFINITY, c.hp + amount);
    afterHp(f, c, was);
    return { kind: 'heal', who: label(c), n: amount, from, to: hpView(c) };
  });
}
/** Temporary HP don't add up: the higher amount stays. */
export function giveTemp(id: string, n: number) {
  edit(f => {
    const c = f.list.find(x => x.id === id);
    if (!c || n <= c.temp || readOnly(c)) return null;
    const tempFrom = c.temp;
    c.temp = Math.floor(n);
    return { kind: 'temp', who: label(c), n: c.temp, tempFrom, tempTo: c.temp };
  });
}

// ---------- Manual corrections ----------
export type NumField = 'hp' | 'hpMax' | 'temp' | 'ac' | 'mod';
const FIELD_NAME: Record<NumField, string> = {
  hp: 'Current HP',
  hpMax: 'Max HP',
  temp: 'Temp HP',
  ac: 'AC',
  mod: 'Initiative modifier',
};
export function setNum(id: string, field: NumField, raw: number | null) {
  const v = raw != null && field !== 'mod' ? Math.max(0, raw) : raw;
  edit(f => {
    const c = f.list.find(x => x.id === id);
    const from = c?.[field];
    if (!c || from === v || (field === 'temp' && from === (v ?? 0)) || (readOnly(c) && field !== 'mod')) return null;
    const was = c.hp;
    if (field === 'temp') c.temp = v ?? 0;
    else if (field === 'hp') {
      // A number typed over the count of damage taken answers it.
      c.hp = v == null ? null : Math.min(v, c.hpMax ?? v);
      c.taken = 0;
    } else if (field === 'hpMax') {
      const full = c.hp != null && c.hp === c.hpMax;
      c.hpMax = v;
      if (v != null) {
        // First HP of an improvised creature: what it already took comes off. An unhurt one stays unhurt.
        if (c.hp == null) c.hp = Math.max(0, v - c.taken);
        else c.hp = full ? v : Math.min(c.hp, v);
        c.taken = 0;
      }
    } else c[field] = v;
    return [{ kind: 'edit', who: label(c), field: FIELD_NAME[field], from, to: c[field] }, ...afterHp(f, c, was)];
  });
}
export function rename(id: string, name: string) {
  const v = name.trim();
  if (!v) return;
  edit(f => {
    const c = f.list.find(x => x.id === id);
    if (!c || c.name === v || readOnly(c)) return null;
    const from = label(c);
    const same = key(c.name) === key(v);
    c.name = v;
    if (!same) assignTag(f, c);
    return { kind: 'edit', who: from, field: 'Name', from, to: label(c) };
  });
}
export function setSide(id: string, side: Side) {
  edit(f => {
    const c = f.list.find(x => x.id === id);
    if (!c || c.side === side) return null;
    const name = (s: Side) => SIDES.find(x => x[0] === s)?.[1] ?? s;
    const from = name(c.side);
    c.side = side;
    return { kind: 'edit', who: label(c), field: 'Side', from, to: name(side) };
  });
}
export function setOut(id: string, out: boolean) {
  edit(f => {
    const c = f.list.find(x => x.id === id);
    if (!c || c.out === out) return null;
    c.out = out;
    if (!out) c.death = [0, 0];
    return [{ kind: out ? 'out' : 'back', who: label(c) }, ...(out ? dropConcentration(f, c) : [])];
  });
}
export function setHidden(id: string, hidden: boolean) {
  edit(f => {
    const c = f.list.find(x => x.id === id);
    if (!c || c.hidden === hidden) return null;
    c.hidden = hidden;
    return { kind: 'fx', who: label(c), field: hidden ? 'is hidden from the players' : 'is revealed' };
  });
}
/** Changes the stat block of this one creature, for this fight only. Its AC follows; its HP stay as they are. */
export function setStat(id: string, m: Monster) {
  edit(f => {
    const c = f.list.find(x => x.id === id);
    if (!c) return null;
    const was = f.stats[c.stat];
    const stat = `${m.id.split('#')[0]}#${genId('s')}`;
    f.stats[stat] = { ...toJS(m), id: stat };
    c.stat = stat;
    if (!was || c.ac === was.ac) c.ac = m.ac;
    if (was ? c.hpMax === was.hp : c.hpMax == null) {
      const full = c.hp == null || c.hp === c.hpMax;
      c.hpMax = m.hp;
      c.hp = full ? Math.max(0, m.hp - c.taken) : Math.min(c.hp as number, m.hp);
      c.taken = 0;
    }
    return { kind: 'fx', who: label(c), field: 'stat block changed for this fight' };
  });
}
/** Writes a roll in the log. Nothing changes, so there is nothing to undo. */
export function logRoll(d: Draft) {
  const f = DM.fight;
  if (!f) return;
  const turn = byId(f.active);
  runInAction(() => {
    f.log.push({ ...d, id: genId('l'), round: f.started ? f.round : 0, turn: f.started && turn ? label(turn) : '' });
  });
}
/** Notes save with every keystroke and are not Undo steps: the text box has its own undo. */
export function setNotes(id: string, notes: string) {
  const c = byId(id);
  if (c) c.notes = notes;
}
export function setPic(id: string, pic: boolean) {
  const c = byId(id);
  if (c) c.pic = pic;
}
export const dmPicKey = (id: string) => `dm:${id}`;
