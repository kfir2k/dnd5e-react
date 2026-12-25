// Lineages with variants, their free picks, and what a background's card brings along.
import { configure, runInAction } from 'mobx';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BACKGROUND_LIB, BACKGROUNDS } from '../data/backgrounds';
import { RACES } from '../data/classes-races';
import { FEATURE_LIB, RACE_LIB } from '../data/libraries';
import { applyBuild, raceSpeedValue } from '../rules/build';
import { flexCount, noteBadge, raceFixedBonus, raceFlexAmounts, racialBonus } from '../rules/effects';
import { heritageHas } from '../rules/grants';
import { onlyAnswer, rowPicks, setPick } from '../rules/picks';
import { offListNote } from '../rules/subclassSpells';
import { migrateAll, startDerived } from '../store/migrate';
import { defaultState, replaceState, S } from '../store/state';
import type { Character, Feature } from '../types';

configure({ enforceActions: 'never' });
function build(over: Record<string, unknown> = {}) {
  runInAction(() => {
    replaceState(Object.assign(defaultState(), { autoGrant: true }, JSON.parse(JSON.stringify(over))) as Character);
    migrateAll();
    applyBuild();
  });
}
beforeAll(() => startDerived());
beforeEach(() => localStorage.clear());
const titles = () => S.features.map(f => f.title);
const card = (t: string) => S.features.find(f => f.title === t) as Feature;
const spell = (n: string) => S.spellLevels.flatMap(l => l.spells).find(s => s.name === n);
const bonuses = () =>
  Object.fromEntries(['str', 'dex', 'con', 'int', 'wis', 'cha'].map(k => [k, racialBonus(k)]).filter(([, v]) => v));

describe('variants of a lineage', () => {
  it('a sheet from before the variants keeps its own printing and its save', () => {
    build({ classId: 'warlock', level: 5, raceId: 'tiefling', subraceId: '' });
    expect(S.subraceId).toBe('');
    expect(bonuses()).toEqual({ cha: 2, int: 1 });
    expect(titles()).toContain('Infernal Legacy');
    expect(spell('Hellish Rebuke')).toBeTruthy();
  });
  it('a variant replaces the traits it names, with the spells they gave, and gives them back', () => {
    build({ classId: 'warlock', level: 5, raceId: 'tiefling' });
    S.subraceId = 'zariel';
    applyBuild();
    expect(bonuses()).toEqual({ cha: 2, str: 1 });
    expect(titles()).toContain('Hellish Resistance');
    expect(titles().filter(t => t.startsWith('Infernal Legacy'))).toEqual([]);
    expect(spell('Darkness')).toBeUndefined();
    expect(spell('Branding Smite')).toMatchObject({ ab: 'cha' });
    S.subraceId = '';
    applyBuild();
    expect(spell('Branding Smite')).toBeUndefined();
    expect(spell('Darkness')).toBeTruthy();
  });
  it('an older printing of a +2/+1 lineage has its own fixed scores', () => {
    build({ classId: 'cleric', level: 3, raceId: 'aasimar', flexBonus: ['wis', 'con'] });
    expect(bonuses()).toEqual({ wis: 2, con: 1 });
    S.subraceId = 'protector';
    applyBuild();
    expect(flexCount()).toBe(0);
    expect(bonuses()).toEqual({ cha: 2, wis: 1 });
  });
  it('every variant changes something, and no trait of another variant leaks in', () => {
    for (const [id, r] of Object.entries(RACES))
      for (const [k, sub] of Object.entries(r.subs || {})) {
        const own = RACE_LIB.filter(e => e.g === r.name && heritageHas(e.n, sub)).map(e => e.n);
        for (const d of sub.drops || []) expect(own, `${id}.${k}`).not.toContain(d);
        expect(
          own.length + Object.keys(sub.bonus || {}).length + raceFlexAmounts(r, sub).length,
          `${id}.${k}`,
        ).toBeGreaterThan(0);
        // Two rows for one trait (the race's and the variant's) would both be granted.
        const base = own.map(n => n.replace(/ \([^)]*\)$/, ''));
        const twice = base.filter((n, i) => base.indexOf(n) !== i && RACE_LIB.some(e => e.g === r.name && e.n === n));
        expect(twice, `${id}.${k}`).toEqual([]);
      }
  });
  it('every lineage gives the scores its page adds up to', () => {
    for (const [id, r] of Object.entries(RACES))
      for (const [k, sub] of Object.entries(r.subs || { '': null })) {
        const total =
          ['str', 'dex', 'con', 'int', 'wis', 'cha'].reduce((n, a) => n + raceFixedBonus(r, sub, a), 0) +
          raceFlexAmounts(r, sub).reduce((n, a) => n + a, 0);
        expect(total, `${id}.${k}`).toBeGreaterThanOrEqual(2);
        expect(total, `${id}.${k}`).toBeLessThanOrEqual(6);
      }
  });
  it('a lineage that flies, swims or climbs has a card that says so to the sheet', () => {
    for (const r of Object.values(RACES))
      for (const sub of Object.values(r.subs || { '': undefined }))
        for (const kind of ['fly', 'swim', 'climb'] as const)
          if ((sub?.move ?? r.move ?? '').includes(kind))
            expect(
              RACE_LIB.some(
                e => e.g === r.name && heritageHas(e.n, sub) && e.fx?.some(x => x.t === 'move' && x.kind === kind),
              ),
              `${r.name} ${sub?.name || ''} ${kind}`,
            ).toBe(true);
  });
});

describe('free ability picks', () => {
  it('+2 and +1, or three times +1', () => {
    build({ classId: 'monk', level: 1, raceId: 'tabaxi', flexBonus: ['dex', 'wis'] });
    expect(bonuses()).toEqual({ dex: 2, wis: 1 });
    S.flexBonus = ['dex', 'wis', 'con'];
    applyBuild();
    expect(bonuses()).toEqual({ dex: 1, wis: 1, con: 1 });
  });
  it('Custom Lineage: one +2, a feat and a skill', () => {
    build({ classId: 'fighter', level: 1, raceId: 'custom', flexBonus: ['str', ''] });
    expect(bonuses()).toEqual({ str: 2 });
    const f = card('Feat');
    const c = f.choices![0];
    expect(rowPicks(c).length).toBe(FEATURE_LIB.filter(e => e.g === 'Feats').length);
    setPick(f, c, 0, 'Fey Touched');
    expect(card('Fey Touched').source).toMatchObject({ kind: 'feat' });
    expect(spell('Misty Step')).toBeTruthy();
    setPick(f, c, 0, 'Tough');
    expect(spell('Misty Step')).toBeUndefined();
    expect(titles()).toContain('Tough');
    expect(titles()).not.toContain('Fey Touched');
  });
  it('a feat already on the sheet by hand is the one meant', () => {
    build({ classId: 'fighter', level: 1, raceId: 'custom' });
    S.features.push({ title: 'Tough', desc: 'mine', fx: [], source: { kind: 'feat' } } as Feature);
    const f = card('Feat');
    setPick(f, f.choices![0], 0, 'Tough');
    expect(titles().filter(t => t === 'Tough').length).toBe(1);
  });
});

describe('lists a card widens', () => {
  it('a dragonmark adds its spells to the class list while its card is there', () => {
    build({ classId: 'fighter', level: 3 });
    build({ classId: 'wizard', level: 3, raceId: 'halfling', subraceId: 'healing' });
    expect(offListNote('Cure Wounds', 'wizard')).toBe('');
    expect(noteBadge('medicine', 'wis', { t: 'note', kind: 'flat', dice: '1d4' })).toBe('+1d4');
    S.subraceId = 'stout';
    applyBuild();
    expect(offListNote('Cure Wounds', 'wizard')).toBe('Not on the Wizard list');
  });
  it('a guild background does too', () => {
    build({ classId: 'wizard', level: 3, backgroundId: 'selesnyainitiate' });
    expect(offListNote('Awaken', 'wizard')).toBe('');
  });
});

describe('backgrounds', () => {
  it('give their skills and their feature, never an optional one', () => {
    for (const [id, bg] of Object.entries(BACKGROUNDS)) {
      build({ classId: 'fighter', level: 1, backgroundId: id });
      const mine = S.features.filter(f => f.source?.kind === 'background').map(f => f.title);
      expect(mine, id).toContain(bg.featureName);
      expect(mine, id).toContain(`Skill Proficiencies (${bg.name})`);
      for (const e of BACKGROUND_LIB) if (e.optional) expect(mine, id).not.toContain(e.n);
    }
  });
  it('a background that gives one feat offers just that', () => {
    build({ classId: 'fighter', level: 1, backgroundId: 'knightofsolamnia' });
    const f = card('Squire of Solamnia');
    const c = f.choices![0];
    expect(onlyAnswer(f, c)).toBe('Squire of Solamnia');
    setPick(f, c, 0, 'Squire of Solamnia');
    expect(titles().filter(t => t === 'Squire of Solamnia').length).toBe(2);
  });
  it('a speed that a variant changes reaches the build', () => {
    build({ classId: 'ranger', level: 1, raceId: 'human', subraceId: 'kessig' });
    expect(raceSpeedValue()).toBe(40);
  });
});
