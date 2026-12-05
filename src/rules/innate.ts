import { FEATURE_LIB, RACE_LIB } from '../data/libraries';
import { SPELL_DB } from '../data/spells';
import { S } from '../store/state';
import type { Feature, LibEntry, Spell } from '../types';
import { num } from '../util';
import { spellFromIndex } from './spells';
// ---------- Spells a feature gives (racial magic, feats) ----------
// A library row may list the spells it gives (LibEntry.spells): a Tiefling's Infernal Legacy, a Drow's
// Drow Magic. When the card is added from the library — the feature picker, Level Up, auto-granting, the
// creation wizard — those spells land on the Spells tab as innate magic: cast with the ability the trait
// names, and (leveled ones) without a slot, n times a rest. They are linked by Spell.grant, so removing
// the card takes away the spells it added, as long as nobody has renamed them. Existing sheets are never
// changed on load: a card already on the sheet keeps the spell list as the player left it.

/** The link a granted spell carries back to its feature. */
export const libSpellGrant = (ent: LibEntry) => `${ent.g}|${ent.n}`;

/** Add a library row's spells to the spell list (once each). */
export function grantLibSpells(ent: LibEntry | undefined) {
  if (!ent?.spells?.length) return;
  const grant = libSpellGrant(ent);
  for (const ls of ent.spells) {
    const db = SPELL_DB[ls.s.toLowerCase()];
    const name = db ? db.n : ls.s;
    const L = db ? db.lv : Math.max(0, num(ls.lv));
    const row = S.spellLevels[L];
    if (!row || row.spells.some(sp => sp.grant === grant && sp.name === name)) continue;
    const per = L === 0 ? 'will' : ls.per || 'long';
    const sp: Spell = {
      name,
      prep: false,
      ...(db
        ? spellFromIndex(db.n)
        : { meta: '', desc: '', castTag: '', conc: false, ritual: false, dmg: '', dmgType: '' }),
      cls: 'other',
      grant,
      ...(ls.ab ? { ab: ls.ab } : {}),
    };
    // A cantrip is always at will; a leveled spell is cast without a slot, n times a rest.
    if (L > 0)
      sp.free = {
        n: Math.max(1, num(ls.n) || 1),
        per,
        used: 0,
        ...(ls.lv && ls.lv !== L ? { lv: ls.lv } : {}),
        ...(ls.noSlot ? { noSlot: true } : {}),
      };
    row.spells.push(sp);
  }
}
/** A feature card was removed: take away the spells it gave, unless renamed since. */
export function dropLibSpells(ent: LibEntry | undefined) {
  if (!ent?.spells?.length) return;
  const grant = libSpellGrant(ent);
  const names = new Set(ent.spells.map(ls => (SPELL_DB[ls.s.toLowerCase()]?.n || ls.s).toLowerCase()));
  for (const row of S.spellLevels) {
    const keep = row.spells.filter(sp => !(sp.grant === grant && names.has((sp.name || '').trim().toLowerCase())));
    if (keep.length !== row.spells.length) row.spells = keep;
  }
}
/** The library row a card came from (by its grant key, else its exact title), if it gives spells. */
export function featureLibSpellsEnt(f: Feature | undefined): LibEntry | undefined {
  if (!f) return undefined;
  const title = (f.title || '').trim();
  const g = (f.source?.className || f.source?.raceName || '').trim();
  return [...FEATURE_LIB, ...RACE_LIB].find(e => !!e.spells && e.n === title && (!g || e.g === g || g.startsWith(e.g)));
}
