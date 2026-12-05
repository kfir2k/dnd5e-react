// Party Table: the card a player shares, and the room codes.
import fs from 'node:fs';
import path from 'node:path';
import { configure, runInAction } from 'mobx';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildCard, inviteLink, newRoomCode, normalizeCard, parseRoomCode, partyAc, showCode } from '../party/card';
import { computedBaseAC } from '../rules/attacks';
import { calc } from '../rules/hud';
import { migrateAll, startDerived } from '../store/migrate';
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
const CARD_KEYS = [
  'v',
  'name',
  'cls',
  'race',
  'hp',
  'hpMax',
  'hpTemp',
  'ac',
  'init',
  'speed',
  'pp',
  'pi',
  'pv',
  'dc',
  'slots',
  'conds',
  'active',
  'conc',
  'insp',
  'death',
  'form',
  'enc',
];

beforeAll(() => startDerived());
beforeEach(() => {
  localStorage.clear();
  use();
});

describe('party card', () => {
  it('carries the numbers the sheet shows, and nothing private', () => {
    use({
      name: 'Mira',
      classId: 'wizard',
      level: 5,
      subclass: 'School of Evocation',
      race: 'Elf',
      hpMax: 28,
      hpCurrent: 19,
      hpTemp: 4,
      spellAbility: 'int',
      profBonus: 3,
      abilities: { str: 8, dex: 14, con: 14, int: 18, wis: 12, cha: 10 },
      backstory: 'A secret past',
      notes: [{ id: 'n1', title: 'Private', body: 'do not share' }],
      concentration: { name: 'Haste' },
      states: [{ id: 's1', name: 'Poisoned', key: 'poisoned', dur: null }],
      inspiration: true,
    });
    S.spellLevels[1].total = 4;
    S.spellLevels[1].used = 1;
    S.spellLevels[3].total = 2;
    const c = buildCard();
    expect(c).toMatchObject({
      name: 'Mira',
      cls: 'Wizard 5 · School of Evocation',
      race: 'Elf',
      hp: 19,
      hpMax: 28,
      hpTemp: 4,
      dc: 15,
      conc: 'Haste',
      conds: ['Poisoned'],
      insp: true,
      death: [0, 0],
    });
    expect(c.slots).toEqual([
      [1, 3, 4],
      [3, 2, 2],
    ]);
    expect(c.init).toBe(calc('initiative'));
    expect(c.pp).toBe(Number(calc('passive')));
    for (const k of Object.keys(c)) expect(CARD_KEYS).toContain(k);
    expect(JSON.stringify(c)).not.toMatch(/secret|do not share/);
  });

  it('uses the computed AC with auto AC on, the typed AC otherwise', () => {
    use({ ac: 17, abilities: { str: 10, dex: 16, con: 10, int: 10, wis: 10, cha: 10 } });
    S.equip.acAuto = false;
    expect(partyAc()).toBe(17);
    S.equip.acAuto = true;
    expect(partyAc()).toBe(computedBaseAC());
  });

  it('shows exhaustion with its level, and a switched-on feature as active', () => {
    use({
      states: [{ id: 's1', name: 'Exhaustion', key: 'exhaustion', dur: null, lvl: 2 }],
      features: [{ title: 'Rage', body: '', toggle: true, on: true, usesMax: 0, usesUsed: 0 }],
    });
    const c = buildCard();
    expect(c.conds).toEqual(['Exhaustion 2']);
    expect(c.active).toEqual(['Rage']);
  });

  it('carries the encounter only while one runs', () => {
    expect(buildCard().enc).toBeUndefined();
    S.encounter = { round: 3, init: 17 };
    expect(buildCard().enc).toEqual({ round: 3, init: 17 });
  });

  const dir = path.resolve(import.meta.dirname, '../../Characters');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.json') && !/bestiary/i.test(f)) : [];
  it.each(files)('builds a small card for %s', file => {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    if (raw.format) return;
    use(raw);
    const c = buildCard();
    expect(c.name).toBeTruthy();
    expect(Number.isFinite(c.ac)).toBe(true);
    // The database rules cap a card at about 4 KB.
    expect(JSON.stringify(c).length).toBeLessThan(4000);
  });
});

describe('a card from another device', () => {
  it('is defaulted where the database dropped empty lists, and trimmed of anything unknown', () => {
    use({ name: 'Mira', hpMax: 10, hpCurrent: 10 });
    const sent = JSON.parse(JSON.stringify(buildCard()));
    delete sent.conds;
    delete sent.slots;
    sent.extra = 'ignored';
    sent.death = { 0: 1, 1: 2 };
    const got = normalizeCard(sent);
    expect(got).toMatchObject({ name: 'Mira', conds: [], slots: [], death: [1, 2] });
    expect(got && 'extra' in got).toBe(false);
    expect(normalizeCard(null)).toBeNull();
    expect(normalizeCard('x')).toBeNull();
  });
});

describe('room codes', () => {
  it('makes six characters without look-alikes', () => {
    for (let i = 0; i < 50; i++) {
      const c = newRoomCode();
      expect(c).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
      expect(parseRoomCode(c)).toBe(c);
    }
  });
  it('reads a typed code, a dashed code, or a whole invite link', () => {
    expect(parseRoomCode('k7f-q2m')).toBe('K7FQ2M');
    expect(parseRoomCode(' K7F Q2M ')).toBe('K7FQ2M');
    expect(parseRoomCode('https://example.github.io/binder/#table=K7FQ2M')).toBe('K7FQ2M');
    expect(parseRoomCode('K7F-Q2')).toBeNull();
    expect(parseRoomCode('K7F-Q2O')).toBeNull(); // O is not in the alphabet
    expect(parseRoomCode('')).toBeNull();
  });
  it('shows and links a code', () => {
    expect(showCode('K7FQ2M')).toBe('K7F-Q2M');
    expect(inviteLink('K7FQ2M', 'https://x.github.io/app/index.html#old')).toBe(
      'https://x.github.io/app/index.html#table=K7FQ2M',
    );
  });
});
