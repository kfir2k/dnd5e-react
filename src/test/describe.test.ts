// What a card says at a glance, the same on every page (rules/describe.ts).
import { configure, runInAction } from 'mobx';
import { describe, expect, it } from 'vitest';
import { FEATURE_LIB } from '../data/libraries';
import { applyBuild } from '../rules/build';
import { kindsOf, limitsOf } from '../rules/describe';
import { migrateAll } from '../store/migrate';
import { defaultState, replaceState, S } from '../store/state';
import type { Character, Feature } from '../types';

configure({ enforceActions: 'never' });
const row = (n: string) => FEATURE_LIB.find(e => e.n === n)!;
function use(over: Record<string, unknown>) {
  runInAction(() => {
    replaceState(Object.assign(defaultState(), { autoGrant: true, buildMigrated: true }, over) as Character);
    migrateAll();
    applyBuild();
  });
}
const card = (t: string) => S.features.find(f => f.title === t)!;

describe('what a card takes', () => {
  it('says the part of the turn, or that it is passive', () => {
    expect(kindsOf(row('Rage'))).toEqual(['bonus']);
    expect(kindsOf(row('Uncanny Dodge'))).toEqual(['reaction']);
    expect(kindsOf(row('Danger Sense'))).toEqual(['passive']);
    expect(kindsOf(row('Action Surge'))).toEqual(['free']);
  });
  it('a store says nothing itself: what draws on it does', () => {
    expect(kindsOf(row('Ki'))).toEqual([]);
  });
  it('never guesses about a card the player wrote', () => {
    expect(kindsOf({ title: 'Lucky coin', desc: 'Once a day.', fx: [] } as Feature)).toEqual([]);
    expect(kindsOf({ title: 'Lucky coin', desc: '', fx: [], actionTypes: ['bonus'] } as unknown as Feature)).toEqual([
      'bonus',
    ]);
  });
  it('says what is left, when it comes back and what it costs', () => {
    use({ classId: 'barbarian', level: 5 });
    card('Rage').usesUsed = 1;
    expect(limitsOf(card('Rage'))).toEqual(['2 of 3 left', 'Long rest']);
    use({ classId: 'monk', level: 5 });
    expect(limitsOf(card('Flurry of Blows'))).toEqual(['Costs 1 Ki']);
    use({ classId: 'barbarian', level: 20 });
    expect(limitsOf(card('Rage'))).toEqual(['Unlimited uses']);
  });
});
