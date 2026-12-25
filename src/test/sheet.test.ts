import fs from 'node:fs';
import path from 'node:path';
import { configure, runInAction, toJS } from 'mobx';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { atkSummary, computedBaseAC } from '../rules/attacks';
import { applyBuild, asiDone, editAsi } from '../rules/build';
import { amod, fxAmount, fxStat, score } from '../rules/effects';
import { raceTraitApplies, syncGrantedFeatures } from '../rules/grants';
import { armorIdFromName, parseBulkEqLine } from '../rules/inventory';
import { passiveOf, saveTotal, skillTotal } from '../rules/tempMods';
import { migrateAll, startDerived } from '../store/migrate';
import { charKey, createChar, flushSave, initRoster, load, parseImport, ROSTER } from '../store/roster';
import { defaultState, replaceState, S } from '../store/state';
import type { Character } from '../types';

configure({ enforceActions: 'never' });

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
function use(over: Record<string, unknown> = {}) {
  runInAction(() => {
    replaceState(Object.assign(defaultState(), clone(over)) as Character);
    migrateAll();
  });
}

beforeAll(() => startDerived());
beforeEach(() => {
  localStorage.clear();
  use();
});

describe('ability scores and effects', () => {
  it('adds heritage, ASI, temporary and feature bonuses to the base score', () => {
    use({
      raceId: 'human',
      classId: 'fighter',
      level: 4,
      abilities: { str: 15, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    });
    const base = score('str');
    editAsi({ L: 4 }).choice = 'asi';
    editAsi({ L: 4 }).a = 'str';
    editAsi({ L: 4 }).b = 'str';
    expect(asiDone({ L: 4 })).toBe(true);
    expect(score('str')).toBe(base + 2);
    S.tempAbility.str = -3;
    expect(score('str')).toBe(base - 1);
    S.features.push({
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
        },
      ],
      toggle: true,
      on: false,
    });
    expect(score('str')).toBe(base - 1);
    S.features[S.features.length - 1].on = true;
    expect(score('str')).toBe(base + 2);
  });

  it('resolves formulas and refuses anything else', () => {
    use({ profBonus: 3, level: 7, abilities: { str: 10, dex: 16, con: 10, int: 10, wis: 10, cha: 10 } });
    expect(fxAmount('2*PROF')).toBe(6);
    expect(fxAmount('DEX+1')).toBe(4);
    expect(fxAmount('LVL')).toBe(7);
    expect(fxAmount('alert(1)')).toBe(0);
    expect(fxAmount('(')).toBe(0);
  });

  it('folds temporary effects into skills, saves and passives', () => {
    use({ profBonus: 2, skills: { ...defaultState().skills, perception: 1 } });
    const before = skillTotal('perception');
    S.tempMods.push({ id: 'a', to: 'checks', kind: 'num', n: -2, on: true });
    expect(skillTotal('perception')).toBe(before - 2);
    S.states.push({ id: 's', name: 'Poisoned', key: 'poisoned', dur: null });
    expect(passiveOf('perception')).toBe(10 + before - 2 - 5);
    S.saveProf.dex = true;
    expect(saveTotal('dex')).toBe(amod('dex') + 2);
  });
});

describe('derived values', () => {
  it('keeps AC in step with armor while Auto AC is on, and leaves it alone otherwise', () => {
    use({ abilities: { str: 10, dex: 18, con: 10, int: 10, wis: 10, cha: 10 } });
    S.equip.armor = 'breastplate';
    expect(computedBaseAC()).toBe(16);
    expect(S.ac).toBe(10);
    S.equip.acAuto = true;
    expect(S.ac).toBe(16);
    S.equip.shield = true;
    expect(S.ac).toBe(18);
  });

  it('rescales uses tied to a stat', () => {
    use({
      profBonus: 2,
      features: [{ title: 'Rush', desc: '', fx: [], combat: true, usesScale: 'prof', usesMax: 0, usesUsed: 0 }],
    });
    expect(S.features[0].usesMax).toBe(2);
    S.profBonus = 4;
    expect(S.features[0].usesMax).toBe(4);
  });

  it('computes an attack: finesse picks the better ability, buffs and rolls add up', () => {
    use({ profBonus: 3, abilities: { str: 10, dex: 16, con: 10, int: 10, wis: 10, cha: 10 } });
    S.attacks = [
      {
        name: 'Rapier',
        weapon: 'rapier',
        die: '1d8',
        dmgStat: 'auto',
        magic: 1,
        miscAtk: 0,
        miscDmg: 0,
        rolled: '5',
        buffs: [{ name: 'Hex', dice: '1d6', flat: 0, type: 'necrotic', on: true, rolled: '4' }],
      },
    ];
    const c = atkSummary(S.attacks[0]);
    expect(c.bonus).toBe('+7');
    expect(c.finalDamage).toBe(5 + 4 + 4);
  });
});

describe('building a character', () => {
  it('fills class and heritage values, and never overwrites what the player took over', () => {
    S.classId = 'wizard';
    S.level = 5;
    S.raceId = 'dwarf';
    applyBuild();
    expect(S.classLevel).toBe('Wizard 5');
    expect(S.profBonus).toBe(3);
    expect(S.spellLevels.slice(1, 4).map(l => l.total)).toEqual([4, 3, 2]);
    expect(S.saveProf.int && S.saveProf.wis).toBe(true);
    S.speed = '40 ft.';
    S.buildOverride.speed = '40 ft.';
    S.level = 9;
    applyBuild();
    expect(S.speed).toBe('40 ft.');
    expect(S.profBonus).toBe(4);
  });

  it('auto-grants features, retires untouched ones, keeps edited ones', () => {
    S.classId = 'barbarian';
    S.level = 5;
    S.autoGrant = true;
    applyBuild();
    const rage = S.features.find(f => f.title === 'Rage');
    expect(rage).toBeTruthy();
    expect(S.features.some(f => !f.title)).toBe(false); // the blank seed row is swept
    rage!.desc = 'My own words';
    S.classId = 'wizard';
    applyBuild();
    syncGrantedFeatures();
    expect(S.features.find(f => f.desc === 'My own words')?.source?.grantKey).toBeUndefined();
    expect(S.features.some(f => f.title === 'Reckless Attack')).toBe(false);
  });

  it('drops a subclass left over from another class', () => {
    S.classId = 'ranger';
    S.subclass = 'Gloom Stalker';
    applyBuild();
    S.classId = 'cleric';
    applyBuild();
    expect(S.subclass).toBe('');
  });

  it('matches subrace-only traits', () => {
    expect(raceTraitApplies('Fleet of Foot (Wood Elf)', 'Wood Elf')).toBe(true);
    expect(raceTraitApplies('Fleet of Foot (Wood Elf)', 'High Elf')).toBe(false);
    expect(raceTraitApplies('Darkvision', '')).toBe(true);
  });
});

describe('inventory helpers', () => {
  it('reads quantities from pasted lines', () => {
    expect(parseBulkEqLine('3 Torches')).toEqual({ qty: '3', name: 'Torches' });
    expect(parseBulkEqLine('Rope, 50 ft x2')).toEqual({ qty: '2', name: 'Rope, 50 ft' });
    expect(parseBulkEqLine('Bedroll')).toEqual({ qty: '', name: 'Bedroll' });
  });
  it('recognises armor by its longest name', () => {
    expect(armorIdFromName('Studded Leather +1')).toBe('studded');
    expect(armorIdFromName('Half Plate')).toBe('halfplate');
    expect(armorIdFromName('Torch')).toBeNull();
  });
});

describe('saves', () => {
  it('moves an old Warlock sheet’s pact slots out of the ordinary slot rows', () => {
    const rows = (over: Record<number, { total: number; used: number }>) =>
      defaultState().spellLevels.map((l, i) => (over[i] ? { ...l, ...over[i] } : l));
    // Warlock 5: two 3rd-level pact slots, one spent, stored in the 3rd-level row as before.
    use({
      classId: 'warlock',
      level: 5,
      raceId: 'human',
      buildMigrated: true,
      spellLevels: rows({ 3: { total: 2, used: 1 } }),
    });
    expect(S.pact).toEqual({ total: 2, used: 1, lv: 3 });
    expect(S.spellLevels.every(l => !l.total && !l.used)).toBe(true);
    use({ ...clone(toJS(S)) }); // a second load changes nothing
    expect(S.pact).toEqual({ total: 2, used: 1, lv: 3 });
    // A slot table the player set by hand stays as typed; the pact pool is set to none for it.
    use({
      classId: 'warlock',
      level: 5,
      raceId: 'human',
      buildMigrated: true,
      buildOverride: { slots: [0, 0, 2, 0, 0, 0, 0, 0, 0] },
      spellLevels: rows({ 3: { total: 2, used: 0 } }),
    });
    expect(S.spellLevels[3].total).toBe(2);
    expect(S.pact).toBeUndefined();
    applyBuild();
    expect(S.pact).toBeUndefined();
    expect(S.spellLevels[3].total).toBe(2);
    // A sheet older than build overrides: the pact slots aren't mistaken for a hand-made table.
    use({ classId: 'warlock', level: 3, raceId: 'human', spellLevels: rows({ 2: { total: 2, used: 0 } }) });
    expect(S.pact).toEqual({ total: 2, used: 0, lv: 2 });
    expect('slots' in S.buildOverride).toBe(false);
  });

  it('upgrades every old shape', () => {
    use({
      attacks: [
        { name: 'Old bow', bonus: '+5', dmg: '1d8+3' },
        { weapon: 'longsword', riders: [{ dice: '1d6', type: 'fire' }] },
      ],
      states: ['Frightened', 'Wet'],
      notes: [{ title: 'n' }],
      turnPlans: null,
      turnPlan: [{ key: 'atk:0', name: 'x' }],
      spellLevels: defaultState().spellLevels.map((l, i) =>
        i === 3 ? { ...l, spells: [{ name: 'Fireball', prep: true }] } : l,
      ),
    });
    expect(S.attacks[0]).toMatchObject({ weapon: 'custom', die: '1d8', legacyNote: '+5 · 1d8+3' });
    expect(S.attacks[1].buffs[0]).toMatchObject({ dice: '1d6', type: 'fire', on: true });
    expect(S.states[0]).toMatchObject({ key: 'frightened' });
    expect(S.states[1]).toMatchObject({ name: 'Wet', key: '' });
    expect(S.notes[0]).toMatchObject({ tags: [], session: '' });
    expect(S.turnPlans[0].steps).toHaveLength(1);
    expect(S.spellLevels[3].spells[0]).toMatchObject({ dmg: '8d6 Fire', dmgType: 'fire' });
  });

  it('autosaves into the active slot only, and never counts a load as an edit', () => {
    initRoster();
    load();
    const first = ROSTER.active;
    const stored = localStorage.getItem(charKey(first));
    flushSave();
    expect(localStorage.getItem(charKey(first))).toBe(stored);
    S.name = 'Alpha';
    expect(createChar({ ...defaultState(), name: 'Beta' })).toBe(true);
    expect(JSON.parse(localStorage.getItem(charKey(first))!).name).toBe('Alpha');
    expect(S.name).toBe('Beta');
    expect(ROSTER.list).toHaveLength(2);
  });

  it('parks a corrupt save instead of overwriting it', () => {
    localStorage.setItem('dnd5e-binder-char-bad', '{oops');
    localStorage.setItem('dnd5e-binder-roster-v1', JSON.stringify({ list: ['bad'], active: 'bad', meta: {} }));
    initRoster();
    load();
    expect(S.name).toBe('');
    const rescue = Object.keys(localStorage).find(k => k.startsWith('dnd5e-binder-rescue-bad-'));
    expect(rescue && localStorage.getItem(rescue)).toBe('{oops');
  });

  it('tells a character file from a full backup', () => {
    expect(parseImport('{"name":"A"}')).toMatchObject({ bundle: false });
    expect(parseImport('{"format":"dnd5e-binder-bundle","chars":[{"name":"A"},{"name":"B"}]}').chars).toHaveLength(2);
    expect(() => parseImport('[]')).toThrow();
    expect(() => parseImport('{"format":"dnd5e-binder-bundle","chars":[]}')).toThrow();
  });

  const dir = path.resolve(import.meta.dirname, '../../Characters');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.json') && !/bestiary/i.test(f)) : [];
  it.each(files)('opens %s without losing anything', file => {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    if (raw.format) return;
    use(raw);
    const now = toJS(S) as unknown as Record<string, unknown>;
    // Fields the player typed survive untouched; migrations only add.
    for (const k of [
      'name',
      'classLevel',
      'abilities',
      'skills',
      'saveProf',
      'money',
      'backstory',
      'languages',
      'hpMax',
    ])
      if (k in raw) expect(now[k]).toEqual(raw[k]);
    expect((now.features as unknown[]).length).toBe(raw.features.length);
    expect((now.equipment as unknown[]).length).toBe(raw.equipment.length);
    // A card the player had changed is exactly as they left it; the correction is only offered.
    S.features.forEach((f, i) => {
      if (f.news?.left.length)
        for (const [k, v] of Object.entries(raw.features[i]))
          if (k !== 'source') expect([k, toJS((f as any)[k])]).toEqual([k, v]);
    });
    // A second pass over an upgraded sheet changes nothing ("Updated" is said only once).
    for (const f of S.features) if (f.news && !f.news.left.length) delete f.news;
    const once = JSON.stringify(S);
    use(JSON.parse(once));
    expect(JSON.stringify(S)).toBe(once);
    expect(Number.isFinite(fxStat('ac'))).toBe(true);
  });
});

describe('encounter clock on the sheet', () => {
  it('is not written until a fight starts, and survives a save and load while one runs', () => {
    use();
    expect('encounter' in S).toBe(false);
    use({
      encounter: { round: 3, init: 12 },
      features: [{ title: 'Rage', toggle: true, on: true, rounds: 10, endsAt: 11 }],
    });
    const again = JSON.parse(JSON.stringify(S));
    use(again);
    expect(S.encounter).toEqual({ round: 3, init: 12 });
    expect(S.features[0]).toMatchObject({ rounds: 10, endsAt: 11 });
  });
});
