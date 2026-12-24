import { configure, runInAction } from 'mobx';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  addStep,
  board,
  countRows,
  isDry,
  justDo,
  moveStep,
  slotsFor,
  useOne,
  using,
} from '../features/combat/board/board';
import { castWithSlot, undoLast } from '../features/combat/cards';
import { ckPlan, cockpitCards } from '../rules/cockpit';
import { PACT_SLOT } from '../rules/slots';
import { spellFromIndex, spellLanding } from '../rules/spells';
import { migrateAll } from '../store/migrate';
import { defaultState, replaceState, S } from '../store/state';
import { ui } from '../store/ui';
import type { Character } from '../types';

configure({ enforceActions: 'never' });

const sword = (over = {}) => ({
  name: 'Shortsword',
  weapon: 'shortsword',
  die: '1d6',
  dmgStat: 'dex',
  magic: 0,
  miscAtk: 0,
  miscDmg: 0,
  rolled: '',
  buffs: [],
  ...over,
});
const spell = (name: string, over = {}) => ({ name, ...spellFromIndex(name), prep: true, ...over });
const feat = (title: string, over = {}) => ({
  title,
  desc: '',
  fx: [],
  combat: true,
  usesMax: 0,
  usesUsed: 0,
  source: { kind: 'class', name: 'Fighter' },
  ...over,
});
function use(over: Record<string, unknown> = {}) {
  runInAction(() => {
    const base = defaultState();
    const levels = base.spellLevels.map(l => ({ ...l, spells: [] as unknown[] }));
    levels[0].spells = [spell('Fire Bolt')];
    Object.assign(levels[1], { total: 4, used: 3, spells: [spell('Shield'), spell('Healing Word'), spell('Hex')] });
    Object.assign(levels[3], { total: 2, used: 2, spells: [spell('Fireball')] });
    replaceState(
      Object.assign(
        base,
        { spellLevels: levels, attacks: [sword(), sword()] },
        structuredClone(over),
      ) as unknown as Character,
    );
    migrateAll();
    ui.spentTurn.clear();
    ui.ckUndo = null;
  });
}
const names = (lane: 'action' | 'bonus' | 'reaction') =>
  board().lanes[lane].flatMap(g => g.rows.map(r => r.card.name + (r.n > 1 ? ` x${r.n}` : '')));
const card = (name: string) => cockpitCards().find(c => c.name === name)!;

beforeEach(() => use());

describe('the board', () => {
  it('puts each card in the lane of what it takes, spells under their own level', () => {
    expect(names('action')).toEqual(['Shortsword x2', 'Fire Bolt', 'Fireball']);
    expect(names('bonus')).toEqual(['Healing Word', 'Hex']);
    expect(names('reaction')).toEqual(['Shield']);
    expect(board().lanes.action.map(g => g.id)).toEqual(['weap', 'sp0', 'sp3']);
  });

  it('makes one row of two identical weapons, and two of weapons that differ in anything', () => {
    use({ attacks: [sword(), sword({ note: 'silvered' })] });
    expect(names('action').slice(0, 2)).toEqual(['Shortsword', 'Shortsword']);
  });

  it('keeps what is simply true away from what can be done', () => {
    use({ features: [feat('Sentinel'), feat('Second Wind', { usesMax: 1, actionType: 'bonus' })] });
    const b = board();
    expect(b.always.map(c => c.name)).toEqual(['Sentinel']);
    expect(names('bonus')).toContain('Second Wind');
    expect(countRows(b.other)).toBe(0);
  });

  it('knows what is spent: no slot at or above its level, no use left', () => {
    expect(isDry(card('Fireball'))).toBe(true);
    expect(isDry(card('Healing Word'))).toBe(false);
    expect(isDry(card('Fire Bolt'))).toBe(false);
    use({ pact: { total: 1, used: 0, lv: 3 } });
    expect(slotsFor(card('Fireball'))).toEqual([PACT_SLOT]);
    expect(isDry(card('Fireball'))).toBe(false);
  });
});

describe('using a card', () => {
  it('casting takes the slot and the part of the turn, and Undo gives both back', () => {
    using('bonus', () => castWithSlot(card('Hex'), 1));
    expect(S.spellLevels[1].used).toBe(4);
    expect(S.concentration?.name).toBe('Hex');
    expect([...ui.spentTurn]).toEqual(['bonus']);
    undoLast();
    expect(S.spellLevels[1].used).toBe(3);
    expect(S.concentration).toBeFalsy();
    expect(ui.spentTurn.size).toBe(0);
  });

  it('a move or a cantrip takes only its part of the turn', () => {
    using('action', () => justDo('Dash', false, 'Done'));
    expect(ui.ckUndo?.msg).toBe('Done: Dash.');
    expect(ui.spentTurn.has('action')).toBe(true);
    undoLast();
    expect(ui.spentTurn.has('action')).toBe(false);
  });

  it('a feature that counts uses spends one, and Undo gives back exactly one', () => {
    use({ features: [feat('Second Wind', { usesMax: 2, usesUsed: 1, actionType: 'bonus' })] });
    using('bonus', () => useOne(0));
    expect(S.features[0].usesUsed).toBe(2);
    undoLast();
    expect(S.features[0].usesUsed).toBe(1);
  });

  it('Undo does not give back a stone that was already spent', () => {
    ui.spentTurn.add('action');
    using('action', () => justDo('Dodge', false, 'Done'));
    undoLast();
    expect(ui.spentTurn.has('action')).toBe(true);
  });
});

describe('the plan', () => {
  it('a step remembers the lane it was taken from, and can be moved', () => {
    addStep(card('Fire Bolt'), 'action');
    addStep(card('Healing Word'), 'bonus');
    moveStep(1, 0);
    expect(ckPlan().steps.map(s => [s.name, s.type])).toEqual([
      ['Healing Word', 'bonus'],
      ['Fire Bolt', 'action'],
    ]);
    moveStep(0, 5);
    expect(ckPlan().steps[0].name).toBe('Healing Word');
  });
});

describe('how a spell lands', () => {
  const of = (name: string) => spellLanding({ name, desc: spellFromIndex(name).desc });
  it('says the save, the roll to hit, both, or nothing', () => {
    expect(of('Fireball')).toEqual({ save: { label: 'DEX Save', half: true }, attack: false });
    expect(of('Sacred Flame').save?.label).toBe('DEX Save');
    expect(of('Fire Bolt')).toEqual({ save: null, attack: true });
    expect(of('Ice Knife')).toEqual({ save: { label: 'DEX Save', half: false }, attack: true });
    expect(of('Magic Missile')).toEqual({ save: null, attack: false });
    expect(of("Hunter's Mark")).toEqual({ save: null, attack: false });
  });
});
