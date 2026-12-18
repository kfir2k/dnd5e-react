// DM Screen: turn order, hit points, undo, and keeping a fight across a reload.
import { configure, runInAction, toJS } from 'mobx';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addCombatants,
  byId,
  clearFight,
  damage,
  endFight,
  giveTemp,
  heal,
  label,
  missingRolls,
  moveCombatant,
  moveTo,
  nextTurn,
  parseNum,
  prevTurn,
  removeCombatant,
  rename,
  rollMissing,
  type Side,
  setGrouped,
  setInit,
  setNotes,
  setNum,
  setOut,
  setSide,
  startFight,
  tiedWith,
  turnAfter,
  undo,
} from '../features/dm/fight';
import { DM, DM_KEY, DM_RESCUE_PREFIX, initDm, parseDm, saveDm } from '../features/dm/store';

configure({ enforceActions: 'never' });

const f = () => DM.fight!;
const add = (name: string, init: number | null = null, side: Side = 'enemy', hp: number | null = null, mod = 0) =>
  addCombatants({ name, init, side, hp, mod })[0];
const order = () => f().list.map(label);
const acting = () => {
  const c = byId(f().active);
  return c && `${f().round}:${label(c)}`;
};
const hp = (id: string) => {
  const c = byId(id)!;
  return [c.hp, c.temp];
};

beforeEach(() => {
  localStorage.clear();
  runInAction(() => {
    DM.fight = null;
    DM.saveError = false;
    DM.damaged = '';
  });
});

describe('order', () => {
  it('sorts by initiative as totals come in, zero and negative ones included, unrolled last', () => {
    add('Ogre', 0);
    add('Slug', -2);
    add('Darcy', 14, 'pc');
    add('Mira', null, 'pc');
    add('Rat', 3);
    expect(order()).toEqual(['Darcy', 'Rat', 'Ogre', 'Slug', 'Mira']);
    setInit(f().list[4].id, -1);
    expect(order()).toEqual(['Darcy', 'Rat', 'Ogre', 'Mira', 'Slug']);
    expect(f().list[4].init).toBe(-2);
  });

  it('keeps ties in the order they came, and lets the DM swap them', () => {
    const a = add('Ann', 12);
    add('Bob', 12);
    expect(order()).toEqual(['Ann', 'Bob']);
    expect(tiedWith(f(), 0, 1)).toBe(true);
    moveCombatant(a, 1);
    expect(order()).toEqual(['Bob', 'Ann']);
    startFight();
    expect(acting()).toBe('1:Bob');
  });

  it('moves to any place at once, as one Undo step, without passing the turn', () => {
    const [a, , , d] = ['Ann', 'Bob', 'Cid', 'Dan'].map((n, i) => add(n, 20 - i));
    startFight();
    moveTo(a, 3);
    expect([order(), acting()]).toEqual([['Bob', 'Cid', 'Dan', 'Ann'], '1:Ann']);
    moveTo(d, 0);
    expect(order()).toEqual(['Dan', 'Bob', 'Cid', 'Ann']);
    moveTo(d, 0);
    moveTo(d, 9);
    undo();
    undo();
    expect(order()).toEqual(['Ann', 'Bob', 'Cid', 'Dan']);
  });

  it('gives same-named creatures stable ids and letters that never reshuffle', () => {
    const ids = addCombatants({ name: 'Wolf', side: 'enemy', count: 3 });
    expect(new Set(ids).size).toBe(3);
    expect(order()).toEqual(['Wolf A', 'Wolf B', 'Wolf C']);
    removeCombatant(ids[1]);
    add('wolf');
    expect(order()).toEqual(['Wolf A', 'Wolf C', 'wolf D']);
    const solo = add('Guard');
    expect(label(byId(solo)!)).toBe('Guard');
    const second = add('Guard');
    expect([label(byId(solo)!), label(byId(second)!)]).toEqual(['Guard A', 'Guard B']);
    rename(second, 'Captain');
    expect(label(byId(second)!)).toBe('Captain');
  });

  it('reads typed numbers strictly', () => {
    expect(['7', ' -3 ', '+4', '−2', '0'].map(parseNum)).toEqual([7, -3, 4, -2, 0]);
    expect(['', 'abc', '1.5', '1d6', '-'].map(parseNum)).toEqual([null, null, null, null, null]);
  });
});

describe('rolling for the DM', () => {
  it('rolls only missing totals, never a player, and never one already there', () => {
    const zero = add('Zombie', 0, 'enemy', null, 3);
    const pc = add('Cassian', null, 'pc');
    const goblin = add('Goblin', null, 'enemy', null, 2);
    const ogre = add('Ogre', null, 'neutral', null, -1);
    expect(missingRolls(f()).length).toBe(2);
    const dice = [10, 1];
    rollMissing(undefined, () => dice.shift()!);
    expect([zero, pc, goblin, ogre].map(id => byId(id)!.init)).toEqual([0, null, 12, 0]);
    rollMissing(undefined, () => 20);
    expect(byId(goblin)!.init).toBe(12);
    const last = f().log.filter(e => e.kind === 'roll');
    expect(last.map(e => [e.who, e.die, e.mod, e.to])).toEqual([
      ['Goblin', 10, 2, 12],
      ['Ogre', 1, -1, 0],
    ]);
  });

  it('a group rolls once and moves together', () => {
    const wolves = addCombatants({ name: 'Wolf', side: 'enemy', count: 3, mod: 2, grouped: true });
    const die = vi.fn(() => 13);
    rollMissing(undefined, die);
    expect(die).toHaveBeenCalledTimes(1);
    expect(wolves.map(id => byId(id)!.init)).toEqual([15, 15, 15]);
    add('Mira', 16, 'pc');
    setInit(wolves[0], 18);
    expect(order()).toEqual(['Wolf A', 'Wolf B', 'Wolf C', 'Mira']);
    setGrouped(wolves[0], false);
    setInit(wolves[0], 2);
    expect(order()).toEqual(['Wolf B', 'Wolf C', 'Mira', 'Wolf A']);
    setGrouped(wolves[1], true);
    expect(wolves.map(id => byId(id)!.init)).toEqual([18, 18, 18]);
  });
});

describe('turns', () => {
  it('crosses the round boundary both ways and stops at the very first turn', () => {
    add('Ann', 20);
    add('Bob', 10);
    expect(nextTurn()).toBe(false); // not started
    startFight();
    expect(acting()).toBe('1:Ann');
    expect(prevTurn()).toBe(false);
    nextTurn();
    nextTurn();
    expect(acting()).toBe('2:Ann');
    prevTurn();
    expect(acting()).toBe('1:Bob');
    prevTurn();
    expect(acting()).toBe('1:Ann');
  });

  it('skips the defeated, keeps downed player characters', () => {
    add('Ann', 20, 'pc', 10);
    const wolf = add('Wolf', 15, 'enemy', 5);
    const cassian = add('Cassian', 10, 'pc', 8);
    startFight();
    damage(wolf, 50);
    damage(cassian, 50);
    expect([byId(wolf)!.out, byId(cassian)!.out]).toEqual([true, false]);
    expect(hp(wolf)).toEqual([0, 0]);
    nextTurn();
    expect(acting()).toBe('1:Cassian');
    prevTurn();
    expect(acting()).toBe('1:Ann');
    heal(wolf, 3);
    expect(byId(wolf)!.out).toBe(false);
    nextTurn();
    expect(acting()).toBe('1:Wolf');
  });

  it('a creature defeated on its own turn does not cost the next one theirs', () => {
    const a = add('Ann', 20, 'enemy', 5);
    add('Bob', 10);
    add('Cid', 5);
    startFight();
    damage(a, 5);
    expect(acting()).toBe('1:Ann');
    nextTurn();
    expect(acting()).toBe('1:Bob');
  });

  it('reordering and arrivals leave the turn where it is', () => {
    add('Ann', 20);
    const b = add('Bob', 10);
    add('Cid', 5);
    startFight();
    nextTurn();
    moveCombatant(b, 1);
    expect(order()).toEqual(['Ann', 'Cid', 'Bob']);
    expect(acting()).toBe('1:Bob');
    add('Early', 30);
    add('Late', null);
    expect(order()).toEqual(['Early', 'Ann', 'Cid', 'Bob', 'Late']);
    expect(acting()).toBe('1:Bob');
    nextTurn();
    expect(acting()).toBe('1:Late');
    nextTurn();
    expect(acting()).toBe('2:Early');
  });

  it('removing whoever is acting passes the turn on, over the round boundary too', () => {
    add('Ann', 20);
    const b = add('Bob', 10);
    const c = add('Cid', 5);
    startFight();
    nextTurn();
    removeCombatant(b);
    expect(acting()).toBe('1:Cid');
    removeCombatant(c);
    expect(acting()).toBe('2:Ann');
    undo();
    expect(acting()).toBe('1:Cid');
  });

  it('survives an empty order and one where nobody can act', () => {
    const a = add('Ann', 20, 'enemy', 5);
    startFight();
    removeCombatant(a);
    expect([f().active, f().round, f().started]).toEqual([null, 1, true]);
    expect([nextTurn(), prevTurn()]).toEqual([false, false]);
    const b = add('Bob', 3, 'enemy', 4);
    expect(acting()).toBe('1:Bob');
    setOut(b, true);
    expect(nextTurn()).toBe(false);
    expect(turnAfter(f(), f().active)).toBe(null);
    add('Cid', 1);
    nextTurn();
    expect(acting()).toBe('1:Cid');
  });

  it('a lone combatant acts every round', () => {
    add('Ann', 20);
    startFight();
    nextTurn();
    nextTurn();
    expect(acting()).toBe('3:Ann');
  });
});

describe('hit points', () => {
  it('takes temporary HP first and stays between 0 and the maximum', () => {
    const w = add('Wolf', 1, 'pc', 37);
    giveTemp(w, 5);
    damage(w, 8);
    expect(hp(w)).toEqual([34, 0]);
    heal(w, 99);
    expect(hp(w)).toEqual([37, 0]);
    damage(w, 999);
    expect(hp(w)).toEqual([0, 0]);
    const e = f().log.find(x => x.kind === 'damage')!;
    expect([e.n, e.from, e.to, e.tempFrom, e.tempTo]).toEqual([8, 37, 34, 5, 0]);
  });

  it('temporary HP keep the higher amount; no change leaves no trace', () => {
    const w = add('Wolf', 1, 'enemy', 10);
    giveTemp(w, 8);
    const steps = f().undo.length;
    giveTemp(w, 5);
    damage(w, 0);
    heal(w, 4); // already full
    damage(w, -3);
    expect(hp(w)).toEqual([10, 8]);
    expect(f().undo.length).toBe(steps);
  });

  it('counts damage while the HP is unknown, then takes it off', () => {
    const t = add('Thug', 1);
    damage(t, 7);
    damage(t, 4);
    heal(t, 1);
    expect([byId(t)!.hp, byId(t)!.taken]).toEqual([null, 10]);
    setNum(t, 'hpMax', 32);
    expect([byId(t)!.hp, byId(t)!.hpMax, byId(t)!.taken]).toEqual([22, 32, 0]);
    expect(byId(t)!.ac).toBe(null);
  });

  it('corrects values by hand within limits', () => {
    const w = add('Wolf', 1, 'enemy', 37);
    setNum(w, 'hpMax', 47); // a typo fixed before anyone hit it
    expect(hp(w)[0]).toBe(47);
    setNum(w, 'hp', 60);
    expect(hp(w)[0]).toBe(47);
    damage(w, 7);
    setNum(w, 'hpMax', 30);
    expect(hp(w)[0]).toBe(30);
    setNum(w, 'hp', 0);
    expect(byId(w)!.out).toBe(true);
    setNum(w, 'hp', 4);
    expect(byId(w)!.out).toBe(false);
  });
});

describe('undo', () => {
  it('takes back the edit, never the turn', () => {
    add('Ann', 20);
    const w = add('Wolf', 10, 'enemy', 37);
    startFight();
    expect(undo()).toBe(false); // preparation is not unpicked from inside the fight
    damage(w, 18);
    nextTurn();
    undo();
    expect(hp(w)).toEqual([37, 0]);
    expect(acting()).toBe('1:Wolf');
    expect(f().log.at(-1)!.undone).toBe(true);
  });

  it('keeps notes typed since, and unwinds edits last to first', () => {
    const w = add('Wolf', 10, 'enemy', 37);
    const b = add('Bob', 4);
    damage(w, 5);
    setNotes(w, 'limping');
    setInit(b, 30);
    removeCombatant(w);
    expect(order()).toEqual(['Bob']);
    undo();
    expect([order(), byId(w)!.notes]).toEqual([['Bob', 'Wolf'], 'limping']);
    undo();
    expect(order()).toEqual(['Wolf', 'Bob']);
    undo();
    expect([hp(w)[0], byId(w)!.notes]).toEqual([37, 'limping']);
  });

  it('an arrival taken back while it was acting passes the turn on', () => {
    add('Ann', 20);
    add('Bob', 5);
    startFight();
    add('Cid', 10);
    nextTurn();
    expect(acting()).toBe('1:Cid');
    undo();
    expect([order(), acting()]).toEqual([['Ann', 'Bob'], '1:Bob']);
  });

  it('a group roll is one step, side and letters included', () => {
    const [a] = addCombatants({ name: 'Wolf', side: 'enemy', count: 2, grouped: true });
    rollMissing();
    setSide(a, 'ally');
    undo();
    expect(byId(a)!.side).toBe('enemy');
    undo();
    expect(f().list.map(c => c.init)).toEqual([null, null]);
    undo();
    expect(f().list.length).toBe(0);
  });
});

describe('the end', () => {
  it('keeps the party for the next fight and clears the rest', () => {
    const pc = add('Darcy', 12, 'pc', 40);
    const wolf = add('Wolf', 10, 'enemy', 37);
    startFight();
    damage(pc, 9);
    removeCombatant(wolf);
    const left = endFight();
    expect(left).toContain(wolf);
    expect(left).not.toContain(pc);
    expect([f().started, f().log.length, f().undo.length]).toEqual([false, 0, 0]);
    expect(f().list.map(c => [c.id, c.init, c.hp])).toEqual([[pc, null, 31]]);
    clearFight();
    expect(DM.fight).toBe(null);
  });
});

describe('storage', () => {
  it('writes nothing until there is a fight, and only ever its own key', () => {
    saveDm();
    expect(localStorage.length).toBe(0);
    add('Ann');
    saveDm();
    expect(Object.keys(localStorage)).toEqual([DM_KEY]);
  });

  it('brings back exactly the same fight: order, actor, round, HP, log and undo', () => {
    add('Ann', 20, 'pc', 30);
    const w = add('Wolf', 10, 'enemy', 37);
    add('Rat', null);
    startFight();
    nextTurn();
    damage(w, 18);
    expect(saveDm()).toBe(true);
    const before = toJS(f());
    const raw = localStorage.getItem(DM_KEY)!;
    expect(JSON.parse(raw).v).toBe(1);
    DM.fight = parseDm(raw);
    expect(toJS(f())).toEqual(before);
    undo();
    expect(hp(w)).toEqual([37, 0]);
  });

  it('says so when the browser refuses to store it, and recovers', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    add('Ann');
    expect(saveDm()).toBe(false);
    expect(DM.saveError).toBe(true);
    spy.mockRestore();
    expect(saveDm()).toBe(true);
    expect(DM.saveError).toBe(false);
  });

  it('repairs fields and refuses what it cannot read', () => {
    const got = parseDm(
      JSON.stringify({
        v: 1,
        fight: {
          started: true,
          round: 4,
          active: 'gone',
          list: [{ id: 'a', name: 'Ann', side: 'dragon', hp: 'x', init: -3 }, { name: 'no id' }, null],
        },
      }),
    )!;
    expect([got.round, got.active, got.list.length]).toEqual([4, 'a', 1]);
    expect([got.list[0].side, got.list[0].hp, got.list[0].init]).toEqual(['enemy', null, -3]);
    expect(() => parseDm('{"v":2,"fight":null}')).toThrow();
    expect(() => parseDm('nonsense')).toThrow();
  });

  it('sets a damaged save aside at boot instead of overwriting it', () => {
    localStorage.setItem(DM_KEY, '{broken');
    initDm();
    expect(DM.damaged).toBe('{broken');
    const kept = Object.keys(localStorage).filter(k => k.startsWith(DM_RESCUE_PREFIX));
    expect(kept.map(k => localStorage.getItem(k))).toEqual(['{broken']);
    // From here on every change is written at once.
    const id = add('Ann', 5, 'pc', 9);
    damage(id, 4);
    expect(parseDm(localStorage.getItem(DM_KEY)!)!.list[0].hp).toBe(5);
  });
});
