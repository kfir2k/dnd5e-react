import { observable, runInAction, toJS } from 'mobx';
import { ABILITIES, asiLevels, CLASSES, SPELLCASTING } from '../../data/classes-races';
import { SPELL_DB } from '../../data/spells';
import { computedBaseAC } from '../../rules/attacks';
import { applyBuild, levelUpHitDieAvg, levelUpNewLevel, rulesSlots, subclassLevel } from '../../rules/build';
import { spellDCAtk } from '../../rules/cockpit';
import { amod, fxStat, score } from '../../rules/effects';
import { saveTotal } from '../../rules/tempMods';
import { ROSTER, resetView, showTab } from '../../store/roster';
import { replaceState, S } from '../../store/state';
import { ui } from '../../store/ui';
import type { Character } from '../../types';
import { num } from '../../util';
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
    hpMax: num(S.hpMax),
    ac: S.equip?.acAuto ? computedBaseAC() + fxStat('ac') : num(S.ac),
    dc: dc ?? null,
    atk: atk ?? null,
    ab: Object.fromEntries(ABILITIES.map(([k]) => [k, score(k)])),
    sv: Object.fromEntries(ABILITIES.map(([k]) => [k, saveTotal(k)])),
    slots: S.spellLevels.slice(1).map(l => num(l.total)),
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

/** Which stages this level has — fixed when the ritual opens, so picking a subclass doesn't remove its own stage. */
export function ascStages(): StageKey[] {
  const c = CLASSES[S.classId];
  const L = levelUpNewLevel();
  const st: StageKey[] = ['vitality'];
  if (asiLevels(S.classId).includes(L)) st.push('power');
  if (subclassLevel(S.classId) === L && !S.subclass) st.push('path');
  if (c?.cast && rulesSlots(L).some(Boolean)) st.push('arcana');
  st.push('gifts');
  return st;
}
export function canAscend() {
  return !!CLASSES[S.classId] && num(S.level) < 20;
}
function reset() {
  Object.assign(ASC, {
    stages: ascStages(),
    stage: 0,
    phase: '',
    animating: false,
    newLevel: levelUpNewLevel(),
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

/** HP the Seal will add: the die (or its average) + CON, never less than 1. */
export function hpGain() {
  const c = CLASSES[S.classId];
  if (!c) return 0;
  const avg = levelUpHitDieAvg(c.hd);
  const roll = ASC.hpMode === 'roll' ? Math.max(1, Math.min(c.hd, num(ASC.hpRoll) || avg)) : avg;
  return Math.max(1, roll + amod('con'));
}
export function hpRollValue() {
  const c = CLASSES[S.classId];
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
  const gain = hpGain();
  S.level = ASC.newLevel;
  S.hpMax = num(S.hpMax) + gain;
  S.hpCurrent = num(S.hpCurrent) + gain;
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

// ----- Arcana: spells known / prepared at the new level (shown, never enforced) -----
const named = (L: number) => (S.spellLevels[L]?.spells || []).filter(sp => (sp.name || '').trim()).length;
export function arcanaInfo() {
  const c = CLASSES[S.classId];
  const sc = SPELLCASTING[S.classId] || {};
  const was = num(S.level),
    L = ASC.newLevel;
  const slotsWas = rulesSlots(was),
    slotsNow = rulesSlots(L);
  let maxLv = 0;
  slotsNow.forEach((n: number, i: number) => {
    if (n) maxLv = i + 1;
  });
  let leveled = 0;
  for (let i = 1; i <= 9; i++) leveled += named(i);
  const prepNow = sc.prep ? Math.max(1, (c?.ab ? amod(c.ab) : 0) + (sc.prep === 'full' ? L : Math.floor(L / 2))) : 0;
  return {
    slotsWas,
    slotsNow,
    maxLv,
    cantrips: sc.cantrips ? { have: named(0), was: sc.cantrips[was - 1] || 0, now: sc.cantrips[L - 1] || 0 } : null,
    known: sc.known ? { have: leveled, was: sc.known[was - 1] || 0, now: sc.known[L - 1] || 0 } : null,
    prep: sc.prep
      ? { have: S.spellLevels.reduce((n, l) => n + l.spells.filter(sp => sp.prep).length, 0), now: prepNow }
      : null,
    book: sc.book || 0,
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
  const def = SPELL_DB[n.toLowerCase()];
  if (def) {
    S.spellLevels[def.lv].spells.push({ name: def.n, prep: false, ...spellFromIndex(def.n) });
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
  });
}
export function forgetSpell(L: number, i: number) {
  S.spellLevels[L]?.spells.splice(i, 1);
}
