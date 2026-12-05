// Encounter Clock: rounds, durations that run out, the concentration save.
import { configure, runInAction } from 'mobx';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BEAST_FORMS } from '../data/beasts';
import { FEATURE_LIB } from '../data/libraries';
import { applyHpDelta } from '../features/combat/CombatHud';
import {
  afterDamage,
  concSaveDC,
  concStarted,
  endEncounter,
  initBonus,
  nextTurn,
  rollInit,
  spellRounds,
  startEncounter,
  timers,
  undoTurn,
} from '../features/combat/encounter';
import { activateFeature } from '../features/features/switches';
import { libEntryToFeature } from '../rules/features';
import { enterForm, inForm } from '../rules/forms';
import { migrateAll, startDerived } from '../store/migrate';
import { defaultState, replaceState, S } from '../store/state';
import type { Character, Feature } from '../types';

configure({ enforceActions: 'never' });

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
function use(over: Record<string, unknown> = {}) {
  runInAction(() => {
    replaceState(Object.assign(defaultState(), clone(over)) as Character);
    migrateAll();
  });
}
const lib = (n: string): Feature => {
  const ent = FEATURE_LIB.find(e => e.n === n);
  if (!ent) throw new Error(n);
  return libEntryToFeature(ent, { kind: 'class', classId: 'barbarian', grantKey: `class|barbarian|${n}` });
};
const turns = (n: number) => {
  let last: ReturnType<typeof nextTurn> = null;
  for (let i = 0; i < n; i++) last = nextTurn();
  return last;
};

beforeAll(() => startDerived());
beforeEach(() => {
  localStorage.clear();
  use();
});

describe('encounter clock', () => {
  it('rolls initiative from the same bonus the HUD shows', () => {
    use({ abilities: { str: 10, dex: 16, con: 10, int: 10, wis: 10, cha: 10 }, initiativeMisc: 2 });
    expect(initBonus()).toBe(5);
    expect(rollInit(12)).toBe(17);
  });

  it('a Rage switched on in round 1 ends as your turn in round 11 starts', () => {
    use({ classId: 'barbarian', level: 3, features: [lib('Rage')] });
    expect(S.features[0].rounds).toBe(10);
    startEncounter(14);
    expect(S.encounter).toEqual({ round: 0, init: 14 });
    turns(1);
    activateFeature(0);
    expect(S.features[0].endsAt).toBe(11);
    expect(turns(9)?.ended).toEqual([]);
    expect(S.features[0].on).toBe(true);
    expect(timers()).toEqual([{ kind: 'feature', name: 'Rage', left: 1 }]);
    expect(turns(1)?.ended).toEqual(['Rage']);
    expect(S.features[0].on).toBe(false);
    expect(S.encounter?.round).toBe(11);
  });

  it('Reckless Attack lasts until your next turn', () => {
    use({ classId: 'barbarian', level: 2, features: [lib('Reckless Attack')] });
    startEncounter(10);
    turns(2);
    activateFeature(0);
    expect(turns(1)?.ended).toEqual(['Reckless Attack']);
  });

  it('a feature switched on outside a fight has no clock', () => {
    use({ classId: 'barbarian', level: 3, features: [lib('Rage')] });
    activateFeature(0);
    expect(S.features[0].endsAt).toBeUndefined();
    // …until a fight starts while it runs.
    startEncounter(9);
    expect(S.features[0].endsAt).toBe(11);
  });

  it('a running out form reverts through the normal switch-off', () => {
    use({ features: [{ title: 'Wild Shape', body: '', toggle: true, on: true, form: true, rounds: 2 }] });
    enterForm(BEAST_FORMS[0], 'Wild Shape');
    startEncounter(5);
    expect(inForm()).toBe(true);
    turns(3);
    expect(S.features[0].on).toBe(false);
    expect(inForm()).toBe(false);
  });

  it("counts a condition's own rounds down on your turns and removes it at 0", () => {
    use({ states: [{ id: 's1', name: 'Poisoned', key: 'poisoned', dur: 2 }] });
    startEncounter(5);
    turns(1); // the first turn only starts the clock
    expect(S.states[0].dur).toBe(2);
    turns(1);
    expect(S.states[0].dur).toBe(1);
    expect(turns(1)?.ended).toEqual(['Poisoned']);
    expect(S.states).toHaveLength(0);
  });

  it('times a concentration spell cast during the fight', () => {
    expect(spellRounds('Bless')).toBe(10);
    expect(spellRounds("hunter's mark")).toBe(600);
    expect(spellRounds('Fire Bolt')).toBe(0);
    expect(spellRounds('My homebrew spell')).toBe(0);
    startEncounter(5);
    turns(2);
    S.concentration = { name: 'Bless' };
    concStarted();
    expect(S.concentration?.endsAt).toBe(12);
    expect(turns(10)?.ended).toEqual(['Bless']);
    expect(S.concentration).toBeNull();
  });

  it('Undo puts back what a turn ended', () => {
    use({
      classId: 'barbarian',
      level: 3,
      features: [lib('Reckless Attack')],
      states: [{ id: 's1', name: 'Poisoned', key: 'poisoned', dur: 1 }],
    });
    startEncounter(5);
    turns(1);
    activateFeature(0);
    const r = nextTurn();
    expect(r?.ended).toEqual(['Reckless Attack', 'Poisoned']);
    undoTurn(r!.undo);
    expect(S.encounter?.round).toBe(1);
    expect(S.features[0].on).toBe(true);
    expect(S.states.map(s => s.dur)).toEqual([1]);
    expect(nextTurn()?.ended).toEqual(['Reckless Attack', 'Poisoned']);
  });

  it('ending the fight clears the clocks but keeps what is still running', () => {
    use({ classId: 'barbarian', level: 3, features: [lib('Rage')] });
    startEncounter(5);
    turns(1);
    activateFeature(0);
    S.concentration = { name: 'Bless' };
    concStarted();
    endEncounter();
    expect(S.encounter).toBeNull();
    expect(S.features[0].on).toBe(true);
    expect('endsAt' in S.features[0]).toBe(false);
    expect(S.concentration).toEqual({ name: 'Bless' });
  });
});

describe('concentration after damage', () => {
  it('is a DC 10 save, or half the damage when that is higher', () => {
    expect(concSaveDC(7)).toBe(10);
    expect(concSaveDC(21)).toBe(10);
    expect(concSaveDC(22)).toBe(11);
    expect(concSaveDC(30)).toBe(15);
  });
  it('ends at 0 HP', () => {
    use({ hpMax: 20, hpCurrent: 5, concentration: { name: 'Bless' } });
    applyHpDelta(-8);
    expect(S.hpCurrent).toBe(0);
    expect(S.concentration).toBeNull();
  });
  it('asks for the save on a hit that leaves you standing, and keeps it until you say otherwise', () => {
    use({ hpMax: 20, hpCurrent: 20, concentration: { name: 'Bless' } });
    applyHpDelta(-8);
    expect(S.concentration).toEqual({ name: 'Bless' });
    afterDamage(0);
    expect(S.concentration).toEqual({ name: 'Bless' });
  });
});
