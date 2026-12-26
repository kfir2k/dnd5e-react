// Numbers the sheet used to get wrong: speed, cantrip dice, ritual casting times, hit points on a CON increase.
import { configure, runInAction } from 'mobx';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FEATURE_LIB } from '../data/libraries';
import {
  ascSeal,
  conModAfter,
  hpFromCon,
  hpFromFeatures,
  hpGain,
  maxHpNow,
  openLevelUp,
  setAscClass,
} from '../features/levelup/ascension';
import { cycleSkill } from '../features/skills/SkillsPage';
import { computedBaseAC } from '../rules/attacks';
import { applyBuild, bovClaim, editAsi } from '../rules/build';
import { spellActionType } from '../rules/cockpit';
import { choicesLeft, fxImmunes, fxSaveProf, fxStat, score } from '../rules/effects';
import { costSource, libEntryToFeature, spendFor, usesLeft } from '../rules/features';
import { optionalPlan, syncGrantedFeatures } from '../rules/grants';
import { calc, hudLive, speedNow, speedText } from '../rules/hud';
import { spellDmgAt, spellDmgNow, spellFromIndex } from '../rules/spells';
import { saveTotal, skillTotal } from '../rules/tempMods';
import { migrateAll, startDerived } from '../store/migrate';
import { defaultState, replaceState, S } from '../store/state';
import type { Character, Effect, Feature, LibEntry, Spell } from '../types';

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

describe('a higher slot', () => {
  const at = (name: string, ...lv: number[]) => lv.map(l => spellDmgAt(spell(name), l));
  it('adds the dice the spell says', () => {
    expect(at('Fireball', 3, 5, 9)).toEqual(['8d6 Fire', '10d6 Fire', '14d6 Fire']);
    expect(at('Disintegrate', 6, 7)).toEqual(['10d6+40 Force', '13d6+40 Force']);
    expect(at('Flame Blade', 2, 3, 4, 6)).toEqual(['3d6 Fire', '3d6 Fire', '4d6 Fire', '5d6 Fire']);
    expect(at('Hail of Thorns', 5, 6, 9)).toEqual(['5d10 Piercing', '6d10 Piercing', '6d10 Piercing']);
    expect(at('Cure Wounds', 3)).toEqual(['3d8 Healing']);
  });
  it('says nothing where it is not sure', () => {
    for (const name of ['Ice Knife', 'Magic Missile', 'Scorching Ray', 'Bless', 'Chaos Bolt', 'Fly'])
      expect(at(name, 5)).toEqual(['']);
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
  // The hero's max HP on show, before and after one level of `cls`, and what Level Up said it would add.
  const rise = (cls = S.classId) => {
    openLevelUp();
    setAscClass(cls);
    const was = maxHpNow();
    const said = hpGain() + hpFromFeatures();
    const now = S.hpCurrent;
    ascSeal();
    expect(maxHpNow() - was).toBe(said);
    expect(S.hpCurrent - now).toBe(said);
    return said - hpGain();
  };
  const sorcerer = { classId: 'sorcerer', subclass: 'Draconic Bloodline', level: 5, hpMax: 48, hpCurrent: 48 };
  it('Draconic Resilience is worth 1 HP a sorcerer level, whatever its card looks like', () => {
    build(sorcerer);
    expect(rise()).toBe(1);
    // No effect on the card (an old one, or the player's own words), and one written down as a plain number.
    for (const fx of [[], [{ t: 'stat', stat: 'hpmax', n: 5 }]]) {
      build(sorcerer);
      S.features.find(f => f.title === 'Draconic Resilience')!.fx = fx as Effect[];
      expect(rise()).toBe(1);
      expect(rise()).toBe(1);
    }
    // No card at all.
    build({ ...sorcerer, autoGrant: false });
    expect(S.features.some(f => f.title === 'Draconic Resilience')).toBe(false);
    expect(rise()).toBe(1);
    // Another bloodline gets nothing.
    build({ ...sorcerer, subclass: 'Wild Magic' });
    expect(rise()).toBe(0);
  });
  it('only levels of the feature’s own class count, and a feat counts for every class', () => {
    const both = { ...sorcerer, level: 7, multiclass: [{ classId: 'fighter', level: 2, subclass: '' }] };
    for (const autoGrant of [true, false]) {
      build({ ...both, autoGrant });
      expect(rise('fighter')).toBe(0);
      build({ ...both, autoGrant });
      expect(rise('sorcerer')).toBe(1);
    }
    build(both);
    S.features.push({ title: 'Tough', desc: 'mine', fx: [], source: { kind: 'feat' } } as unknown as Feature);
    expect(rise('fighter')).toBe(2);
  });
  it('a hill dwarf’s toughness counts with and without its card', () => {
    for (const autoGrant of [true, false]) {
      build({ classId: 'fighter', level: 3, hpMax: 30, hpCurrent: 30, raceId: 'dwarf', subraceId: 'hill', autoGrant });
      expect(rise()).toBe(1);
    }
  });
});

it('a Blood Hunter picks their blood curses instead of getting all six', () => {
  build({ classId: 'bloodhunter', level: 6 });
  const titles = S.features.map(f => f.title);
  expect(titles).toContain('Blood Maledict');
  expect(titles.filter(t => t.startsWith('Blood Curse of'))).toEqual([]);
  expect(S.features.find(f => f.title === 'Blood Maledict')!.usesMax).toBe(2);
});

describe('blood curses spend Blood Maledict', () => {
  const add = (n: string) => {
    const e = FEATURE_LIB.find(x => x.n === n)!;
    S.features.push(libEntryToFeature(e, { kind: 'class', className: e.g }));
    return S.features[S.features.length - 1];
  };
  it('every curse draws on the one pool: a single use at 5th level', () => {
    build({ classId: 'bloodhunter', level: 5 });
    const marked = add('Blood Curse of the Marked');
    const binding = add('Blood Curse of Binding');
    expect(usesLeft(costSource(marked)!)).toBe(1);
    expect(spendFor(marked)).toMatchObject({ n: 1, short: false });
    expect(S.features.find(f => f.title === 'Blood Maledict')!.usesUsed).toBe(1);
    expect(usesLeft(costSource(marked)!)).toBe(0);
    expect(usesLeft(costSource(binding)!)).toBe(0);
    expect(FEATURE_LIB.filter(e => /^Blood Curse of/.test(e.n) && e.costFrom !== 'Blood Maledict')).toEqual([]);
  });
  it('an additional use pays once the pool is empty, a mutagen only while it is switched on', () => {
    build({ classId: 'bloodhunter', level: 5 });
    const marked = add('Blood Curse of the Marked');
    const vermillion = add('Mutagen: Vermillion');
    spendFor(marked);
    expect(costSource(marked)!.title).toBe('Blood Maledict');
    vermillion.on = true;
    expect(costSource(marked)!.title).toBe('Mutagen: Vermillion');
    spendFor(marked);
    expect(usesLeft(costSource(marked)!)).toBe(0);
    add('Curse Specialist');
    expect(costSource(marked)!.title).toBe('Curse Specialist');
  });
});

describe('what a feature adds by itself', () => {
  const own = (over: Partial<LibEntry>, source: Record<string, unknown> = {}) => {
    S.features.push(libEntryToFeature({ n: 'Test', g: 'Bard', d: 'x', ...over }, { kind: 'class', ...source }));
    return S.features[S.features.length - 1];
  };
  const fx = (x: Effect) => own({ fx: [x] });
  it('a flat save bonus counts in every save, never below its minimum', () => {
    build({ classId: 'paladin', level: 5, abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 16 } });
    expect(saveTotal('dex')).toBe(0);
    fx({ t: 'savebonus', n: 'CHA', min: 1 });
    expect(saveTotal('dex')).toBe(3);
    S.abilities.cha = 8;
    expect(saveTotal('dex')).toBe(1);
  });
  it('a save bonus with a condition waits for it', () => {
    build({ classId: 'fighter', level: 5 });
    const was = saveTotal('dex');
    fx({ t: 'savebonus', n: 2, cond: 'while raging' });
    expect(saveTotal('dex')).toBe(was);
  });
  it('half proficiency reaches untrained skills and initiative, and gives way to the real thing', () => {
    build({ classId: 'fighter', level: 5, abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } });
    fx({ t: 'halfprof' });
    expect(skillTotal('stealth')).toBe(1);
    expect(calc('initiative')).toBe('+1');
    cycleSkill('stealth');
    expect(skillTotal('stealth')).toBe(3);
    S.features.pop();
    fx({ t: 'halfprof', abs: ['str', 'dex', 'con'], up: true });
    expect(skillTotal('acrobatics')).toBe(2);
    expect(skillTotal('arcana')).toBe(0);
  });
  it('immunities and other ways to move', () => {
    build({ classId: 'fighter', level: 5, raceId: 'human' });
    fx({ t: 'immune', types: ['poison', 'poisoned'] });
    fx({ t: 'move', kind: 'fly' });
    expect(fxImmunes()).toEqual(['poison', 'poisoned']);
    expect(speedText()).toBe('30 ft., fly 30 ft.');
    S.speed = '30 ft., fly 60 ft.';
    expect(speedText()).toBe('30 ft., fly 60 ft.');
  });
  it('a choice on the card does nothing until it is made, then counts everywhere', () => {
    build({ classId: 'fighter', level: 5, abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 11, cha: 10 } });
    const f = own({
      choices: [
        {
          label: 'Ability',
          kind: 'ab',
          fx: [
            { t: 'stat', stat: 'ab-$', n: 1 },
            { t: 'save', ab: '$' },
          ],
        },
        { label: 'Skills', kind: 'skill', n: 2, opts: ['a tool'], fx: [{ t: 'skill', skills: ['$'], grant: 'prof' }] },
        { label: 'Later', kind: 'skill', from: 9, fx: [{ t: 'skill', skills: ['$'], grant: 'exp' }] },
      ],
    });
    expect(choicesLeft(f)).toBe(3);
    expect(score('wis')).toBe(11);
    f.chosen = { Ability: ['wis'], Skills: ['a tool', 'arcana'], Later: ['arcana'] };
    expect(choicesLeft(f)).toBe(0);
    expect(score('wis')).toBe(12);
    expect(saveTotal('wis')).toBe(4);
    expect(skillTotal('arcana')).toBe(3);
  });
  it('a feat that raises Constitution during Level Up is worth hit points for the levels before', () => {
    build({ classId: 'fighter', level: 5, abilities: { str: 10, dex: 10, con: 13, int: 10, wis: 10, cha: 10 } });
    openLevelUp();
    expect(hpFromCon()).toBe(0);
    fx({ t: 'stat', stat: 'ab-con', n: 1 });
    expect(hpFromCon()).toBe(5);
  });
  it('an optional feature is offered at its level and never added by itself', () => {
    const row: LibEntry = { n: 'Test Option', g: 'Fighter', l: 4, d: 'x', optional: true };
    FEATURE_LIB.push(row);
    try {
      build({ classId: 'fighter', level: 5 });
      expect(S.features.some(f => f.title === row.n)).toBe(false);
      const [p] = optionalPlan('fighter', 4).filter(x => x.ent === row);
      expect(p.key).toBe('class|fighter|Test Option');
      S.features.push({ ...libEntryToFeature(row, { ...p.source, grantKey: p.key }) });
      syncGrantedFeatures();
      expect(S.features.some(f => f.title === row.n)).toBe(true);
    } finally {
      FEATURE_LIB.splice(FEATURE_LIB.indexOf(row), 1);
    }
  });
});
