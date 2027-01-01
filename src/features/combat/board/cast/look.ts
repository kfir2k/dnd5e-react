import { SPELL_DB } from '../../../../data/spells';
import { spellDmgTypeFromLabel } from '../../../../rules/spells';
import type { Spell } from '../../../../types';
import { RECIPES } from './recipes';

// ---------- Which spell looks like what ----------
// Read from what the sheet already knows, never from a list of spells: the kind of damage first, then healing, then the
// school. A spell of one's own that says none of these is plain magic.
export type CastKind = keyof typeof RECIPES;
export interface CastLook {
  kind: CastKind;
  level: number;
}

/** Old saves mark some healing spells only in words ("1d8 Healing"). */
export const heals = (sp: Pick<Spell, 'dmg' | 'dmgType'>) => sp.dmgType === 'heal' || /\bheal/i.test(sp.dmg || '');

const PHYSICAL = ['bludgeoning', 'piercing', 'slashing'];
const SCHOOL: Record<string, CastKind> = {
  A: 'abjuration',
  C: 'conjuration',
  D: 'divination',
  E: 'enchantment',
  V: 'evocation',
  I: 'illusion',
  N: 'necromancy',
  T: 'transmutation',
};

export function castLook(sp: Pick<Spell, 'name' | 'dmg' | 'dmgType'>, level: number): CastLook {
  const look = (kind: CastKind) => ({ kind, level: Math.max(0, Math.min(9, level)) });
  if (heals(sp)) return look('heal');
  const type = (sp.dmgType || spellDmgTypeFromLabel(sp.dmg)).toLowerCase();
  if (PHYSICAL.includes(type)) return look('physical');
  if (Object.hasOwn(RECIPES, type)) return look(type as CastKind);
  return look(SCHOOL[SPELL_DB[(sp.name || '').trim().toLowerCase()]?.sc] ?? 'arcane');
}
