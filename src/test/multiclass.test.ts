import { configure, runInAction, toJS } from 'mobx';
import { beforeEach, describe, expect, it } from 'vitest';
import { longRest, shortRest } from '../components/ambience';
import { FEATURE_LIB, RACE_LIB } from '../data/libraries';
import {
  ASC,
  arcanaInfo,
  ascSeal,
  ascStages,
  learnSpell,
  openLevelUp,
  setAscClass,
} from '../features/levelup/ascension';
import {
  addClass,
  addCustomClass,
  applyBuild,
  asiEntry,
  editAsi,
  hdLongRest,
  hdPools,
  hdSpend,
  removeClass,
  rulesHitDice,
  setExtraLevel,
} from '../rules/build';
import { mainCaster, multiclassCasterLevel, pactFor, slotsFor, spellAbilityOf, spellNeedsPrep } from '../rules/casting';
import {
  charClasses,
  classCastAbility,
  classLevel,
  classLine,
  featureLevel,
  multiclassUnmet,
  prereqUnmet,
} from '../rules/classes';
import { spellDCAtk } from '../rules/cockpit';
import { score, usesLvValue } from '../rules/effects';
import { grantedPlan, quickAddFeature, quickRemoveFeature } from '../rules/grants';
import { grantLibSpells } from '../rules/innate';
import { PACT_SLOT, slotLevels, spendSlot } from '../rules/slots';
import { migrateAll } from '../store/migrate';
import { defaultState, replaceState, S } from '../store/state';
import type { Character } from '../types';

configure({ enforceActions: 'never' });

// buildMigrated: these are sheets made by this version, not old saves whose hand edits migrateBuild keeps.
function use(over: Record<string, unknown> = {}) {
  runInAction(() => {
    replaceState(Object.assign(defaultState(), { buildMigrated: true }, JSON.parse(JSON.stringify(over))) as Character);
    migrateAll();
    applyBuild();
  });
}
const ABS = { str: 14, dex: 14, con: 14, int: 14, wis: 14, cha: 14 };
const slots = () => S.spellLevels.slice(1).map(l => l.total);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('Multiclass: class levels', () => {
  it('a single-class sheet reads exactly as before', () => {
    use({ classId: 'fighter', level: 5, raceId: 'human' });
    expect(charClasses()).toEqual([{ classId: 'fighter', level: 5, subclass: '', primary: true }]);
    expect(classLine()).toBe('Fighter 5');
    expect(S.classLevel).toBe('Fighter 5');
    expect(S.multiclass).toBeUndefined();
  });

  it('S.level is the total; the first class has what the others leave', () => {
    use({ classId: 'fighter', level: 8, raceId: 'human', multiclass: [{ classId: 'wizard', level: 3, subclass: '' }] });
    expect(classLevel('fighter')).toBe(5);
    expect(classLevel('wizard')).toBe(3);
    expect(classLine()).toBe('Fighter 5 / Wizard 3');
    expect(S.classLevel).toBe('Fighter 5 / Wizard 3');
    expect(S.profBonus).toBe(3); // character level 8
  });

  it('adding, levelling and removing a class moves the total with it', () => {
    use({ classId: 'fighter', level: 5, raceId: 'human', abilities: ABS });
    addClass('wizard');
    expect(S.level).toBe(6);
    expect(classLevel('fighter')).toBe(5);
    expect(classLevel('wizard')).toBe(1);
    expect(S.otherProfs).toEqual([]); // Wizard brings no proficiencies
    setExtraLevel('wizard', 3);
    expect(S.level).toBe(8);
    removeClass('wizard');
    expect(S.level).toBe(5);
    expect(S.multiclass).toBeUndefined();
  });

  it('a new class brings only its multiclass proficiencies', () => {
    use({ classId: 'wizard', level: 4, raceId: 'human', abilities: ABS });
    addClass('fighter');
    expect(S.otherProfs).toEqual(['Light Armor', 'Medium Armor', 'Shields', 'Simple Weapons', 'Martial Weapons']);
    // Saving throws stay the first class's.
    expect(S.saveProf.int && S.saveProf.wis).toBe(true);
    expect(S.saveProf.str || S.saveProf.con).toBe(false);
  });

  it('never goes past 20 levels in all', () => {
    use({ classId: 'fighter', level: 19, raceId: 'human' });
    addClass('rogue');
    expect(S.level).toBe(20);
    addClass('wizard');
    expect(S.multiclass?.map(e => e.classId)).toEqual(['rogue']);
    setExtraLevel('rogue', 15);
    expect(S.level).toBe(20);
    expect(classLevel('rogue')).toBe(1);
  });

  it('checks prerequisites both ways, without blocking', () => {
    use({ classId: 'fighter', level: 3, raceId: 'human', abilities: { ...ABS, int: 10, str: 10, dex: 10 } });
    expect(prereqUnmet('fighter', score)).toEqual(['Strength 13 or Dexterity 13']);
    expect(multiclassUnmet('wizard', score)).toEqual([
      'Fighter: Strength 13 or Dexterity 13',
      'Wizard: Intelligence 13',
    ]);
    expect(prereqUnmet('monk', k => (k === 'dex' ? 13 : 10))).toEqual(['Wisdom 13']);
    addClass('wizard'); // warn, don't block
    expect(classLevel('wizard')).toBe(1);
  });
});

describe('Multiclass: features follow their own class level', () => {
  it('library level tables read the feature class level, not the character level', () => {
    use({
      classId: 'barbarian',
      level: 8,
      raceId: 'human',
      multiclass: [{ classId: 'fighter', level: 5, subclass: '' }],
    });
    const rage = FEATURE_LIB.find(e => e.n === 'Rage' && e.g === 'Barbarian')!;
    expect(featureLevel(rage)).toBe(3);
    expect(usesLvValue(rage)).toBe(3); // 3 rages at barbarian 3 (not 4, as at level 8)
  });

  it('grants every class its features at its own level, each with its own key', () => {
    use({ classId: 'fighter', level: 6, raceId: 'human', multiclass: [{ classId: 'wizard', level: 2, subclass: '' }] });
    const keys = grantedPlan().map(p => p.key);
    expect(keys).toContain('class|fighter|Action Surge');
    expect(keys).toContain('class|wizard|Arcane Recovery');
    expect(keys.some(k => k === 'class|fighter|Extra Attack (Fighter)')).toBe(false); // fighter 4
  });

  it('ASIs come from class levels, keyed per class', () => {
    use({ classId: 'fighter', level: 8, raceId: 'human', multiclass: [{ classId: 'wizard', level: 4, subclass: '' }] });
    editAsi({ L: 4 }).choice = 'asi';
    editAsi({ L: 4, cls: 'wizard' }).choice = 'feat';
    expect(Object.keys(S.asi).sort()).toEqual(['4', 'wizard:4']);
    expect(asiEntry({ L: 4, cls: 'wizard' }).choice).toBe('feat');
    setExtraLevel('wizard', 3);
    expect(Object.keys(S.asi)).toEqual(['4']); // wizard 3 hasn't earned it any more
  });
});

describe('Multiclass: hit dice', () => {
  it('pools dice by size and spends them separately', () => {
    use({ classId: 'paladin', level: 8, raceId: 'human', multiclass: [{ classId: 'cleric', level: 3, subclass: '' }] });
    expect(rulesHitDice()).toBe('5d10 + 3d8');
    expect(S.hdTotal).toBe('5d10 + 3d8');
    hdSpend('d10', 1);
    hdSpend('d8', 1);
    hdSpend('d8', 1);
    expect(hdPools()).toEqual([
      { die: 'd10', n: 5, used: 1 },
      { die: 'd8', n: 3, used: 2 },
    ]);
    expect(S.hdUsed).toBe(1);
    // A long rest gives back half the total (4) — the biggest dice first.
    hdLongRest();
    expect(hdPools().map(p => p.used)).toEqual([0, 0]);
  });

  it('same-size dice pool together', () => {
    use({
      classId: 'paladin',
      level: 10,
      raceId: 'human',
      multiclass: [{ classId: 'fighter', level: 5, subclass: '' }],
    });
    expect(rulesHitDice()).toBe('10d10');
  });
});

describe('Multiclass spellcasting', () => {
  const at = (classId: string, level: number, extra: [string, number, string?][] = []) =>
    use({
      classId,
      level: level + extra.reduce((n, e) => n + e[1], 0),
      raceId: 'human',
      abilities: ABS,
      multiclass: extra.map(([c, l, s]) => ({ classId: c, level: l, subclass: s || '' })),
    });

  it('a single class keeps its own table', () => {
    at('paladin', 5);
    expect(slots().slice(0, 3)).toEqual([4, 2, 0]);
    at('paladin', 1);
    expect(slots().every(n => !n)).toBe(true);
    at('artificer', 1);
    expect(slots()[0]).toBe(2);
  });

  it('adds caster levels on the Multiclass Spellcaster table', () => {
    at('paladin', 2, [['sorcerer', 3]]);
    expect(multiclassCasterLevel()).toBe(4); // 1 + 3
    expect(slots().slice(0, 3)).toEqual([4, 3, 0]);
    at('ranger', 4, [['wizard', 3]]); // the SRD's own example: four 1st, three 2nd, two 3rd
    expect(slots().slice(0, 4)).toEqual([4, 3, 2, 0]);
    at('artificer', 3, [['wizard', 1]]);
    expect(multiclassCasterLevel()).toBe(3); // ceil(3/2) + 1
    at('fighter', 3, [['wizard', 2]]);
    expect(multiclassCasterLevel()).toBe(2); // a plain Fighter adds nothing…
    at('fighter', 3, [['wizard', 2]]);
    S.subclass = 'Eldritch Knight';
    applyBuild();
    expect(multiclassCasterLevel()).toBe(3); // …an Eldritch Knight a third
  });

  it('only one class with Spellcasting uses that class table (Paladin 1 is not a caster yet)', () => {
    at('sorcerer', 3, [['paladin', 1]]);
    expect(slotsFor().slice(0, 2)).toEqual([4, 2]);
  });

  it('third casters get their own table from 3rd level', () => {
    at('fighter', 7);
    S.subclass = 'Eldritch Knight';
    applyBuild();
    expect(slots().slice(0, 2)).toEqual([4, 2]);
    expect(mainCaster()).toBe('fighter');
    expect(S.spellAbility).toBe('int');
    at('rogue', 2);
    S.subclass = 'Arcane Trickster';
    applyBuild();
    expect(slots().every(n => !n)).toBe(true);
  });

  it('keeps Pact Magic apart: its own pool, back on a short rest', () => {
    at('sorcerer', 2, [['warlock', 3]]);
    expect(slots().slice(0, 2)).toEqual([3, 0]); // sorcerer 2's own table
    expect(pactFor()).toEqual({ total: 2, lv: 2 });
    expect(S.pact).toEqual({ total: 2, used: 0, lv: 2 });
    spendSlot(1);
    spendSlot(PACT_SLOT);
    expect(slotLevels().map(r => [r.L, r.left, !!r.pact])).toEqual([
      [1, 2, false],
      [2, 1, true],
    ]);
    shortRest();
    expect(S.pact!.used).toBe(0);
    expect(S.spellLevels[1].used).toBe(1); // sorcerer slots wait for a long rest
    longRest();
    expect(S.spellLevels[1].used).toBe(0);
  });

  it('casts each spell with its own class ability', () => {
    at('cleric', 3, [['wizard', 2]]);
    S.abilities.wis = 16;
    S.abilities.int = 12;
    S.spellLevels[1].spells.push(
      { name: 'Bless', prep: true, meta: '', desc: '', castTag: '', conc: true, ritual: false, dmg: '', dmgType: '' },
      {
        name: 'Shield',
        prep: false,
        meta: '',
        desc: '',
        castTag: '',
        conc: false,
        ritual: false,
        dmg: '',
        dmgType: '',
        cls: 'wizard',
      },
    );
    const [bless, shield] = S.spellLevels[1].spells;
    expect(spellAbilityOf(bless)).toBe('wis');
    expect(spellAbilityOf(shield)).toBe('int');
    expect(spellDCAtk(bless).dc).toBe(8 + 3 + 3);
    expect(spellDCAtk(shield).dc).toBe(8 + 3 + 1);
  });
});

describe('Multiclass Level Up', () => {
  it('levels the chosen class: its hit die, its stages, its features', () => {
    use({ classId: 'fighter', level: 5, raceId: 'human', abilities: ABS, hpMax: 44, hpCurrent: 44 });
    openLevelUp();
    expect(ASC.stages).toEqual(['vitality', 'power', 'gifts']); // fighter 6: an ASI
    setAscClass('wizard');
    expect(ASC.stages).toEqual(['vitality', 'arcana', 'gifts']);
    const a = arcanaInfo();
    expect(a.cantrips?.now).toBe(3);
    expect(a.slotsNow[0]).toBe(2);
    learnSpell('Magic Missile', a.maxLv);
    ascSeal();
    expect(classLine()).toBe('Fighter 5 / Wizard 1');
    expect(S.hpMax).toBe(44 + 4 + 2); // d6 average + CON
    // Learned as a Wizard spell (the Fighter didn't cast when it was learned) — cast with INT either way.
    expect(S.spellLevels[1].spells.find(s => s.name === 'Magic Missile')?.cls).toBe('wizard');
    expect(slots()[0]).toBe(2);
  });

  it('a class joined at 1st level can choose its subclass before its row exists', () => {
    use({ classId: 'fighter', level: 2, raceId: 'human', abilities: ABS });
    openLevelUp();
    setAscClass('cleric');
    expect(ascStages('cleric')).toEqual(['vitality', 'path', 'arcana', 'gifts']);
  });

  it('a snapshot covers the new fields', () => {
    use({ classId: 'fighter', level: 5, raceId: 'human', abilities: ABS });
    const before = JSON.stringify(toJS(S));
    openLevelUp();
    setAscClass('rogue');
    ascSeal();
    expect(S.multiclass).toEqual([{ classId: 'rogue', level: 1, subclass: '' }]);
    expect(before).not.toBe(JSON.stringify(toJS(S)));
  });
});

describe('Innate magic: spells cast without a slot', () => {
  it('a racial trait adds its spells, cast free once a long rest with its own ability', () => {
    use({ classId: 'wizard', level: 5, raceId: 'tiefling', abilities: { ...ABS, cha: 16, int: 12 } });
    const ent = RACE_LIB.find(e => e.n === 'Infernal Legacy — Hellish Rebuke')!;
    quickAddFeature(
      ent,
      { kind: 'race', raceName: 'Tiefling' },
      'race|Tiefling|Infernal Legacy — Hellish Rebuke',
      'race',
    );
    const sp = S.spellLevels[1].spells.find(s => s.name === 'Hellish Rebuke')!;
    expect(sp).toMatchObject({ cls: 'other', ab: 'cha', free: { n: 1, per: 'long', used: 0, lv: 2, noSlot: true } });
    expect(spellDCAtk(sp).dc).toBe(8 + 3 + 4); // CHA 18 with the Tiefling's +2 — not the wizard's INT
    expect(spellNeedsPrep(sp)).toBe(false);
    sp.free!.used = 1;
    shortRest();
    expect(sp.free!.used).toBe(1);
    longRest();
    expect(sp.free!.used).toBe(0);
    // Adding it twice doesn't double the spell; removing the card takes it away.
    grantLibSpells(ent);
    expect(S.spellLevels[1].spells.filter(s => s.name === 'Hellish Rebuke')).toHaveLength(1);
    quickRemoveFeature('race|Tiefling|Infernal Legacy — Hellish Rebuke');
    expect(S.spellLevels[1].spells.some(s => s.name === 'Hellish Rebuke')).toBe(false);
  });

  it('a racial cantrip is simply known, at will', () => {
    use({ classId: 'fighter', level: 1, raceId: 'tiefling', abilities: ABS });
    grantLibSpells(RACE_LIB.find(e => e.n === 'Infernal Legacy'));
    const sp = S.spellLevels[0].spells.find(s => s.name === 'Thaumaturgy')!;
    expect(sp.free).toBeUndefined();
    expect(sp.ab).toBe('cha');
  });
});

describe('Custom classes and class overrides', () => {
  it('a custom class is exactly what its row says', () => {
    use({ classId: 'fighter', level: 5, raceId: 'human', abilities: { ...ABS, wis: 16 } });
    const id = addCustomClass('Moonbound');
    expect(classLine()).toBe('Fighter 5 / Moonbound 1');
    expect(S.level).toBe(6);
    const row = S.multiclass!.find(e => e.classId === id)!;
    row.ov = { ...row.ov, hd: 12, cast: 'half', ab: 'wis', saves: ['wis'] };
    setExtraLevel(id, 4);
    expect(rulesHitDice()).toBe('5d10 + 4d12');
    expect(S.saveProf.wis).toBe(true); // added by the custom class
    expect(slots().slice(0, 2)).toEqual([3, 0]); // a half caster 4 alone: its own table
    expect(mainCaster()).toBe(id);
    expect(S.spellAbility).toBe('wis');
    removeClass(id);
    expect(S.level).toBe(5);
    expect(S.saveProf.wis).toBe(false);
  });

  it('a built-in class row can take over its defaults, and the first class its caster type', () => {
    use({
      classId: 'fighter',
      level: 8,
      raceId: 'human',
      abilities: ABS,
      multiclass: [{ classId: 'wizard', level: 2, subclass: '' }],
    });
    expect(rulesHitDice()).toBe('6d10 + 2d6');
    S.multiclass![0].ov = { hd: 8, ab: 'cha' };
    applyBuild();
    expect(rulesHitDice()).toBe('6d10 + 2d8');
    expect(classCastAbility('wizard')).toBe('cha');
    // A Fighter the DM made a caster: Build ▸ Customize ▸ Spellcasting.
    S.buildOverride.castType = 'full';
    applyBuild();
    expect(multiclassCasterLevel()).toBe(6 + 2); // fighter 6 as a full caster + wizard 2
  });

  it('a hit-dice line typed in Customize is the pool as typed', () => {
    use({
      classId: 'fighter',
      level: 8,
      raceId: 'human',
      buildOverride: { hdTotal: '5d10 + 3d12' },
      hdTotal: '5d10 + 3d12',
    });
    expect(hdPools().map(p => `${p.n}${p.die}`)).toEqual(['5d10', '3d12']);
  });

  it('adds a class’s flat DC / attack bonus to its spells', () => {
    use({ classId: 'cleric', level: 5, raceId: 'human', abilities: { ...ABS, wis: 16 } });
    S.spellMods = { cleric: { dc: 1, atk: 2 } };
    expect(spellDCAtk().dc).toBe(8 + 3 + 3 + 1);
    expect(spellDCAtk().atk).toBe(3 + 3 + 2);
  });
});
