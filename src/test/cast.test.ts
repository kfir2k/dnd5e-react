import { describe, expect, it } from 'vitest';
import { SPELL_DB } from '../data/spells';
import { castLook } from '../features/combat/board/cast/look';
import { RECIPES } from '../features/combat/board/cast/recipes';
import { SPELL_DMG_TYPES, spellFromIndex } from '../rules/spells';

const look = (name: string, over = {}) => castLook({ name, dmg: '', dmgType: '', ...over }, 1).kind;

describe('what a cast looks like', () => {
  it('has a look of its own for every spell there is', () => {
    const seen = new Set<string>();
    for (const s of Object.values(SPELL_DB)) {
      const kind = castLook({ name: s.n, ...spellFromIndex(s.n) }, s.lv).kind;
      expect(RECIPES[kind], s.n).toBeTruthy();
      expect(kind, s.n).not.toBe('arcane');
      seen.add(kind);
    }
    // No look is there for nothing.
    expect(Object.keys(RECIPES).filter(k => !seen.has(k))).toEqual(['arcane']);
  });
  it('knows every kind of damage the sheet can hold', () => {
    for (const [type] of SPELL_DMG_TYPES) expect(look('Mine', { dmg: '1d6', dmgType: type }), type).not.toBe('arcane');
  });
  it('goes by damage, then healing, then school', () => {
    expect(look('Fireball', { dmgType: 'fire' })).toBe('fire');
    expect(look('Fireball', { dmg: '8d6 Cold' })).toBe('cold');
    expect(look('Cure Wounds', { dmg: '1d8 Healing' })).toBe('heal');
    expect(look('Mine', { dmgType: 'slashing' })).toBe('physical');
    expect(look('Shield')).toBe('abjuration');
    expect(look('My own spell')).toBe('arcane');
  });
  it('keeps the level within what the seal can draw', () => {
    expect(castLook({ name: 'Wish', dmg: '', dmgType: '' }, 12).level).toBe(9);
  });
});
