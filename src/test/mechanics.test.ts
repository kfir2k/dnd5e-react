// Feature mechanics that drive the Combat screen: level-table uses, switches that spend uses, damage
// riders, resistances, granted attacks, beast forms, and bringing older saved cards up to date.
import { configure, runInAction } from 'mobx';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BEAST_FORMS } from '../data/beasts';
import { FEATURE_LIB } from '../data/libraries';
import { applyHpDelta } from '../features/combat/CombatHud';
import { commitEffect, editEffect } from '../features/features/FeaturesPage';
import {
  activateFeature,
  convertSlot,
  recoverWith,
  switchFeature,
  undoFeatureSpend,
  useFeature,
  useWithSlot,
} from '../features/features/switches';
import { atkSummary, computedBaseAC } from '../rules/attacks';
import { applyBuild } from '../rules/build';
import { grantedAttacks } from '../rules/cockpit';
import { condActive } from '../rules/conditions';
import { fxDescribe, fxResists, fxStat, fxSummary, usesUnlimited } from '../rules/effects';
import { costLabel, fxChipLabel, libEntryToFeature, restEndsToggles, stepValue } from '../rules/features';
import { formLimitNote, inForm, wildShapeLimits } from '../rules/forms';
import { optionalPlan, quickAddFeature } from '../rules/grants';
import { keepMine, newsKind, takeRule, undoRule } from '../rules/ruleNews';
import { canBurnSlot, canCreateSlot, dieNow, recoverFits, recoverMaxLv, slotDiceAt } from '../rules/slots';
import { migrateAll, startDerived } from '../store/migrate';
import { defaultState, replaceState, S } from '../store/state';
import { ui } from '../store/ui';
import type { Attack, Character, Feature } from '../types';

configure({ enforceActions: 'never' });

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
function use(over: Record<string, unknown> = {}) {
  runInAction(() => {
    replaceState(Object.assign(defaultState(), clone(over)) as Character);
    migrateAll();
  });
}
const ABS = { str: 16, dex: 14, con: 14, int: 10, wis: 14, cha: 10 };
function build(classId: string, level: number, subclass = '') {
  // A saved proficiency bonus that doesn't match the level loads as a hand-typed override, so start in step.
  use({ classId, level, subclass, autoGrant: true, abilities: { ...ABS }, profBonus: 2 + Math.floor((level - 1) / 4) });
  applyBuild();
}
/** Take one of Tasha's optional features: they are offered, never added by themselves. */
function take(title: string, level: number) {
  const p = optionalPlan(S.classId, level, S.subclass).find(x => x.ent.n === title)!;
  quickAddFeature(p.ent, p.source, p.key);
}
const feat = (title: string) => S.features.find(f => f.title === title) as Feature;
const idx = (title: string) => S.features.findIndex(f => f.title === title);
const weapon = (weapon: string, die: string): Attack => ({
  name: weapon,
  weapon,
  die,
  dmgStat: 'auto',
  magic: 0,
  miscAtk: 0,
  miscDmg: 0,
  rolled: '',
  buffs: [],
});

beforeAll(() => startDerived());
beforeEach(() => {
  localStorage.clear();
  ui.ckUndo = null;
  use();
});

describe('Barbarian: Rage', () => {
  it('has as many rages as the class table gives, unlimited at 20th', () => {
    const at = (L: number) => {
      build('barbarian', L);
      return feat('Rage');
    };
    expect(at(1).usesMax).toBe(2);
    expect(at(3).usesMax).toBe(3);
    expect(at(17).usesMax).toBe(6);
    expect(usesUnlimited(at(20))).toBe(true);
  });

  it('switching it on spends a rage and adds its damage to STR melee attacks only', () => {
    build('barbarian', 5);
    S.attacks = [weapon('longsword', '1d8'), weapon('longbow', '1d8')];
    const before = atkSummary(S.attacks[0]).dmgMod;
    switchFeature(idx('Rage'));
    const rage = feat('Rage');
    expect(rage.on).toBe(true);
    expect(rage.usesUsed).toBe(1);
    expect(atkSummary(S.attacks[0]).dmgMod).toBe(before + 2);
    expect(atkSummary(S.attacks[0]).dmgBreakdown).toContain('Rage +2');
    expect(atkSummary(S.attacks[1]).dmgBreakdown).not.toContain('Rage');
    // "while raging" reminders light up without adding the Raging condition by hand.
    expect(condActive('while raging')).toBe(true);
    expect(fxResists()[0].types).toEqual(['bludgeoning', 'piercing', 'slashing']);
    expect(fxSummary(rage)).toContain('+2 melee dmg');
    // Undo gives the rage back and switches it off.
    undoFeatureSpend(ui.ckUndo!);
    expect(rage.on).toBe(false);
    expect(rage.usesUsed).toBe(0);
  });

  it('rage damage steps up at 9th level', () => {
    build('barbarian', 9);
    S.attacks = [weapon('greataxe', '1d12')];
    const before = atkSummary(S.attacks[0]).dmgMod;
    switchFeature(idx('Rage'));
    expect(atkSummary(S.attacks[0]).dmgMod).toBe(before + 3);
  });

  it('a rest ends the rage; Relentless Rage climbs by 5 and resets on a short rest', () => {
    build('barbarian', 11);
    switchFeature(idx('Rage'));
    const rr = feat('Relentless Rage');
    expect(stepValue(rr)).toBe(10);
    useFeature(idx('Relentless Rage'));
    useFeature(idx('Relentless Rage'));
    expect(stepValue(rr)).toBe(20);
    restEndsToggles('short');
    expect(feat('Rage').on).toBe(false);
    expect(stepValue(rr)).toBe(10);
  });

  it('Unarmored Defense sets AC from 10 + DEX + CON when no armor is worn', () => {
    build('barbarian', 1);
    expect(computedBaseAC()).toBe(10 + 2 + 2);
  });
});

describe('switches and rests', () => {
  it("a short rest doesn't end a feature that lasts until a long rest", () => {
    S.features = [{ title: 'Long thing', desc: '', fx: [], toggle: true, on: true, toggleEnds: 'long' }];
    restEndsToggles('short');
    expect(S.features[0].on).toBe(true);
    restEndsToggles('long');
    expect(S.features[0].on).toBe(false);
  });

  it('editing an effect in place keeps its level table and side-effect flag', () => {
    S.features = [
      {
        title: 'Mutagen',
        desc: '',
        fx: [
          {
            t: 'stat',
            stat: 'ab-str',
            lv: [
              [1, 3],
              [11, 4],
            ],
            side: true,
          },
          { t: 'savenote', ab: 'wis', kind: 'dis', cond: 'always' },
        ],
      },
    ];
    editEffect(0, 0, true);
    commitEffect(0);
    editEffect(0, 1, true);
    commitEffect(0);
    expect(S.features[0].fx[0].lv).toEqual([
      [1, 3],
      [11, 4],
    ]);
    expect(S.features[0].fx[0].side).toBe(true);
    expect(S.features[0].fx[1].kind).toBe('dis');
  });
});

describe('Fighting styles count on the weapons they name', () => {
  const styled = (g: string, n: string, attacks: Attack[]) => {
    use({ classId: g.toLowerCase(), level: 2, abilities: { ...ABS }, attacks });
    const plain = S.attacks.map(a => atkSummary(a));
    const ent = FEATURE_LIB.find(e => e.g === g && e.n === n)!;
    S.features.push(libEntryToFeature(ent, { kind: 'class', classId: g.toLowerCase(), className: g }));
    return S.attacks.map((a, i) => {
      const now = atkSummary(a);
      return [now.toHit - plain[i].toHit, now.dmgMod - plain[i].dmgMod, now.dmg.includes('(thrown)')];
    });
  };
  const bow = () => weapon('longbow', '1d8');
  it('Archery: +2 to hit with ranged weapons, a dart among them', () => {
    const was = styled('Ranger', 'Archery', [bow(), weapon('dart', '1d4'), weapon('longsword', '1d8')]);
    expect(was).toEqual([
      [2, 0, false],
      [2, 0, false],
      [0, 0, false],
    ]);
    expect(atkSummary(S.attacks[0]).breakdown).toContain('Archery +2');
    expect(fxDescribe(feat('Archery'))[0].text).toBe('+2 to hit on ranged weapon attacks');
  });
  it('Dueling: +2 damage with a melee weapon in one hand', () => {
    const arms = [
      weapon('longsword', '1d8'),
      weapon('longsword', '1d10'),
      weapon('greatsword', '2d6'),
      bow(),
      weapon('unarmed', '1'),
    ];
    expect(styled('Fighter', 'Dueling', arms).map(x => x[1])).toEqual([2, 0, 0, 0, 0]);
  });
  it('Thrown Weapon Fighting: always on a dart, said aside on what is also swung', () => {
    const arms = [weapon('dart', '1d4'), weapon('handaxe', '1d6'), bow()];
    expect(styled('Ranger', 'Thrown Weapon Fighting', arms)).toEqual([
      [0, 2, false],
      [0, 0, true],
      [0, 0, false],
    ]);
  });
  it('an older card offers it; a +2 typed on the bow by hand then counts once, and Undo gives it back', () => {
    const ent = FEATURE_LIB.find(e => e.g === 'Ranger' && e.n === 'Archery')!;
    const f = { ...libEntryToFeature(ent, { kind: 'class', classId: 'ranger', className: 'Ranger' }), fx: [] };
    use({
      classId: 'ranger',
      level: 2,
      libV: 3,
      abilities: { ...ABS },
      features: [f],
      attacks: [{ ...bow(), miscAtk: 2 }, bow()],
    });
    const hits = () => S.attacks.map(a => atkSummary(a).toHit);
    const [typed, plain] = hits();
    expect(typed).toBe(plain + 2);
    expect(newsKind(feat('Archery'))).toBe('offer');
    takeRule(feat('Archery'));
    expect(hits()).toEqual([typed, typed]);
    undoRule(feat('Archery'));
    expect(hits()).toEqual([typed, plain]);
  });
});

describe('Druid: Wild Shape', () => {
  it('Wild Companion spends a Wild Shape use; undo gives it back', () => {
    build('druid', 2);
    expect(feat('Wild Companion')).toBeUndefined();
    take('Wild Companion', 2);
    useFeature(idx('Wild Companion'));
    expect(feat('Wild Shape').usesUsed).toBe(1);
    undoFeatureSpend(ui.ckUndo!);
    expect(feat('Wild Shape').usesUsed).toBe(0);
  });

  it('beast limits follow the Beast Shapes table, and Circle Forms raises the CR', () => {
    build('druid', 2);
    expect(wildShapeLimits()).toEqual({ cr: 0.25, noSwim: true, noFly: true });
    const eagle = BEAST_FORMS.find(b => b.n === 'Giant Eagle')!;
    expect(formLimitNote(eagle)).not.toBe('');
    build('druid', 6, 'Circle of the Moon');
    expect(wildShapeLimits().cr).toBe(2);
  });

  it('taking a form spends a use, shows its attacks, and damage carries over at 0', () => {
    build('druid', 6, 'Circle of the Moon');
    S.hpMax = 40;
    S.hpCurrent = 40;
    switchFeature(idx('Wild Shape'));
    expect(ui.formPick).toBe(idx('Wild Shape')); // the beast picker opens first
    ui.formPick = null;
    const wolf = BEAST_FORMS.find(b => b.n === 'Wolf')!;
    activateFeature(idx('Wild Shape'), { form: wolf });
    expect(inForm()).toBe(true);
    expect(feat('Wild Shape').usesUsed).toBe(1);
    expect(grantedAttacks().map(a => a.name)).toContain('Bite');
    applyHpDelta(-5);
    expect(S.shape!.hp).toBe(6);
    expect(S.hpCurrent).toBe(40);
    applyHpDelta(-25); // 6 left on the wolf, 19 carry over
    expect(inForm()).toBe(false);
    expect(feat('Wild Shape').on).toBe(false);
    expect(S.hpCurrent).toBe(21);
  });

  it('Starry Form asks for a constellation, spends Wild Shape, and Archer grants an attack', () => {
    build('druid', 2, 'Circle of Stars');
    switchFeature(idx('Starry Form'));
    expect(ui.modePick).toBe(idx('Starry Form'));
    ui.modePick = null;
    activateFeature(idx('Starry Form'), { mode: 'Archer' });
    expect(feat('Wild Shape').usesUsed).toBe(1);
    const arrow = grantedAttacks().find(a => a.name === 'Luminous Arrow')!;
    expect(arrow.hit).toBe(2 + 2); // proficiency + WIS
    expect(arrow.dmg).toBe('1d8+2');
  });
});

const libText = (n: string) => FEATURE_LIB.find(e => e.n === n)!.d;
describe('older saved cards', () => {
  it('a card gains nothing by itself, whoever wrote it: the new parts are offered on it', () => {
    use({
      classId: 'barbarian',
      level: 3,
      features: [
        {
          title: 'Rage',
          desc: 'Our table rages differently.',
          fx: [],
          combat: true,
          usesMax: 0,
          source: { kind: 'class', classId: 'barbarian', className: 'Barbarian', grantKey: 'class|barbarian|Rage' },
        },
      ],
    });
    const rage = S.features[0];
    expect([rage.toggle, rage.usesMax, rage.fx.length]).toEqual([undefined, 0, 0]);
    expect(newsKind(rage)).toBe('offer');
    keepMine(rage);
    migrateAll();
    expect([rage.toggle, rage.news]).toEqual([undefined, undefined]);
  });

  it('a Rage card saved before it was a switch is brought up to date when the player takes it', () => {
    use({
      classId: 'barbarian',
      level: 3,
      features: [
        {
          title: 'Rage',
          desc: libText('Rage'),
          fx: [{ t: 'savenote', ab: 'str', cond: 'while raging' }],
          combat: true,
          usesMax: 0,
          source: { kind: 'class', classId: 'barbarian', grantKey: 'class|barbarian|Rage' },
        },
      ],
    });
    const rage = S.features[0];
    expect([rage.toggle, rage.usesMax, rage.fx.length]).toEqual([undefined, 0, 1]);
    takeRule(rage);
    expect(rage.toggle).toBe(true);
    expect(rage.usesMax).toBe(3);
    expect(rage.fx.some(x => x.t === 'dmg')).toBe(true);
    expect(rage.rounds).toBe(10);
    // Something the player removes afterwards stays removed.
    rage.fx = rage.fx.filter(x => x.t !== 'resist');
    migrateAll();
    expect(rage.fx.some(x => x.t === 'resist')).toBe(false);
  });

  it('a card isn’t offered what an earlier version gave it and the player removed', () => {
    use({
      classId: 'barbarian',
      level: 3,
      features: [
        {
          title: 'Rage',
          desc: libText('Rage'),
          fx: [{ t: 'savenote', ab: 'str', cond: 'while raging' }],
          toggle: true,
          cost: 1,
          mechV: 1,
          source: { kind: 'class', classId: 'barbarian', className: 'Barbarian', grantKey: 'class|barbarian|Rage' },
        },
      ],
    });
    // Only what is newer than its mechanics: the duration.
    expect(S.features[0].news?.left).toContain('rounds');
    expect(S.features[0].news?.left).not.toContain('fx');
  });

  it('older Lay on Hands, Ki and Unarmored Movement cards are offered the pool formula and the speed table', () => {
    use({
      classId: 'monk',
      level: 6,
      features: [
        {
          title: 'Ki',
          desc: libText('Ki'),
          fx: [],
          combat: true,
          usesMax: 0,
          source: { kind: 'class', classId: 'monk', className: 'Monk', grantKey: 'class|monk|Ki' },
        },
        {
          title: 'Unarmored Movement',
          desc: libText('Unarmored Movement'),
          fx: [{ t: 'stat', stat: 'speed', n: 10 }],
          source: { kind: 'class', classId: 'monk', className: 'Monk', grantKey: 'class|monk|Unarmored Movement' },
        },
        {
          title: 'Lay on Hands',
          desc: libText('Lay on Hands'),
          fx: [],
          combat: true,
          usesMax: 0,
          source: { kind: 'class', classId: 'paladin', className: 'Paladin', grantKey: 'class|paladin|Lay on Hands' },
        },
      ],
    });
    expect([feat('Ki').usesMax, fxStat('speed')]).toEqual([0, 10]);
    S.features.forEach(takeRule);
    expect(feat('Ki').usesMax).toBe(6);
    expect(feat('Ki').usesPer).toBe('short');
    expect(fxStat('speed')).toBe(15);
    expect(feat('Lay on Hands').usesMax).toBe(30);
    expect(feat('Lay on Hands').usesPer).toBe('long');
  });

  it("a hand-set use count isn't replaced by the level table", () => {
    use({
      classId: 'fighter',
      level: 7,
      features: [
        {
          title: 'Combat Superiority',
          desc: '',
          fx: [],
          combat: true,
          usesMax: 9,
          source: { kind: 'subclass', grantKey: 'sub|fighter|Battle Master|Combat Superiority' },
        },
      ],
    });
    expect(S.features[0].usesLv).toBeUndefined();
    expect(S.features[0].usesMax).toBe(9);
  });
});

// ---------- Wave 2: Monk, Paladin, Cleric, Sorcerer, Bard, Battle Master, slot recovery ----------
const addLib = (n: string, g: string) => {
  const ent = FEATURE_LIB.find(e => e.n === n && e.g === g)!;
  S.features.push(libEntryToFeature(ent, { kind: 'class', className: g }));
};
const slotsUsed = () => S.spellLevels.map(lv => lv.used);

describe('Monk', () => {
  it('Ki equals the monk level; Flurry of Blows spends one and Undo gives it back', () => {
    build('monk', 5);
    expect(feat('Ki').usesMax).toBe(5);
    useFeature(idx('Flurry of Blows'));
    expect(feat('Ki').usesUsed).toBe(1);
    undoFeatureSpend(ui.ckUndo!);
    expect(feat('Ki').usesUsed).toBe(0);
  });

  it('Focused Aim asks how much ki to spend', () => {
    build('monk', 5);
    take('Focused Aim', 5);
    useFeature(idx('Focused Aim'));
    expect(ui.spendPick).toEqual({ i: idx('Focused Aim'), kind: 'cost' });
    ui.spendPick = null;
    useFeature(idx('Focused Aim'), 3);
    expect(feat('Ki').usesUsed).toBe(3);
    expect(costLabel(feat('Focused Aim'))).toBe('1–3');
  });

  it('Unarmored Defense, Unarmored Movement and the Martial Arts unarmed strike follow the level', () => {
    build('monk', 6);
    S.abilities.dex = 18;
    expect(computedBaseAC()).toBe(10 + 4 + 2);
    expect(fxStat('speed')).toBe(15);
    expect(dieNow(feat('Martial Arts'))).toBe('d6');
    const fist = grantedAttacks().find(a => a.name === 'Unarmed Strike')!;
    expect(fist.hit).toBe(3 + 4); // proficiency + DEX, the better of STR/DEX
    expect(fist.dmg).toBe('1d6+4');
  });
});

describe('Paladin', () => {
  it('Lay on Hands is a pool of 5 × level', () => {
    build('paladin', 5);
    expect(feat('Lay on Hands').usesMax).toBe(25);
  });

  it('Divine Smite spends the chosen slot and names the dice; Undo gives the slot back', () => {
    build('paladin', 5);
    expect(S.spellLevels[2].total).toBeGreaterThan(0);
    useFeature(idx('Divine Smite'));
    expect(ui.spendPick?.kind).toBe('slot');
    ui.spendPick = null;
    useWithSlot(idx('Divine Smite'), 2);
    expect(S.spellLevels[2].used).toBe(1);
    expect(ui.ckUndo!.msg).toContain('3d8 radiant (4d8 vs undead or fiend)');
    const sd = feat('Divine Smite').slotDice!;
    expect(slotDiceAt(sd, 5)).toBe('5d8');
    expect(slotDiceAt(sd, 5, true)).toBe('6d8');
    expect(slotDiceAt(sd, 4, true)).toBe('6d8');
  });

  it("an oath's Channel Divinity option spends the paladin's Channel Divinity", () => {
    build('paladin', 3, 'Oath of Devotion');
    useFeature(idx('Sacred Weapon (Channel Divinity)'));
    expect(feat('Channel Divinity (Paladin)').usesUsed).toBe(1);
  });

  it('Improved Divine Smite adds 1d8 radiant to melee weapon damage', () => {
    build('paladin', 11);
    S.attacks = [weapon('longsword', '1d8'), weapon('longbow', '1d8')];
    expect(atkSummary(S.attacks[0]).dmg).toContain('+1d8 radiant');
    expect(atkSummary(S.attacks[1]).dmg).not.toContain('radiant');
  });
});

describe('Cleric', () => {
  it('Channel Divinity uses follow the table; Turn Undead spends one', () => {
    build('cleric', 6);
    expect(feat('Channel Divinity').usesMax).toBe(2);
    useFeature(idx('Channel Divinity: Turn Undead'));
    expect(feat('Channel Divinity').usesUsed).toBe(1);
    build('cleric', 18);
    expect(feat('Channel Divinity').usesMax).toBe(3);
  });

  it('Harness Divine Power regains one slot no higher than half the proficiency bonus', () => {
    build('cleric', 5);
    take('Harness Divine Power (Cleric)', 2);
    const h = feat('Harness Divine Power (Cleric)');
    expect(recoverMaxLv(h)).toBe(2);
    S.spellLevels[2].used = 2;
    S.spellLevels[3].used = 1;
    expect(recoverFits(h, { 3: 1 })).toBe(false);
    expect(recoverFits(h, { 2: 2 })).toBe(false);
    recoverWith(idx('Harness Divine Power (Cleric)'), { 2: 1 });
    expect(S.spellLevels[2].used).toBe(1);
    expect(feat('Channel Divinity').usesUsed).toBe(1);
    expect(h.usesUsed).toBe(1);
    undoFeatureSpend(ui.ckUndo!);
    expect(S.spellLevels[2].used).toBe(2);
    expect(feat('Channel Divinity').usesUsed).toBe(0);
    expect(h.usesUsed).toBe(0);
  });
});

describe('slot recovery: Arcane Recovery', () => {
  it('recovers combined levels up to half the wizard level (rounded up), none above 5th', () => {
    build('wizard', 5);
    const ar = feat('Arcane Recovery');
    S.spellLevels[1].used = 2;
    S.spellLevels[2].used = 1;
    S.spellLevels[3].used = 1;
    expect(recoverFits(ar, { 1: 1, 2: 1 })).toBe(true);
    expect(recoverFits(ar, { 3: 1, 1: 1 })).toBe(false);
    const before = slotsUsed();
    recoverWith(idx('Arcane Recovery'), { 3: 1 });
    expect(S.spellLevels[3].used).toBe(0);
    expect(ar.usesUsed).toBe(1);
    undoFeatureSpend(ui.ckUndo!);
    expect(slotsUsed()).toEqual(before);
    expect(ar.usesUsed).toBe(0);
  });
});

describe('Sorcerer', () => {
  it('sorcery points equal the level and trade with spell slots', () => {
    build('sorcerer', 5);
    const sp = feat('Sorcery Points');
    expect(sp.usesMax).toBe(5);
    // A slot → points never goes past the maximum.
    expect(canBurnSlot(sp, 1)).toBe(false);
    sp.usesUsed = 4;
    convertSlot(idx('Sorcery Points'), 3, false);
    expect(sp.usesUsed).toBe(1);
    expect(S.spellLevels[3].used).toBe(1);
    // Points → a spent 3rd-level slot back for 5 points; not enough points here.
    expect(canCreateSlot(sp, 3)).toBe(false);
    sp.usesUsed = 0;
    convertSlot(idx('Sorcery Points'), 3, true);
    expect(S.spellLevels[3].used).toBe(0);
    expect(sp.usesUsed).toBe(5);
    undoFeatureSpend(ui.ckUndo!);
    expect(S.spellLevels[3].used).toBe(1);
    expect(sp.usesUsed).toBe(0);
  });

  it('Metamagic options spend sorcery points; Twinned Spell asks for the spell level', () => {
    build('sorcerer', 5);
    addLib('Quickened Spell', 'Sorcerer');
    addLib('Twinned Spell', 'Sorcerer');
    useFeature(idx('Quickened Spell'));
    expect(feat('Sorcery Points').usesUsed).toBe(2);
    useFeature(idx('Twinned Spell'));
    expect(ui.spendPick?.kind).toBe('cost');
    useFeature(idx('Twinned Spell'), 3);
    expect(feat('Sorcery Points').usesUsed).toBe(5);
  });
});

describe('Bard and Battle Master', () => {
  it('Bardic Inspiration recharges on a short rest from 5th level and its die grows', () => {
    build('bard', 4);
    expect(feat('Bardic Inspiration').usesPer).toBe('long');
    expect(dieNow(feat('Bardic Inspiration'))).toBe('d6');
    build('bard', 5);
    expect(feat('Bardic Inspiration').usesPer).toBe('short');
    expect(dieNow(feat('Bardic Inspiration'))).toBe('d8');
  });

  it('a maneuver spends a superiority die, which grows to d10 at 10th level', () => {
    build('fighter', 10, 'Battle Master');
    addLib('Trip Attack', 'Fighter — Battle Master');
    useFeature(idx('Trip Attack'));
    expect(feat('Combat Superiority').usesUsed).toBe(1);
    expect(dieNow(feat('Combat Superiority'))).toBe('d10');
  });
});

describe('Combat "Active now" sentences', () => {
  it("spell out what Rage and Reckless Attack do, without repeating Rage's own state", () => {
    build('barbarian', 5);
    switchFeature(idx('Rage'));
    expect(fxDescribe(feat('Rage')).map(l => l.text)).toEqual([
      'Advantage on Strength saving throws',
      'Advantage on Athletics checks',
      '+2 damage on melee weapon attacks made with Strength',
      'Resistance to bludgeoning, piercing and slashing damage',
    ]);
    switchFeature(idx('Reckless Attack'));
    expect(fxDescribe(feat('Reckless Attack'))).toEqual([
      { text: 'Advantage on melee weapon attacks made with Strength', side: false },
      { text: 'AC: attacks against you have advantage until your next turn', side: true },
    ]);
  });
});

describe('Features tab effect chips', () => {
  it('label every effect kind in words, never "?"', () => {
    build('barbarian', 5);
    expect(feat('Rage').fx.map(fxChipLabel)).toEqual([
      '★ Strength save: advantage (while raging)',
      '★ Athletics: advantage (while raging)',
      '+2 damage on melee weapon attacks made with Strength',
      'Resistance to bludgeoning, piercing and slashing damage',
    ]);
    for (const e of FEATURE_LIB) for (const x of e.fx || []) expect(fxChipLabel(x), `${e.g} · ${e.n}`).not.toBe('?');
  });
});
