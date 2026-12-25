// What a card asks and what the answer brings along: a spell on the Spells tab, a maneuver as a card of its own.
import { configure, runInAction } from 'mobx';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FEATURE_LIB, RACE_LIB } from '../data/libraries';
import { addFromLibrary } from '../features/features/FeaturePicker';
import { useFeature as spend, undoFeatureSpend } from '../features/features/switches';
import { applyBuild, attuneLimit } from '../rules/build';
import { choicesLeft, openChoices, score } from '../rules/effects';
import { cardsAsking, dropCardExtras, rowPicks, setPick, spellPicks } from '../rules/picks';
import { migrateAll, startDerived } from '../store/migrate';
import { defaultState, replaceState, S } from '../store/state';
import { ui } from '../store/ui';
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
beforeEach(() => {
  localStorage.clear();
  ui.ckUndo = null;
});
const card = (title: string) => S.features.find(f => f.title === title) as Feature;
const add = (n: string, g = 'Feats') => {
  addFromLibrary({ e: FEATURE_LIB.find(e => e.n === n && e.g === g)!, kind: g === 'Feats' ? 'feat' : 'class' });
  return card(n);
};
const pick = (f: Feature, label: string, ...v: string[]) => {
  const c = f.choices!.find(x => x.label === label)!;
  v.forEach((x, i) => setPick(f, c, i, x));
};
const spell = (name: string) => S.spellLevels.flatMap(l => l.spells).find(s => s.name === name);

describe('picking spells on a card', () => {
  it('Magic Initiate: the class decides the list and the ability', () => {
    build({ classId: 'fighter', level: 1 });
    const f = add('Magic Initiate');
    const cantrips = f.choices!.find(c => c.label === 'Cantrips')!;
    expect(spellPicks(f, cantrips)).toEqual([]);
    pick(f, 'Class', 'druid');
    expect(spellPicks(f, cantrips).map(s => s.n)).toContain('Shillelagh');
    pick(f, 'Cantrips', 'Shillelagh', 'Guidance');
    pick(f, '1st-level spell', 'Entangle');
    expect(choicesLeft(f)).toBe(0);
    expect(spell('Entangle')).toMatchObject({ ab: 'wis', free: { n: 1, per: 'long', noSlot: true } });
    expect(spell('Shillelagh')).toMatchObject({ ab: 'wis' });
    pick(f, '1st-level spell', 'Goodberry');
    expect(spell('Entangle')).toBeUndefined();
    dropCardExtras(f);
    expect(S.spellLevels.flatMap(l => l.spells).filter(s => s.name)).toEqual([]);
  });
  it('Fey Touched: one pick raises the score and casts both spells', () => {
    build({ classId: 'rogue', level: 4 });
    const f = add('Fey Touched');
    expect(spell('Misty Step')?.free).toMatchObject({ n: 1, per: 'long' });
    const was = score('cha');
    pick(f, 'Ability', 'cha');
    pick(f, '1st-level spell', 'Bless');
    expect(score('cha')).toBe(was + 1);
    expect([spell('Misty Step')!.ab, spell('Bless')!.ab]).toEqual(['cha', 'cha']);
    const schools = spellPicks(f, f.choices![1]).map(s => s.sc);
    expect(new Set(schools)).toEqual(new Set(['D', 'E']));
  });
  it('Mystic Arcanum: the card counts its use until the spell does', () => {
    build({ classId: 'warlock', level: 11 });
    const f = card('Mystic Arcanum (6th Level)');
    expect(f.usesMax).toBe(1);
    pick(f, 'Spell', 'Eyebite');
    expect(f.usesMax).toBe(0);
    expect(spell('Eyebite')?.free).toMatchObject({ n: 1, noSlot: true });
  });
  it('asks a later spell only at its level', () => {
    build({ classId: 'ranger', level: 5 });
    const f = add('Primal Awareness', 'Ranger');
    expect(openChoices(f).map(c => c.label)).toEqual(['Spell (5th level)']);
    expect(cardsAsking()).toContain(f);
  });
});

describe('picking from a pool on a card', () => {
  it('Martial Adept brings two maneuvers, paid with its own die', () => {
    build({ classId: 'rogue', level: 4 });
    const f = add('Martial Adept');
    pick(f, 'Maneuvers', 'Riposte', 'Parry');
    expect(card('Riposte')).toMatchObject({ costFrom: 'Combat Superiority', actionType: 'reaction' });
    spend(S.features.indexOf(card('Riposte')));
    expect(card('Martial Adept').usesUsed).toBe(1);
    undoFeatureSpend(ui.ckUndo!);
    expect(card('Martial Adept').usesUsed).toBe(0);
    pick(card('Martial Adept'), 'Maneuvers', 'Ambush');
    expect([!!card('Riposte'), !!card('Ambush'), !!card('Parry')]).toEqual([false, true, true]);
    applyBuild();
    expect(card('Ambush')).toBeTruthy();
    dropCardExtras(card('Martial Adept'));
    expect([card('Ambush'), card('Parry')]).toEqual([undefined, undefined]);
  });
  it("a Battle Master's own dice go first", () => {
    build({ classId: 'fighter', subclass: 'Battle Master', level: 3 });
    pick(add('Martial Adept'), 'Maneuvers', 'Riposte');
    const i = () => S.features.indexOf(card('Riposte'));
    for (let k = 0; k < 4; k++) spend(i());
    expect([card('Combat Superiority').usesUsed, card('Martial Adept').usesUsed]).toEqual([4, 0]);
    spend(i());
    expect(card('Martial Adept').usesUsed).toBe(1);
  });
  it("Champion's second Fighting Style", () => {
    build({ classId: 'fighter', subclass: 'Champion', level: 10 });
    pick(card('Additional Fighting Style'), 'Fighting Style', 'Defense');
    expect(card('Defense').source?.by).toBe('Fighter — Champion|Additional Fighting Style');
  });
});

it('every question in the library can be answered', () => {
  for (const e of [...FEATURE_LIB, ...RACE_LIB])
    for (const c of e.choices || []) {
      const f = {
        title: e.n,
        desc: '',
        fx: [],
        choices: e.choices,
        chosen: { Class: ['wizard'] },
      } as unknown as Feature;
      if (c.kind === 'spell') expect(spellPicks(f, c).length, `${e.n}: ${c.label}`).toBeGreaterThanOrEqual(c.n || 1);
      if (c.kind === 'row') expect(rowPicks(c).length, `${e.n}: ${c.label}`).toBeGreaterThan(1);
    }
});
it('a fourth thing to attune to', () => {
  build({ classId: 'wizard', level: 4 });
  expect(attuneLimit()).toBe(3);
  S.features.push({ title: 'X', desc: '', fx: [{ t: 'stat', stat: 'attune', n: 1 }] });
  expect(attuneLimit()).toBe(4);
});

describe('race traits that are a choice', () => {
  const race = (raceId: string, over = {}) => build({ raceId, level: 5, ...over });
  it('a Kobold picks a legacy, and changing it takes the old one away', () => {
    race('kobold');
    const top = card('Kobold Legacy');
    setPick(top, top.choices![0], 0, 'Draconic Sorcery');
    const legacy = card('Draconic Sorcery');
    setPick(legacy, legacy.choices![0], 0, 'wis');
    setPick(legacy, legacy.choices![1], 0, 'Fire Bolt');
    expect(S.spellLevels[0].spells.find(s => s.name === 'Fire Bolt')?.ab).toBe('wis');
    setPick(top, top.choices![0], 0, 'Defiance');
    expect(S.features.some(f => f.title === 'Draconic Sorcery')).toBe(false);
    expect(S.spellLevels[0].spells.some(s => s.name === 'Fire Bolt')).toBe(false);
    applyBuild();
    expect(S.features.some(f => f.title === 'Defiance')).toBe(true);
  });
  it('a Half-Elf from before the choice keeps the trait, and picking it does not double it', () => {
    race('halfelf', {
      features: [
        {
          title: 'Skill Versatility',
          desc: 'Proficiency in two skills of your choice — add the matching skill effects.',
          source: { kind: 'race', raceName: 'Half-Elf', grantKey: 'race|Half-Elf|Skill Versatility' },
        },
      ] as never,
      raceSkillPicks: { 'Skill Versatility': ['arcana', 'history'] },
    });
    const same = () => S.features.filter(f => f.title === 'Skill Versatility').length;
    expect(same()).toBe(1);
    const top = card('Half-Elf Versatility');
    setPick(top, top.choices![0], 0, 'Skill Versatility');
    applyBuild();
    expect(same()).toBe(1);
  });
});
