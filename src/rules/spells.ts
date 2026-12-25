import { DMG_COLOR, DMG_TYPES } from '../data/equipment';
import {
  SPELL_ATTACK,
  SPELL_DB,
  spellDescDefault,
  spellMetaDefault,
  spellRulesCallout,
  spellTagsDefault,
} from '../data/spells';
import { S } from '../store/state';
import type { Spell } from '../types';
import { num } from '../util';
// Spell damage/healing icon set — same tintable glyph system as AB_ICON/CLASS_ICON above, standing
// in for what used to be a single 🔥/✨ emoji pair on the heal-toggle. Reuses the same 13 damage
// types and colors the Attacks tab's damage-buff pills already use (DMG_TYPES/DMG_COLOR, defined
// in data/equipment.ts — "fire glows orange" means the same thing everywhere in the app now)
// rather than a second, differently-tinted palette, plus Healing as its own 14th icon on top.
// Picked explicitly per spell (see the dmg-type-picker in spellRowEdit) rather than only inferred,
// so a spell whose free-text damage line doesn't happen to name its type in words still gets one.
export const SPELL_DMG_TYPES = [
  ...DMG_TYPES.filter(([v]) => v).map(([v, l]) => [v, l, DMG_COLOR[v]]),
  ['heal', 'Healing', '#7fd6a4'],
];
export const SPELL_DMG_ICON = Object.fromEntries(SPELL_DMG_TYPES.map(([k]) => [k, `dmg-${k}.svg`]));
export const SPELL_DMG_COLOR = Object.fromEntries(SPELL_DMG_TYPES.map(([k, , c]) => [k, c]));
// Same 13 damage-type words the free-text damage auto-fill (spellRulesCallout in data/spells.ts)
// already scans for — used only to backfill dmgType the first time an older/hand-typed spell
// renders (see renderSpellLevels); from then on dmgType is fully player-owned via the icon picker.
export const SPELL_DMG_TYPE_RE =
  /\b(acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder)\b/i;
export function spellDmgTypeFromLabel(label: string | undefined) {
  const m = (label || '').match(SPELL_DMG_TYPE_RE);
  return m ? m[1].toLowerCase() : '';
}
// ---------- Cantrip damage ----------
// The sheet keeps a cantrip's first-level damage ("1d10 Fire"); what it deals grows at character levels 5, 11
// and 17. Dice the player typed themselves are shown as typed.
const BEAMS = /\b2 beams at 5th/;
export function spellDmgNow(sp: Spell): string {
  const own = (sp.dmg || '').trim();
  const db = SPELL_DB[(sp.name || '').trim().toLowerCase()];
  if (!own || !db || db.lv !== 0) return own;
  const text = spellDescDefault(sp.name);
  const base = spellRulesCallout(text).damage?.label.match(/^1d\d+/)?.[0];
  if (!base || !own.startsWith(base) || !/at 5th character level/.test(text)) return own;
  const L = num(S.level);
  const n = L >= 17 ? 4 : L >= 11 ? 3 : L >= 5 ? 2 : 1;
  if (n === 1) return own;
  return BEAMS.test(text) ? `${n}×${own}` : own.replace(/^1d/, `${n}d`);
}
// ---------- Damage by slot ----------
// "+1d6 per slot level above 3rd", "+1d8 per two slot levels above 2nd", "+1d10 per slot level above 1st, max 6d10".
const UPCAST =
  /\+(\d+)d(\d+)(?: [a-z]+)?(?: damage)? per (two )?slot levels? above (\d)(?:st|nd|rd|th)(?:, max (\d+)d\2)?/i;
/** What a spell deals or heals when cast with a slot of this level, or '' when a higher slot adds nothing to its dice that can
 *  be said for sure (more targets, a second kind of dice): then the button says nothing rather than something wrong. */
export function spellDmgAt(sp: Spell, lv: number): string {
  const own = (sp.dmg || '').trim();
  const dice = /^(\d+)d(\d+)/.exec(own);
  const up = UPCAST.exec(sp.desc || '');
  if (!dice || !up || dice[2] !== up[2]) return '';
  const steps = Math.floor((lv - +up[4]) / (up[3] ? 2 : 1));
  const n = Math.min(+dice[1] + Math.max(0, steps) * +up[1], up[5] ? +up[5] : Number.POSITIVE_INFINITY);
  return `${n}d${dice[2]}${own.slice(dice[0].length)}`;
}
// Power-tier accent (mirrors the elemental accents on Ability Scores/Skills): cantrips read as
// cool silver sparks, low-level spells arcane blue, mid-level mystic violet, and 7th-9th the
// same legendary gold as the rest of the sheet's "this is powerful" language.
export function spellTier(L: number) {
  return L === 0 ? 0 : L <= 3 ? 1 : L <= 6 ? 2 : 3;
}
// Chapter-mark numeral for a spell level's watermark — grimoire levels are I-IX, cantrips get
// their own sigil (rendered separately since L===0 never reaches this).
export function toRoman(n: number) {
  return ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'][n] || String(n);
}
// "Cantrip"/"1st"/"2nd"... — shared by the search results grouping and each spell row's
// move-to-level select.
export function ordinalLevel(L: number) {
  return L === 0 ? 'Cantrip' : L + (L === 1 ? 'st' : L === 2 ? 'nd' : L === 3 ? 'rd' : 'th');
}

/** How a spell lands: the save it asks for, a roll to hit, both (Ice Knife), or neither. Never a guess: a spell of one's own
 *  has to say it in its text. */
export function spellLanding(sp: { name: string; desc: string }) {
  const m = /\((str|dex|con|int|wis|cha)\s+(save|half)\b/i.exec(sp.desc || '');
  return {
    save: m ? { label: `${m[1].toUpperCase()} Save`, half: m[2].toLowerCase() === 'half' } : null,
    attack:
      SPELL_ATTACK.has((sp.name || '').trim().toLowerCase()) ||
      /\b(spell attack|make an? (ranged|melee) attack)\b/i.test(sp.desc || ''),
  };
}

/** A spell row's editable fields, filled from the spell index (by name). */
export function spellFromIndex(name: string) {
  const desc = spellDescDefault(name);
  const d = spellRulesCallout(desc).damage;
  return {
    meta: spellMetaDefault(name),
    desc,
    ...spellTagsDefault(name),
    dmg: d ? d.label : '',
    dmgType: d ? (d.heal ? 'heal' : spellDmgTypeFromLabel(d.label)) : '',
  };
}
