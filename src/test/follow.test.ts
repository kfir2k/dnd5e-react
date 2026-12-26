// A player's own clock while a DM runs the fight: what the DM's device says about turns, and what the sheet makes of it.
import { configure, runInAction } from 'mobx';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => localStorage.setItem('dnd5e-binder-look-v1', '{"design":"new"}'));

import { nextTurn as myNext, startEncounter, timers } from '../features/combat/encounter';
import { dmRuns, FOLLOW, follow, myTurn, noteText, undoFollowed } from '../features/combat/follow';
import { addCombatants, clearFight, damage, nextTurn, prevTurn, setHidden, startFight } from '../features/dm/fight';
import { addMember, dmTurn } from '../features/dm/link';
import { DM } from '../features/dm/store';
import { normalizeCard } from '../party/card';
import { type DmTurn, normalizeTurn } from '../party/dmTurn';
import { PARTY } from '../party/party';
import { migrateAll, startDerived } from '../store/migrate';
import { defaultState, replaceState, S } from '../store/state';
import { ui } from '../store/ui';

configure({ enforceActions: 'never' });
beforeAll(() => startDerived());
const sheet = (over = {}) =>
  runInAction(() => {
    replaceState(Object.assign(defaultState(), over));
    migrateAll();
  });
beforeEach(() => {
  sheet({ name: 'Mira', hpMax: 20, hpCurrent: 20, features: [] });
  Object.assign(PARTY, { status: 'on', watch: false, me: 'mira', members: {}, turn: null });
  Object.assign(ui, { charSelect: false, wizard: false, tab: 'spells', toast: null });
  ui.spentTurn.clear();
  FOLLOW.note = null;
  DM.fight = null;
});

describe('what the DM’s device says', () => {
  const member = (id: string, name: string) => addMember(id, { card: normalizeCard({ v: 1, name, init: '+1' })! });
  /** Mira 20, a hidden lich 15, Goblin 10, Dante 5. */
  const fight = () => {
    PARTY.watch = true;
    member('mira', 'Mira');
    member('dante', 'Dante');
    const [mira, dante] = DM.fight!.list.map(c => c.id);
    const lich = addCombatants({ name: 'Lich', init: 15, side: 'enemy', hidden: true })[0];
    addCombatants({ name: 'Goblin', init: 10, side: 'enemy' });
    const by = Object.fromEntries(DM.fight!.list.map(c => [c.id, c]));
    by[mira].init = 20;
    by[dante].init = 5;
    DM.fight!.list = [...DM.fight!.list].sort((a, b) => (b.init ?? 0) - (a.init ?? 0));
    return lich;
  };
  it('counts each player’s own turns, and names only the player who is acting', () => {
    const lich = fight();
    expect(dmTurn()).toBe(null);
    startFight();
    expect(dmTurn()).toEqual({ f: DM.fight!.id, now: 'mira', at: { mira: { r: 1, i: 20 }, dante: { r: 0, i: 5 } } });
    // While somebody they don't know of acts, nothing at all changes on their side.
    const before = dmTurn();
    nextTurn();
    expect(DM.fight!.active).toBe(lich);
    expect(dmTurn()).toEqual(before);
    nextTurn();
    expect(dmTurn()!.now).toBe('');
    nextTurn();
    expect(dmTurn()).toMatchObject({ now: 'dante', at: { mira: { r: 1 }, dante: { r: 1 } } });
    nextTurn();
    expect(dmTurn()).toMatchObject({ now: 'mira', at: { mira: { r: 2 }, dante: { r: 1 } } });
    prevTurn();
    expect(dmTurn()).toMatchObject({ now: 'dante', at: { mira: { r: 1 }, dante: { r: 1 } } });
    expect(JSON.stringify(dmTurn())).not.toMatch(/Lich|Goblin|Mira/);
    setHidden(lich, false);
    prevTurn();
    prevTurn();
    expect(dmTurn()!.now).toBe('');
    damage(lich, 1);
    clearFight();
    expect(dmTurn()).toBe(null);
  });
  it('is checked on arrival', () => {
    expect(normalizeTurn({ f: 'a', now: 4, at: { x: { r: 2, i: 'no' }, y: 'no', z: { r: -3 } } })).toEqual({
      f: 'a',
      now: '',
      at: { x: { r: 2, i: null }, z: { r: 0, i: null } },
    });
    expect([normalizeTurn(null), normalizeTurn({ now: 'x' })]).toEqual([null, null]);
    expect(normalizeTurn({ f: 'a', end: true })).toEqual({ f: 'a', end: true, now: '', at: {} });
  });
});

describe('the player’s clock', () => {
  const hear = (r: number, now = '', f = 'f1', i: number | null = 14) => {
    PARTY.turn = { f, now, at: { mira: { r, i } } };
    follow();
  };
  const rage = () =>
    S.features.push({ title: 'Rage', desc: '', toggle: true, on: true, rounds: 2, uses: 0, used: 0 } as never);

  it('starts with the fight, wakes on her turn, and ends with the fight', () => {
    hear(0);
    expect(S.encounter).toMatchObject({ round: 0, init: 14, dm: { f: 'f1', r: 0 } });
    expect([dmRuns(), myTurn(), ui.toast]).toEqual([true, false, null]);
    ui.spentTurn.add('reaction');
    hear(1, 'mira');
    expect([S.encounter!.round, ui.spentTurn.size, myTurn()]).toEqual([1, 0, true]);
    expect(ui.toast!.msg).toBe('Your turn — round 1.');
    // Her turn ends; what she used stays used until the next one.
    ui.spentTurn.add('action');
    hear(1, 'dante');
    expect([ui.spentTurn.size, myTurn()]).toEqual([1, false]);
    PARTY.turn = { f: 'f1', end: true, now: '', at: {} };
    follow();
    expect([S.encounter, ui.spentTurn.size]).toEqual([null, 0]);
  });

  it('runs out what has run out, once, however often the same turn arrives', () => {
    rage();
    S.states.push({ id: 's1', name: 'Poisoned', dur: 2 } as never);
    hear(1, 'mira');
    expect(timers().map(t => [t.name, t.left])).toEqual([
      ['Rage', 2],
      ['Poisoned', 2],
    ]);
    hear(2, 'mira');
    hear(2, 'mira');
    hear(1, 'dante');
    expect(noteText(FOLLOW.note!)).toMatch(/went back/);
    hear(2, 'mira');
    expect([S.encounter!.round, S.states[0].dur, S.features[0].on]).toEqual([2, 1, true]);
    // Two of her turns went by while her tablet slept.
    hear(4, '');
    expect([S.encounter!.round, S.states.length, S.features[0].on]).toEqual([4, 0, false]);
    expect(ui.toast!.msg).toBe('Ended: Rage, Poisoned');
  });

  it('Undo takes the turn back, and it comes again only when the DM passes over it again', () => {
    rage();
    hear(1, 'mira');
    hear(2, 'mira');
    hear(3, 'mira');
    expect(S.features[0].on).toBe(false);
    undoFollowed();
    expect([S.features[0].on, S.encounter!.round]).toEqual([true, 2]);
    hear(3, 'dante');
    expect(S.encounter!.round).toBe(2);
    hear(4, 'mira');
    expect([S.encounter!.round, S.features[0].on]).toEqual([3, false]);
    // The DM's own slip: Next, then Previous, and she takes it back too.
    hear(5, 'mira');
    hear(4, 'dante');
    undoFollowed();
    hear(5, 'mira');
    expect(S.encounter!.round).toBe(4);
  });

  it('goes on by hand while the DM is away, without counting those turns again', () => {
    hear(1, 'mira');
    PARTY.turn = null;
    follow();
    expect([S.encounter!.round, dmRuns()]).toEqual([1, false]);
    myNext();
    hear(2, 'mira');
    expect(S.encounter!.round).toBe(2);
  });

  it('joins late, takes over a clock of her own, and starts afresh for another fight', () => {
    rage();
    startEncounter(9);
    myNext();
    hear(5, 'dante');
    expect([S.encounter!.round, S.encounter!.init, timers()[0].left]).toEqual([5, 14, 2]);
    hear(1, 'mira', 'f2', null);
    expect(S.encounter).toMatchObject({ round: 1, dm: { f: 'f2', r: 1 } });
    expect(timers()[0].left).toBe(2);
  });

  it('leaves the sheet alone when she isn’t in the fight, or is still choosing a hero', () => {
    PARTY.turn = { f: 'f1', now: 'dante', at: { dante: { r: 1, i: 3 } } } as DmTurn;
    follow();
    ui.charSelect = true;
    hear(1, 'mira');
    expect(S.encounter ?? null).toBe(null);
  });
});
