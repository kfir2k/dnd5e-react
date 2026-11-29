import { SPELL_DMG_COLOR, SPELL_DMG_ICON } from '../rules/spells';
import { dmgTextColor } from '../rules/weapons';
import type { Spell } from '../types';
import { gi } from './common';
// ---------- Static component renderers ----------
// Filenames under icons/glyphs/ (monochrome game-icons.net silhouettes) rather than emoji — see
// giView() below and the credit line in the Settings modal for licensing (CC BY 3.0).
export const AB_ICON: Record<string, string> = {
  str: 'ab-str.svg',
  dex: 'ab-dex.svg',
  con: 'ab-con.svg',
  int: 'ab-int.svg',
  wis: 'ab-wis.svg',
  cha: 'ab-cha.svg',
};
export const AB_COLOR: Record<string, string> = {
  str: '#e0705a',
  dex: '#7dc26a',
  con: '#e0ab4a',
  int: '#5aa9e0',
  wis: '#a58ce0',
  cha: '#e06bb0',
};
// The icon for a spell's damage/heal line. Healing always wins over any damage-type word that
// might also appear in the text (e.g. a spell that both heals and mentions "fire" in flavor text);
// otherwise falls back to Force's burst glyph for "this does damage, but no type is set yet"
// rather than rendering nothing.
export function dmgIconView(sp: Spell) {
  if (!sp.dmg) return null;
  const type = sp.dmgType || 'force';
  return gi(SPELL_DMG_ICON[type] || SPELL_DMG_ICON.force, 'ck-dmgicon', SPELL_DMG_COLOR[type]);
}
// Save-throw / attack-roll icons for a spell's resolve line — see ckSpellMetaParts, ckCardOpenView
// and spellModalView, all of which used to prefix this line with a 🛡/✨ emoji.
export function resolveIconView(kind: string) {
  return gi(kind === 'attack' ? 'sp-attack.svg' : 'sp-save.svg', 'ck-resicon');
}
export function dmgTypeIconView(type: string | undefined, cls?: string) {
  return type ? gi(`dmg-${type}.svg`, cls || 'atk-dmgicon', dmgTextColor(type)) : null;
}
// Icons for the six gear categories (plus treasure) — same stroke-line language as the
// Equipped & Defense slot icons above.
const EQ_ICONS: Record<string, string> = {
  C: '<path d="M10 3h4"/><path d="M11 3v5.2l-4.3 8A3 3 0 0 0 9.4 21h5.2a3 3 0 0 0 2.7-4.8L13 8.2V3"/><path d="M9 14h6"/>',
  A: '<path d="M4 20L20 4"/><path d="M13 4h7v7"/>',
  M: '<path d="M12 3l1.9 5.3L19 10l-5.1 1.7L12 17l-1.9-5.3L5 10l5.1-1.7z"/>',
  S: '<path d="M5 6a2 2 0 1 1 4 0v12a2 2 0 1 1-4 0z"/><path d="M9 6h8a2 2 0 0 1 2 2"/><path d="M9 18h8a2 2 0 0 0 2-2"/>',
  T: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.8 2.8-2-2z"/>',
  G: '<path d="M7 9V7a5 5 0 0 1 10 0v2"/><rect x="5" y="9" width="14" height="12" rx="3"/><path d="M9 13h6"/>',
  TR: '<path d="M6 9l6-6 6 6-6 12z"/><path d="M6 9h12"/><path d="M9 9l3 12 3-12"/>',
};
export function eqIcon(ty: string) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      dangerouslySetInnerHTML={{ __html: EQ_ICONS[ty] || '' }}
    />
  );
}

/** The same icon as markup, for the drag ghost. */
export const eqIconSvg = (ty: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${EQ_ICONS[ty] || ''}</svg>`;
