import { toJS } from 'mobx';
import { BACKGROUND_LIB, BACKGROUNDS } from '../data/backgrounds';
import {
  ABILITIES,
  asiLevels,
  CLASS_SCENES,
  CLASS_SKILL_CHOICES,
  CLASSES,
  MC_PROFS,
  RACE_IMG,
  RACE_LOOKS,
  RACES,
} from '../data/classes-races';
import { FEATURE_LIB } from '../data/libraries';
import { I18N } from '../i18n/i18n';
import { S } from '../store/state';
import type { AsiEntry, BackgroundDef } from '../types';
import { fmt, num } from '../util';
import { mainCaster, pactFor, slotsFor } from './casting';
import {
  asiKey,
  baseCasterKind,
  type CasterKind,
  type CharClass,
  charClasses,
  classCastAbility,
  classDef,
  classLevel,
  classLine,
  earnedAsiKeys,
  extraClasses,
  extraEntry,
  extraLevels,
  hasClass,
  isCustomClass,
} from './classes';
import { flexAmounts, flexCount, fxStat, raceInfo, racialBonus, racialBonusRules } from './effects';
import { AB_NAMES, libEntryToFeature } from './features';
import { syncGrantedFeatures } from './grants';
import { syncSubclassSpells } from './subclassSpells';
export interface AsiRef {
  L?: number;
  id?: string;
  /** Multiclass: the class whose level L is (absent or the first class = the first class's ASI). */
  cls?: string;
}
/** The other class an ASI ref belongs to ('' = the first class). */
export const asiRefCls = (ref: AsiRef) => (ref.cls && ref.cls !== S.classId ? ref.cls : '');
/** Where a level slot is stored in S.asi: '4' for the first class, 'wizard:4' for another. */
const asiStoreKey = (ref: AsiRef) => asiKey(asiRefCls(ref) || S.classId, ref.L!);
export interface BuildField {
  key: string;
  label: string;
  type: string;
  hint: string;
  avail: () => boolean;
  noRules?: () => boolean;
  rules: () => any;
  get: () => any;
  set: (v: any) => void;
  show: (v: any) => string;
}
// Build overrides and feature auto-granting arrived after these characters were already written.
// A subclass typed before subclassClassId existed is adopted by the current class every load,
// so it isn't misread as "left over from a class you switched away from" and cleared.
//
// The rest runs once per sheet (buildMigrated pins it, so it survives export/import too) and
// settles two things an existing character can't answer for itself:
//  - Anything already different from what the class and heritage rules would hand you — a
//    hand-typed "90FT" darkvision, an extra save proficiency, a multiclass "Cleric 3 / Rogue 2" —
//    is recorded as a deliberate override instead of being normalised away the first time someone
//    taps the Build tab. applyBuild now writes speed/vision/race, which it partly didn't before,
//    so without this pass those edits would silently vanish on upgrade.
// Auto-granting needs no migration: it is off by default for everyone, new sheets included, so
// an existing Features tab is never touched until the player asks for it in Build ▸ Customize.
// A blank value is never claimed — an unfilled field is not an edit, and pinning "" would freeze
// the field empty forever. A non-blank one always is, even where the class grants nothing: slots
// on a non-casting class are either a deliberate Eldritch Knight or a leftover from a class the
// sheet used to be, and there's no telling which apart, so they're kept and flagged "custom" with
// a ↺ rather than silently deleted.
export const bovBlank = (v: any) => v === '' || v == null || (Array.isArray(v) && (!v.length || v.every(x => !x)));
// ---------- Overview wealth + attunement ----------
/** Every coin carried, in whole gold pieces. */
export const coinsInGold = () =>
  S.money.gp + S.money.pp * 10 + Math.floor((S.money.sp + S.money.ep * 5) / 10 + S.money.cp / 100);
// The 3-item limit, raised by the Artificer's Magic Item Adept/Savant/Master (4 at 10th, 5 at 14th, 6 at 18th).
export function attuneLimit() {
  const l = classLevel('artificer');
  return (l >= 18 ? 6 : l >= 14 ? 5 : l >= 10 ? 4 : 3) + fxStat('attune');
}
// Stress is tracked, not wired into every ability/save/skill/attack number the way a feature
// effect would be — same idea as every other situational modifier on this sheet (see the ★
// reminders elsewhere): the sheet tells you the penalty, you apply it yourself when you roll.
// Baking it into 20-odd bonus displays across four tabs would be a much bigger, riskier change
// for a homebrew rule that's really just "read this number, subtract it."
export const STRESS_MAX = 10;
// Fill the dropdowns to match current state (called on load & import)
export const CLASS_ORDER = Object.keys(CLASSES);
export const RACE_ORDER_BUILD = Object.keys(RACES);
// ---------- Chosen art (S.art) ----------
// look omitted = this sheet's own choice. A choice that has no picture for the current class/heritage
// (Blood Hunter, an exotic lineage) quietly falls back to the original art, and comes back if the
// player switches back — so the choice is never lost by browsing.
export function classArtSrc(classId: string, look?: string) {
  if (look === undefined) look = (S.art || {}).cls;
  return look && CLASS_SCENES.includes(classId)
    ? `class-art/${classId}-scene-${look}.jpg`
    : `class-art/${classId}-hero.jpg`;
}
export function raceArtSrc(raceId: string, look?: string) {
  const img = RACE_IMG[raceId];
  if (!img) return '';
  if (look === undefined) look = (S.art || {}).race;
  return look && RACE_LOOKS.includes(img) ? `race-art/${img}-${look}.jpg` : `race-art/${img}.jpg`;
}
export const LOOK_OPTS: Record<string, [string, string][]> = {
  cls: [
    ['', 'Original art'],
    ['a', 'Scene I'],
    ['b', 'Scene II'],
  ],
  race: [
    ['', 'Original art'],
    ['male', 'Male'],
    ['female', 'Female'],
  ],
};
export function stepClass(delta: number) {
  if (!CLASS_ORDER.length) return;
  const i = CLASS_ORDER.indexOf(S.classId);
  S.classId = CLASS_ORDER[(i < 0 ? 0 : i + delta + CLASS_ORDER.length) % CLASS_ORDER.length];
  applyBuild();
}
export function stepRace(delta: number) {
  if (!RACE_ORDER_BUILD.length) return;
  const i = RACE_ORDER_BUILD.indexOf(S.raceId);
  S.raceId = RACE_ORDER_BUILD[(i < 0 ? 0 : i + delta + RACE_ORDER_BUILD.length) % RACE_ORDER_BUILD.length];
  S.subraceId = '';
  S.flexBonus = ['', ''];
  applyBuild();
}
// The heritage chips under the portrait describe *this character*, not the textbook lineage, so
// they read live values — an overridden speed, darkvision or ability spread shows up here rather
// than the chips quietly contradicting the sheet.
export function liveRaceChips() {
  const ri = raceInfo();
  if (!ri) return [];
  const chips = [ri.r.group + ' lineage', 'Speed ' + (S.speed || raceSpeedValue() + ' ft.')];
  ABILITIES.forEach(([k]) => {
    const b = racialBonus(k);
    if (b) chips.push(fmt(b) + ' ' + abbr3(k));
  });
  const picked = S.flexBonus.filter(Boolean).length;
  if (!bovHas('raceBonus') && flexCount() > picked)
    chips.push(
      flexAmounts()[0] === 2 && flexCount() > 1
        ? '+2/+1 (your choice)'
        : `+${flexAmounts()[0] * (flexCount() - picked)} (your choice)`,
    );
  const dv = (S.vision || '').trim();
  if (dv && dv.toLowerCase() !== 'none') chips.push('Darkvision ' + dv);
  const move = ri.sub?.move ?? ri.r.move;
  if (move) chips.push(move[0].toUpperCase() + move.slice(1));
  return chips;
}
// Plain-text summary for the Character tab's Background picker — no chips/badges, just sentences,
// per the simpler treatment requested over the Build tab's rail+hero styling used for Class/Race.
// Skill proficiencies are surfaced separately (see renderBackgroundInfo's #backgroundSkillGrant) —
// this covers everything else a background grants, in plain sentences.
export function backgroundSummaryText(bg: BackgroundDef) {
  const parts = [];
  if (bg.tools.length) parts.push('Proficiencies: ' + bg.tools.join(', ') + '.');
  if (bg.languageNote) parts.push(`${bg.languageNote}.`);
  else if (bg.languages) parts.push(`+${bg.languages} language${bg.languages > 1 ? 's' : ''} of your choice.`);
  const coinParts = [];
  if (bg.gold) coinParts.push(bg.gold + ' gp');
  if (bg.silver) coinParts.push(bg.silver + ' sp');
  parts.push('Starting funds: ' + (coinParts.join(', ') || 'none') + '.');
  const itemNames = (bg.equipment.items || []).map(([n, q]) => (q > 1 ? `${n} ×${q}` : n));
  if (itemNames.length) parts.push('Equipment: ' + itemNames.join(', ') + '.');
  parts.push(
    `Feature — ${bg.featureName}: ` + (BACKGROUND_LIB.find(e => e.g === bg.name && e.n === bg.featureName) || {}).d,
  );
  return parts.join(' ');
}
// ---------- ASI / Feat rows ----------
// A "Feat" pick here used to be a bare label — typing a name into this table did nothing but
// sit there; the actual feat (description, effects, combat tracking) had to be added separately
// via the Features tab search, by hand, and the two could drift out of sync. Now each row's feat
// is mirrored 1:1 into a real S.features entry the moment a name is entered — pulling full data
// from FEATURE_LIB when the name matches an official feat, or starting a blank editable entry
// when it doesn't (a DM-granted feat, house rule, etc.). That entry is the single source of
// truth from then on: this field just displays/renames it.
//
// Two kinds of row share one template (renderAsiCard) and one linking scheme:
//  - the fixed per-level rows the class rules grant (4/8/12/16/19, extras for Fighter/Rogue) —
//    identified by ref {L: level number}, always present, can't be removed.
//  - "bonus" rows in S.asiExtra — a DM handing out "take a feat" or "+2 to an ability" outside
//    the normal progression doesn't fit a level slot, so these are freely added/removed, each
//    identified by ref {id: a stable id on the entry} so a link survives other bonus rows being
//    added or removed around it (an array index would not).
export function asiRefKey(ref: any) {
  if (ref.L == null) return 'X:' + ref.id;
  const cls = asiRefCls(ref);
  return 'L:' + ref.L + (cls ? ':' + cls : '');
}
export function parseAsiRef(key: string) {
  return key[0] === 'L'
    ? {
        L: +key.split(':')[1],
        ...(key.split(':')[2] ? { cls: key.split(':')[2] } : {}),
      }
    : {
        id: key.slice(2),
      };
}
const BLANK_ASI: AsiEntry = Object.freeze({ choice: '', a: '', b: '', feat: '' });
/** Reading never creates anything; see editAsi for writes. */
export function asiEntry(ref: AsiRef): AsiEntry {
  if (ref.L != null) return S.asi[asiStoreKey(ref)] || BLANK_ASI;
  return S.asiExtra.find(x => x.id === ref.id) || BLANK_ASI;
}
/** The stored entry for a choice, created on first edit. */
export function editAsi(ref: AsiRef): AsiEntry {
  if (ref.L != null) {
    const k = asiStoreKey(ref);
    if (!S.asi[k]) S.asi[k] = { ...BLANK_ASI };
    return S.asi[k];
  }
  return S.asiExtra.find(x => x.id === ref.id)!;
}
export function asiLinkedFeat(ref: any) {
  return S.features.find(
    f =>
      f.source &&
      f.source.kind === 'feat' &&
      (ref.L != null
        ? f.source.asiLevel === ref.L && (f.source.asiClass || '') === asiRefCls(ref)
        : f.source.asiExtraId === ref.id),
  );
}
export function featLibEntry(name: string) {
  const q = name.trim().toLowerCase();
  return FEATURE_LIB.find(e => e.g === 'Feats' && e.n.toLowerCase() === q);
}
export function buildFeatFeature(name: string, ref: any) {
  const ent = featLibEntry(name);
  const source =
    ref.L != null
      ? {
          kind: 'feat',
          asiLevel: ref.L,
          ...(asiRefCls(ref) ? { asiClass: asiRefCls(ref) } : {}),
        }
      : {
          kind: 'feat',
          asiExtraId: ref.id,
        };
  if (ent) return libEntryToFeature(ent, source);
  return {
    title: name.trim(),
    desc: '',
    fx: [],
    combat: false,
    usesMax: 0,
    usesPer: 'short',
    usesUsed: 0,
    usesScale: '',
    source: {
      ...source,
      custom: true,
    },
  };
}
export function syncAsiFeat(ref: any) {
  if (asiLinkedFeat(ref)) return; // already linked — further edits just rename it in place (below)
  const name = (asiEntry(ref).feat || '').trim();
  if (!name) return;
  S.features.push(buildFeatFeature(name, ref));
}
// One card per choice: a level slot (ref {L}) or a bonus pick (ref {id}). The ASI/Feat decision
// is a two-button toggle (tap the lit one again to clear it), and the top line sums up what the
// card currently gives, so the whole grid reads at a glance without opening anything. Unmade
// choices get the "pending" glow. Same asiEntry/asiLinkedFeat/syncAsiFeat plumbing and the same
// data-asia/-asib/-asifeat fields the Level Up popup uses — only the Build tab's markup differs.
export function asiSummary(ref: any) {
  const e = asiEntry(ref) || {};
  if (e.choice === 'asi') {
    if (e.a && e.a === e.b) return '+2 ' + abbr3(e.a);
    const picks = [e.a, e.b].filter(Boolean).map(k => '+1 ' + abbr3(k));
    return picks.length === 2 ? picks.join(' · ') : picks.length ? picks[0] + ' · pick one more' : 'Pick abilities';
  }
  if (e.choice === 'feat') {
    const linked = asiLinkedFeat(ref);
    return ((linked ? linked.title : e.feat) || '').trim() || 'Pick a feat';
  }
  return 'Not chosen yet';
}
export function asiDone(ref: any) {
  const e = asiEntry(ref) || {};
  if (e.choice === 'asi') return !!(e.a && e.b);
  if (e.choice === 'feat') return !!((asiLinkedFeat(ref) || {}).title || e.feat || '').trim();
  return false;
}
export function levelUpNewLevel() {
  return Math.min(20, num(S.level) + 1);
}
export function levelUpHitDieAvg(hd: number) {
  return Math.floor(hd / 2) + 1;
}
/** newLevel = the class's new level; cls = the class levelling (default: the first). */
export function levelUpNextAsiNote(newLevel: number, cls: string = S.classId) {
  const next = asiLevels(cls).find(L => L >= newLevel);
  return next ? ` Next one's at level ${next}.` : '';
}
// ---------- Build overrides ----------
// applyBuild() used to stamp its computed values straight over proficiency bonus, hit dice, save
// proficiencies, spell slots, speed and darkvision every single time you touched the Build tab.
// The fields stayed editable, but nothing *remembered* the edit — so a hand-set speed or an extra
// save proficiency silently reverted the next time you tapped a rail arrow, and line "saveProf[k]=
// c.saves.includes(k)" assigned all six at once, wiping a manually-added save rather than merging.
//
// Every derived field now routes through this one table. applyBuild always computes the rules
// value (still shown, greyed, as the reference), but only *writes* it when the player hasn't taken
// that field over. Taking it over = the key exists in S.buildOverride, set either by editing the
// field in Build ▸ Customize or by editing it in its natural home (tapping a save tile, typing a
// slot total) — so a manual change can never be clobbered without you asking for it back with ↺.
// Same auto-vs-manual split the AC engine already uses (S.equip.acAuto).
export function raceDisplayName() {
  const ri = raceInfo();
  if (!ri) return '';
  return (ri.sub && ri.sub.name) || ri.r.name;
}
export function raceSpeedValue() {
  const ri = raceInfo();
  return ri ? (ri.sub && ri.sub.speed) || ri.r.speed : 0;
}
// Darkvision range: subrace overrides the race default (e.g. Drow 120 ft. vs. base Elf 60 ft.);
// races with no "dark" field at all (Human, Halfling, Dragonborn...) have no darkvision.
export function raceDarkValue() {
  const ri = raceInfo();
  if (!ri) return 0;
  return ri.sub && ri.sub.dark != null ? ri.sub.dark : ri.r.dark || 0;
}
// A class with no casting progression grants an empty table, not "no opinion" — otherwise
// switching from Cleric to Fighter would leave the cleric's 4/3 slots sitting on a Fighter sheet
// forever. Slots you set yourself are protected the normal way, by being an override.
// Pact Magic is not in here any more: it has its own pool (S.pact, the 'pact' field below), so a Warlock
// multiclass can keep the two apart — pact slots come back on a short rest, the others don't.
// `cl` = the class levels to read (Level Up previews the next level's).
export function rulesSlots(cl: CharClass[] = charClasses()) {
  return slotsFor(cl);
}
/** Hit dice by class, e.g. "5d10 + 3d6" (same-size dice pooled, as the multiclass rules say). */
export function rulesHitDice() {
  return hdPools()
    .map(p => `${p.n}${p.die}`)
    .join(' + ');
}
/** Caster types as the Customize editors name them. */
export const CAST_LABEL: Record<string, string> = {
  none: 'Doesn’t cast',
  full: 'Full caster',
  half: 'Half caster',
  third: 'Third caster',
  pact: 'Pact Magic',
};
export const castWord = (k: CasterKind) => (k === 'halfUp' ? 'half' : k || 'none');
/** Whether any class on the sheet casts (Spellcasting or Pact Magic). */
const anyCaster = () => !!mainCaster();
export const abbr3 = (k: string) => AB_NAMES[k].slice(0, 3).toUpperCase();
// type drives the Customize panel's editor: 'text'/'num' a plain input, 'abset' a row of six
// toggle pills, 'ability' a row of six pick-one pills, 'slots' nine little number boxes.
export const BUILD_FIELDS: BuildField[] = [
  {
    key: 'classLevel',
    label: 'Class & Level',
    type: 'text',
    hint: 'Free text — add a second class below to multiclass.',
    avail: () => !!CLASSES[S.classId],
    rules: () => classLine(),
    get: () => S.classLevel || '',
    set: v => (S.classLevel = String(v ?? '').trim()),
    show: v => v || '—',
  },
  {
    key: 'profBonus',
    label: 'Proficiency Bonus',
    type: 'num',
    hint: '5e progression is +2 at level 1, +1 more every 4 levels.',
    avail: () => true,
    rules: () => 2 + Math.floor((Math.max(1, num(S.level)) - 1) / 4),
    get: () => num(S.profBonus),
    set: v => (S.profBonus = Math.max(0, num(v))),
    show: v => fmt(num(v)),
  },
  {
    key: 'hdTotal',
    label: 'Hit Dice',
    type: 'text',
    hint: 'Total pool, e.g. "5d10" — or "3d8 + 2d6" if you multiclass.',
    avail: () => !!CLASSES[S.classId],
    rules: () => rulesHitDice(),
    get: () => S.hdTotal || '',
    set: v => (S.hdTotal = String(v ?? '').trim()),
    show: v => v || '—',
  },
  {
    key: 'saves',
    label: 'Saving Throws',
    type: 'abset',
    hint: 'Tap to add or drop one — your class defaults stop applying once you do.',
    avail: () => !!CLASSES[S.classId],
    // The first class's, plus any a later class was given in its own Customize (a DM's special case).
    rules: () => [...new Set([...CLASSES[S.classId].saves, ...extraClasses().flatMap(e => e.ov?.saves || [])])],
    get: () => ABILITIES.filter(([k]) => S.saveProf[k]).map(([k]) => k),
    set: v => {
      const on = v || [];
      ABILITIES.forEach(([k]) => (S.saveProf[k] = on.includes(k)));
    },
    show: v => (v && v.length ? v.map(abbr3).join('/') + ' ' + I18N.t('saves') : I18N.t('no save proficiencies')),
  },
  // Spellcasting is offered whatever your class is. Plenty of characters cast without their class
  // table saying so — Eldritch Knight, Arcane Trickster, a multiclass dip, a race or item that
  // grants slots, homebrew — and gating these two on CLASSES[...].cast meant those players had no
  // way to set them here at all. A non-casting class still grants nothing (so a class switch
  // clears the old table); noRules() only changes how the reference is worded, since "rules: none"
  // reads like a rule about spellcasting rather than the absence of one.
  {
    key: 'spellAbility',
    label: 'Spellcasting Ability',
    type: 'ability',
    hint: 'Drives spell save DC and attack bonus.',
    avail: () => true,
    noRules: () => !anyCaster(),
    // The main caster's (the first class that casts). Another class's spells use that class's own
    // ability — see spellAbilityOf().
    rules: () => classCastAbility(mainCaster()),
    get: () => S.spellAbility || '',
    set: v => (S.spellAbility = v || ''),
    show: v => (v ? AB_NAMES[v] : '—'),
  },
  {
    key: 'slots',
    label: 'Spell Slots',
    type: 'slots',
    hint: 'Slots per spell level 1–9.',
    avail: () => true,
    noRules: () => !slotsFor().some(Boolean),
    rules: () => rulesSlots(),
    get: () =>
      Array.from(
        {
          length: 9,
        },
        (_, i) => num(S.spellLevels[i + 1].total),
      ),
    set: v => {
      for (let L = 1; L <= 9; L++) {
        const lv = S.spellLevels[L];
        lv.total = Math.max(0, num((v || [])[L - 1]));
        lv.used = Math.min(num(lv.used), lv.total);
      }
    },
    show: v => {
      const on = (v || []).map((n: number, i: number) => (n ? `${n}×L${i + 1}` : '')).filter(Boolean);
      return on.length ? on.join(' ') : I18N.t('none');
    },
  },
  // How the first class casts: its own progression unless taken over (a Fighter the DM made a caster).
  // Nothing is stored but the override; casterKind() reads it. Other classes have the same choice in
  // their own Customize (Build ▸ Multiclass).
  {
    key: 'castType',
    label: 'Spellcasting',
    type: 'cast',
    hint: 'How your class casts — it sets your spell slots. Other classes have their own, under Multiclass.',
    avail: () => !!CLASSES[S.classId],
    rules: () => castWord(baseCasterKind(S.classId, S.subclass)),
    get: () => (bovHas('castType') ? S.buildOverride.castType : castWord(baseCasterKind(S.classId, S.subclass))),
    set: () => {},
    show: v => I18N.t(CAST_LABEL[v] || 'none'),
  },
  // Warlock Pact Magic: [how many slots, their level]. Its own pool, apart from the slots above — they
  // all come back on a short rest. S.pact exists only on a sheet with Warlock levels (or one set by hand).
  {
    key: 'pact',
    label: 'Pact Magic Slots',
    type: 'pact',
    hint: 'How many pact slots, and their level. They come back on a short rest.',
    avail: () => !!pactFor() || !!S.pact,
    noRules: () => !pactFor(),
    rules: () => {
      const p = pactFor();
      return p ? [p.total, p.lv] : [0, 0];
    },
    get: () => [num(S.pact?.total), num(S.pact?.lv)],
    set: v => {
      const total = Math.max(0, num((v || [])[0])),
        lv = Math.max(1, Math.min(9, num((v || [])[1]) || 1));
      if (!total) {
        if (S.pact) delete S.pact;
        return;
      }
      if (!S.pact) S.pact = { total, used: 0, lv };
      else {
        S.pact.total = total;
        S.pact.lv = lv;
        S.pact.used = Math.min(num(S.pact.used), total);
      }
    },
    show: v => (v && num(v[0]) ? `${num(v[0])}×L${num(v[1])}` : I18N.t('none')),
  },
  {
    key: 'race',
    label: 'Race',
    type: 'text',
    hint: 'The name shown in the header — rename it freely, e.g. "Tiefling (Bloodline of Dispater)".',
    avail: () => !!raceInfo(),
    rules: raceDisplayName,
    get: () => S.race || '',
    set: v => (S.race = String(v ?? '').trim()),
    show: v => v || '—',
  },
  {
    key: 'background',
    label: 'Background',
    type: 'text',
    hint: 'The name shown in the header — rename it freely.',
    avail: () => !!BACKGROUNDS[S.backgroundId],
    rules: () => BACKGROUNDS[S.backgroundId].name,
    get: () => S.background || '',
    set: v => (S.background = String(v ?? '').trim()),
    show: v => v || '—',
  },
  // The only field with no home of its own on the sheet: racial bonuses are never written into
  // S.abilities (so changing heritage can't double-apply them), they're added live by
  // racialBonus(). That reads the override directly, so there is nothing for set() to write.
  {
    key: 'raceBonus',
    label: 'Ability Bonuses',
    type: 'abmap',
    hint: '',
    avail: () => !!raceInfo(),
    rules: () => Object.fromEntries(ABILITIES.map(([k]) => [k, racialBonusRules(k)])),
    get: () => Object.fromEntries(ABILITIES.map(([k]) => [k, racialBonus(k)])),
    set: () => {},
    show: v => {
      const on = ABILITIES.filter(([k]) => num((v || {})[k])).map(([k]) => `${fmt(num(v[k]))} ${abbr3(k)}`);
      return on.length ? on.join(' ') : 'none';
    },
  },
  {
    key: 'speed',
    label: 'Speed',
    type: 'text',
    hint: 'Feature bonuses (e.g. Fast Movement) are added on top of this.',
    avail: () => !!raceInfo(),
    rules: () => raceSpeedValue() + ' ft.',
    get: () => S.speed || '',
    set: v => (S.speed = String(v ?? '').trim()),
    show: v => v || '—',
  },
  {
    key: 'vision',
    label: 'Darkvision',
    type: 'text',
    hint: '"None" if you have none.',
    avail: () => !!raceInfo(),
    rules: () => {
      const dv = raceDarkValue();
      return dv > 0 ? dv + ' ft.' : 'None';
    },
    get: () => S.vision || '',
    set: v => (S.vision = String(v ?? '').trim()),
    show: v => v || '—',
  },
];
export const buildField = (key: string) => BUILD_FIELDS.find(f => f.key === key);
export function bovHas(key: string) {
  // `in`, not Object.hasOwn: MobX does not track the latter, so nothing would re-render when a field is taken over.
  return !!S.buildOverride && key in S.buildOverride;
}
// Take a field over at its current value. Called from the Customize panel and from the fields'
// natural homes (save tiles, slot inputs) so editing one in place is enough to keep it.
export function bovClaim(key: string) {
  const f = buildField(key);
  if (!f) return;
  S.buildOverride[key] = f.get();
}
export function bovSet(key: string, val: any) {
  const f = buildField(key);
  if (!f) return;
  S.buildOverride[key] = val;
  f.set(val);
}
export function bovReset(key: string) {
  if (S.buildOverride) delete S.buildOverride[key];
}
// Apply class/level/race choices to the sheet.
// Only writes the fields these choices control, and only those you haven't taken over above.
export function applyBuild() {
  settleClasses();
  const c = CLASSES[S.classId];
  // Settle subrace and flexible bonuses first — speed, darkvision and the ability spread all read them.
  settleHeritage();
  for (const f of BUILD_FIELDS) if (f.avail()) f.set(bovHas(f.key) ? toJS(S.buildOverride[f.key]) : f.rules());
  if (c && c.cast && !S.spellClass) S.spellClass = c.name;
  syncSubclass();
  syncGrantedFeatures();
  syncSubclassSpells();
  dropUnearnedAsi();
  dropForeignSkillPicks();
}
// ---------- Multiclass: adding, levelling and removing classes ----------
// The first class keeps its old fields; every other class is a row in S.multiclass. S.level is the
// total, so each change here moves it by the same amount. Prerequisites are shown, never enforced.
/** One more level in `cls` (Level Up's Seal). A class not yet taken joins at 1st level. */
export function gainClassLevel(cls: string) {
  if (!CLASSES[cls] || num(S.level) >= 20) return;
  if (cls !== S.classId) {
    const e = extraEntry(cls);
    if (e) e.level = num(e.level) + 1;
    else joinClass(cls);
  }
  S.level = num(S.level) + 1;
}
// A new class brings only its multiclass proficiencies (MC_PROFS), added as chips; its single skill pick
// (Bard, Ranger, Rogue) is a budget on the Skills tab, like the first class's.
function joinClass(cls: string) {
  if (!S.multiclass) S.multiclass = [];
  S.multiclass.push({ classId: cls, level: 1, subclass: '' });
  for (const p of MC_PROFS[cls]?.profs || [])
    if (!S.otherProfs.some(x => x.toLowerCase() === p.toLowerCase())) S.otherProfs.push(p);
}
/** Build tab: take a new class at 1st level. */
export function addClass(cls: string) {
  if (!CLASSES[cls] || hasClass(cls) || num(S.level) >= 20) return;
  gainClassLevel(cls);
  applyBuild();
}
/** Build tab: a class that isn't in the list — a DM's story class or homebrew — at 1st level. Its row's
 *  Customize sets the rest (hit die, caster type, ability, saves); its features are added by hand. */
export function addCustomClass(name: string) {
  if (num(S.level) >= 20) return '';
  const id = `custom-${Date.now().toString(36)}`;
  if (!S.multiclass) S.multiclass = [];
  S.multiclass.push({ classId: id, level: 1, subclass: '', ov: { name: name.trim() || 'Custom class', hd: 8 } });
  S.level = num(S.level) + 1;
  applyBuild();
  return id;
}
/** Build tab: set another class's level (the total moves with it, 20 at most). */
export function setExtraLevel(cls: string, n: number) {
  const e = extraEntry(cls);
  if (!e) return;
  const was = num(e.level);
  const to = Math.max(1, Math.min(num(n) || 1, 20 - (num(S.level) - was)));
  e.level = to;
  S.level = num(S.level) + to - was;
  applyBuild();
}
/** Build tab: drop a class and its levels (its granted, untouched cards and its ASIs go with it). */
export function removeClass(cls: string) {
  const e = extraEntry(cls);
  if (!e || !S.multiclass) return;
  S.level = Math.max(1, num(S.level) - num(e.level));
  S.multiclass = S.multiclass.filter(x => x.classId !== cls);
  applyBuild();
}
/** Skill picks left over from a class chosen earlier would eat into the new class's budget unseen. */
export function dropForeignSkillPicks() {
  const spec = CLASS_SKILL_CHOICES[S.classId];
  if (spec?.options && S.classSkillPicks.some(k => !spec.options.includes(k)))
    S.classSkillPicks = S.classSkillPicks.filter(k => spec.options.includes(k));
}
/** Drop picks from levels no longer earned (e.g. level lowered, or a class removed). */
export function dropUnearnedAsi() {
  if (!S.classId && !S.asiExtra.length) return;
  const earned = new Set(
    CLASSES[S.classId]
      ? earnedAsiKeys()
      : asiLevels(S.classId)
          .filter(L => L <= num(S.level))
          .map(String),
  );
  for (const k of Object.keys(S.asi)) if (!earned.has(k)) delete S.asi[k];
}
// Keep the class rows sane: no unknown class, no second row for a class already taken (a row for the
// class just picked as the first one folds into it — the total level stays), each 1–19, and 20 levels
// at most in all. S.level (the total) is never less than the other classes' levels plus one.
export function settleClasses() {
  if (S.multiclass) {
    const seen = new Set([S.classId]);
    const keep = S.multiclass.filter(e => {
      const ok = !!e && (!!CLASSES[e.classId] || isCustomClass(e.classId)) && !seen.has(e.classId);
      if (ok) seen.add(e.classId);
      return ok;
    });
    if (keep.length !== S.multiclass.length) S.multiclass = keep;
    for (const e of S.multiclass) e.level = Math.max(1, Math.min(19, num(e.level) || 1));
    while (S.multiclass.length && extraLevels() + 1 > 20) {
      const last = S.multiclass[S.multiclass.length - 1];
      if (last.level > 1) last.level--;
      else S.multiclass.pop();
    }
    if (!S.multiclass.length) delete S.multiclass;
  }
  S.level = Math.max(1 + extraLevels(), Math.min(20, num(S.level) || 1));
}
function settleHeritage() {
  const r = RACES[S.raceId];
  if (r && r.subs) {
    if (!r.subs[S.subraceId]) S.subraceId = Object.keys(r.subs)[0];
  } else S.subraceId = '';
  // Only wipe the picks when the lineage genuinely has no flexible bonus — not when they're merely hidden
  // behind a custom spread, so resetting that override gets them back.
  if (!flexCount() && S.flexBonus.some(Boolean)) S.flexBonus = ['', ''];
}
// Where a field's reference value comes from. A class that doesn't cast grants no slots at all,
// which is worth wording as "your class doesn't grant this" rather than "rules: none" — the
// latter reads like a rule about spellcasting instead of the absence of one.
export function bcRulesLabel(f: BuildField) {
  if (f.noRules && f.noRules()) return 'not granted by your class';
  return I18N.t('rules:') + ' ' + f.show(f.rules());
}
// ---------- Subclass ----------
// The subclass used to be a bare string with no owner: switching from Ranger to Cleric left
// "Gloom Stalker" sitting in the field, so "Cleric — Gloom Stalker" was reachable. It now
// remembers which class it was picked for and clears itself when that class changes.
// Level gate is advisory only (a DM handing one out early is a legitimate thing to want) —
// it just annotates the field rather than blocking the pick.
export const SUBCLASS_LEVEL: Record<string, number> = {
  cleric: 1,
  sorcerer: 1,
  warlock: 1,
  druid: 2,
  wizard: 2,
};
export function subclassLevel(classId: string) {
  return SUBCLASS_LEVEL[classId] || 3;
}
export function syncSubclass() {
  if (!S.subclass) {
    S.subclassClassId = '';
    return;
  }
  if (S.subclassClassId && S.subclassClassId !== S.classId) {
    S.subclass = '';
    S.subclassClassId = '';
    return;
  }
  if (!S.subclassClassId) S.subclassClassId = S.classId;
}
// ---------- Hit dice & rests ----------
// Hit dice in pools by die size (the multiclass rules: same-size dice pool together, others are kept
// apart). The first pool is the first class's die; its spent count is S.hdUsed, as it always was, and
// any other size's is S.hdSpent[die] (written only once spent). With no class, the old "5d8" text.
export interface HdPool {
  die: string;
  n: number;
  used: number;
}
// A hit-dice line typed in Build ▸ Customize ("5d10 + 3d12") is the pool as typed.
export function hdPools(): HdPool[] {
  const cl = charClasses();
  const typed = bovHas('hdTotal') ? [...String(S.hdTotal || '').matchAll(/(\d+)\s*d\s*(\d+)/gi)] : [];
  if (!cl.length && !typed.length) {
    const h = hdCount();
    return h.n ? [{ die: h.die, n: h.n, used: Math.min(h.n, Math.max(0, num(S.hdUsed))) }] : [];
  }
  const pools: HdPool[] = [];
  const add = (die: string, n: number) => {
    const p = pools.find(x => x.die === die);
    if (p) p.n += n;
    else pools.push({ die, n, used: 0 });
  };
  if (typed.length) for (const m of typed) add('d' + m[2], Math.max(1, +m[1]));
  else for (const c of cl) add('d' + (classDef(c.classId)?.hd || 8), Math.max(1, c.level));
  pools.forEach((p, i) => {
    const spent = i === 0 ? num(S.hdUsed) : num(S.hdSpent?.[p.die]);
    p.used = Math.min(p.n, Math.max(0, spent));
  });
  return pools;
}
function hdSetUsed(die: string, used: number) {
  const first = hdPools()[0];
  if (!first || first.die === die) {
    S.hdUsed = used;
    return;
  }
  if (!S.hdSpent) S.hdSpent = {};
  S.hdSpent[die] = used;
}
/** Spend (+1) or get back (−1) one hit die of this size. */
export function hdSpend(die: string, delta: number) {
  const p = hdPools().find(x => x.die === die);
  if (p) hdSetUsed(die, Math.max(0, Math.min(p.n, p.used + delta)));
}
/** A long rest gives back spent hit dice up to half the total (at least one) — the biggest dice first. */
export function hdLongRestBack() {
  return Math.max(1, Math.floor(hdCount().n / 2));
}
export function hdLongRest() {
  const pools = hdPools().sort((a, b) => num(b.die.slice(1)) - num(a.die.slice(1)));
  if (!pools.length) {
    S.hdUsed = Math.max(0, num(S.hdUsed) - hdLongRestBack());
    return;
  }
  let back = hdLongRestBack();
  for (const p of pools) {
    const r = Math.min(back, p.used);
    hdSetUsed(p.die, p.used - r);
    back -= r;
  }
}
/** "3/5d10 · 2/3d6" — dice left / total, per pool. */
export function hdReadout() {
  return hdPools()
    .map(p => `${p.n - p.used}/${p.n}${p.die}`)
    .join(' · ');
}
// Total hit dice (every pool) and the first class's die; with no class, parsed from the old "5d8" text field
export function hdCount() {
  const c = CLASSES[S.classId];
  if (c)
    return {
      n: Math.max(1, num(S.level)),
      die: 'd' + c.hd,
    };
  const m = String(S.hdTotal || '').match(/(\d+)\s*d\s*(\d+)/i);
  return m
    ? {
        n: +m[1],
        die: 'd' + m[2],
      }
    : {
        n: 0,
        die: '',
      };
}
