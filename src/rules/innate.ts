import { FEATURE_LIB, RACE_LIB } from '../data/libraries';
import { SPELL_DB } from '../data/spells';
import { S } from '../store/state';
import type { Feature, LibEntry, LibSpell, Spell } from '../types';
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
  for (const ls of ent.spells) grantSpell(ls, libSpellGrant(ent));
  if (ent.spellUses) spellCounts(S.features.findLast(f => f.title === ent.n));
}
/** The card's uses are its spell's, which counts them on the Spells tab from now on: not twice, and not two rows on Combat. */
export function spellCounts(f: Feature | undefined) {
  if (f) Object.assign(f, { usesMax: 0, usesUsed: 0, usesScale: '', combat: false });
}
export function grantSpell(ls: LibSpell, grant: string) {
  const db = SPELL_DB[ls.s.toLowerCase()];
  const name = db ? db.n : ls.s;
  const L = db ? db.lv : Math.max(0, num(ls.lv));
  const row = S.spellLevels[L];
  if (!row || row.spells.some(sp => sp.name === name && (sp.grant === grant || ls.per === 'slot'))) return;
  const per = L === 0 ? 'will' : ls.per || 'long';
  const sp: Spell = {
    name,
    prep: per === 'slot',
    ...(db
      ? spellFromIndex(db.n)
      : { meta: '', desc: '', castTag: '', conc: false, ritual: false, dmg: '', dmgType: '' }),
    cls: 'other',
    grant,
    ...(ls.ab ? { ab: ls.ab } : {}),
  };
  // A cantrip is always at will; a leveled spell is cast without a slot, n times a rest.
  if (L > 0 && per !== 'slot')
    sp.free = {
      n: Math.max(1, num(ls.n) || 1),
      per,
      used: 0,
      ...(ls.lv && ls.lv !== L ? { lv: ls.lv } : {}),
      ...(ls.noSlot ? { noSlot: true } : {}),
    };
  row.spells.push(sp);
}
/** A feature card was removed: take away the spells it gave, unless renamed since. */
export function dropLibSpells(ent: LibEntry | undefined) {
  if (ent?.spells?.length)
    dropSpells(
      libSpellGrant(ent),
      ent.spells.map(ls => ls.s),
    );
}
export function dropSpells(grant: string, list: string[]) {
  const names = new Set(list.map(s => (SPELL_DB[s.toLowerCase()]?.n || s).toLowerCase()));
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
