import { toJS } from 'mobx';
import { uiDialog } from '../../components/dialogs';
import { SPELL_DB } from '../../data/spells';
import { initTotal } from '../../rules/effects';
import { inForm } from '../../rules/forms';
import { saveTotal } from '../../rules/tempMods';
import { S } from '../../store/state';
import type { Condition } from '../../types';
import { fmt, num } from '../../util';
import { deactivateFeature } from '../features/switches';

// ---------- Encounter Clock ----------
// S.encounter = {round, init} while a fight runs. Round 0 means "waiting for your first turn". The player taps
// "My turn" at the start of each of their turns: the round moves on and whatever has run out ends — a switched-on
// feature with a duration (Rage: 10 rounds), the concentration spell, a condition's own countdown (Condition.dur).
// Something switched on in round r that lasts N rounds runs out at the start of your turn in round r + N
// (Reckless Attack, 1 round: "until your next turn"). Everything else on the sheet is untouched.

/** The raw initiative bonus — the number behind calc('initiative'). */
export const initBonus = initTotal;

/** A d20 initiative roll. */
export const rollInit = (d20 = 1 + Math.floor(Math.random() * 20)) => d20 + initBonus();

/** Rounds a spell's duration code lasts (1 minute = 10 rounds), or 0 when it has no fixed length. */
const DUR_ROUNDS: Record<string, number> = {
  R1: 1,
  C1r: 1,
  C6r: 6,
  M1: 10,
  U1: 10,
  C1: 10,
  M10: 100,
  C10: 100,
  H1: 600,
  U1h: 600,
  C1h: 600,
  C2h: 1200,
  H6: 3600,
  H8: 4800,
  U8h: 4800,
  C8h: 4800,
  H24: 14400,
  C24h: 14400,
  D1: 14400,
  C1d: 14400,
};
export function spellRounds(name: string): number {
  const db = SPELL_DB[(name || '').trim().toLowerCase()];
  return (db && DUR_ROUNDS[db.du]) || 0;
}
/** The round a thing switched on now, lasting `rounds`, runs out. */
const endsFrom = (rounds: number) => Math.max(1, num(S.encounter?.round)) + rounds;

/** Concentration: the save after taking damage is DC 10 or half the damage, whichever is higher. */
export const concSaveDC = (dmg: number) => Math.max(10, Math.floor(dmg / 2));

export function startEncounter(init: number) {
  S.encounter = { round: 0, init: Math.round(num(init)) };
  // Already running when the fight starts (a rage begun a moment ago, a spell cast before the doors opened).
  for (const f of S.features) if (f.toggle && f.on && num(f.rounds) > 0) f.endsAt = endsFrom(num(f.rounds));
  concStarted();
}
/** Moves the clock to round `to` without a turn passing: what is running keeps the rounds it has left. */
export function setClock(to: number) {
  const enc = S.encounter;
  if (!enc) return;
  const by = Math.max(1, to) - Math.max(1, num(enc.round));
  enc.round = to;
  for (const f of S.features) if (f.endsAt != null) f.endsAt += by;
  if (S.concentration?.endsAt != null) S.concentration.endsAt += by;
}
export function endEncounter() {
  if (!S.encounter) return;
  S.encounter = null;
  for (const f of S.features) if ('endsAt' in f) delete f.endsAt;
  if (S.concentration && 'endsAt' in S.concentration) delete S.concentration.endsAt;
}
/** Switched on during an encounter: the feature's own clock starts. Called by activateFeature. */
export function featureStarted(f: { rounds?: number; endsAt?: number }) {
  if (S.encounter && num(f.rounds) > 0) f.endsAt = endsFrom(num(f.rounds));
  else if ('endsAt' in f) delete f.endsAt;
}
/** A concentration spell was just cast (or the fight just started): its clock starts. */
export function concStarted() {
  const c = S.concentration;
  if (!c || !S.encounter) return;
  const r = spellRounds(c.name);
  if (r) c.endsAt = endsFrom(r);
}

export interface TurnUndo {
  round: number;
  conc: { name: string; endsAt?: number } | null;
  states: Condition[];
  featsOff: number[];
}
/**
 * The start of one of your turns: the round moves on and what ran out ends. Returns the names of what ended and
 * an Undo snapshot.
 */
export function nextTurn(): { ended: string[]; undo: TurnUndo } | null {
  const enc = S.encounter;
  if (!enc) return null;
  const undo: TurnUndo = {
    round: num(enc.round),
    conc: S.concentration ? toJS(S.concentration) : null,
    states: toJS(S.states),
    featsOff: [],
  };
  const first = num(enc.round) === 0;
  enc.round = num(enc.round) + 1;
  if (enc.dm) enc.dm.r += 1;
  const now = enc.round;
  const ended: string[] = [];
  S.features.forEach((f, i) => {
    if (f.toggle && f.on && f.endsAt != null && f.endsAt <= now) {
      deactivateFeature(i);
      delete f.endsAt;
      undo.featsOff.push(i);
      ended.push(f.title);
    }
  });
  const c = S.concentration;
  if (c?.endsAt != null && c.endsAt <= now) {
    ended.push(c.name);
    S.concentration = null;
  }
  // A condition's countdown is in your own turns; the first turn of the fight only starts the clock.
  if (!first) {
    for (const s of S.states) if (s.dur != null && s.dur > 0) s.dur -= 1;
    for (let i = S.states.length - 1; i >= 0; i--) {
      const s = S.states[i];
      if (s.dur === 0 && undo.states.find(o => o.id === s.id)?.dur !== 0) {
        ended.push(s.name);
        S.states.splice(i, 1);
      }
    }
  }
  return { ended, undo };
}
export function undoTurn(u: TurnUndo) {
  if (!S.encounter) return;
  if (S.encounter.dm) S.encounter.dm.r -= num(S.encounter.round) - u.round;
  S.encounter.round = u.round;
  S.concentration = u.conc;
  S.states = u.states;
  for (const i of u.featsOff) {
    const f = S.features[i];
    if (f) {
      f.on = true;
      // Due again at the next turn, as it was.
      f.endsAt = u.round + 1;
    }
  }
}

export interface Timer {
  kind: 'feature' | 'conc' | 'cond';
  name: string;
  /** Rounds left, counting the current one. */
  left: number;
}
/** Everything with a clock on it right now. */
export function timers(): Timer[] {
  const now = Math.max(1, num(S.encounter?.round));
  const out: Timer[] = [];
  for (const f of S.features)
    if (f.toggle && f.on && f.endsAt != null) out.push({ kind: 'feature', name: f.title, left: f.endsAt - now });
  if (S.concentration?.endsAt != null)
    out.push({ kind: 'conc', name: S.concentration.name, left: S.concentration.endsAt - now });
  for (const s of S.states) if (s.dur != null) out.push({ kind: 'cond', name: s.name, left: s.dur });
  return out;
}

/**
 * After damage: concentration needs a CON save — or ends outright when the character drops to 0 HP (a beast form
 * dropping to 0 just reverts, and the druid keeps concentrating). Dismissing the question keeps it: the ✕ on the
 * concentration chip is always there to drop it by hand.
 */
export function afterDamage(dmg: number) {
  const c = S.concentration;
  if (!c || dmg <= 0) return;
  if (num(S.hpCurrent) <= 0 && !inForm()) {
    S.concentration = null;
    return;
  }
  const name = c.name;
  uiDialog({
    title: 'Concentration',
    msg: `Make a Constitution save, DC ${concSaveDC(dmg)} (your save ${fmt(saveTotal('con'))}), to keep concentrating on ${name}.`,
    ok: 'I lost it',
    cancel: 'I kept it',
    danger: true,
  }).then(lost => {
    if (lost && S.concentration?.name === name) S.concentration = null;
  });
}
