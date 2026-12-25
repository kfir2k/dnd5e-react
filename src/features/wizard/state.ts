import { observable } from 'mobx';
import { ABILITIES, CLASS_COLOR, CLASS_SKILL_CHOICES, CLASSES, RACES, SKILLS } from '../../data/classes-races';
import { ARMORS, WEAPONS } from '../../data/equipment';
import { ITEM_DB, PACKS } from '../../data/items';
import { FEATURE_LIB } from '../../data/libraries';
import { subclassNamesForClass } from '../../rules/buildSub';
import { raceFixedBonus, raceFlexAmounts } from '../../rules/effects';
import { backgroundEntryToFeature, libEntryToFeature, raceEntryToFeature } from '../../rules/features';
import { grantedPlan } from '../../rules/grants';
import { grantLibSpells } from '../../rules/innate';
import { addSubclassSpells } from '../../rules/subclassSpells';
import { defaultState, S } from '../../store/state';
import type { Character, Item } from '../../types';
import { num } from '../../util';
import {
  WIZ_AB_MAX,
  WIZ_AB_MIN,
  WIZ_CLASS_PRIO,
  WIZ_COMMON_RACES,
  WIZ_CONCEPTS,
  WIZ_EQUIPMENT,
  WIZ_PROFS,
  WIZ_STANDARD_ARRAY,
  WIZ_SUBCLASS_LABEL,
} from './data';

// The wizard keeps its own isolated draft and never touches the live sheet: the only point it touches real storage is
// the single createChar(finalData) call when the hero is forged.
interface Bundle {
  weapons?: [string, number][];
  armor?: string;
  shield?: boolean;
  items?: [string, number][];
  packs?: string[];
}
export interface WizardState {
  step: number;
  finished: boolean;
  animating: boolean;
  /** Scene transition: '' at rest, otherwise the CSS class that plays it. */
  phase: string;
  concepts: string[];
  raceId: string;
  subraceId: string;
  flexBonus: string[];
  classId: string;
  ab: Record<string, number>;
  abTouched: boolean;
  skills: string[];
  subclass: string;
  fightingStyle: string;
  expertise: string[];
  equipPicks: Record<number, number>;
  name: string;
  focus: Record<string, number>;
  rolling: boolean;
}
export const WIZ: WizardState = observable(wizFreshState());
export function wizFreshState(): WizardState {
  return {
    phase: '',
    rolling: false,
    step: 0,
    finished: false,
    animating: false,
    concepts: [],
    raceId: '',
    subraceId: '',
    flexBonus: ['', ''],
    classId: '',
    ab: {
      str: 8,
      dex: 8,
      con: 8,
      int: 8,
      wis: 8,
      cha: 8,
    },
    abTouched: false,
    skills: [],
    subclass: '',
    fightingStyle: '',
    expertise: [],
    equipPicks: {},
    name: '',
    focus: {
      race: 0,
      class: 0,
    },
  };
}
/* ============ pure helpers — mirror app.js's own formulas, kept local so nothing here
   has to touch the live S mid-wizard (see file header) ============ */
export function wizRaceObj() {
  return RACES[WIZ.raceId] || null;
}
export function wizSubObj() {
  const r = wizRaceObj();
  return r && r.subs ? r.subs[WIZ.subraceId] : null;
}
export function wizFlexCount() {
  return raceFlexAmounts(wizRaceObj(), wizSubObj()).length;
}
export function wizRaceBonus(k: string) {
  const r = wizRaceObj();
  if (!r) return 0;
  const sub = wizSubObj();
  const i = WIZ.flexBonus.indexOf(k);
  return raceFixedBonus(r, sub, k) + ((i >= 0 && raceFlexAmounts(r, sub)[i]) || 0);
}
export function wizAbTotal(k: string) {
  return WIZ.ab[k] + wizRaceBonus(k);
}
export function wizAbMod(total: number) {
  return Math.floor((total - 10) / 2);
}
export function wizRaceDisplayName() {
  const r = wizRaceObj();
  if (!r) return '';
  const sub = wizSubObj();
  return (sub && sub.name) || r.name;
}
export function wizRaceSpeed() {
  const r = wizRaceObj();
  if (!r) return 0;
  const sub = wizSubObj();
  return (sub && sub.speed) || r.speed;
}
export function wizRaceDark() {
  const r = wizRaceObj();
  if (!r) return 0;
  const sub = wizSubObj();
  return sub && sub.dark != null ? sub.dark : r.dark || 0;
}
export function wizRecommendedClassIds() {
  const s = new Set();
  WIZ.concepts.forEach(cid => {
    const c = WIZ_CONCEPTS.find(x => x.id === cid);
    if (c) c.classes.forEach(x => s.add(x));
  });
  return s;
}
export function wizTint() {
  if (WIZ.classId && CLASS_COLOR[WIZ.classId]) return CLASS_COLOR[WIZ.classId];
  const concept = WIZ_CONCEPTS.find(c => WIZ.concepts.includes(c.id));
  return concept ? concept.c : '#c9a227';
}
export function wizPrioOrder() {
  const p = WIZ_CLASS_PRIO[WIZ.classId] || ['str', 'dex', 'con', 'wis', 'int', 'cha'];
  return [...p, ...ABILITIES.map(a => a[0]).filter(k => !p.includes(k))];
}
export function wizAbSet(k: string, v: any) {
  const n = Math.round(Number(v));
  WIZ.ab[k] = Number.isNaN(n) ? WIZ_AB_MIN : Math.max(WIZ_AB_MIN, Math.min(WIZ_AB_MAX, n));
  WIZ.abTouched = true;
}
// Highest value goes to the class's primary ability, next to its secondary, and so on.
export function wizAssignArray(values: number[], keepUntouched?: boolean) {
  const sorted = values.slice().sort((a, b) => b - a);
  wizPrioOrder().forEach((k, i) => {
    WIZ.ab[k] = Math.max(WIZ_AB_MIN, Math.min(WIZ_AB_MAX, sorted[i]));
  });
  if (!keepUntouched) WIZ.abTouched = true;
}
export function wizRoll4d6() {
  const d = [0, 0, 0, 0].map(() => 1 + Math.floor(Math.random() * 6)).sort((a, b) => a - b);
  return d[1] + d[2] + d[3];
}
export function wizAbSum() {
  return Object.values(WIZ.ab).reduce((s, v) => s + v, 0);
}
/* ============ step gating ============ */
export function wizStepReady(i: number) {
  const cls = CLASSES[WIZ.classId];
  switch (i) {
    case 0:
      return true;
    case 1: {
      if (!WIZ.raceId) return false;
      const r = wizRaceObj();
      if (r.subs && !r.subs[WIZ.subraceId]) return false;
      if (wizFlexCount() > 0) {
        const picks = WIZ.flexBonus.filter(Boolean);
        if (picks.length < wizFlexCount() || new Set(picks).size < picks.length) return false;
      }
      return true;
    }
    case 2:
      return !!WIZ.classId;
    case 3:
      return true;
    case 4: {
      const spec = CLASS_SKILL_CHOICES[WIZ.classId];
      return !spec || WIZ.skills.length === spec.count;
    }
    case 5: {
      if (!cls) return false;
      if (WIZ.classId === 'fighter' && !WIZ.fightingStyle) return false;
      if (WIZ.classId === 'rogue' && WIZ.expertise.length !== 2) return false;
      if (subclassNamesForClass(WIZ.classId).length > 1 && !WIZ.subclass) return false;
      return true;
    }
    case 6: {
      const spec = WIZ_EQUIPMENT[WIZ.classId];
      if (!spec) return true;
      return (spec.groups || []).every((_, gi) => WIZ.equipPicks[gi] != null);
    }
    case 7:
      return !!WIZ.name.trim();
    default:
      return true;
  }
}
export function wizCanContinue() {
  return wizStepReady(WIZ.step);
}
export function wizCarItems(kind: string) {
  return kind === 'race' ? WIZ_COMMON_RACES : Object.keys(CLASSES);
}
export function wizGrantLabel(bundle?: Bundle): string[] {
  if (!bundle) return [];
  const out: string[] = [];
  (bundle.weapons || []).forEach(([k, q]) => {
    const w = WEAPONS[k];
    if (w) out.push(q > 1 ? `${w.n} ×${q}` : w.n);
  });
  if (bundle.armor && ARMORS[bundle.armor]) out.push(ARMORS[bundle.armor].n);
  if (bundle.shield) out.push('Shield');
  (bundle.items || []).forEach(([n, q]) => out.push(q > 1 ? `${n} ×${q}` : n));
  (bundle.packs || []).forEach(p => out.push(p));
  return out;
}
export function wizGrantGlyph(grant?: Bundle) {
  if (!grant) return '✦';
  if (grant.armor || grant.shield) return '🛡';
  if (grant.weapons && grant.weapons.length) {
    const w = WEAPONS[grant.weapons[0][0]];
    return w && w.rng ? '🏹' : '⚔';
  }
  if (grant.packs && grant.packs.length) return '🎒';
  return '✦';
}
export function wizCollectGrant() {
  const spec = WIZ_EQUIPMENT[WIZ.classId];
  const merged: {
    weapons: Record<string, number>;
    items: Record<string, number>;
    armor: string;
    shield: boolean;
    packs: string[];
  } = {
    weapons: {},
    items: {},
    armor: '',
    shield: false,
    packs: [],
  };
  if (!spec) return merged;
  const bundles = [spec.fixed || {}];
  (spec.groups || []).forEach((g, gi) => {
    const pick = WIZ.equipPicks[gi];
    if (pick != null && g[pick]) bundles.push(g[pick].grant);
  });
  bundles.forEach(b => {
    (b.weapons || []).forEach(([k, q]) => {
      merged.weapons[k] = (merged.weapons[k] || 0) + q;
    });
    (b.items || []).forEach(([n, q]) => {
      merged.items[n] = (merged.items[n] || 0) + q;
    });
    if (b.armor) merged.armor = b.armor;
    if (b.shield) merged.shield = true;
    (b.packs || []).forEach(p => merged.packs.push(p));
  });
  return merged;
}
/* ============ finalize -> a real character, via the existing createChar() ============ */
export function wizGrantEquipmentItem(data: Character, name: string, qty: number, fallbackDesc?: string) {
  const src = ITEM_DB[name.toLowerCase()];
  const existing = data.equipment.find((e: Item) => (e.name || '').toLowerCase() === name.toLowerCase());
  if (existing) {
    existing.qty = String(num(existing.qty) + qty);
    return;
  }
  if (src)
    data.equipment.push({
      qty: String(qty),
      name: src.n,
      type: src.t,
      desc: src.d,
      combat: !!src.cb,
      att: false,
    });
  else
    data.equipment.push({
      qty: String(qty),
      name,
      type: 'G',
      desc: fallbackDesc || '',
      combat: false,
      att: false,
    });
}
// Features come straight from the app's own library plan (grantedPlan → FEATURE_LIB / RACE_LIB /
// BACKGROUND_LIB entries, converted by the same libEntryToFeature/raceEntryToFeature helpers the
// Features tab and Level Up use), so every card lands under "Class Features" / "<Subclass>" /
// "Racial Traits" with a proper byline and grantKey — never under "Custom". Runs AFTER createChar()
// has loaded the forged hero into S, because grantedPlan() and the level/stat-scaled helpers all
// read the live S (level, abilities, race) — see the #wizFinBegin handler.
export function wizGrantLibraryFeatures() {
  const out = [];
  const subLabel = WIZ_SUBCLASS_LABEL[WIZ.classId];
  grantedPlan().forEach(p => {
    // "Choose one…" reminder cards for decisions the wizard already made.
    if (p.lib === 'feature' && WIZ.fightingStyle && /^Fighting Style/.test(p.ent.n)) return;
    if (p.lib === 'feature' && WIZ.subclass && subLabel && p.ent.n === subLabel) return;
    const f =
      p.lib === 'race'
        ? raceEntryToFeature(p.ent, p.source)
        : p.lib === 'background'
          ? backgroundEntryToFeature(p.ent, p.source)
          : libEntryToFeature(p.ent, p.source);
    f.source!.grantKey = p.key;
    out.push(f);
    grantLibSpells(p.ent);
  });
  if (WIZ.classId === 'fighter' && WIZ.fightingStyle) {
    const st = FEATURE_LIB.find(e => e.pool === 'fs-fighter' && e.n === WIZ.fightingStyle);
    // No grantKey on purpose: pool picks aren't part of grantedPlan(), so a keyed copy would be
    // swept away as "no longer granted" the moment auto-grant is switched on.
    if (st)
      out.push(
        libEntryToFeature(st, {
          kind: 'class',
          classId: 'fighter',
          className: 'Fighter',
        }),
      );
  }
  S.features = out.length
    ? out
    : [
        {
          title: '',
          desc: '',
          fx: [],
          combat: false,
          usesMax: 0,
          usesPer: 'short',
          usesUsed: 0,
          usesScale: '',
          levelAt: null,
          source: {
            kind: 'custom',
          },
        },
      ];
  addSubclassSpells();
}
export function wizFinalize() {
  const data = defaultState();
  const cls = CLASSES[WIZ.classId];
  data.name = WIZ.name.trim();
  data.classId = WIZ.classId;
  data.level = 1;
  data.classLevel = cls.name + ' 1';
  data.raceId = WIZ.raceId;
  data.subraceId = WIZ.subraceId || '';
  data.flexBonus = WIZ.flexBonus.slice();
  data.race = wizRaceDisplayName();
  data.speed = wizRaceSpeed() + ' ft.';
  const dv = wizRaceDark();
  data.vision = dv > 0 ? dv + ' ft.' : 'None';
  data.abilities = {
    ...WIZ.ab,
  };
  data.profBonus = 2;
  data.hdTotal = '1d' + cls.hd;
  data.hd = data.hdTotal;
  const conMod = wizAbMod(wizAbTotal('con'));
  data.hpMax = Math.max(1, cls.hd + conMod);
  data.hpCurrent = data.hpMax;
  data.saveProf = {
    str: false,
    dex: false,
    con: false,
    int: false,
    wis: false,
    cha: false,
  };
  cls.saves.forEach(k => (data.saveProf[k] = true));
  data.skills = Object.fromEntries(SKILLS.map(s => [s[0], 0]));
  WIZ.skills.forEach(k => (data.skills[k] = 1));
  WIZ.expertise.forEach(k => (data.skills[k] = 2));
  data.classSkillPicks = WIZ.skills.slice();
  if (cls.cast) {
    data.spellClass = cls.name;
    data.spellAbility = cls.ab || '';
    if (cls.cast === 'full' || cls.halfUp)
      data.spellLevels[1].total = 2; // Artificer: 2 slots at 1st
    else if (cls.cast === 'pact') data.spellLevels[1].total = 1;
  }
  data.subclass = WIZ.subclass || '';
  data.subclassClassId = data.subclass ? WIZ.classId : '';
  data.equipment = [];
  data.attacks = [];
  const merged = wizCollectGrant();
  data.equip.armor = merged.armor || 'none';
  data.equip.shield = !!merged.shield;
  data.equip.acAuto = true;
  Object.entries(merged.weapons).forEach(([key, qty]) => {
    const w = WEAPONS[key];
    if (!w) return;
    data.attacks.push({
      name: w.n,
      weapon: key,
      die: w.d,
      dmgStat: 'auto',
      magic: 0,
      miscAtk: 0,
      miscDmg: 0,
      rolled: '',
      buffs: [],
    });
    wizGrantEquipmentItem(data, w.n, qty, 'See Combat for its attack stats.');
  });
  Object.entries(merged.items).forEach(([name, qty]) => wizGrantEquipmentItem(data, name, qty));
  merged.packs.forEach(packName => {
    const pack = PACKS.find(p => p.n === packName);
    if (pack) pack.items.forEach(([name, qty]) => wizGrantEquipmentItem(data, name, qty));
  });
  if (WIZ.classId === 'fighter') {
    if (WIZ.fightingStyle === 'Archery') {
      const atk = data.attacks.find(a => WEAPONS[a.weapon] && WEAPONS[a.weapon].rng);
      if (atk) atk.miscAtk = 2;
    } else if (WIZ.fightingStyle === 'Dueling') {
      const oneHanded = data.attacks.filter(a => {
        const w = WEAPONS[a.weapon];
        return w && !w.light && !w.h2 && !w.rng;
      });
      if (oneHanded.length === 1) oneHanded[0].miscDmg = 2;
    }
  }
  if (!data.attacks.length)
    data.attacks.push({
      name: 'Unarmed Strike',
      weapon: 'unarmed',
      die: '1',
      dmgStat: 'auto',
      magic: 0,
      miscAtk: 0,
      miscDmg: 0,
      rolled: '',
      buffs: [],
    });
  data.features = []; // filled from the library once the hero is live — see wizGrantLibraryFeatures()
  if (WIZ_PROFS[WIZ.classId]) data.otherProfs = [WIZ_PROFS[WIZ.classId]];
  data.languages = ['Common'];
  return data;
}

/** One option of a lettered starting-equipment choice. */
export interface GearOption {
  label: string;
  grant: Bundle;
}
export function wizChoose(kind: string, id: string) {
  if (kind === 'race') {
    if (WIZ.raceId !== id) {
      WIZ.raceId = id;
      WIZ.subraceId = '';
      WIZ.flexBonus = ['', ''];
    }
    return;
  }
  if (WIZ.classId === id) return;
  const subs = subclassNamesForClass(id);
  WIZ.skills = [];
  WIZ.subclass = subs.length === 1 ? subs[0] : '';
  WIZ.fightingStyle = '';
  WIZ.expertise = [];
  WIZ.equipPicks = {};
  if (!WIZ.abTouched) WIZ.ab = { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 };
  WIZ.classId = id;
}
/** Things a scene needs settled before it is drawn. */
export function wizEnter(step: number) {
  if (step === 1 && WIZ.raceId) WIZ.focus.race = Math.max(0, WIZ_COMMON_RACES.indexOf(WIZ.raceId));
  if (step === 2 && WIZ.classId) WIZ.focus.class = Math.max(0, Object.keys(CLASSES).indexOf(WIZ.classId));
  if (step === 3 && !WIZ.abTouched) wizAssignArray(WIZ_STANDARD_ARRAY, true);
}
