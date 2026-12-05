import { configure, runInAction, toJS } from 'mobx';
import { beforeEach, describe, expect, it } from 'vitest';
import { SPELLCASTING } from '../data/classes-races';
import {
  ASC,
  arcanaInfo,
  ascCancel,
  ascSeal,
  ascStages,
  ascUndo,
  learnSpell,
  openLevelUp,
  spellsLearned,
} from '../features/levelup/ascension';
import { applyBuild, editAsi } from '../rules/build';
import { migrateAll } from '../store/migrate';
import { defaultState, replaceState, S } from '../store/state';
import type { Character } from '../types';

configure({ enforceActions: 'never' });

function use(over: Record<string, unknown> = {}) {
  runInAction(() => {
    replaceState(Object.assign(defaultState(), JSON.parse(JSON.stringify(over))) as Character);
    migrateAll();
    applyBuild();
  });
}
const wizard3 = {
  classId: 'wizard',
  level: 3,
  raceId: 'human',
  subclass: 'School of Evocation',
  subclassClassId: 'wizard',
  hpMax: 17,
  hpCurrent: 17,
  abilities: { str: 8, dex: 14, con: 14, int: 16, wis: 12, cha: 10 },
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('Ascension (staged Level Up)', () => {
  it('picks the stages this level actually has', () => {
    use(wizard3);
    expect(ascStages()).toEqual(['vitality', 'power', 'arcana', 'gifts']);
    use({ classId: 'fighter', level: 2, raceId: 'human' });
    expect(ascStages()).toEqual(['vitality', 'path', 'gifts']);
  });

  it('abandoning puts back every pick made along the way', () => {
    use(wizard3);
    const before = JSON.stringify(toJS(S));
    openLevelUp();
    const at = { L: 4 };
    editAsi(at).choice = 'asi';
    editAsi(at).a = 'int';
    editAsi(at).b = 'int';
    learnSpell('Misty Step', 2);
    expect(spellsLearned().map(x => x[2])).toEqual(['Misty Step']);
    ascCancel();
    expect(JSON.stringify(toJS(S))).toBe(before);
    expect(sessionStorage.getItem('dnd5e-binder-ascension')).toBeNull();
  });

  it('seals level and HP, and Undo takes it all back', () => {
    use(wizard3);
    const before = JSON.stringify(toJS(S));
    openLevelUp();
    expect(sessionStorage.getItem('dnd5e-binder-ascension')).not.toBeNull();
    ASC.hpMode = 'roll';
    ASC.hpRoll = 5;
    ascSeal();
    expect(S.level).toBe(4);
    expect(S.hpMax).toBe(17 + 5 + 2); // d6 roll 5 + CON +2
    ascUndo();
    expect(JSON.stringify(toJS(S))).toBe(before);
  });

  it('reads known/prepared counts at the new level', () => {
    use(wizard3);
    openLevelUp();
    const a = arcanaInfo();
    expect(a.cantrips).toMatchObject({ was: 3, now: 4 });
    expect(a.prep?.now).toBe(3 + 4); // INT 16 (+3) + wizard level 4
    expect(a.maxLv).toBe(2);
    expect(a.book).toBe(2);
    ascCancel();
  });

  it('has a full 20-level row for every known/cantrip table', () => {
    for (const sc of Object.values(SPELLCASTING)) {
      if (sc.cantrips) expect(sc.cantrips).toHaveLength(20);
      if (sc.known) expect(sc.known).toHaveLength(20);
    }
  });
});
