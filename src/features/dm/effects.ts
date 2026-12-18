import { genId } from '../../util';
import {
  byId,
  type Combatant,
  type Draft,
  deathSave,
  edit,
  type Fight,
  hurt,
  isPlayer,
  label,
  readOnly,
  type Turn,
} from './fight';
import { DM } from './store';

// ---------- Effects, saves and reminders ----------
// Time in a fight is a row of moments: the start and end of each turn, each new round, an initiative count going by.
// Every moment has a key ("3/<id>/end"), and an effect remembers which keys have counted for it. Whether it has run out
// follows from that list, so passing the same moment twice (Previous, then Next again) can never count twice, and going
// back simply takes the key out again. Questions for the DM (`asks`) are keyed the same way.
//
// Nothing here decides for the DM: a moment only asks. HP change when the DM answers.

export type Anchor = 'start' | 'end' | 'round' | 'init' | 'hand';
export interface When {
  at: Anchor;
  /** start / end: whose turn. For a repeated save or damage, 'target' = each affected creature's own. */
  who: string;
  /** init: the count. */
  init: number;
}
export interface Fx {
  id: string;
  kind: 'effect' | 'reminder';
  /** "Hold Person", or the reminder's text. */
  name: string;
  note: string;
  source: string;
  targets: string[];
  /** The source is concentrating on it. */
  conc: boolean;
  /** Runs out the n-th time this moment comes. */
  end: When & { n: number };
  tick: (When & { what: 'save' | 'damage' | 'note'; ab: string; dc: number | null; dice: string; type: string }) | null;
  /** The end of the turn it was made in doesn't count as "the end of their next turn". */
  skip: string;
  seen: string[];
  /** Ended by hand, by a save, or by lost concentration. */
  off: boolean;
  /** A linked player it is on may see its name on their own sheet. Never true for reminders. */
  shared: boolean;
}
export interface Ask {
  id: string;
  key: string;
  kind: 'conc' | 'save' | 'damage' | 'death' | 'note';
  who: string;
  /** The effect behind it. */
  fx: string;
  text: string;
  ab: string;
  dc: number | null;
  dice: string;
  type: string;
  /** conc: the damage taken. */
  n: number;
  round: number;
  state: 'open' | 'later' | 'done' | 'off';
}

export const CONC_DC = (n: number) => Math.max(10, Math.floor(n / 2));
export const ranOut = (e: Fx) => e.end.at !== 'hand' && e.seen.length >= e.end.n;
export const running = (e: Fx) => !e.off && !ranOut(e);
export const left = (e: Fx) => Math.max(0, e.end.n - e.seen.length);
export const effectsOn = (f: Fight, id: string) => f.fx.filter(e => running(e) && e.targets.includes(id));
export const concentratesOn = (f: Fight, id: string) => f.fx.filter(e => running(e) && e.conc && e.source === id);
/** A save against something already over is pointless, as is damage from something the DM ended: those questions hide. */
const moot = (f: Fight, a: Ask) => {
  const e = f.fx.find(x => x.id === a.fx);
  return !!e && (a.kind === 'save' ? !running(e) : a.kind === 'damage' && e.off);
};
export const openAsks = (f: Fight) => f.asks.filter(a => a.state === 'open' && !moot(f, a));

// ---------- Moments ----------
interface Moment {
  key: string;
  at: Anchor;
  who: string;
  init: number;
}
const moment = (round: number, at: Anchor, who = '', init = 0): Moment => ({
  key: at === 'round' ? `${round}/round` : at === 'init' ? `${round}/init/${init}` : `${round}/${who}/${at}`,
  at,
  who,
  init,
});

/** Everything that goes by while the turn passes forward, in order: skipped creatures' turns and round changes too. */
function between(f: Fight, from: Turn, to: Turn): Moment[] {
  const counts = [...new Set(f.fx.flatMap(e => [e.end, e.tick]).flatMap(w => (w?.at === 'init' ? [w.init] : [])))];
  counts.sort((a, b) => b - a);
  const out: Moment[] = [];
  const list = f.list;
  /** Counts that fall between two neighbours; ties go to the creature ("loses initiative ties"). */
  const gap = (round: number, above: number, below: number) => {
    for (const n of counts) if (n <= above && n > below) out.push(moment(round, 'init', '', n));
  };
  const at = (i: number) => list[i]?.init ?? Number.NEGATIVE_INFINITY;
  let i = list.findIndex(c => c.id === from.active);
  let round = from.round;
  if (i >= 0) out.push(moment(round, 'end', list[i].id));
  else out.push(moment(round, 'round'));
  for (let guard = 0; guard <= list.length; guard++) {
    gap(round, i < 0 ? Number.POSITIVE_INFINITY : at(i), i + 1 < list.length ? at(i + 1) : Number.NEGATIVE_INFINITY);
    i++;
    if (i >= list.length) {
      i = 0;
      round++;
      out.push(moment(round, 'round'));
      gap(round, Number.POSITIVE_INFINITY, at(0));
    }
    out.push(moment(round, 'start', list[i].id));
    if (list[i].id === to.active && round === to.round) break;
    out.push(moment(round, 'end', list[i].id));
  }
  return out;
}
const hits = (w: When, m: Moment) =>
  w.at === m.at && (m.at === 'round' || (m.at === 'init' ? w.init === m.init : w.who === m.who));

function ask(f: Fight, a: Partial<Ask> & Pick<Ask, 'key' | 'kind'>) {
  if (f.asks.some(x => x.key === a.key)) return;
  f.asks.push({
    id: genId('q'),
    who: '',
    fx: '',
    text: '',
    ab: '',
    dc: null,
    dice: '',
    type: '',
    n: 0,
    round: f.round,
    state: 'open',
    ...a,
  });
  // Settled questions are only kept so they aren't asked again; the oldest can go.
  while (f.asks.length > 200) {
    const i = f.asks.findIndex(x => x.state === 'done' || x.state === 'off');
    if (i < 0) break;
    f.asks.splice(i, 1);
  }
}

export function passForward(f: Fight, from: Turn, to: Turn) {
  if (!to.active) return;
  for (const a of f.asks) if (a.state === 'later') a.state = 'open';
  for (const m of between(f, from, to)) {
    // Gone back over before: effects it had not counted for then (made later on) still don't count it.
    const not = f.back[m.key] ?? [];
    delete f.back[m.key];
    for (const e of f.fx) {
      if (!running(e) || not.includes(e.id)) continue;
      const t = e.tick;
      if (t) {
        const who =
          t.who === 'target' ? e.targets.filter(id => id === m.who && t.at === m.at) : hits(t, m) ? e.targets : [];
        for (const id of who.filter(x => t.what !== 'note' && byId(x) && !byId(x)?.out))
          ask(f, {
            key: `${m.key}/${e.id}/${id}`,
            kind: t.what,
            who: id,
            fx: e.id,
            ab: t.ab,
            dc: t.dc,
            dice: t.dice,
            type: t.type,
            round: to.round,
          });
        if (t.what === 'note' && hits(t, m))
          ask(f, { key: `${m.key}/${e.id}`, kind: 'note', who: m.who, fx: e.id, text: e.name, round: to.round });
      }
      if (m.key === e.skip) {
        // Used up: moved later in the order, they may act again in this very round, and that turn does count.
        e.skip = '';
        continue;
      }
      if (hits(e.end, m) && !e.seen.includes(m.key)) {
        e.seen.push(m.key);
        if (!ranOut(e)) continue;
        if (e.kind === 'reminder')
          ask(f, { key: `${m.key}/${e.id}`, kind: 'note', who: m.who, fx: e.id, text: e.name, round: to.round });
        else
          f.log.push({
            id: genId('l'),
            round: Number.parseInt(m.key, 10),
            turn: '',
            kind: 'fx',
            who: e.targets.map(id => label(byId(id) ?? { name: '?', tag: '' })).join(', '),
            field: 'no longer affected by',
            what: e.name,
            key: m.key,
          });
      }
    }
    const c = m.at === 'start' ? byId(m.who) : null;
    if (c && isPlayer(c) && c.hp === 0 && !c.out && saves(c)) {
      ask(f, { key: `${m.key}/death`, kind: 'death', who: c.id, round: to.round });
    }
  }
}
/** Still rolling death saves: neither stable nor dead. A linked player's own sheet knows that. */
const saves = (c: Combatant) => {
  const [ok, bad] = c.member && c.card ? c.card.death : c.death;
  return ok < 3 && bad < 3;
};

/** The turn goes back from `from` to `to`: what ran out in between runs again, and unanswered questions are withdrawn. */
export function passBack(f: Fight, to: Turn, from: Turn) {
  for (const { key } of between(f, to, from)) {
    const asked = new Set(f.asks.filter(a => a.key.startsWith(`${key}/`)).map(a => a.fx));
    f.back[key] = f.fx.filter(e => !e.seen.includes(key) && !asked.has(e.id)).map(e => e.id);
    for (const e of f.fx) if (e.seen.includes(key)) e.seen = e.seen.filter(k => k !== key);
    // An answered question stays answered: passing here again must not ask, or hurt, twice.
    f.asks = f.asks.filter(a => !(a.key.startsWith(`${key}/`) && (a.state === 'open' || a.state === 'later')));
    for (const e of f.log) if (e.key === key) e.undone = true;
  }
}

// ---------- Making and ending them ----------
export type NewFx = Omit<Fx, 'id' | 'seen' | 'off' | 'skip'>;
export function addFx(o: NewFx) {
  const name = o.name.trim();
  if (!name) return;
  edit(f => {
    const out: Draft[] = [];
    const src = byId(o.source);
    // One concentration at a time.
    if (o.conc && src) out.push(...dropConcentration(f, src));
    const own = o.end.at === 'end' && f.started && o.end.who === f.active && o.end.n > 0;
    f.fx.push({
      ...o,
      name,
      id: genId('e'),
      end: { ...o.end, n: Math.max(1, o.end.n) },
      // Set up before the fight: the opening bell is not "a round later".
      skip: own
        ? moment(f.round, 'end', o.end.who).key
        : !f.started && o.end.at === 'round'
          ? moment(1, 'round').key
          : '',
      seen: [],
      off: false,
    });
    if (o.kind === 'reminder') out.push({ kind: 'fx', who: '', field: 'Reminder set', what: name });
    else {
      const who = o.targets.map(id => byId(id)).filter(c => !!c);
      out.push({ kind: 'fx', who: who.map(label).join(', '), field: 'affected by', what: name });
    }
    return out;
  });
}
export function endFx(id: string) {
  edit(f => {
    const e = f.fx.find(x => x.id === id);
    if (!e || !running(e)) return null;
    e.off = true;
    return { kind: 'fx', who: '', field: e.kind === 'reminder' ? 'Reminder removed' : 'Ended', what: e.name };
  });
}
export function dropConcentration(f: Fight, c: Combatant): Draft[] {
  return concentratesOn(f, c.id).map(e => {
    e.off = true;
    return { kind: 'fx', who: label(c), field: 'no longer concentrating on', what: e.name };
  });
}
/** Damage to someone concentrating: ask for the save. Damage soaked by temporary HP counts too. */
export function concentrating(f: Fight, c: Combatant, n: number, key = `dmg/${genId('d')}`) {
  const names = concentratesOn(f, c.id).map(e => e.name);
  const own = c.card?.conc;
  if (own && !names.some(x => x.toLowerCase() === own.toLowerCase())) names.push(own);
  if (names.length) ask(f, { key, kind: 'conc', who: c.id, text: names.join(', '), dc: CONC_DC(n), n });
}
/** Someone left the fight: effects on them alone end, and clocks that ran on their turns run on rounds instead. */
export function leaveEffects(f: Fight, id: string) {
  const clock = (w: When) => {
    if ((w.at === 'start' || w.at === 'end') && w.who === id) {
      w.at = 'round';
      w.who = '';
    }
  };
  for (const e of f.fx) {
    if (!running(e)) continue;
    clock(e.end);
    if (e.tick) clock(e.tick);
    if (e.targets.includes(id)) {
      e.targets = e.targets.filter(t => t !== id);
      if (!e.targets.length) e.off = true;
    }
    if (e.source === id) {
      e.source = '';
      if (e.conc) e.off = true;
    }
  }
  for (const a of f.asks) if (a.who === id && (a.state === 'open' || a.state === 'later')) a.state = 'off';
}

// ---------- Answers ----------
// Each answer is one edit, so one Undo takes back the answer together with whatever it did.
function answer(id: string, fn: (f: Fight, a: Ask, c: Combatant | null) => Draft[]) {
  edit(f => {
    const a = f.asks.find(x => x.id === id);
    if (!a || a.state === 'done' || a.state === 'off') return null;
    a.state = 'done';
    return fn(f, a, byId(a.who));
  });
}
const fxName = (f: Fight, a: Ask) => f.fx.find(e => e.id === a.fx)?.name ?? a.text;

export const answerConc = (id: string, kept: boolean) =>
  answer(id, (f, a, c) => {
    if (!c) return [];
    if (kept) return [{ kind: 'fx', who: label(c), field: 'keeps concentrating on', what: a.text }];
    const out = dropConcentration(f, c);
    return out.length ? out : [{ kind: 'fx', who: label(c), field: 'no longer concentrating on', what: a.text }];
  });
export const answerSave = (id: string, saved: boolean) =>
  answer(id, (f, a, c) => {
    const e = f.fx.find(x => x.id === a.fx);
    if (!c) return [];
    if (saved && e) {
      e.targets = e.targets.filter(t => t !== c.id);
      if (!e.targets.length) e.off = true;
    }
    return [
      { kind: 'fx', who: label(c), field: saved ? 'saved against' : 'failed the save against', what: fxName(f, a) },
    ];
  });
/** Ongoing damage. A linked player takes it on their own sheet; here it is only marked as dealt with. */
export const answerDamage = (id: string, n: number) =>
  answer(id, (f, a, c) =>
    !c
      ? []
      : readOnly(c)
        ? [{ kind: 'fx', who: label(c), field: 'told to take', what: `${n} ${a.type}`.trim() }]
        : hurt(f, c, n, fxName(f, a)),
  );
export type DeathRoll = 'ok' | 'bad' | '20' | '1';
export const answerDeath = (id: string, roll: DeathRoll) =>
  answer(id, (_f, _a, c) => {
    if (!c) return [];
    if (readOnly(c)) return [{ kind: 'fx', who: label(c), field: 'rolls the death save on their own sheet' }];
    if (roll !== '20') return deathSave(c, roll === 'ok' ? 1 : 0, roll === '1' ? 2 : roll === 'bad' ? 1 : 0);
    c.hp = 1;
    c.death = [0, 0];
    return [{ kind: 'fx', who: label(c), field: 'death save: a natural 20, back up with 1 HP' }];
  });
export const answerNote = (id: string) =>
  answer(id, (_f, a) => [{ kind: 'fx', who: '', field: 'Reminder done', what: a.text }]);
export function dismissAsk(id: string) {
  edit(f => {
    const a = f.asks.find(x => x.id === id);
    if (!a || a.state === 'done' || a.state === 'off') return null;
    a.state = 'off';
    const c = byId(a.who);
    return { kind: 'fx', who: c ? label(c) : '', field: 'question dismissed', what: fxName(f, a) };
  });
}
/** Asks again at the next turn. */
export function laterAsk(id: string) {
  const a = DM.fight?.asks.find(x => x.id === id);
  if (a?.state === 'open') a.state = 'later';
}
