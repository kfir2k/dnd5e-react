import { CLASSES } from '../data/classes-races';
import { computedBaseAC } from '../rules/attacks';
import { isMulticlass, classLine as multiClassLine } from '../rules/classes';
import { fxImmunes, fxResists, fxStat, raceInfo } from '../rules/effects';
import { inForm } from '../rules/forms';
import { calc, speedText } from '../rules/hud';
import { slotLevels } from '../rules/slots';
import { saveTotal } from '../rules/tempMods';
import { S } from '../store/state';
import { num } from '../util';

// ---------- The party card ----------
// What one player shares with the table: a handful of numbers, computed here on the owner's device from the
// same functions the sheet shows. Nothing else of the sheet ever leaves it — no notes, backstory or inventory.
// The card is never written into S or into an export.

export interface PartyCard {
  /** Card format, so a newer binder can read an older one. */
  v: 1;
  name: string;
  /** "Fighter 5 · Rune Knight", or the hand-typed class line. */
  cls: string;
  race: string;
  hp: number;
  hpMax: number;
  hpTemp: number;
  ac: number;
  /** Formatted initiative bonus ("+3"). */
  init: string;
  speed: string;
  /** Passive Perception, Insight, Investigation. */
  pp: number;
  pi: number;
  pv: number;
  /** Spell save DC, 0 for none. */
  dc: number;
  /** Slots per level: [level, left, total]. */
  slots: [number, number, number][];
  /** Conditions by name ("Poisoned", "Exhaustion 2"). */
  conds: string[];
  /** Switched-on features (Rage, a mutagen…). */
  active: string[];
  conc: string;
  insp: boolean;
  /** Death saves: successes, failures. */
  death: [number, number];
  /** Wild Shape: the beast's name and its own HP. */
  form?: { n: string; hp: number; max: number };
  /** Encounter Clock: the rolled initiative and the round, while an encounter runs. */
  enc?: { init: number; round: number };
}

/**
 * A few more numbers a DM asks for. Sent apart from the card, because a table whose database rules don't know them yet
 * refuses them: the card itself must still get through (see docs/party-table.md).
 */
export interface PartyMore {
  /** Save bonuses, STR to CHA. */
  saves: number[];
  /** "60 ft.", '' for none. */
  dv: string;
  /** Resistances, in words. */
  resist: string;
  /** 0 when the table doesn't use it. */
  stress: number;
}
const ABS = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
export function buildMore(): PartyMore {
  const dv = (S.vision || '').trim();
  return {
    saves: ABS.map(a => saveTotal(a)),
    dv: /^(none|-|—|0)?$/i.test(dv) ? '' : dv.slice(0, 40),
    resist: [...new Set(fxResists().flatMap(r => r.types)), ...fxImmunes().map(t => `immune: ${t}`)]
      .join(', ')
      .slice(0, 120),
    stress: Math.max(0, num(S.stress)),
  };
}
export function normalizeMore(raw: unknown): PartyMore | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const s = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
  const list = r.saves && typeof r.saves === 'object' ? Object.values(r.saves) : [];
  return {
    saves: list.length === 6 ? list.map(n) : [],
    dv: s(r.dv, 40),
    resist: s(r.resist, 120),
    stress: n(r.stress),
  };
}

/** Slot rows by spell level, pact slots folded into theirs: [level, left, total]. */
function mergedSlots(): [number, number, number][] {
  const by = new Map<number, [number, number, number]>();
  for (const s of slotLevels()) {
    const r = by.get(s.L) || [s.L, 0, 0];
    r[1] += Math.max(0, s.left);
    r[2] += s.total;
    by.set(s.L, r);
  }
  return [...by.values()].sort((a, b) => a[0] - b[0]);
}

/** Class line: structured when the build knows the class, the header's free text otherwise. */
function classLine() {
  const c = CLASSES[S.classId];
  if (!c) return (S.classLevel || '').trim();
  // Multiclass: "Fighter 5 / Wizard 3" (subclasses would make it too long for the card).
  if (isMulticlass()) return multiClassLine();
  const sub = (S.subclass || '').trim();
  return `${c.name} ${num(S.level) || 1}${sub ? ` · ${sub}` : ''}`;
}

/** Race line: the header's typed text, else the race (or subrace) picked on Build. */
export function raceLine() {
  const typed = (S.race || '').trim();
  if (typed) return typed;
  const ri = raceInfo();
  return ri ? ri.sub?.name || ri.r.name : '';
}

/** The same AC the HUD shows: computed when auto AC is on, the typed number otherwise. */
export function partyAc() {
  return S.equip?.acAuto ? computedBaseAC() + fxStat('ac') : num(S.ac);
}

export function buildCard(): PartyCard {
  const card: PartyCard = {
    v: 1,
    name: (S.name || '').trim() || 'Unnamed hero',
    cls: classLine(),
    race: raceLine(),
    hp: num(S.hpCurrent),
    hpMax: num(S.hpMax) + fxStat('hpmax'),
    hpTemp: num(S.hpTemp),
    ac: partyAc(),
    init: String(calc('initiative')),
    speed: speedText(),
    pp: num(calc('passive')),
    pi: num(calc('passiveIns')),
    pv: num(calc('passiveInv')),
    dc: num(calc('spellDC')),
    // Pact slots are counted in at their level: the card format (v1) has one row per spell level.
    slots: mergedSlots(),
    conds: (S.states || []).map(s => (s.key === 'exhaustion' ? `${s.name} ${num(s.lvl) || 1}` : s.name)),
    active: (S.features || []).filter(f => f.toggle && f.on && (f.title || '').trim()).map(f => f.title.trim()),
    conc: S.concentration?.name || '',
    insp: !!S.inspiration,
    death: [(S.deathS || []).filter(Boolean).length, (S.deathF || []).filter(Boolean).length],
  };
  if (inForm() && S.shape?.form) card.form = { n: S.shape.form.n, hp: num(S.shape.hp), max: num(S.shape.form.hp) };
  if (S.encounter) card.enc = { init: num(S.encounter.init), round: num(S.encounter.round) };
  return card;
}

/**
 * A card as it arrives from another device, made safe to show: the database drops empty lists and could hold
 * anything an older or newer binder wrote, so every field is checked and defaulted.
 */
export function normalizeCard(raw: unknown): PartyCard | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, any>;
  const str = (v: unknown, max = 120) => (typeof v === 'string' ? v.slice(0, max) : '');
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []);
  const card: PartyCard = {
    v: 1,
    name: str(r.name, 80) || '?',
    cls: str(r.cls),
    race: str(r.race),
    hp: n(r.hp),
    hpMax: n(r.hpMax),
    hpTemp: n(r.hpTemp),
    ac: n(r.ac),
    init: str(r.init, 8),
    speed: str(r.speed, 40),
    pp: n(r.pp),
    pi: n(r.pi),
    pv: n(r.pv),
    dc: n(r.dc),
    slots: list(r.slots)
      .map(s => list(s).map(n))
      .filter(s => s.length === 3)
      .slice(0, 9) as [number, number, number][],
    conds: list(r.conds)
      .map(c => str(c, 60))
      .filter(Boolean)
      .slice(0, 20),
    active: list(r.active)
      .map(c => str(c, 80))
      .filter(Boolean)
      .slice(0, 20),
    conc: str(r.conc, 80),
    insp: r.insp === true,
    death: [n(list(r.death)[0]), n(list(r.death)[1])],
  };
  if (r.form && typeof r.form === 'object') card.form = { n: str(r.form.n, 60), hp: n(r.form.hp), max: n(r.form.max) };
  if (r.enc && typeof r.enc === 'object') card.enc = { init: n(r.enc.init), round: n(r.enc.round) };
  return card;
}

// ---------- Room codes ----------
// Six characters from an alphabet without look-alikes (no 0/O, 1/I/L), shown as "K7F-Q2M". About a billion
// codes: rooms can't be listed, so a code is only found by being given it.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function newRoomCode(rand: () => number = Math.random) {
  let s = '';
  for (let i = 0; i < 6; i++) s += ALPHABET[Math.floor(rand() * ALPHABET.length)];
  return s;
}
/** A typed or pasted code (any case, with or without the dash or spaces, or a whole invite link) → "K7FQ2M". */
export function parseRoomCode(raw: string): string | null {
  const s = String(raw || '').trim();
  const m = /[#&?]table=([^&#\s]+)/i.exec(s);
  const code = (m ? m[1] : s).toUpperCase().replace(/[\s-]/g, '');
  return code.length === 6 && [...code].every(ch => ALPHABET.includes(ch)) ? code : null;
}
export const showCode = (code: string) => `${code.slice(0, 3)}-${code.slice(3)}`;
/** The invite link for a room: this page's own address with #table=CODE. */
export function inviteLink(code: string, base = location.href) {
  return `${base.split('#')[0]}#table=${code}`;
}
