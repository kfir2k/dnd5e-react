// Spells a subclass gives (always prepared, always known), and the class spell lists.
import { configure, runInAction } from 'mobx';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CLASS_SPELLS, SUBCLASS_SPELLS } from '../data/spell-lists';
import { SPELL_DB } from '../data/spells';
import { applyBuild } from '../rules/build';
import { castingHave, spellNeedsPrep } from '../rules/casting';
import {
  addSubclassSpells,
  classSpellList,
  offListNote,
  subclassSpellsAsk,
  subclassSpellsMissing,
} from '../rules/subclassSpells';
import { migrateAll, startDerived } from '../store/migrate';
import { defaultState, replaceState, S } from '../store/state';
import type { Character } from '../types';

configure({ enforceActions: 'never' });
beforeAll(() => startDerived());
beforeEach(() => localStorage.clear());
function build(over: Record<string, unknown>) {
  runInAction(() => {
    replaceState(Object.assign(defaultState(), { autoGrant: true, buildMigrated: true }, over) as Character);
    migrateAll();
    applyBuild();
  });
}
const names = () => S.spellLevels.flatMap(l => l.spells.map(sp => sp.name)).filter(Boolean);
const cleric = (over = {}) => ({
  classId: 'cleric',
  subclass: 'Life Domain',
  subclassClassId: 'cleric',
  level: 5,
  ...over,
});

describe('always-prepared spells', () => {
  it('a Life Cleric 5 has its six domain spells, ready and uncounted', () => {
    build(cleric());
    expect(names().sort()).toEqual(
      ['Beacon of Hope', 'Bless', 'Cure Wounds', 'Lesser Restoration', 'Revivify', 'Spiritual Weapon'].sort(),
    );
    expect(castingHave('cleric')).toEqual({ cantrips: 0, leveled: 0, prepared: 0 });
    expect(S.spellLevels[1].spells.some(spellNeedsPrep)).toBe(false);
  });
  it('another domain or a lower level takes back only what the domain gave', () => {
    build(cleric());
    S.spellLevels[1].spells.push({
      ...S.spellLevels[1].spells[0],
      name: 'Sanctuary',
      always: undefined,
      grant: undefined,
    });
    S.level = 3;
    applyBuild();
    expect(names()).not.toContain('Revivify');
    expect(names()).toContain('Spiritual Weapon');
    S.subclass = 'War Domain';
    applyBuild();
    expect(names()).toContain('Sanctuary');
    expect(names()).toContain('Divine Favor');
    expect(names()).not.toContain('Bless');
  });
  it("marks the player's own copy instead of doubling it, and leaves it when the domain goes", () => {
    build(cleric({ autoGrant: false }));
    expect(names()).toEqual([]);
    S.spellLevels[1].spells.push({
      name: 'Bless',
      prep: true,
      meta: '',
      desc: 'mine',
      castTag: '',
      conc: true,
      ritual: false,
      dmg: '',
      dmgType: '',
    });
    expect(subclassSpellsMissing()).toHaveLength(6);
    addSubclassSpells();
    expect(names().filter(n => n === 'Bless')).toHaveLength(1);
    expect(subclassSpellsMissing()).toEqual([]);
    S.subclass = 'War Domain';
    applyBuild();
    expect(names()).toEqual(['Bless']);
    expect(S.spellLevels[1].spells[0].always).toBeUndefined();
  });
  it('a spell swapped for another of its level stays swapped', () => {
    build({ classId: 'sorcerer', subclass: 'Clockwork Soul', subclassClassId: 'sorcerer', level: 1 });
    expect(names()).toEqual(['Alarm', 'Protection from Evil and Good']);
    S.spellLevels[1].spells[0].name = 'Shield';
    applyBuild();
    expect(names()).toEqual(['Shield', 'Protection from Evil and Good']);
  });
  it('waits for the land a Circle of the Land druid chose', () => {
    build({ classId: 'druid', subclass: 'Circle of the Land', subclassClassId: 'druid', level: 3 });
    expect(subclassSpellsAsk()).toEqual(['Circle Spells', 'Land']);
    expect(names()).toEqual([]);
  });
});

describe('class lists', () => {
  it('every name is in the spell list, and every subclass kind fits its class', () => {
    for (const [id, set] of Object.entries(CLASS_SPELLS))
      for (const n of set) expect(SPELL_DB[n.toLowerCase()]?.n, `${id} ${n}`).toBe(n);
    for (const [g, d] of Object.entries(SUBCLASS_SPELLS))
      for (const rows of Object.values(d.lists))
        for (const [, ...list] of rows) for (const n of list) expect(SPELL_DB[n.toLowerCase()]?.n, `${g} ${n}`).toBe(n);
  });
  it('a subclass widens its class’s list', () => {
    expect(classSpellList('cleric')!.has('Fireball')).toBe(false);
    expect(classSpellList('cleric', 'Light Domain')!.has('Fireball')).toBe(true);
    expect(classSpellList('warlock', 'The Fiend')!.has('Fireball')).toBe(true);
    expect(classSpellList('fighter', 'Eldritch Knight')!.has('Fireball')).toBe(true);
    expect(classSpellList('fighter')).toBeNull();
    expect(offListNote('Fireball', 'cleric')).toBe('Not on the Cleric list');
    expect(offListNote('My homebrew', 'cleric')).toBe('');
  });
});
