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
  bovClaim,
  editAsi,
  hdLongRest,
  hdPools,
  hdSpend,
  removeClass,
  rulesHitDice,
  setExtraLevel,
} from '../rules/build';
import {
  arcanumCast,
  arcanumLevels,
  castingInfo,
  defaultLearnClass,
  mainCaster,
  maxSpellLevel,
  multiclassCasterLevel,
  pactFor,
  sheetMaxSpellLevel,
  slotsFor,
  slotsWhyLines,
  spellAbilityOf,
  spellNeedsPrep,
  spellTooHigh,
} from '../rules/casting';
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
import type { Character, Spell } from '../types';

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

// "You determine what spells you know and can prepare for each class individually, as if you were a
// single-classed member of that class … this table might give you spell slots of a level that is higher than
// the spells you know or can prepare" (wikidot-cache/rules/multiclassing.md).
describe('Multiclass spellcasting: how high each class’s spells go', () => {
  const at = (classId: string, level: number, extra: [string, number, string?][] = [], subclass = '') =>
    use({
      classId,
      subclass,
      level: level + extra.reduce((n, e) => n + e[1], 0),
      raceId: 'human',
      abilities: ABS,
      multiclass: extra.map(([c, l, s]) => ({ classId: c, level: l, subclass: s || '' })),
    });
  const ceil = (id: string) => maxSpellLevel(id, classLevel(id), id === S.classId ? S.subclass : '');
  const sp = (name: string, extra: Partial<Spell> = {}): Spell => ({
    name,
    prep: false,
    meta: '',
    desc: '',
    castTag: '',
    conc: false,
    ritual: false,
    dmg: '',
    dmgType: '',
    ...extra,
  });
  const upcastLine = () => slotsWhyLines().find(l => /only for casting your lower-level spells/.test(l)) || '';

  it.each([
    // [first class, level, others, subclass, slots 1st–5th, ceilings by class]
    ['cleric', 5, [['sorcerer', 5]], '', [4, 3, 3, 3, 2], { cleric: 3, sorcerer: 3 }],
    ['ranger', 4, [['wizard', 3]], '', [4, 3, 2, 0, 0], { ranger: 1, wizard: 2 }], // the rulebook's own example
    ['paladin', 6, [['sorcerer', 2]], '', [4, 3, 2, 0, 0], { paladin: 2, sorcerer: 1 }],
    ['artificer', 3, [['wizard', 2]], '', [4, 3, 0, 0, 0], { artificer: 1, wizard: 1 }],
    ['fighter', 7, [['wizard', 1]], 'Eldritch Knight', [4, 2, 0, 0, 0], { fighter: 2, wizard: 1 }],
    ['rogue', 3, [['bard', 2]], 'Arcane Trickster', [4, 2, 0, 0, 0], { rogue: 1, bard: 1 }],
    ['wizard', 5, [['fighter', 2]], '', [4, 3, 2, 0, 0], { wizard: 3, fighter: 0 }],
    ['sorcerer', 3, [['paladin', 1]], '', [4, 2, 0, 0, 0], { sorcerer: 2, paladin: 0 }],
    // Cleric (full) with Paladin (half, rounded down), in both orders.
    ['cleric', 5, [['paladin', 4]], '', [4, 3, 3, 1, 0], { cleric: 3, paladin: 1 }], // caster level 5 + 2
    ['cleric', 5, [['paladin', 1]], '', [4, 3, 2, 0, 0], { cleric: 3, paladin: 0 }], // the Cleric's own table
    ['cleric', 3, [['paladin', 6]], '', [4, 3, 3, 0, 0], { cleric: 2, paladin: 2 }], // 3 + 3
    ['paladin', 6, [['cleric', 3]], '', [4, 3, 3, 0, 0], { paladin: 2, cleric: 2 }],
    ['paladin', 1, [['cleric', 3]], '', [4, 2, 0, 0, 0], { paladin: 0, cleric: 2 }],
  ] as [string, number, [string, number][], string, number[], Record<string, number>][])(
    '%s %i + %j',
    (cls, lv, extra, sub, want, ceilings) => {
      at(cls, lv, extra, sub);
      expect(slots().slice(0, 5)).toEqual(want);
      for (const [id, n] of Object.entries(ceilings)) expect(ceil(id)).toBe(n);
    },
  );

  it('explains slots above every class’s spells, and the shared pool', () => {
    at('cleric', 5, [['sorcerer', 5]]);
    const lines = slotsWhyLines();
    expect(lines[0]).toBe('Spell slots: multiclass caster level 10 = Cleric 5 + Sorcerer 5');
    expect(lines).toContain("One shared pool — any of your classes' spells can use these slots");
    expect(upcastLine()).toBe('4th-level slots and up: only for casting your lower-level spells at a higher level');
    expect(sheetMaxSpellLevel()).toBe(3);
    at('ranger', 4, [['wizard', 3]]);
    expect(upcastLine()).toBe('3rd-level slots: only for casting your lower-level spells at a higher level');
    // One class's own table: nothing to explain beyond where the slots come from.
    at('wizard', 5, [['fighter', 2]]);
    expect(slotsWhyLines()).toEqual(["Spell slots: Wizard 5's own table"]);
  });

  it('a Paladin or Ranger 1 has no Spellcasting yet: nothing known or prepared', () => {
    at('sorcerer', 3, [['paladin', 1]]);
    const info = castingInfo('paladin', 1)!;
    expect(info.casts).toBe(false);
    expect(info.prep).toBe(0);
    expect(info.startsAt).toBe(2);
    expect(castingInfo('paladin', 2)!.prep).toBeGreaterThan(0);
    expect(castingInfo('ranger', 1)!.known).toBe(0);
  });

  it('Cleric + Paladin: each class its own ability, DC, attack and prepared count', () => {
    use({
      buildMigrated: true,
      classId: 'cleric',
      level: 9,
      raceId: 'human',
      abilities: { str: 16, dex: 10, con: 14, int: 8, wis: 16, cha: 14 },
      multiclass: [{ classId: 'paladin', level: 4, subclass: '' }],
    });
    expect(S.profBonus).toBe(4);
    expect(spellDCAtk('wis', 'cleric')).toEqual({ dc: 15, atk: 7 });
    expect(spellDCAtk(classCastAbility('paladin'), 'paladin')).toEqual({ dc: 14, atk: 6 });
    expect(castingInfo('cleric', 5)!.prep).toBe(3 + 5); // WIS + cleric level
    expect(castingInfo('paladin', 4)!.prep).toBe(2 + 2); // CHA + half the paladin level
    expect(slotsWhyLines()).toEqual([
      'Spell slots: multiclass caster level 7 = Cleric 5 + half of Paladin 4',
      "One shared pool — any of your classes' spells can use these slots",
      '4th-level slots: only for casting your lower-level spells at a higher level',
    ]);
  });

  it('new spells default to the first class that casts now (a Paladin 1 / Cleric 3 adds Cleric spells)', () => {
    at('paladin', 1, [['cleric', 3]]);
    expect(mainCaster()).toBe('paladin');
    expect(defaultLearnClass()).toBe('cleric');
    at('paladin', 2, [['cleric', 3]]);
    expect(defaultLearnClass()).toBe('paladin');
    at('cleric', 5, [['paladin', 4]]);
    expect(defaultLearnClass()).toBe('cleric');
  });

  it('Warlock: the pact level is its limit; pact slots and spell slots serve every class', () => {
    at('warlock', 5, [['sorcerer', 3]]);
    expect(pactFor()).toEqual({ total: 2, lv: 3 });
    expect(slots().slice(0, 2)).toEqual([4, 2]); // the Sorcerer's own table
    expect(ceil('warlock')).toBe(3);
    expect(ceil('sorcerer')).toBe(2);
    expect(slotsWhyLines()).toContain("Pact slots and spell slots each cast any of your classes' spells");
    expect(upcastLine()).toBe('');
  });

  it('Mystic Arcanum: a Warlock 11+ learns 6th-level spells, cast once a long rest without a slot', () => {
    at('warlock', 11, [['wizard', 1]]);
    expect(arcanumLevels('warlock', 11)).toEqual([6]);
    expect(arcanumLevels('warlock', 17)).toEqual([6, 7, 8, 9]);
    expect(arcanumLevels('wizard', 17)).toEqual([]);
    expect(arcanumCast('warlock', 6)).toEqual({ free: { n: 1, per: 'long', used: 0, noSlot: true } });
    expect(arcanumCast('warlock', 5)).toEqual({});
    expect(ceil('wizard')).toBe(1);
  });

  it('flags a spell above its class’s limit, never slot-free magic', () => {
    at('cleric', 5, [['sorcerer', 5]]);
    expect(spellTooHigh(sp('Banishment'), 4)).toBe('cleric');
    expect(spellTooHigh(sp('Fireball', { cls: 'sorcerer' }), 3)).toBe('');
    expect(spellTooHigh(sp('Cone of Cold', { cls: 'sorcerer' }), 5)).toBe('sorcerer');
    expect(spellTooHigh(sp('Banishment', { cls: 'other', free: { n: 1, per: 'long', used: 0 } }), 4)).toBe('');
    // A single caster is never flagged (its limit is its highest slot).
    at('wizard', 5);
    expect(spellTooHigh(sp('Ice Storm'), 4)).toBe('');
  });

  it('says so when the slots were typed by hand', () => {
    at('wizard', 5);
    bovClaim('slots');
    expect(slotsWhyLines()[0]).toBe('Spell slots set by hand (Build ▸ Customize defaults)');
  });

  it('Level Up offers only spells the levelling class can learn', () => {
    at('wizard', 9);
    openLevelUp();
    setAscClass('sorcerer');
    const a = arcanaInfo();
    expect(a.slotsNow.slice(0, 6)).toEqual([4, 3, 3, 3, 2, 0]); // caster level 10
    expect(a.maxLv).toBe(1);
    expect(a.ceilingNote).toBe(
      'Sorcerer 1 learns spells up to 1st level — higher slots cast lower spells at a higher level',
    );
  });

  it('Level Up has no Arcana stage for a class that doesn’t cast yet', () => {
    at('sorcerer', 3);
    openLevelUp();
    setAscClass('paladin');
    expect(ASC.stages).not.toContain('arcana');
  });

  it('Level Up: a Warlock reaching 11th may learn its Mystic Arcanum, slot-free', () => {
    at('warlock', 10);
    openLevelUp();
    const a = arcanaInfo();
    expect(a.maxLv).toBe(5);
    expect(a.arcanum).toEqual([6]);
    learnSpell('Mass Suggestion', a.maxLv);
    expect(S.spellLevels[6].spells.find(s => s.name === 'Mass Suggestion')?.free).toEqual({
      n: 1,
      per: 'long',
      used: 0,
      noSlot: true,
    });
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
