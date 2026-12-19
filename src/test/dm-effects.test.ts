// DM Screen, parts 04 and 05: monsters, saved encounters, effects that run out, and questions that are asked once.
import fs from 'node:fs';
import { configure, runInAction, toJS } from 'mobx';
import { beforeEach, describe, expect, it } from 'vitest';
import { MONSTERS } from '../data/monsters';
import { average, readDice, roll } from '../features/dm/dice';
import {
  addFx,
  answerConc,
  answerDamage,
  answerDeath,
  answerSave,
  CONC_DC,
  dismissAsk,
  effectsOn,
  endFx,
  laterAsk,
  type NewFx,
  openAsks,
  running,
} from '../features/dm/effects';
import {
  addCombatants,
  byId,
  damage,
  endFight,
  label,
  moveCombatant,
  nextTurn,
  prevTurn,
  removeCombatant,
  type Side,
  setHidden,
  setNum,
  setOut,
  setStat,
  startFight,
  undo,
} from '../features/dm/fight';
import {
  addMonster,
  cloneMonster,
  countOf,
  crText,
  deleteEncounter,
  deleteMonster,
  dropMonster,
  duplicateEncounter,
  findMonsters,
  loadEncounter,
  quickPicks,
  readCr,
  renameEncounter,
  saveEncounter,
  saveMonster,
  sides,
  toggleFav,
  wouldLose,
} from '../features/dm/library';
import { DM, DM_KEY, LIB, LIB_KEY, parseDm, parseLib, saveDm } from '../features/dm/store';

configure({ enforceActions: 'never' });

const f = () => DM.fight!;
const add = (name: string, init: number | null = null, side: Side = 'enemy', hp: number | null = null) =>
  addCombatants({ name, init, side, hp })[0];
const mon = (id: string) => MONSTERS.find(m => m.id === id)!;
const acting = () => `${f().round}:${label(byId(f().active)!)}`;
const asks = () => openAsks(f()).map(a => `${a.kind} ${byId(a.who)?.name ?? ''}`.trim());
const hand = { at: 'hand' as const, who: '', init: 0, n: 1 };
const fx = (o: Partial<NewFx>) => {
  addFx({
    kind: 'effect',
    name: 'X',
    note: '',
    source: '',
    targets: [],
    conc: false,
    shared: true,
    end: hand,
    tick: null,
    ...o,
  });
  return f().fx.at(-1)!.id;
};
const tick = (o: Partial<NonNullable<NewFx['tick']>>): NonNullable<NewFx['tick']> => ({
  at: 'end',
  who: 'target',
  init: 0,
  what: 'save',
  ab: 'con',
  dc: 13,
  dice: '',
  type: '',
  ...o,
});
const on = (id: string) => running(f().fx.find(e => e.id === id)!);
const reload = () => {
  saveDm();
  DM.fight = parseDm(localStorage.getItem(DM_KEY)!);
};

beforeEach(() => {
  localStorage.clear();
  runInAction(() => {
    DM.fight = null;
    DM.absent = [];
    LIB.encounters = [];
    LIB.monsters = [];
    LIB.favs = [];
    LIB.recent = [];
  });
});

describe('the monster data', () => {
  it('has every monster of the SRD once, each agreeing with itself', () => {
    expect(MONSTERS.length).toBe(334);
    expect(new Set(MONSTERS.map(m => m.id)).size).toBe(334);
    expect(MONSTERS.filter(m => !m.actions.length).map(m => m.id)).toEqual([
      'frog',
      'sea-horse',
      'shrieker',
      'vampire-mist',
    ]);
    for (const m of MONSTERS) {
      expect(average(m.hpDice!), `${m.n} hit dice`).toBe(m.hp);
      expect(m.ab.length).toBe(6);
      for (const a of m.actions) {
        const hit = /Attack: ([+-]\d+) to hit/.exec(a.d);
        if (hit) expect(a.hit, `${m.n} ${a.n}`).toBe(Number(hit[1]));
        for (const d of a.dmg ?? []) {
          const dice = d.d.includes('d') ? ` \\(${d.d.replace(/([+-])/, ' ?\\$1 ?')}\\)` : '';
          expect(a.d, `${m.n} ${a.n}`).toMatch(new RegExp(`\\b${average(d.d)}${dice} (magical )?${d.t} damage`));
        }
      }
    }
  });
  it('has a picture and a face for each, small enough to carry', () => {
    for (const m of MONSTERS) {
      const size = (f: string) => fs.statSync(`public/monster-art/${f}.webp`).size;
      expect(size(m.art!), m.n).toBeLessThan(120_000);
      expect(size(`${m.art}-face`), m.n).toBeLessThan(12_000);
    }
  });
  it('spells out a few by hand, as printed in the SRD', () => {
    expect([mon('dire-wolf').ac, mon('dire-wolf').hp, mon('dire-wolf').cr]).toEqual([14, 37, 1]);
    expect([mon('wight').ac, mon('wight').hp, mon('wight').cr]).toEqual([14, 45, 3]);
    expect(mon('cult-fanatic').hp).toBe(33);
    const hit = (id: string, n: string) => mon(id).actions.find(a => a.n === n)!.hit;
    expect([hit('purple-worm', 'Bite'), hit('gynosphinx', 'Claw'), hit('brown-bear', 'Claws')]).toEqual([14, 8, 6]);
    expect([mon('azer').ac, mon('azer').acNote]).toEqual([17, 'natural armor, shield']);
    expect(mon('air-elemental').speed).toBe('fly 90 ft. (hover)');
    expect(mon('cat').actions[0].dmg).toEqual([{ d: '1', t: 'slashing' }]);
    expect([mon('tarrasque').hp, mon('tarrasque').cr, mon('tarrasque').legendary!.length]).toEqual([676, 30, 3]);
    expect(mon('adult-gold-dragon').actions.at(-1)!.n).toBe('Change Shape');
    expect(mon('wight').actions.map(a => a.n)).toEqual(['Multiattack', 'Life Drain', 'Longsword', 'Longbow']);
    expect(mon('giant-spider').actions[0].dmg).toEqual([
      { d: '1d8+3', t: 'piercing' },
      { d: '2d8', t: 'poison', save: true },
    ]);
  });
});

describe('finding monsters', () => {
  const names = (q: string, type = '', cr = '') => findMonsters(MONSTERS, q, type, cr).map(m => m.n);
  it('by name, type and challenge rating, fractions included', () => {
    // What begins with the word first, then the rest.
    expect(names('wolf')).toEqual([
      'Wolf',
      'Dire Wolf',
      'Giant Wolf Spider',
      'Werewolf, Human Form',
      'Werewolf, Hybrid Form',
      'Werewolf, Wolf Form',
      'Winter Wolf',
    ]);
    expect(names('undead', '', '3-4')).toEqual(['Ghost', 'Mummy', 'Wight']);
    expect(names('wyrmling', 'dragon').length).toBe(10);
    expect(names('swarm').every(n => n.startsWith('Swarm of'))).toBe(true);
    expect(names('', 'giant', '0-2')).toEqual(['Ogre']);
    expect(findMonsters(MONSTERS, '', '', '1/4').every(m => m.cr === 0.25)).toBe(true);
    expect(names('beholder')).toEqual([]);
  });
  it('keeps the DM’s favourites first, alone when asked, and through a reload', () => {
    toggleFav('wight');
    toggleFav('zombie');
    toggleFav('ogre');
    toggleFav('ogre'); // and off again
    const favs = new Set(LIB.favs);
    const found = (q: string, only = false) => findMonsters(MONSTERS, q, '', '', favs, only).map(m => m.n);
    expect(found('').slice(0, 3)).toEqual(['Wight', 'Zombie', 'Aboleth']);
    expect(found('', true)).toEqual(['Wight', 'Zombie']);
    expect(found('zom')).toEqual(['Zombie', 'Ogre Zombie']);
    expect(found('ogre', true)).toEqual([]);
    saveDm();
    expect(parseLib(localStorage.getItem(LIB_KEY)!).favs).toEqual(['wight', 'zombie']);
    // One's own monster, deleted, is no favourite any more.
    const own = { ...cloneMonster(mon('goblin')), n: 'Gate goblin' };
    saveMonster(own);
    toggleFav(own.id);
    deleteMonster(own.id);
    expect(LIB.favs).toEqual(['wight', 'zombie']);
  });
  it('keeps the monsters used lately on the shelf, after the favourites, and through a reload', () => {
    toggleFav('zombie');
    addMonster(mon('goblin'));
    addMonster(mon('wight'));
    addMonster(mon('goblin')); // again: moves to the front, once
    addMonster(mon('zombie'));
    expect(LIB.recent).toEqual(['zombie', 'goblin', 'wight']);
    expect(quickPicks(MONSTERS).map(m => m.n)).toEqual(['Zombie', 'Goblin', 'Wight']);
    for (const m of MONSTERS.slice(0, 12)) addMonster(m);
    expect(LIB.recent.length).toBe(8);
    saveDm();
    expect(parseLib(localStorage.getItem(LIB_KEY)!).recent).toEqual(toJS(LIB.recent));
    // A library saved before the shelf existed reads as an empty one.
    expect(parseLib(JSON.stringify({ v: 1, encounters: [], monsters: [] })).recent).toEqual([]);
  });
  it('reads challenge ratings as typed', () => {
    expect(['1/8', '0.5', 'CR 2', '1/2 - 3', '3–1'].map(readCr)).toEqual([
      [0.125, 0.125],
      [0.5, 0.5],
      [2, 2],
      [0.5, 3],
      [1, 3],
    ]);
    expect(['x', '1/0', '1-2-3', ''].map(readCr)).toEqual([null, null, null, null]);
    expect([0.125, 0.25, 0.5, 4].map(crText)).toEqual(['1/8', '1/4', '1/2', '4']);
  });
});

describe('dice', () => {
  it('reads, averages and rolls', () => {
    expect(readDice('2d6 + 3')).toEqual({ dice: [[2, 6]], flat: 3 });
    expect([average('2d10+6'), average('16d6'), average('5'), average('nope')]).toEqual([17, 56, 5, 0]);
    const top = () => 0.999;
    expect([roll('2d6+3', false, top), roll('2d6+3', true, top), roll('1d4-6', false, () => 0)]).toEqual([15, 27, 0]);
  });
});

describe('monsters in a fight', () => {
  it('adds and counts them one by one, with their own HP', () => {
    addMonster(mon('dire-wolf'));
    addMonster(mon('dire-wolf'));
    addMonster(mon('wight'), 1, true);
    expect(f().list.map(label)).toEqual(['Dire Wolf A', 'Dire Wolf B', 'Wight']);
    expect(f().list.map(c => [c.ac, c.hp, c.mod, c.hidden])).toEqual([
      [14, 37, 2, false],
      [14, 37, 2, false],
      [14, 45, 2, true],
    ]);
    expect([countOf(f(), 'dire-wolf'), sides(f().list).foes]).toEqual([2, 3]);
    expect(Object.keys(f().stats)).toEqual(['dire-wolf', 'wight']);
    dropMonster('dire-wolf');
    expect(f().list.map(label)).toEqual(['Dire Wolf A', 'Wight']);
  });
  it('changes one creature without touching its twin or the library', () => {
    const [a, b] = addCombatants({ name: 'Dire Wolf', side: 'enemy', monster: mon('dire-wolf'), count: 2 });
    setStat(a, { ...mon('dire-wolf'), ac: 17, hp: 60 });
    expect([byId(a)!.ac, byId(a)!.hp, byId(b)!.ac, byId(b)!.hp]).toEqual([17, 60, 14, 37]);
    expect(f().stats[byId(b)!.stat].ac).toBe(14);
    expect(countOf(f(), 'dire-wolf')).toBe(2);
    undo();
    expect([byId(a)!.ac, byId(a)!.hp, f().stats[byId(a)!.stat].ac]).toEqual([14, 37, 14]);
  });
  it('keeps the DM’s own monsters in the library', () => {
    const m = { ...cloneMonster(mon('goblin')), n: 'Gate goblin', hp: 12 };
    saveMonster(m);
    saveMonster({ ...m, hp: 15 });
    expect(LIB.monsters.map(x => [x.n, x.hp, x.custom])).toEqual([['Gate goblin', 15, true]]);
    saveDm();
    expect(parseLib(localStorage.getItem(LIB_KEY)!).monsters).toEqual(toJS(LIB.monsters));
    expect(mon('goblin').hp).toBe(7);
  });
});

describe('saved encounters', () => {
  function oldMill() {
    for (const n of ['Cassian', 'Darcy', 'Dante', 'Mira']) add(n, null, 'pc', 40);
    addMonster(mon('dire-wolf'), 2);
    addMonster(mon('wight'), 1, true);
    f().name = 'Old Mill Ambush';
    f().tactics = 'Wolves go for Mira';
    return saveEncounter(true);
  }
  it('starts a fresh copy each time and leaves the template alone', () => {
    const id = oldMill();
    const template = JSON.stringify(LIB.encounters[0]);
    const wolf = f().list.find(c => c.tag === 'A')!.id;
    startFight();
    damage(wolf, 18);
    setHidden(f().list.find(c => c.name === 'Wight')!.id, false);
    expect(
      f()
        .list.filter(c => c.name === 'Dire Wolf')
        .map(c => c.hp),
    ).toEqual([19, 37]);
    expect(JSON.stringify(LIB.encounters[0])).toBe(template);
    expect(wouldLose()).toBe(true);

    damage(f().list.find(c => c.name === 'Darcy')!.id, 5);
    loadEncounter(id);
    expect(f().started).toBe(false);
    expect(f().list.map(label)).toEqual(['Cassian', 'Darcy', 'Dante', 'Mira', 'Dire Wolf A', 'Dire Wolf B', 'Wight']);
    expect(
      f()
        .list.filter(c => c.side === 'enemy')
        .map(c => [c.hp, c.hidden]),
    ).toEqual([
      [37, false],
      [37, false],
      [45, true],
    ]);
    // The party is the one at the table: not doubled, and not healed behind their backs.
    expect(f().list.find(c => c.name === 'Darcy')!.hp).toBe(35);
    expect(f().tactics).toBe('Wolves go for Mira');
    expect(f().list.some(c => c.id === wolf)).toBe(false);
    expect(JSON.stringify(LIB.encounters[0])).toBe(template);
  });
  it('saves over, renames, duplicates and deletes', () => {
    const id = oldMill();
    addMonster(mon('zombie'));
    saveEncounter(false);
    expect([LIB.encounters.length, sides(LIB.encounters[0].list).foes]).toEqual([1, 4]);
    duplicateEncounter(id);
    renameEncounter(LIB.encounters[1].id, 'Second night');
    expect(LIB.encounters.map(e => e.name)).toEqual(['Old Mill Ambush', 'Second night']);
    const ids = LIB.encounters.flatMap(e => e.list.map(c => c.id));
    expect(new Set(ids).size).toBe(ids.length);
    deleteEncounter(id);
    expect([LIB.encounters.map(e => e.name), f().tpl]).toEqual([['Second night'], '']);
    saveDm();
    expect(parseLib(localStorage.getItem(LIB_KEY)!).encounters).toEqual(toJS(LIB.encounters));
  });
  it('ending a fight leaves the library', () => {
    oldMill();
    startFight();
    endFight();
    expect(LIB.encounters.length).toBe(1);
  });
});

describe('effects run out at the right moment', () => {
  let darcy = '';
  let wolfB = '';
  let cassian = '';
  beforeEach(() => {
    cassian = add('Cassian', 20, 'pc', 50);
    darcy = add('Darcy', 15, 'pc', 30);
    add('Wolf A', 12, 'enemy', 37);
    wolfB = add('Wolf B', 10, 'enemy', 37);
    startFight();
  });

  it('the end of Darcy’s next turn, even after the order is changed', () => {
    nextTurn(); // Darcy casts it on her own turn: that turn's end doesn't count
    const id = fx({ name: 'Held', targets: [wolfB], source: darcy, end: { at: 'end', who: darcy, init: 0, n: 1 } });
    nextTurn();
    expect(on(id)).toBe(true);
    moveCombatant(darcy, 1);
    moveCombatant(darcy, 1); // now last
    nextTurn();
    nextTurn();
    // Moved behind the one acting, she really does get another turn in round 1: that is her next one.
    expect([acting(), on(id)]).toEqual(['1:Darcy', true]);
    nextTurn();
    expect(on(id)).toBe(false);
    expect(effectsOn(f(), wolfB)).toEqual([]);
    expect(f().log.at(-1)).toMatchObject({ kind: 'fx', who: 'Wolf B', what: 'Held' });
  });

  it('…and the same when the change doesn’t give her an extra turn', () => {
    nextTurn();
    const id = fx({ name: 'Held', targets: [wolfB], source: darcy, end: { at: 'end', who: darcy, init: 0, n: 1 } });
    moveCombatant(darcy, -1); // first from now on, while still acting
    for (let i = 0; i < 4; i++) nextTurn();
    expect([acting(), on(id)]).toEqual(['2:Darcy', true]);
    nextTurn();
    expect(on(id)).toBe(false);
  });

  it('start of a turn, rounds, and an initiative count', () => {
    const start = fx({ targets: [wolfB], end: { at: 'start', who: wolfB, init: 0, n: 1 } });
    const rounds = fx({ targets: [wolfB], end: { at: 'round', who: '', init: 0, n: 2 } });
    const count = fx({ targets: [wolfB], end: { at: 'init', who: '', init: 13, n: 1 } });
    nextTurn(); // Darcy, 15
    expect([start, rounds, count].map(on)).toEqual([true, true, true]);
    nextTurn(); // Wolf A, 12: 13 has gone by
    expect([start, rounds, count].map(on)).toEqual([true, true, false]);
    nextTurn(); // Wolf B
    expect([start, rounds, count].map(on)).toEqual([false, true, false]);
    nextTurn(); // round 2
    expect(on(rounds)).toBe(true);
    for (let i = 0; i < 4; i++) nextTurn(); // round 3
    expect([f().round, on(rounds)]).toEqual([3, false]);
  });

  it('the turn of someone who is out still goes by', () => {
    const id = fx({ targets: [cassian], end: { at: 'end', who: wolfB, init: 0, n: 1 } });
    setOut(wolfB, true);
    nextTurn();
    nextTurn();
    nextTurn();
    expect([acting(), on(id)]).toEqual(['2:Cassian', false]);
  });

  it('going back revives it; going on again ends it once; a reload changes nothing', () => {
    const id = fx({ targets: [wolfB], end: { at: 'end', who: cassian, init: 0, n: 1 } });
    for (let i = 0; i < 4; i++) nextTurn(); // made on his own turn, so it lasts through his next
    reload();
    nextTurn();
    expect(on(id)).toBe(false);
    prevTurn();
    expect([acting(), on(id)]).toEqual(['2:Cassian', true]);
    reload();
    nextTurn();
    prevTurn();
    nextTurn();
    expect(on(id)).toBe(false);
    expect(f().fx[0].seen.length).toBe(1);
  });

  it('a moment gone back over doesn’t count for an effect that came later', () => {
    nextTurn();
    const id = fx({ targets: [wolfB], end: { at: 'end', who: cassian, init: 0, n: 1 } });
    prevTurn(); // a look back at Cassian's turn…
    nextTurn(); // …is not the end of his next one
    expect(on(id)).toBe(true);
    for (let i = 0; i < 4; i++) nextTurn();
    expect([acting(), on(id)]).toEqual(['2:Darcy', false]);
  });

  it('removing the one whose turn it waits for leaves it on rounds; removing its only target ends it', () => {
    const a = fx({ targets: [cassian], end: { at: 'end', who: wolfB, init: 0, n: 1 } });
    const b = fx({ name: 'Y', targets: [wolfB] });
    removeCombatant(wolfB);
    expect([on(a), on(b)]).toEqual([true, false]);
    undo();
    expect([on(a), on(b), f().fx[0].end.who]).toEqual([true, true, wolfB]);
    removeCombatant(wolfB);
    for (let i = 0; i < 3; i++) nextTurn();
    expect(on(a)).toBe(false);
  });

  it('before the fight, a number of rounds is counted from its start', () => {
    endFight();
    const x = add('Ann', 20, 'pc', 10);
    const id = fx({ targets: [x], end: { at: 'round', who: '', init: 0, n: 1 } });
    startFight();
    expect(on(id)).toBe(true);
  });
});

describe('questions', () => {
  let cassian = '';
  let darcy = '';
  let wolf = '';
  beforeEach(() => {
    cassian = add('Cassian', 20, 'pc', 50);
    darcy = add('Darcy', 15, 'pc', 30);
    wolf = add('Wolf', 10, 'enemy', 37);
    startFight();
  });

  it('a werewolf check on Cassian’s turn, every turn or once', () => {
    fx({
      kind: 'reminder',
      name: 'Werewolf check',
      tick: tick({ at: 'start', who: cassian, what: 'note', dc: null, ab: '' }),
    });
    fx({ kind: 'reminder', name: 'The bell tolls', end: { at: 'round', who: '', init: 0, n: 1 } });
    nextTurn();
    nextTurn();
    expect(asks()).toEqual([]);
    nextTurn();
    expect(openAsks(f()).map(a => a.text)).toEqual(['The bell tolls', 'Werewolf check']);
    expect(asks()[1]).toBe('note Cassian');
    for (let i = 0; i < 3; i++) nextTurn();
    expect(openAsks(f()).map(a => a.text)).toEqual(['The bell tolls', 'Werewolf check', 'Werewolf check']);
  });

  it('ongoing damage hurts once, however often the moment is passed', () => {
    fx({ name: 'Burning', targets: [wolf], tick: tick({ at: 'start', what: 'damage', dice: '2d6', type: 'fire' }) });
    nextTurn();
    nextTurn();
    expect(asks()).toEqual(['damage Wolf']);
    expect(byId(wolf)!.hp).toBe(37); // only asked
    answerDamage(openAsks(f())[0].id, 7);
    expect(byId(wolf)!.hp).toBe(30);
    reload();
    prevTurn();
    nextTurn();
    reload();
    expect([asks(), byId(wolf)!.hp]).toEqual([[], 30]);
    // One Undo takes back the damage and the answer.
    undo();
    expect([asks(), byId(wolf)!.hp]).toEqual([['damage Wolf'], 37]);
    prevTurn(); // never answered: withdrawn, and asked again on the way forward
    expect(asks()).toEqual([]);
    nextTurn();
    expect(asks()).toEqual(['damage Wolf']);
  });

  it('a repeated save frees one target and leaves the others', () => {
    const id = fx({ name: 'Hold Person', targets: [wolf, cassian], source: darcy, conc: true, tick: tick({}) });
    nextTurn();
    expect(asks()).toEqual(['save Cassian']);
    answerSave(openAsks(f())[0].id, true);
    expect([on(id), effectsOn(f(), cassian).length, effectsOn(f(), wolf).length]).toEqual([true, 0, 1]);
    nextTurn();
    nextTurn();
    answerSave(openAsks(f())[0].id, false);
    expect(on(id)).toBe(true);
    for (let i = 0; i < 3; i++) nextTurn();
    answerSave(openAsks(f())[0].id, true);
    expect(on(id)).toBe(false);
  });

  it('doesn’t ask for a save against what has just run out, unless the DM goes back', () => {
    const end = { at: 'end' as const, who: wolf, init: 0, n: 1 };
    fx({ name: 'Slow', targets: [wolf], end, tick: tick({}) });
    nextTurn();
    nextTurn();
    nextTurn();
    expect(asks()).toEqual([]);
    const burning = fx({ name: 'Burning', targets: [darcy], tick: tick({ at: 'start', what: 'damage', dice: '5' }) });
    nextTurn();
    expect(asks()).toEqual(['damage Darcy']);
    endFx(burning);
    expect(asks()).toEqual([]);
    undo();
    expect(asks()).toEqual(['damage Darcy']);
  });

  it('damage to someone concentrating asks for the save, with the right DC', () => {
    expect([CONC_DC(1), CONC_DC(21), CONC_DC(22)]).toEqual([10, 10, 11]);
    const bless = fx({ name: 'Bless', targets: [cassian], source: darcy, conc: true });
    damage(darcy, 24);
    expect(openAsks(f())[0]).toMatchObject({ kind: 'conc', who: darcy, dc: 12, text: 'Bless' });
    expect(on(bless)).toBe(true);
    undo(); // the hit never happened, so neither did the question
    expect(asks()).toEqual([]);
    damage(darcy, 5);
    answerConc(openAsks(f())[0].id, false);
    expect(on(bless)).toBe(false);
    undo();
    expect([on(bless), asks()]).toEqual([true, ['conc Darcy']]);
  });

  it('one concentration at a time, and none at 0 HP', () => {
    const bless = fx({ name: 'Bless', targets: [cassian], source: darcy, conc: true });
    const hold = fx({ name: 'Hold Person', targets: [wolf], source: darcy, conc: true });
    expect([on(bless), on(hold)]).toEqual([false, true]);
    damage(darcy, 99);
    expect([on(hold), asks()]).toEqual([false, []]);
    undo();
    expect([on(hold), byId(darcy)!.hp]).toEqual([true, 30]);
  });

  it('death saves: asked on their turn, until stable, dead or back up', () => {
    damage(darcy, 99);
    nextTurn();
    expect(asks()).toEqual(['death Darcy']);
    answerDeath(openAsks(f())[0].id, 'ok');
    expect(byId(darcy)!.death).toEqual([1, 0]);
    damage(darcy, 3); // a hit while down
    expect(byId(darcy)!.death).toEqual([1, 1]);
    for (let i = 0; i < 3; i++) nextTurn();
    answerDeath(openAsks(f())[0].id, '20');
    expect([byId(darcy)!.hp, byId(darcy)!.death]).toEqual([1, [0, 0]]);
    damage(darcy, 1);
    for (let i = 0; i < 3; i++) nextTurn();
    answerDeath(openAsks(f())[0].id, '1');
    expect([byId(darcy)!.death, byId(darcy)!.out]).toEqual([[0, 2], false]);
    for (let i = 0; i < 3; i++) nextTurn();
    answerDeath(openAsks(f())[0].id, 'bad');
    expect(byId(darcy)!.out).toBe(true);
    nextTurn();
    expect(asks()).toEqual([]);
    // Monsters don't roll them.
    damage(wolf, 99);
    expect(byId(wolf)!.out).toBe(true);
  });

  it('can wait for the next turn, be dismissed, and survive a reload', () => {
    fx({ name: 'Burning', targets: [darcy], tick: tick({ at: 'start', what: 'damage', dice: '5', type: 'fire' }) });
    nextTurn();
    laterAsk(openAsks(f())[0].id);
    expect(asks()).toEqual([]);
    reload();
    nextTurn();
    expect(asks()).toEqual(['damage Darcy']);
    dismissAsk(openAsks(f())[0].id);
    expect([asks(), byId(darcy)!.hp]).toEqual([[], 30]);
    prevTurn();
    prevTurn();
    nextTurn();
    expect(asks()).toEqual([]);
  });

  it('corrections by hand are not damage', () => {
    fx({ name: 'Bless', targets: [cassian], source: darcy, conc: true });
    setNum(darcy, 'hp', 12);
    expect(asks()).toEqual([]);
  });

  it('ending an effect can be undone, also after turns have passed', () => {
    const id = fx({ name: 'Slow', targets: [wolf], end: { at: 'end', who: wolf, init: 0, n: 1 } });
    endFx(id);
    nextTurn();
    undo();
    expect(on(id)).toBe(true);
    nextTurn();
    nextTurn();
    expect(on(id)).toBe(false);
  });
});

describe('storage', () => {
  it('a fight from before effects and stat blocks still opens', () => {
    const old = { v: 1, fight: { id: 'f1', started: true, round: 2, active: 'a', list: [{ id: 'a', name: 'Ann' }] } };
    const got = parseDm(JSON.stringify(old))!;
    expect([got.fx, got.asks, got.stats, got.tpl]).toEqual([[], [], {}, '']);
    expect(got.list[0]).toMatchObject({ hidden: false, member: '', death: [0, 0] });
  });
  it('brings back effects, questions, stat blocks and undo exactly', () => {
    const [w] = addMonster(mon('young-red-dragon'));
    const p = add('Ann', 30, 'pc', 20);
    startFight();
    fx({ name: 'Bless', source: p, targets: [p], conc: true });
    damage(p, 3);
    nextTurn();
    const before = toJS(f());
    reload();
    expect(toJS(f())).toEqual(before);
    expect(f().stats[byId(w)!.stat]).toEqual(mon('young-red-dragon'));
  });
});
