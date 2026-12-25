// Corrections to the rules library reaching the cards already on a sheet, and what the player wrote staying put.
import { configure, runInAction } from 'mobx';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { BACKGROUND_LIB } from '../data/backgrounds';
import { FEATURE_LIB, RACE_LIB } from '../data/libraries';
import { LIB_V, SUPERSEDED } from '../data/superseded';
import { applyBuild } from '../rules/build';
import { fxStat } from '../rules/effects';
import { libEntryToFeature } from '../rules/features';
import { featureIsPristine, quickAddFeature, syncGrantedFeatures } from '../rules/grants';
import { rowKey, textHash } from '../rules/library';
import { canPutBack, LIB_NOTE, putBackLibraryCards } from '../rules/libUpdate';
import { newsKind, takeRule, undoRule } from '../rules/ruleNews';
import { migrateAll, startDerived } from '../store/migrate';
import { defaultState, replaceState, S } from '../store/state';
import type { Character, Feature } from '../types';

configure({ enforceActions: 'never' });
beforeAll(() => startDerived());

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
function use(over: Record<string, unknown> = {}) {
  runInAction(() => {
    replaceState(Object.assign(defaultState(), clone(over)) as Character);
    migrateAll();
  });
}
const row = (g: string, n: string) => [...FEATURE_LIB, ...RACE_LIB].find(e => e.g === g && e.n === n)!;
const feat = (title: string) => S.features.find(f => f.title === title) as Feature;
/** A card as an older library would have written it. */
const card = (over: Partial<Feature>): Feature => ({
  title: 'Second Wind',
  desc: 'Old words.',
  fx: [],
  usesMax: 0,
  usesPer: 'short',
  usesUsed: 0,
  usesScale: '',
  source: { kind: 'class', classId: 'fighter', className: 'Fighter', grantKey: 'class|fighter|Second Wind' },
  ...over,
});
/** The card as the library makes it today. */
const fresh = () => ({ ...libEntryToFeature(row('Fighter', 'Second Wind'), { ...card({}).source! }) });
const KEY = 'Fighter|Second Wind';
const real = SUPERSEDED[KEY];
const pretend = (p: object) => {
  SUPERSEDED[KEY] = [{ v: LIB_V, ...p }];
};
afterEach(() => {
  if (real) SUPERSEDED[KEY] = real;
  else delete SUPERSEDED[KEY];
});

describe('library corrections', () => {
  it('replaces the library’s own old wording and mechanics, and keeps what is spent', () => {
    const now = row('Fighter', 'Second Wind');
    pretend({ d: [textHash('Old words.')], m: { uses: [{ usesMax: 3, usesPer: 'short' }], actionType: [null] } });
    use({ classId: 'fighter', level: 3, features: [card({ usesMax: 3, usesUsed: 1 })] });
    const f = feat('Second Wind');
    expect(f.desc).toBe(now.d);
    expect(f.actionType).toBe(now.actionType);
    expect(f.usesMax).toBe(1);
    expect(f.usesUsed).toBe(1);
    expect(LIB_NOTE.updated).toEqual(['Second Wind']);
    expect(S.libV).toBe(LIB_V);
  });
  it('keeps the player’s words and numbers, and says so', () => {
    pretend({ d: [textHash('Old words.')], m: { uses: [{ usesMax: 3, usesPer: 'short' }] } });
    use({ classId: 'fighter', level: 3, features: [card({ desc: 'My own words.', usesMax: 5, usesPer: 'long' })] });
    const f = feat('Second Wind');
    expect(f.desc).toBe('My own words.');
    expect(f.usesMax).toBe(5);
    expect(LIB_NOTE.kept).toEqual(['Second Wind']);
    expect(LIB_NOTE.updated).toEqual([]);
  });
  it('leaves an edited card alone entirely: also the parts the player didn’t change', () => {
    pretend({ d: [textHash('Old words.')], m: { uses: [{ usesMax: 3, usesPer: 'short' }], actionType: [null] } });
    const mine = [
      { usesMax: 5 }, // only the uses are the player's
      { usesMax: 3, desc: 'Old words, and mine.' },
      { usesMax: 3, fx: [{ t: 'stat', stat: 'ac', n: 1 }] },
      { usesMax: 3, actionType: 'reaction' },
    ];
    for (const m of mine) {
      use({ classId: 'fighter', level: 3, features: [card(m as Partial<Feature>)] });
      const { news, ...now } = clone(feat('Second Wind'));
      expect(now).toMatchObject(clone(card(m as Partial<Feature>)));
      expect(newsKind(feat('Second Wind'))).toBe('offer');
      expect(news!.left).toContain('d');
    }
  });
  it('replaces only when told to, and Undo gives back what was there', () => {
    pretend({ d: [textHash('Old words.')], m: { uses: [{ usesMax: 3, usesPer: 'short' }] } });
    use({ classId: 'fighter', level: 3, features: [card({ desc: 'My own words.', usesMax: 5, usesUsed: 2 })] });
    const f = feat('Second Wind');
    takeRule(f);
    expect([f.desc, f.usesMax, newsKind(f)]).toEqual([row('Fighter', 'Second Wind').d, 1, 'updated']);
    undoRule(f);
    expect([f.desc, f.usesMax, f.news]).toEqual(['My own words.', 5, undefined]);
    // A correction that comes later asks again.
    S.libV = 0;
    migrateAll();
    expect([f.desc, newsKind(f)]).toEqual(['My own words.', 'offer']);
  });
  it('says so on an untouched card it updated, until the sheet is next opened, and Undo sticks', () => {
    pretend({ d: [textHash('Old words.')] });
    use({ classId: 'fighter', level: 3, features: [card({ usesMax: 1 })] });
    expect(newsKind(feat('Second Wind'))).toBe('updated');
    const saved = clone(S) as unknown as Record<string, unknown>;
    undoRule(feat('Second Wind'));
    expect(feat('Second Wind').desc).toBe('Old words.');
    migrateAll();
    expect(feat('Second Wind').desc).toBe('Old words.');
    use(saved);
    expect(feat('Second Wind').news).toBeUndefined();
    expect(feat('Second Wind').desc).toBe(row('Fighter', 'Second Wind').d);
  });
  it('keeps offering across a reload', () => {
    pretend({ d: [textHash('Old words.')] });
    use({ classId: 'fighter', level: 3, features: [card({ desc: 'Mine.' })] });
    use(clone(S) as unknown as Record<string, unknown>);
    expect(newsKind(feat('Second Wind'))).toBe('offer');
  });
  it('never takes an edited card away when the build no longer gives it', () => {
    const own = [
      { usesMax: 4 },
      { desc: 'Mine.' },
      { fx: [{ t: 'stat', stat: 'ac', n: 1 }] },
      { cond: 'when bloodied' },
    ];
    for (const m of [{}, ...own]) {
      use({ classId: 'fighter', level: 3, autoGrant: true, features: [{ ...fresh(), ...m }] });
      S.classId = 'wizard';
      syncGrantedFeatures();
      expect(!!feat('Second Wind')).toBe(Object.keys(m).length > 0);
    }
  });
  it('offers a correction once: going back to the old value sticks', () => {
    pretend({ d: [textHash('Old words.')] });
    use({ classId: 'fighter', level: 3, libV: LIB_V, features: [card({})] });
    expect(feat('Second Wind').desc).toBe('Old words.');
    expect(canPutBack()).toBe(false);
  });
  it('can put the old cards back', () => {
    pretend({ d: [textHash('Old words.')] });
    use({ classId: 'fighter', level: 3, features: [card({})] });
    expect(canPutBack()).toBe(true);
    putBackLibraryCards();
    expect(feat('Second Wind').desc).toBe('Old words.');
    migrateAll();
    expect(feat('Second Wind').desc).toBe('Old words.');
  });
  it('still knows an untouched card by its old wording', () => {
    pretend({ d: [textHash('Old words.')] });
    expect(featureIsPristine(card({}))).toBe(true);
    expect(featureIsPristine(card({ desc: 'My own words.' }))).toBe(false);
  });
  it('leaves the player’s own cards alone', () => {
    pretend({ d: [textHash('Old words.')] });
    use({ classId: 'fighter', level: 3, features: [card({ source: undefined })] });
    expect(feat('Second Wind').desc).toBe('Old words.');
    expect(LIB_NOTE.updated).toEqual([]);
  });
  it('remembers only rows that exist, or are marked as gone', () => {
    const keys = new Set([...FEATURE_LIB, ...RACE_LIB, ...BACKGROUND_LIB].map(e => rowKey(e.g, e.n)));
    const lost = Object.entries(SUPERSEDED).filter(([k, past]) => !keys.has(k) && !past.some(p => p.gone || p.to));
    expect(lost.map(([k]) => k)).toEqual([]);
    expect(
      Math.max(
        0,
        ...Object.values(SUPERSEDED)
          .flat()
          .map(p => p.v),
      ),
    ).toBeLessThanOrEqual(LIB_V);
  });
});

describe('granted cards', () => {
  it('keeps a maneuver picked in Level Up when the build is worked out again', () => {
    use({ classId: 'fighter', level: 3, subclass: 'Battle Master', autoGrant: true });
    applyBuild();
    const g = 'Fighter — Battle Master';
    const pick = FEATURE_LIB.find(e => e.g === g && e.pool && !e.pickCap)!;
    const key = `sub|fighter|Battle Master|${pick.n}`;
    quickAddFeature(pick, { kind: 'subclass', classId: 'fighter', className: g, subclassName: 'Battle Master' }, key);
    applyBuild();
    expect(feat(pick.n)).toBeTruthy();
    S.subclass = 'Champion';
    syncGrantedFeatures();
    expect(feat(pick.n)).toBeUndefined();
  });
  it('gives a race trait its action type and mechanics like any other card', () => {
    const e = { n: 'X', g: 'Elf', d: 'x', actionType: 'bonus', combat: true, usesMax: 1, usesPer: 'long', rounds: 10 };
    const f = libEntryToFeature(e, { kind: 'race', raceName: 'Elf' });
    expect(f).toMatchObject({ actionType: 'bonus', usesPer: 'long', rounds: 10, levelAt: 1 });
  });
});

describe('hit points per level', () => {
  const tough = () => libEntryToFeature(row('Feats', 'Tough'), { kind: 'feat', asiLevel: 4 });
  it('Tough and Dwarven Toughness follow the character level', () => {
    use({ classId: 'fighter', level: 4, features: [tough()] });
    expect(fxStat('hpmax')).toBe(8);
    S.level = 9;
    expect(fxStat('hpmax')).toBe(18);
    const dwarf = libEntryToFeature(row('Dwarf', 'Dwarven Toughness (Hill Dwarf)'), {
      kind: 'race',
      raceName: 'Dwarf',
    });
    use({ classId: 'fighter', level: 6, features: [dwarf] });
    expect(fxStat('hpmax')).toBe(6);
  });
  it('a card frozen at the level it was added at catches up; a number the player chose stays', () => {
    const at = (n: number) => ({ ...tough(), mechV: undefined, fx: [{ t: 'stat', stat: 'hpmax', n }] });
    use({ classId: 'fighter', level: 9, features: [at(8)] });
    expect(fxStat('hpmax')).toBe(18);
    use({ classId: 'fighter', level: 9, features: [at(25)] });
    expect(fxStat('hpmax')).toBe(25);
  });
});
