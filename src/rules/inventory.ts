import { toJS } from 'mobx';
import { ARMORS, WEAPONS } from '../data/equipment';
import { ITEM_DB } from '../data/items';
import { S } from '../store/state';
import type { ArmorDef } from '../types';
import { escRe, num } from '../util';
import { amod, fxStat } from './effects';
// One color per gear category — a quick-scan cue on each pack card (a left-edge fade, plus the
// category label itself) so the eye can sort potions from scrolls from gear without reading text.
export const ITEM_TYPE_COLOR: Record<string, string> = {
  C: '#7dc26a',
  A: '#c98a4b',
  M: '#a58ce0',
  S: '#5aa9e0',
  T: '#e0705a',
  G: '#8a94a3',
};
// "3 Torches", "Rope, 50 ft x2" — a leading or trailing number becomes qty, everything else is
// the name verbatim (so it still works for names that are just numbers-ish).
export function parseBulkEqLine(line: string) {
  line = line.trim();
  let m = line.match(/^(\d+)\s*[x×]?\s+(.+)$/i);
  if (m)
    return {
      qty: m[1],
      name: m[2].trim(),
    };
  m = line.match(/^(.+?)\s*[x×]\s*(\d+)$/i);
  if (m)
    return {
      qty: m[2],
      name: m[1].trim(),
    };
  return {
    qty: '',
    name: line,
  };
}
const COPPER: Record<string, number> = { c: 1, s: 10, e: 50, g: 100, p: 1000 };
/** "15 gp", "1,500gp", "5 sp" as a number to compare by; a bare number is gold. Null when it names no sum. */
export function priceInCopper(price?: string): number | null {
  const m = (price || '').replace(/,(?=\d{3})/g, '').match(/(\d+(?:\.\d+)?)\s*(?:([csegp])p\b)?/i);
  return m ? Number(m[1]) * COPPER[(m[2] || 'g').toLowerCase()] : null;
}
export function eqSnapshot() {
  return toJS(S.equipment);
}
// Starting-equipment packs (Explorer's Pack, Burglar's Pack, ...) — one tap drops every
// item they contain into the pack at once, merging into a matching stack if you already have some.
export function addPackItem(name: string, qty: number) {
  const src = ITEM_DB[name.toLowerCase()];
  if (!src) return;
  const existing = S.equipment.find(e => (e.name || '').toLowerCase() === name.toLowerCase() && e.type === src.t);
  if (existing && String(existing.qty || '').trim() !== '') existing.qty = String(num(existing.qty) + qty);
  else
    S.equipment.push({
      qty: String(qty),
      name: src.n,
      type: src.t,
      desc: src.d,
      combat: !!src.cb,
      att: false,
    });
}
// ---------- Equipped & Defense: the paperdoll ----------
// Lights each filled slot and its pip on the figure, and sets the class art behind it. Called from
// recalc(), which every bound input (including the slot names) already runs on each keystroke.
export const DOLL_SLOTS = ['head', 'neck', 'cloak', 'hands', 'boots', 'mainhand', 'offhand', 'ring1', 'ring2'];
// ---------- Equip picker: a themed sheet for each paperdoll slot ----------
// Tapping a slot opens it: your pack (items that look like they belong in that slot first), the
// weapons on your Attacks list for the hands, fitting magic items from the Gear Index, or any name
// typed in. The name hints only sort and badge the list — nothing is ever hidden.
export const SLOT_HINT: Record<string, RegExp> = {
  head: /\b(helm|helmet|hat|circlet|crown|cap|hood|headband|goggles|diadem|mask)\b/i,
  neck: /\b(amulet|periapt|necklace|medallion|brooch|scarab|pendant|talisman|torc|holy symbol)\b/i,
  cloak: /\b(cloak|cape|mantle|robe)\b/i,
  hands: /\b(gloves?|gauntlets?|bracers?)\b/i,
  boots: /\b(boots?|slippers|greaves|shoes|sandals)\b/i,
  ring1: /\bring\b/i,
  ring2: /\bring\b/i,
};
export const HAND_HINT =
  /\b(shield|staff|quarterstaff|wand|rod|orb|focus|holy symbol|totem|torch|lantern|lute|drum|flute|lyre)\b/i;
export const SLOT_LABEL: Record<string, string> = {
  head: 'Head',
  neck: 'Neck',
  cloak: 'Cloak',
  hands: 'Hands',
  boots: 'Boots',
  mainhand: 'Main hand',
  offhand: 'Off hand',
  ring1: 'Ring I',
  ring2: 'Ring II',
};
let WEAPON_NAME_RX: RegExp | null = null;
export function slotFits(slot: string, name: string) {
  if (slot === 'mainhand' || slot === 'offhand') {
    if (!WEAPON_NAME_RX)
      WEAPON_NAME_RX = new RegExp(
        '\\b(' +
          Object.values(WEAPONS)
            .map(w => escRe(w.n))
            .join('|') +
          ')\\b',
        'i',
      );
    return WEAPON_NAME_RX.test(name) || HAND_HINT.test(name);
  }
  const rx = SLOT_HINT[slot];
  return !!(rx && rx.test(name));
}
export function eqpCandidates(slot: string) {
  const seen = new Set(),
    out: { name: string; src: string; ty: string; desc: string; fit: boolean }[] = [];
  const add = (name: string, src: any, ty: string, desc: string) => {
    const k = name.toLowerCase();
    if (!name || seen.has(k)) return;
    seen.add(k);
    out.push({
      name,
      src,
      ty,
      desc: desc || '',
      fit: src !== 'pack' || slotFits(slot, name),
    });
  };
  (S.equipment || []).forEach(e => add((e.name || '').trim(), 'pack', e.type, e.desc));
  if (slot === 'mainhand' || slot === 'offhand')
    (S.attacks || []).forEach(a => add((a.name || '').trim(), 'attack', 'W', ''));
  Object.values(ITEM_DB).forEach(it => {
    if (it.t === 'M' && slotFits(slot, it.n)) add(it.n, 'index', it.t, it.d);
  });
  return out;
}
export const armorWeight = (a: ArmorDef) =>
  /light/.test(a.n)
    ? 'Light armor'
    : /medium/.test(a.n)
      ? 'Medium armor'
      : /heavy/.test(a.n)
        ? 'Heavy armor'
        : 'Unarmored';
export const armorFormula = (a: ArmorDef) =>
  a.dex === 99 ? `${a.base} + DEX` : a.dex === 0 ? String(a.base) : `${a.base} + DEX ≤${a.dex}`;
// Same math as computedBaseAC() + feature AC, for any armor. Armor magic belongs to the suit you
// wear now, so other suits are shown without it (picking one starts it at +0).
export function armorAcWith(id: string) {
  const a = ARMORS[id] || ARMORS.none,
    eq = S.equip || {};
  const dexB = Math.min(amod('dex'), a.dex === 99 ? 999 : a.dex);
  return (
    a.base +
    dexB +
    ((eq.armor || 'none') === id ? num(eq.armorMagic) : 0) +
    (eq.shield ? 2 + num(eq.shieldMagic) : 0) +
    fxStat('ac')
  );
}
export function armorIdFromName(name: string) {
  const l = name.toLowerCase();
  // longest names first, so "Studded Leather" wins over "Leather" and "Half Plate" over "Plate"
  const ids = Object.keys(ARMORS)
    .filter(id => id !== 'none')
    .sort((a, b) => ARMORS[b].n.length - ARMORS[a].n.length);
  return ids.find(id => l.includes(ARMORS[id].n.split(' (')[0].toLowerCase())) || null;
}
export const plusOf = (name: string) => {
  const m = /\+\s*([1-5])\b/.exec(name);
  return m ? +m[1] : 0;
};
export const isShieldName = (name: string) => /\bshield\b/i.test(name);
export function itemIsWorn(name: string) {
  const eq = S.equip || {},
    l = name.toLowerCase();
  if (
    DOLL_SLOTS.some(
      k =>
        String(eq[k] || '')
          .trim()
          .toLowerCase() === l,
    )
  )
    return true;
  if (eq.shield && isShieldName(name)) return true;
  const id = armorIdFromName(name);
  return !!id && eq.armor === id;
}
