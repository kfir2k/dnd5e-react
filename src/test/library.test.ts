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
import { keepMine, newsKind, newsParts, takeRule, undoRule, wordChanges } from '../rules/ruleNews';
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
  levelAt: 1,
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
  it('changes nothing on any card by itself, edited or not: the correction is offered', () => {
    pretend({ d: [textHash('Old words.')], m: { uses: [{ usesMax: 3, usesPer: 'short' }], actionType: [null] } });
    const cards = [
      { usesMax: 3, usesUsed: 1 }, // nobody touched it
      { usesMax: 5 }, // only the uses are the player's
      { usesMax: 3, desc: 'Old words, and mine.' },
      { usesMax: 3, fx: [{ t: 'stat', stat: 'ac', n: 1 }] },
      { usesMax: 3, actionType: 'reaction' },
      { usesMax: 3, title: 'Breather', source: card({}).source },
    ];
    for (const m of cards) {
      use({ classId: 'fighter', level: 3, features: [card(m as Partial<Feature>)] });
      const { news, ...now } = clone(S.features[0]);
      expect(now).toEqual(clone(card(m as Partial<Feature>)));
      expect(newsKind(S.features[0])).toBe('offer');
      expect(news!.left).toContain('d');
      expect(LIB_NOTE.offers).toEqual([now.title]);
      expect(S.libV).toBe(LIB_V);
    }
  });
  it('shows what the card says beside the corrected rule', () => {
    const now = row('Fighter', 'Second Wind');
    pretend({ d: [textHash('Old words.')], m: { uses: [{ usesMax: 3, usesPer: 'long' }] } });
    use({ classId: 'fighter', level: 3, features: [card({ usesMax: 3, usesPer: 'long' })] });
    expect(newsParts(feat('Second Wind'))).toEqual([
      { label: 'What it says', text: true, mine: ['Old words.'], rule: [now.d] },
      { label: 'Uses and cost', text: false, mine: ['3 uses', 'Long rest'], rule: ['1 use', 'Short rest'] },
    ]);
  });
  it('marks the words that differ, on both sides, and gives up on unrelated texts', () => {
    expect(wordChanges('regain 1d10 HP once', 'regain 1d10 + level HP')).toEqual([
      [
        ['regain 1d10 HP ', false],
        ['once', true],
      ],
      [
        ['regain 1d10 ', false],
        ['+ level ', true],
        ['HP', false],
      ],
    ]);
    expect(wordChanges('My very own words here', 'Something else entirely, by the book')).toBeNull();
  });
  it('replaces only when told to; Undo gives back what was there, and the offer', () => {
    pretend({ d: [textHash('Old words.')], m: { uses: [{ usesMax: 3, usesPer: 'short' }] } });
    const was = card({ desc: 'My own words.', usesMax: 5, usesUsed: 2, combat: false });
    use({ classId: 'fighter', level: 3, features: [was] });
    const f = feat('Second Wind');
    takeRule(f);
    expect([f.desc, f.usesMax, f.usesUsed, f.combat, newsKind(f)]).toEqual([
      row('Fighter', 'Second Wind').d,
      1,
      1,
      true,
      'taken',
    ]);
    undoRule(f);
    const { news: _, ...now } = clone(f);
    expect(now).toEqual(clone(was));
    expect(newsKind(f)).toBe('offer');
  });
  it('says "Replaced" until the sheet is next opened', () => {
    pretend({ d: [textHash('Old words.')] });
    use({ classId: 'fighter', level: 3, features: [card({ usesMax: 1 })] });
    takeRule(feat('Second Wind'));
    use(clone(S) as unknown as Record<string, unknown>);
    expect(feat('Second Wind').news).toBeUndefined();
    expect(feat('Second Wind').desc).toBe(row('Fighter', 'Second Wind').d);
  });
  it('keeps offering across a reload; "Keep mine" ends it until the next correction', () => {
    pretend({ d: [textHash('Old words.')] });
    use({ classId: 'fighter', level: 3, features: [card({})] });
    use(clone(S) as unknown as Record<string, unknown>);
    expect(newsKind(feat('Second Wind'))).toBe('offer');
    keepMine(feat('Second Wind'));
    use(clone(S) as unknown as Record<string, unknown>);
    expect([feat('Second Wind').desc, newsKind(feat('Second Wind'))]).toEqual(['Old words.', null]);
    use({ ...(clone(S) as unknown as Record<string, unknown>), libV: LIB_V - 1 });
    expect([feat('Second Wind').desc, newsKind(feat('Second Wind'))]).toEqual(['Old words.', 'offer']);
  });
  it('gives a card an earlier version replaced by itself back, and offers the rule instead', () => {
    const f = { ...fresh(), news: { left: [], was: { desc: 'Old words.' }, auto: true } };
    use({ classId: 'fighter', level: 3, libV: LIB_V, features: [f] });
    expect([feat('Second Wind').desc, newsKind(feat('Second Wind'))]).toEqual(['Old words.', 'offer']);
  });
  it('offers a renamed row its new name, on the same card', () => {
    const hob = (over: object) => ({
      title: 'Saving Face',
      desc: 'Old words.',
      fx: [],
      source: { kind: 'race', raceName: 'Hobgoblin', ...over },
    });
    for (const src of [{ grantKey: 'race|Hobgoblin|Saving Face' }, {}]) {
      use({ raceId: 'hobgoblin', level: 3, features: [hob(src)] });
      expect(S.features).toHaveLength(1);
      expect(S.features[0]).toMatchObject({ title: 'Saving Face', desc: 'Old words.' });
      expect(newsParts(S.features[0])[0]).toMatchObject({ mine: ['Saving Face'], rule: ['Fortune from the Many'] });
    }
  });
  it('opening a sheet never takes a card away, also one whose row is gone or no longer given', () => {
    const race = { kind: 'race', raceName: 'Orc' };
    const features = [
      { title: 'Aggressive', desc: 'x', fx: [], source: { ...race, grantKey: 'race|Orc|Aggressive' } },
      fresh(),
    ];
    use({ classId: 'wizard', raceId: 'orc', level: 3, autoGrant: true, features });
    expect(S.features.map(f => f.title)).toEqual(expect.arrayContaining(['Aggressive', 'Second Wind']));
    S.level = 4;
    syncGrantedFeatures();
    expect(S.features.map(f => f.title)).toEqual(expect.arrayContaining(['Aggressive', 'Second Wind']));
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
  it('can take out what was added on opening', () => {
    use({ classId: 'fighter', level: 3, autoGrant: true, features: [fresh()] });
    expect(LIB_NOTE.added).toContain('Action Surge');
    expect(canPutBack()).toBe(true);
    putBackLibraryCards();
    expect(S.features.map(f => f.title)).toEqual(['Second Wind']);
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
    expect(LIB_NOTE.offers).toEqual([]);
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
  it('a card frozen at the level it was added at stays, and is offered the rule', () => {
    const at = (n: number) => ({ ...tough(), mechV: undefined, fx: [{ t: 'stat', stat: 'hpmax', n }] });
    use({ classId: 'fighter', level: 9, features: [at(8)] });
    expect(fxStat('hpmax')).toBe(8);
    takeRule(feat('Tough'));
    expect(fxStat('hpmax')).toBe(18);
    use({ classId: 'fighter', level: 9, features: [at(25)] });
    expect(fxStat('hpmax')).toBe(25);
  });
});
