// Feature mechanics that drive the Combat screen: level-table uses, switches that spend uses, damage
// riders, resistances, granted attacks, beast forms, and bringing older saved cards up to date.
import { configure, runInAction } from 'mobx';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BEAST_FORMS } from '../data/beasts';
import { applyHpDelta } from '../features/combat/CombatHud';
import { commitEffect, editEffect } from '../features/features/FeaturesPage';
import { activateFeature, switchFeature, undoFeatureSpend, useFeature } from '../features/features/switches';
import { atkSummary, computedBaseAC } from '../rules/attacks';
import { applyBuild } from '../rules/build';
import { grantedAttacks } from '../rules/cockpit';
import { condActive } from '../rules/conditions';
import { fxResists, fxSummary, usesUnlimited } from '../rules/effects';
import { restEndsToggles, stepValue } from '../rules/features';
import { formLimitNote, inForm, wildShapeLimits } from '../rules/forms';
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
  use({ classId, level, subclass, autoGrant: true, abilities: { ...ABS } });
  applyBuild();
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

describe('Druid: Wild Shape', () => {
  it('Wild Companion spends a Wild Shape use; undo gives it back', () => {
    build('druid', 2);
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

describe('older saved cards', () => {
  it('a Rage card saved before it was a switch is brought up to date once', () => {
    use({
      classId: 'barbarian',
      level: 3,
      features: [
        {
          title: 'Rage',
          desc: 'x',
          fx: [{ t: 'savenote', ab: 'str', cond: 'while raging' }],
          combat: true,
          usesMax: 0,
          source: { kind: 'class', classId: 'barbarian', grantKey: 'class|barbarian|Rage' },
        },
      ],
    });
    const rage = S.features[0];
    expect(rage.toggle).toBe(true);
    expect(rage.usesMax).toBe(3);
    expect(rage.fx.some(x => x.t === 'dmg')).toBe(true);
    expect(rage.mechV).toBe(1);
    // Something the player removes afterwards stays removed.
    rage.fx = rage.fx.filter(x => x.t !== 'resist');
    migrateAll();
    expect(rage.fx.some(x => x.t === 'resist')).toBe(false);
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
