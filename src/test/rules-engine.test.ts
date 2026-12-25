// Numbers the sheet used to get wrong: speed, cantrip dice, ritual casting times, hit points on a CON increase.
import { configure, runInAction } from 'mobx';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FEATURE_LIB } from '../data/libraries';
import { ascSeal, conModAfter, hpFromCon, hpGain, openLevelUp } from '../features/levelup/ascension';
import { computedBaseAC } from '../rules/attacks';
import { applyBuild, bovClaim, editAsi } from '../rules/build';
import { spellActionType } from '../rules/cockpit';
import { fxSaveProf, fxStat } from '../rules/effects';
import { libEntryToFeature } from '../rules/features';
import { calc, hudLive, speedNow, speedText } from '../rules/hud';
import { spellDmgNow, spellFromIndex } from '../rules/spells';
import { migrateAll, startDerived } from '../store/migrate';
import { defaultState, replaceState, S } from '../store/state';
import type { Character, Spell } from '../types';

configure({ enforceActions: 'never' });
beforeAll(() => startDerived());
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
function build(over: Record<string, unknown> = {}) {
  runInAction(() => {
    replaceState(
      Object.assign(
        defaultState(),
        { autoGrant: true, buildMigrated: true },
        JSON.parse(JSON.stringify(over)),
      ) as Character,
    );
    migrateAll();
    applyBuild();
  });
}
const spell = (name: string): Spell => ({ name, prep: false, ...spellFromIndex(name) });
const lib = (n: string, g?: string) => FEATURE_LIB.find(e => e.n === n && (!g || e.g === g))!;

describe('speed', () => {
  it('counts a permanent bonus, and Unarmored Movement stops with armor or a shield', () => {
    build({ classId: 'monk', level: 6, raceId: 'human' });
    expect(speedNow()).toBe(45);
    expect(speedText()).toBe('45 ft.');
    S.equip.shield = true;
    expect(speedNow()).toBe(30);
    S.equip.shield = false;
    S.equip.armor = 'leather';
    expect(speedNow()).toBe(30);
  });
  it('Fast Movement stops only in heavy armor', () => {
    build({ classId: 'barbarian', level: 5, raceId: 'human' });
    S.equip.armor = 'halfplate';
    expect(speedNow()).toBe(40);
    S.equip.armor = 'plate';
    expect(speedNow()).toBe(30);
  });
  it('trusts a speed the player typed, except for what is switched on now', () => {
    build({ classId: 'monk', level: 6, raceId: 'human' });
    bovClaim('speed');
    S.speed = '45 ft.';
    S.buildOverride.speed = '45 ft.';
    expect(speedNow()).toBe(45);
    expect(hudLive('speed')).toBe('');
    S.features.push({
      title: 'Haste potion',
      desc: '',
      toggle: true,
      on: true,
      fx: [{ t: 'stat', stat: 'speed', n: 10 }],
    });
    expect(speedNow()).toBe(55);
  });
  it('a Wood Elf is at 35 ft., not 40', () => {
    build({ classId: 'fighter', level: 1, raceId: 'elf', subraceId: 'wood' });
    expect(speedNow()).toBe(35);
  });
});

describe('unarmored AC', () => {
  it('a Monk loses it with a shield, a Barbarian does not', () => {
    const abilities = { str: 10, dex: 14, con: 14, int: 10, wis: 16, cha: 10 };
    build({ classId: 'monk', level: 1, abilities });
    expect(computedBaseAC()).toBe(15);
    S.equip.shield = true;
    expect(computedBaseAC()).toBe(14);
    build({ classId: 'barbarian', level: 1, abilities });
    S.equip.shield = true;
    expect(computedBaseAC()).toBe(16);
  });
});

describe('cantrips', () => {
  const at = (name: string, level: number, dmg?: string) => {
    build({ classId: 'wizard', level });
    const sp = spell(name);
    if (dmg) sp.dmg = dmg;
    return spellDmgNow(sp);
  };
  it('grow at character levels 5, 11 and 17', () => {
    expect([1, 4, 5, 11, 17].map(L => at('Fire Bolt', L))).toEqual([
      '1d10 Fire',
      '1d10 Fire',
      '2d10 Fire',
      '3d10 Fire',
      '4d10 Fire',
    ]);
    expect(at('Acid Splash', 5)).toBe('2d6 Acid');
    expect(at('Eldritch Blast', 11)).toBe('3×1d10 Force');
  });
  it('leave alone what does not grow, and dice the player typed', () => {
    expect(at('Shillelagh', 17)).toBe('1d8');
    expect(at('Fire Bolt', 11, '5d10 Fire')).toBe('5d10 Fire');
    expect(at('Fireball', 11)).toBe('8d6 Fire');
  });
});

it('a ritual spell with a casting time of one action is an action', () => {
  expect(spellActionType(spell('Detect Magic'))).toBe('action');
  expect(spellActionType(spell('Alarm'))).toBe('other');
});

it('Observant raises passive Investigation too; Eldritch Mind gives no save proficiency', () => {
  build({ classId: 'warlock', level: 2 });
  const inv = Number(calc('passiveInv'));
  S.features.push(libEntryToFeature(lib('Observant'), { kind: 'feat' }));
  expect(calc('passiveInv')).toBe(inv + 5);
  S.features.push(libEntryToFeature(lib('Eldritch Mind'), { kind: 'class', className: 'Warlock' }));
  expect(fxSaveProf('con')).toBe(false);
});

describe('hit points when leveling up', () => {
  it('a CON increase counts at once, and for every level before', () => {
    build({
      classId: 'fighter',
      level: 3,
      raceId: 'human',
      subclass: 'Champion',
      subclassClassId: 'fighter',
      hpMax: 28,
      hpCurrent: 28,
      abilities: { str: 15, dex: 12, con: 13, int: 10, wis: 10, cha: 10 },
    });
    openLevelUp();
    expect(conModAfter()).toBe(2);
    expect(hpGain()).toBe(8);
    const asi = editAsi({ L: 4 });
    asi.choice = 'asi';
    asi.a = 'con';
    asi.b = 'con';
    expect(conModAfter()).toBe(3);
    expect(hpGain()).toBe(9);
    expect(hpFromCon()).toBe(3);
    ascSeal();
    expect(S.hpMax).toBe(28 + 9 + 3);
    expect(S.hpCurrent).toBe(40);
  });
  it('Tough adds its 2 to the hit points you have now', () => {
    build({ classId: 'fighter', level: 4, hpMax: 36, hpCurrent: 44 });
    S.features.push(libEntryToFeature(lib('Tough'), { kind: 'feat', asiLevel: 4 }));
    const con = conModAfter();
    openLevelUp();
    ascSeal();
    expect(fxStat('hpmax')).toBe(10);
    expect(S.hpCurrent).toBe(44 + 6 + con + 2);
  });
});

it('a Blood Hunter picks their blood curses instead of getting all six', () => {
  build({ classId: 'bloodhunter', level: 6 });
  const titles = S.features.map(f => f.title);
  expect(titles).toContain('Blood Maledict');
  expect(titles.filter(t => t.startsWith('Blood Curse of'))).toEqual([]);
  expect(S.features.find(f => f.title === 'Blood Maledict')!.usesMax).toBe(2);
});
