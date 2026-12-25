import { observable, runInAction, toJS } from 'mobx';
import { ABILITIES, asiLevels, CLASSES, SUBCLASS_TYPE_LABEL } from '../../data/classes-races';
import { FEATURE_LIB, RACE_LIB } from '../../data/libraries';
import { SPELL_DB } from '../../data/spells';
import { computedBaseAC } from '../../rules/attacks';
import {
  applyBuild,
  asiLinkedFeat,
  gainClassLevel,
  levelUpHitDieAvg,
  levelUpNewLevel,
  subclassLevel,
} from '../../rules/build';
import {
  arcanumLevels,
  castingClasses,
  castingHave,
  castingInfo,
  castsAt,
  mainCaster,
  maxSpellLevel,
  pactFor,
  slotsFor,
} from '../../rules/casting';
import {
  asiKey,
  casterKind,
  charClasses,
  classDef,
  classesAfterLevel,
  classIdByName,
  classLevel,
  className,
  featureClassId,
  featureLevel,
  hasClass,
  subclassOf,
} from '../../rules/classes';
import { spellDCAtk } from '../../rules/cockpit';
import { allFx, fxStat, fxVal, openChoices, score } from '../../rules/effects';
import { grantedPlan, optionalPlan, poolCapAt, poolChosenCount } from '../../rules/grants';
import { cardRow } from '../../rules/library';
import { cardsAsking } from '../../rules/picks';
import { ordinalLevel } from '../../rules/spells';
import { saveTotal } from '../../rules/tempMods';
import { ROSTER, resetView, showTab } from '../../store/roster';
import { replaceState, S } from '../../store/state';
import { ui } from '../../store/ui';
import type { Character, Feature, LibEntry } from '../../types';
import { mod, num } from '../../util';
import { spellFromIndex } from '../spells/SpellsPage';

// ---------- Ascension: Level Up as a staged ritual ----------
// Picks made along the way (ASI/feat, subclass, features, spells) still write straight to S through the
// same machinery the Build and Features tabs use, so nothing about granting is duplicated here. What
// makes it safe is the snapshot taken on opening: abandoning the ritual puts it back, and so does
// "Undo" after sealing. Level and HP are applied only at the Seal.

export type StageKey = 'vitality' | 'power' | 'path' | 'arcana' | 'gifts';
export const STAGE_META: Record<StageKey, { icon: string; label: string }> = {
  vitality: { icon: '❤', label: 'Vitality' },
  power: { icon: '⚔', label: 'Power' },
  path: { icon: '⚜', label: 'Path' },
  arcana: { icon: '✧', label: 'Arcana' },
  gifts: { icon: '✦', label: 'Gifts' },
};

/** The numbers the Ledger compares: taken when the ritual opens, and read live after the Seal. */
export interface Readout {
  level: number;
  prof: number;
  hpMax: number;
  ac: number;
  dc: number | null;
  atk: number | null;
  ab: Record<string, number>;
  sv: Record<string, number>;
  slots: number[];
  feats: string[];
  spells: string[];
}
export function readout(): Readout {
  const { dc, atk } = spellDCAtk();
  return {
    level: num(S.level),
    prof: num(S.profBonus),
    hpMax: maxHpNow(),
    ac: S.equip?.acAuto ? computedBaseAC() + fxStat('ac') : num(S.ac),
    dc: dc ?? null,
    atk: atk ?? null,
    ab: Object.fromEntries(ABILITIES.map(([k]) => [k, score(k)])),
    sv: Object.fromEntries(ABILITIES.map(([k]) => [k, saveTotal(k)])),
    // Pact slots counted in at their level, so the Ledger shows a Warlock's slots growing as it always did.
    slots: S.spellLevels
      .slice(1)
      .map((l, i) => num(l.total) + (S.pact && num(S.pact.lv) === i + 1 ? num(S.pact.total) : 0)),
    feats: S.features.map(f => (f.title || '').trim()).filter(Boolean),
    spells: spellKeys(),
  };
}
const spellKeys = () =>
  S.spellLevels.flatMap((l, L) => l.spells.map(sp => `${L}|${(sp.name || '').trim()}`).filter(k => !k.endsWith('|')));

export const ASC = observable({
  stages: [] as StageKey[],
  stage: 0,
  /** Scene transition phase, the same classes the wizard uses: '', 'out', 'out-back', 'pre-in'. */
  phase: '',
  animating: false,
  newLevel: 0,
  /** The class gaining this level (multiclass: chosen on the Vitality stage). */
  cls: '',
  /** Its level before this one (0 = joining it), for the header. */
  clsFrom: 0,
  /** A subclass picked for a class joined in this Level Up — written to its row at the Seal. */
  sub: '',
  hpMode: 'avg',
  hpRoll: null as number | null,
  /** The die face on show while it tumbles. */
  face: null as number | null,
  rolling: false,
  sealed: false,
  before: null as Readout | null,
  /** After "Done": the Undo bar under the sheet, until this time. */
  undoUntil: 0,
  undoId: '',
  /** A ritual was left open (reload, crash) — offer to resume or discard it. */
  recover: false,
});
// Kept out of MobX: a whole character, only ever read back whole.
let snap: Character | null = null;
/** Put a snapshot back in one action, as loading does: reactions must never see the half-emptied sheet. */
function restore(c: Character) {
  runInAction(() => {
    replaceState(structuredClone(c));
    resetView();
  });
}
const GUARD_KEY = 'dnd5e-binder-ascension';

function writeGuard() {
  try {
    sessionStorage.setItem(GUARD_KEY, JSON.stringify({ id: ROSTER.active, snap }));
  } catch {
    /* storage full or blocked — the ritual still works, it just can't be resumed after a reload */
  }
}
function clearGuard() {
  try {
    sessionStorage.removeItem(GUARD_KEY);
  } catch {
    /* ignore */
  }
}
function readGuard(): { id: string; snap: Character } | null {
  try {
    const g = JSON.parse(sessionStorage.getItem(GUARD_KEY) || 'null');
    return g && g.snap && g.id === ROSTER.active ? g : null;
  } catch {
    return null;
  }
}

/** The class gaining the level while Level Up is open; otherwise the first class. */
export function ascCls() {
  return (ui.levelUp && classDef(ASC.cls) && ASC.cls) || S.classId;
}
/** The level `cls` reaches with this level (1 = joining it). */
export function ascClassLevel(cls: string = ascCls()) {
  return classLevel(cls) + 1;
}
/** Which stages this level has — fixed when the ritual opens (or the class is changed on the first stage),
 *  so picking a subclass doesn't remove its own stage. Everything reads the class gaining the level. */
export function ascStages(cls: string = ascCls()): StageKey[] {
  const L = ascClassLevel(cls);
  const after = classesAfterLevel(cls, ASC.sub);
  const st: StageKey[] = ['vitality'];
  if (asiLevels(cls).includes(L)) st.push('power');
  if (CLASSES[cls] && subclassLevel(cls) === L && !subclassOf(cls)) st.push('path');
  const kind = casterKind(cls, subclassOf(cls));
  // Only once the class itself casts: a Paladin 1 beside a Sorcerer has nothing to learn yet.
  if (castsAt(kind, L) && (kind === 'pact' ? !!pactFor(after) : slotsFor(after).some(Boolean))) st.push('arcana');
  st.push('gifts');
  return st;
}
/** The levelling class's subclass: its own, or one picked in this Level Up for a class it is joining. */
export function ascSub() {
  return subclassOf(ascCls()) || ASC.sub;
}
/** The top bar: "Fighter 5 → 6", or for another class its own levels ("Wizard 2 → 3", "Wizard 1 · new class"). */
export function ascHeadLine() {
  const cls = ascCls();
  const n = className(cls);
  if (cls === S.classId && !(S.multiclass || []).length)
    return `${n} ${num(ASC.before?.level ?? S.level)} → ${ASC.newLevel}`;
  return ASC.clsFrom ? `${n} ${ASC.clsFrom} → ${ASC.clsFrom + 1}` : `${n} 1 · new class`;
}
/** First stage only: level a different class (or join a new one). The stages after it follow the choice. */
export function setAscClass(cls: string) {
  if (!classDef(cls) || ASC.sealed || ASC.stage !== 0) return;
  ASC.cls = cls;
  ASC.clsFrom = classLevel(cls);
  ASC.sub = '';
  ASC.stages = ascStages(cls);
  ASC.hpRoll = null;
  ASC.face = null;
}
export function canAscend() {
  return !!CLASSES[S.classId] && num(S.level) < 20;
}
function reset() {
  Object.assign(ASC, {
    stages: ascStages(S.classId),
    stage: 0,
    phase: '',
    animating: false,
    newLevel: levelUpNewLevel(),
    cls: S.classId,
    clsFrom: classLevel(S.classId),
    sub: '',
    hpMode: 'avg',
    hpRoll: null,
    face: null,
    rolling: false,
    sealed: false,
    undoUntil: 0,
    recover: false,
  });
}
export function openLevelUp() {
  snap = toJS(S);
  reset();
  ASC.before = readout();
  if (canAscend()) writeGuard();
  ui.levelUp = true;
}

/** What the Ability Score Improvement picked in this Level Up adds; the sheet counts it once the level is sealed. */
export function asiUp(k: string) {
  const e = ASC.sealed ? null : S.asi[asiKey(ascCls(), ascClassLevel())];
  return e?.choice === 'asi' ? (e.a === k ? 1 : 0) + (e.b === k ? 1 : 0) : 0;
}
/** CON modifier at the new level. */
export const conModAfter = () => mod(score('con') + asiUp('con'));
/** A higher CON modifier is worth 1 HP for every level already gained, too. Counted from the sheet as it was
 *  when Level Up opened: a feat picked in it (Durable, Resilient) already raises the score on show. */
export function hpFromCon() {
  return (conModAfter() - mod(ASC.before?.ab.con ?? score('con'))) * num(S.level);
}
/** Library rows worth hit points at every level: Draconic Resilience, Tough, Dwarven Toughness. */
const hpEach = (e: LibEntry) => e.fx?.find(x => x.t === 'stat' && x.stat === 'hpmax' && /LVL/.test(String(x.n)));
const bareName = (n: string) =>
  n
    .replace(/\s*\([^)]*\)\s*$/, '')
    .trim()
    .toLowerCase();
/** What each feature worth HP per level adds for this one. A card that carries the effect counts it by itself; where it
 *  doesn't (an older card, one the player wrote, none at all) the sheet's maximum is a number somebody typed, so this
 *  level's share has to go into that number: `typed`. */
export function hpSources(): { name: string; n: number; typed: boolean }[] {
  const cls = ascCls();
  const L = ascClassLevel(cls);
  const out: { name: string; n: number; typed: boolean }[] = [];
  for (const x of allFx().filter(e => e.t === 'stat' && e.stat === 'hpmax')) {
    const own = featureClassId(S.features.find(y => y.title === x.src));
    const n = own && own !== cls ? 0 : fxVal({ ...x, lvl: num(x.lvl) + 1 }) - fxVal(x);
    if (n) out.push({ name: x.src, n, typed: false });
  }
  const counted = new Set(out.map(x => bareName(x.name)));
  const missing = (row: LibEntry, card?: Feature) => {
    const name = bareName(row.n);
    const own = classIdByName(row.g);
    if (counted.has(name) || (own && own !== cls)) return;
    counted.add(name);
    const to = own ? L : num(S.level) + 1;
    const at = (lvl: number) => (lvl > 0 ? fxVal({ ...hpEach(row)!, lvl }) : 0);
    // A sheet that fills in its own features gets the missing card with its effect as the level is sealed.
    const comes = !card && !!S.autoGrant;
    out.push({ name: card?.title || row.n, n: at(to) - (comes ? 0 : at(to - 1)), typed: !comes });
  };
  const rows = [...FEATURE_LIB, ...RACE_LIB].filter(hpEach);
  for (const f of S.features) {
    const row = cardRow(f) || rows.find(r => bareName(r.n) === bareName(f.title || ''));
    if (row && hpEach(row)) missing(row, f);
  }
  for (const p of grantedPlan(num(S.level) + 1, cls, ASC.sub)) if (hpEach(p.ent)) missing(p.ent);
  return out;
}
export const hpFromFeatures = () => hpSources().reduce((n, x) => n + x.n, 0);
export const maxHpNow = () => num(S.hpMax) + fxStat('hpmax');
/** HP this level gives: the die (or its average) + CON, never less than 1. */
export function hpGain() {
  return classDef(ascCls()) ? Math.max(1, hpRollValue() + conModAfter()) : 0;
}
export function hpRollValue() {
  const c = classDef(ascCls());
  if (!c) return 0;
  const avg = levelUpHitDieAvg(c.hd);
  return ASC.hpMode === 'roll' ? Math.max(1, Math.min(c.hd, num(ASC.hpRoll) || avg)) : avg;
}

/** Abandon: everything picked since opening goes back. */
export function ascCancel() {
  if (snap && !ASC.sealed) restore(snap);
  snap = null;
  clearGuard();
  ui.levelUp = false;
}
export function ascSeal() {
  if (!canAscend() || ASC.sealed) return;
  const features = hpSources();
  const gain = hpGain() + hpFromCon() + features.reduce((n, x) => n + (x.typed ? x.n : 0), 0);
  const fromFeatures = features.reduce((n, x) => n + (x.typed ? 0 : x.n), 0);
  const cls = ascCls();
  gainClassLevel(cls);
  // A subclass chosen for a class joined just now (Cleric, Sorcerer, Warlock pick at 1st level).
  const row = (S.multiclass || []).find(e => e.classId === cls);
  if (ASC.sub && row && !row.subclass) row.subclass = ASC.sub;
  S.hpMax = num(S.hpMax) + gain;
  S.hpCurrent = num(S.hpCurrent) + gain + fromFeatures;
  applyBuild();
  ASC.sealed = true;
  clearGuard();
}
/** Leave the finale: back to the sheet, with an Undo bar for a few seconds. */
export function ascDone() {
  ui.levelUp = false;
  ASC.undoUntil = Date.now() + 10000;
  ASC.undoId = ROSTER.active;
  showTab('overview');
}
export function ascCanUndo() {
  return !!snap && ASC.sealed;
}
export function ascUndo() {
  if (!snap) return;
  restore(snap);
  snap = null;
  ASC.sealed = false;
  ASC.undoUntil = 0;
  ui.levelUp = false;
}
export function ascUndoDismiss() {
  ASC.undoUntil = 0;
}

/** On boot: a ritual for this hero was still open when the page went away. */
export function ascCheckRecovery() {
  if (readGuard()) ASC.recover = true;
}
export function ascResume() {
  const g = readGuard();
  ASC.recover = false;
  if (!g) return;
  // "Before" has to describe the sheet as it was, not with the half-made picks: read it from the snapshot.
  runInAction(() => {
    const cur = toJS(S);
    replaceState(g.snap);
    snap = toJS(S);
    reset();
    ASC.before = readout();
    replaceState(cur);
  });
  ui.levelUp = true;
}
export function ascDiscard() {
  const g = readGuard();
  ASC.recover = false;
  if (g) restore(g.snap);
  clearGuard();
}

/** What this level brings, as cards: the levelling class's features, options that opened or grew, race traits. */
export function giftPlan() {
  // A pool umbrella (Eldritch Invocations, Combat Superiority, ...) only unlocks once (its own
  // `l`), but its pick cap keeps growing at later levels (e.g. Invocations at 5/7/9/12/15/18) —
  // resurface its card (picker included) at each of those growth levels too, not just the level
  // it first appeared, or the extra picks it allows would never get a place to be made.
  // Class features are new at the levelling class's own level (multiclass); race traits at the character's.
  const L = ASC.newLevel,
    cls = ascCls(),
    CL = ascClassLevel(cls);
  const plan = grantedPlan(L, cls, ASC.sub).filter(p => {
    if (p.lib === 'feature') {
      if (p.source.classId !== cls) return false;
      return num(p.ent.l) === CL || (p.ent.pickCap && p.ent.pickCap[CL] != null);
    }
    if (p.lib === 'race') return num(p.ent.l ?? 1) === L || (p.ent.pickCap && p.ent.pickCap[L] != null);
    return false;
  });
  return [...plan, ...optionalPlan(cls, CL, ascSub())];
}
/** Decisions of this level nobody has made yet. Sealing is allowed all the same: each can be made later on its tab. */
export function stillOpen(): string[] {
  const cls = ascCls(),
    CL = ascClassLevel(cls),
    out: string[] = [];
  if (ASC.stages.includes('power')) {
    const e = S.asi[asiKey(cls, CL)];
    if (!e?.choice || (e.choice === 'asi' ? !e.a || !e.b : !(e.feat || '').trim() && !asiLinkedFeat({ L: CL, cls })))
      out.push('Ability Score Improvement or feat');
  }
  if (ASC.stages.includes('path') && !ascSub()) out.push(SUBCLASS_TYPE_LABEL[cls] || 'Subclass');
  if (ASC.stages.includes('arcana')) {
    const a = arcanaInfo();
    if (a.cantrips && a.cantrips.have < a.cantrips.now) out.push('Cantrips');
    if (a.known && a.known.have < a.known.now) out.push('Spells');
  }
  for (const p of giftPlan())
    if (
      p.ent.pool &&
      p.ent.pickCap &&
      poolChosenCount(p.ent.pool) < poolCapAt(p.ent, p.lib === 'race' ? ASC.newLevel : CL)
    )
      out.push(p.ent.poolLabel || p.ent.n);
  return [...new Set(out)];
}
/** After the Seal: cards that came with this level, or ask something new at it, and still wait for an answer. */
export function asksNow() {
  const had = new Set(ASC.before?.feats);
  const fresh = (f: Feature) =>
    !had.has((f.title || '').trim()) || openChoices(f).some(c => c.from && c.from === featureLevel(f));
  return cardsAsking().filter(fresh);
}

// ----- Arcana: spells known / prepared at the new level (shown, never enforced) -----
// Multiclass: the counts are the levelling class's own (as if single-classed); the slots are the whole
// sheet's, before and after (the Multiclass Spellcaster table when two classes cast), plus pact slots.
export function arcanaInfo() {
  const cls = ascCls();
  const sub = ascSub();
  const was = classLevel(cls),
    L = ascClassLevel(cls);
  const before = charClasses(),
    after = classesAfterLevel(cls, ASC.sub);
  const fold = (s: number[], pact: { total: number; lv: number } | null) =>
    s.map((n, i) => n + (pact && pact.lv === i + 1 ? pact.total : 0));
  const slotsWas = fold(slotsFor(before), pactFor(before)),
    slotsNow = fold(slotsFor(after), pactFor(after));
  // The spells it may learn go only as high as this class's own (single-classed) limit, even when the
  // sheet's multiclass slots go higher; plus a Warlock's Mystic Arcanum levels.
  const maxLv = maxSpellLevel(cls, L, sub);
  const arcanum = arcanumLevels(cls, L);
  const now = castingInfo(cls, L, sub),
    prev = was ? castingInfo(cls, was, sub) : null;
  const have = castingHave(cls);
  return {
    cls,
    slotsWas,
    slotsNow,
    maxLv,
    arcanum,
    /** Multiclass: a line saying how high this class's spells go, when the sheet's slots go higher. */
    ceilingNote:
      castingClasses(after).length > 1 && maxLv && slotsNow.some((n, i) => n && i + 1 > maxLv)
        ? `${className(cls)} ${L} learns spells up to ${ordinalLevel(maxLv)} level — higher slots cast lower spells at a higher level`
        : '',
    cantrips:
      now?.cantrips || prev?.cantrips
        ? { have: have.cantrips, was: prev?.cantrips || 0, now: now?.cantrips || 0 }
        : null,
    known: now?.known ? { have: have.leveled, was: prev?.known || 0, now: now.known } : null,
    prep: now?.prep ? { have: have.prepared, now: now.prep } : null,
    book: now?.book || 0,
    /** A spell level this class reaches with this level. */
    opens: maxLv > (was ? maxSpellLevel(cls, was, sub) : 0) ? maxLv : 0,
  };
}
/** Spells on the sheet that weren't there when the ritual opened: [level, index, name]. */
export function spellsLearned(): [number, number, string][] {
  const had = new Map<string, number>();
  for (const k of ASC.before?.spells || []) had.set(k, (had.get(k) || 0) + 1);
  const out: [number, number, string][] = [];
  S.spellLevels.forEach((l, L) =>
    l.spells.forEach((sp, i) => {
      const k = `${L}|${(sp.name || '').trim()}`;
      if (k.endsWith('|')) return;
      const n = had.get(k) || 0;
      if (n) had.set(k, n - 1);
      else out.push([L, i, sp.name]);
    }),
  );
  return out;
}
export function learnSpell(name: string, maxLv: number) {
  const n = name.trim();
  if (!n) return;
  // Learned as the levelling class's spell. Untagged when that is the main caster (as every spell was
  // before multiclassing); tagged otherwise, so it is cast with that class's ability.
  const cls = ascCls();
  const tag = hasClass(cls) && cls === mainCaster() ? {} : { cls };
  const def = SPELL_DB[n.toLowerCase()];
  if (def) {
    // A Warlock's Mystic Arcanum (read at the level it is reaching): cast once a long rest, without a slot.
    const arcanum = arcanumLevels(cls, ascClassLevel(cls)).includes(def.lv)
      ? { free: { n: 1, per: 'long' as const, used: 0, noSlot: true } }
      : {};
    S.spellLevels[def.lv].spells.push({ name: def.n, prep: false, ...spellFromIndex(def.n), ...tag, ...arcanum });
    return;
  }
  S.spellLevels[Math.min(1, maxLv)].spells.push({
    name: n,
    prep: false,
    meta: '',
    desc: '',
    castTag: '',
    conc: false,
    ritual: false,
    dmg: '',
    dmgType: '',
    ...tag,
  });
}
export function forgetSpell(L: number, i: number) {
  S.spellLevels[L]?.spells.splice(i, 1);
}
