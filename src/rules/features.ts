import { toJS } from 'mobx';
import { BACKGROUNDS } from '../data/backgrounds';
import { ABILITIES, CLASS_COLOR, CLASSES, SKILLS } from '../data/classes-races';
import { FEATS, FEATURE_LIB } from '../data/libraries';
import { S } from '../store/state';
import type { Attack, Effect, Feature, FeatureSource, LibEntry, Note } from '../types';
import { num } from '../util';
import { cardEdits, followed, sameValue } from './cardEdits';
import { charClasses, classLevel, subclassOf } from './classes';
import {
  fmtAmount,
  fxDescribe,
  fxValLabel,
  raceInfo,
  usesLvValue,
  usesScaleValue,
  usesUnlimited,
  xSkills,
} from './effects';
import { heritageHas } from './grants';
import { cardRow } from './library';
import { nextSessionLabel } from './notes';
export const FX_STATS: Record<string, string> = {
  ac: 'AC',
  speed: 'Speed',
  init: 'Initiative',
  passive: 'Passive Perception',
  passiveinv: 'Passive Investigation',
  hpmax: 'Max HP',
  vision: 'Darkvision Range',
  'ab-str': 'Strength score',
  'ab-dex': 'Dexterity score',
  'ab-con': 'Constitution score',
  'ab-int': 'Intelligence score',
  'ab-wis': 'Wisdom score',
  'ab-cha': 'Charisma score',
};
export const SKILL_NAMES = Object.fromEntries(SKILLS.map(s => [s[0], s[1]]));
// in-progress "add effect" form per feature (not saved)
export function fxChipLabel(x: Effect) {
  if (x.t === 'stat') return `${FX_STATS[x.stat!]} ${fxValLabel(x)}`;
  if (x.t === 'skill')
    return `${xSkills(x)
      .map(s => SKILL_NAMES[s])
      .join(', ')}: ${x.grant === 'exp' ? 'Expertise' : 'Proficiency'}`;
  if (x.t === 'save') return `${AB_NAMES[x.ab!]} save proficiency`;
  if (x.t === 'savenote')
    return `★ ${AB_NAMES[x.ab!]} save: ${x.kind === 'dis' ? 'disadvantage' : 'advantage'}${x.cond ? ' (' + x.cond + ')' : ''}`;
  if (x.t === 'statformula') return `${x.label || 'Custom Stat'}: ${fmtAmount(x.n)}`;
  if (x.t === 'note') {
    const kind = x.kind === 'prof' ? 'dprof' : x.kind;
    const what =
      kind === 'adv'
        ? 'advantage'
        : kind === 'dis'
          ? 'disadvantage'
          : kind === 'dprof'
            ? 'proficiency boost'
            : kind === 'flat'
              ? x.dice
                ? `+${x.dice}`
                : fmtAmount(x.n)
              : 'note';
    return `★ ${xSkills(x)
      .map(s => SKILL_NAMES[s])
      .join(', ')}: ${what}${x.cond ? ' (' + x.cond + ')' : ''}`;
  }
  if (x.t === 'statnote') {
    const amt = String(x.n ?? '').trim();
    return `★ ${FX_STATS[x.stat!]}${amt ? ' ' + fmtAmount(x.n) : ''}${x.cond ? ' (' + x.cond + ')' : ''}`;
  }
  // The Combat kinds (dmg, resist, atknote, attack, acbase) read as the same sentence Combat's Active list uses.
  return fxDescribe({ title: '', fx: [x] } as unknown as Feature)[0]?.text || 'Effect';
}
// Maps a FEATURE_LIB group name ("Barbarian", "Ranger — Gloom Stalker") back to a CLASSES key,
// so a class feature can wear its owning class's own icon/color (the same ones the Build screen
// uses) instead of one flat "class feature" color for all twelve classes.
export function classIdFromGroupName(g: string | undefined) {
  const base = (g || '').split(' — ')[0];
  const found = Object.entries(CLASSES).find(([, c]) => c.name === base);
  return found ? found[0] : '';
}
// Colors each feature card by where it came from — class, race, feat, or hand-written — so a
// page of features reads as more than one uniform stack. A quiet fine-print byline names the
// source (the class or race it belongs to); hand-written features get no byline at all, since
// there's nothing meaningful to label them with. Falls back to "custom" for features saved
// before this field existed, so old characters don't break.
export function featureSourceMeta(f: Feature) {
  const s = f.source || {
    kind: 'custom',
  };
  if (s.kind === 'class') {
    const c = CLASSES[s.classId!];
    return {
      byline: s.className || (c && c.name) || '',
      color: CLASS_COLOR[s.classId!] || '#c9a227',
    };
  }
  // Subclass features wear their class's color too — they're the same pillar of the character —
  // but the byline carries the full "Cleric — Life Domain" so the two read apart at a glance.
  if (s.kind === 'subclass') {
    const c = CLASSES[s.classId!];
    return {
      byline: s.className || (c ? c.name + ' — ' : '') + (s.subclassName || ''),
      color: CLASS_COLOR[s.classId!] || '#c9a227',
    };
  }
  if (s.kind === 'race')
    return {
      byline: s.raceName || '',
      color: '#7dc26a',
    };
  if (s.kind === 'background')
    return {
      byline: s.backgroundName || '',
      color: '#c9a227',
    };
  if (s.kind === 'feat')
    return {
      byline: 'Feat',
      color: '#a58ce0',
    };
  return {
    byline: '',
    color: '#5aa9e0',
  };
}
// Six buckets a feature can be grouped under in "By Source" view, in priority order — the same
// order used to break ties when two features share a level in "By Level" view. Subclass is its
// own bucket (not folded into Class) so "Oath of Devotion" reads apart from the base class list.
export const FEAT_GROUP_DEFS: { key: string; icon: string; label: (items: Feature[]) => string }[] = [
  {
    key: 'class',
    icon: '⚔',
    label: () => 'Class Features',
  },
  {
    key: 'subclass',
    icon: '✦',
    label: items => (items[0].source || {}).subclassName || 'Subclass Features',
  },
  {
    key: 'race',
    icon: '🌿',
    label: () => 'Racial Traits',
  },
  {
    key: 'background',
    icon: '🎖',
    label: () => 'Background',
  },
  {
    key: 'feat',
    icon: '★',
    label: () => 'Feats',
  },
  {
    key: 'custom',
    icon: '✎',
    label: () => 'Custom',
  },
];
export const FEAT_ORDER_MAP: Record<string, number> = {
  class: 0,
  subclass: 1,
  race: 2,
  background: 3,
  feat: 4,
};
export function featureGroupKind(f: Feature): string {
  const k = (f.source || {}).kind;
  return k && FEAT_GROUP_DEFS.some(g => g.key === k) ? k : 'custom';
}
export function featureSortOrder(f: Feature) {
  return FEAT_ORDER_MAP[featureGroupKind(f)] ?? 5;
}
// Lets a hand-typed feature be filed under the same bucket/byline a library-granted one would get
// (Class/Subclass/Race/Background), instead of every manual entry defaulting to "Custom" forever.
// `field` is which S.features[i].source property the byline text is stored under — matches what
// featureSourceMeta()/FEAT_GROUP_DEFS' subclass label already read, so typing a name here is
// enough to move the card into the right "By Source" section with the right heading.
export const SRC_KIND_META: Record<string, { label: string; field: string | null; ph: string }> = {
  class: {
    label: 'Class',
    field: 'className',
    ph: 'e.g. Fighter',
  },
  subclass: {
    label: 'Subclass',
    field: 'subclassName',
    ph: 'e.g. Battle Master',
  },
  race: {
    label: 'Race',
    field: 'raceName',
    ph: 'e.g. Dwarf',
  },
  background: {
    label: 'Background',
    field: 'backgroundName',
    ph: 'e.g. Acolyte',
  },
  feat: {
    label: 'Feat',
    field: null,
    ph: '',
  },
  custom: {
    label: 'Custom',
    field: null,
    ph: '',
  },
};
export function srcKindMeta(kind: string) {
  return SRC_KIND_META[kind] || SRC_KIND_META.custom;
}
// Effect chips of a switchable feature show what state they're in: dimmed while the feature is
// off, struck through when it's a side effect being ignored.
export function fxChipCls(f: Feature, x: Effect) {
  if (!f.toggle) return '';
  return (x.side ? ' side' : '') + (!f.on ? ' off' : x.side && f.sideOff ? ' ignored' : '');
}
// Features that end with a rest (a mutagen wears off, a transformation ends) switch themselves off.
// toggleEnds 'short' ends on any rest; 'long' only on a long rest. A climbing number (Relentless
// Rage's DC) goes back to its start on the rest its step names.
export function restEndsToggles(kind: 'short' | 'long' = 'long') {
  (S.features || []).forEach(f => {
    if (f.toggle && f.toggleEnds && (kind === 'long' || f.toggleEnds !== 'long')) {
      f.on = false;
      f.sideOff = false;
      f.brewed = false;
    }
    if (f.step && f.stepAt != null && (kind === 'long' || f.step.reset !== 'long')) delete f.stepAt;
  });
}
// ----- Spending uses -----
// The feature whose uses something spends: its own (cost), or another one named by costFrom
// (Wild Companion and Starry Form spend Wild Shape uses). Matched by title — or by the same title with a
// class note after it, so an oath's option finds "Channel Divinity (Paladin)" (one pool, as the
// multiclassing rules have it: a second class with Channel Divinity adds options, not uses).
export function costSource(f: Feature): Feature | null {
  if (f.costFrom) {
    const list = (S.features || []).filter(o => o !== f);
    const own =
      list.find(o => o.title === f.costFrom) || list.find(o => (o.title || '').startsWith(`${f.costFrom} (`)) || null;
    // A feat with a die or points of its own for it (fills) pays once that is empty, or when it isn't there.
    if (own && usesLeft(own) > 0) return own;
    return (
      list.find(o => o.fills === f.costFrom && usesLeft(o) > 0) || own || list.find(o => o.fills === f.costFrom) || null
    );
  }
  return num(f.cost) > 0 || f.costOpts?.length ? f : null;
}
export function costAmount(f: Feature, n?: number) {
  return Math.max(1, num(n ?? f.cost) || 1);
}
/** "1", or "1–3" when the cost is chosen each time. */
export function costLabel(f: Feature) {
  const o = f.costOpts || [];
  return o.length > 1 ? `${Math.min(...o)}–${Math.max(...o)}` : String(costAmount(f, o[0]));
}
export function usesLeft(f: Feature) {
  if (usesUnlimited(f)) return Infinity;
  return Math.max(0, num(f.usesMax) - num(f.usesUsed));
}
/** Spend what switching `f` on costs (`n` when the cost is chosen). Never refuses — caps are shown, not
 *  enforced; returns what to undo. */
export function spendFor(f: Feature, chosen?: number): { src: Feature; n: number; short: boolean } | null {
  const src = costSource(f);
  if (!src || usesUnlimited(src)) return null;
  const n = costAmount(f, chosen);
  const short = usesLeft(src) < n;
  src.usesUsed = Math.min(num(src.usesMax), num(src.usesUsed) + n);
  return { src, n, short };
}
export function refundFor(src: Feature, n: number) {
  src.usesUsed = Math.max(0, num(src.usesUsed) - n);
}
// Relentless Rage: the number to beat now, then bump it for next time.
export function stepValue(f: Feature) {
  return f.step ? (f.stepAt ?? f.step.start) : 0;
}
export function stepUse(f: Feature) {
  if (!f.step) return;
  f.stepAt = stepValue(f) + f.step.by;
}
// ---------- Mutagencraft station (Blood Hunter — Order of the Mutant) ----------
// One panel, on Combat and on Features, that runs the whole mutagen loop: the formula book (which
// formulas this hunter knows), crafting vials after a rest, drinking one (its effects switch on),
// ending it, and the count of vials crafted since the last rest. A known formula IS a feature in
// S.features (so its effects go through the ordinary fx system); the station only adds two flags
// to it — brewed (a vial was crafted this rest) and on (it was drunk and is active). A rest clears both.
export const MUT_POOL = 'mutagens';
export const MUT_BREW = {
  3: 1,
  7: 2,
  15: 3,
};
export function mutLib() {
  return FEATURE_LIB.filter(e => e.pool === MUT_POOL && !e.pickCap);
}
export function isMutagen(f: Feature) {
  return !!f && mutLib().some(e => e.n === f.title);
}
export function mutByLevel(tbl: Record<number, number>) {
  const L = classLevel('bloodhunter') || num(S.level) || 1;
  let v = 0;
  Object.keys(tbl)
    .map(Number)
    .sort((a, b) => a - b)
    .forEach(k => {
      if (L >= k) v = tbl[k];
    });
  return v;
}
export function mutBrewCap() {
  return mutByLevel(MUT_BREW);
}
export function mutFormulaCap() {
  const head = FEATURE_LIB.find(e => e.pool === MUT_POOL && e.pickCap);
  return head ? mutByLevel(head.pickCap!) : 0;
}
export function hasMutagencraft() {
  return (
    (S.features || []).some(f => f.title === 'Mutagencraft' || isMutagen(f)) ||
    /mutant/i.test(subclassOf('bloodhunter'))
  );
}
// ----- Custom Stats panel -----
// Any {t:'statformula'} effect (added on the Features tab: a free label + any formula using
// PROF/LVL/ability mods — e.g. "8+PROF+STR" for a maneuver DC, "4+LVL" for a resource pool) shown
// as its own tile. Lives behind a slim handle fixed to the left edge of the viewport rather than
// an overlay: on a wide window that's empty margin outside the centered `main` column, so opening
// it doesn't cover anything; on a narrow one it necessarily overlaps, same trade-off any edge
// panel makes. No dimming backdrop — this isn't modal, so closing is the handle or the ✕ only.
// Alongside formula tiles, any feature with its own "Stats" flag on (Features tab, next to the
// ⚔ combat flag) shows up here too — its full text, not a computed number. That's the original
// "subclass mechanics side menu" idea (e.g. Battle Master's Combat Superiority full rules text)
// for characters who just want the reference text parked somewhere, no formula required.
export function csFeatures() {
  return (S.features || []).filter(f => f.csShow);
}
// Build a S.features entry from a FEATURE_LIB entry — shared by the class-feature/feat search
// below and the Level-Up "Feat" picker further down, so both produce identically-wired entries
// (uses, usesScale) instead of the two drifting apart. Race traits and background features too.
export function libEntryToFeature(ent: LibEntry, source: FeatureSource): Feature {
  const fx: Effect[] = (ent.fx || []).map(x => ({
    ...x,
  }));
  const usesScale = ent.usesScale || '';
  let usesMax: number = usesScale ? (usesScaleValue(usesScale, ent.usesScaleBonus, ent) ?? 0) : ent.usesMax || 0;
  // Level-table uses (Rages, Wild Shape, Superiority dice) — kept in step by startDerived() after this.
  const lvUses = usesLvValue(ent);
  if (lvUses != null) usesMax = Math.max(0, lvUses);
  // Feats carry no real level in the library (every entry is l:0, just a placeholder) — the level
  // actually taken lives on source.asiLevel instead, set by the level-up flow that called us.
  // Class/subclass entries DO carry a real level (when this feature unlocks), so use that. Race traits
  // mostly don't, because they are there from 1st level; a background is picked at creation.
  const levelAt =
    source.kind === 'race' || source.kind === 'background'
      ? num(ent.l) || 1
      : source.kind === 'feat'
        ? source.asiLevel != null
          ? num(source.asiLevel)
          : null
        : ent.l != null
          ? num(ent.l)
          : null;
  const feat: Feature = {
    title: ent.n,
    desc: ent.d,
    fx,
    combat: !!ent.combat,
    actionType: ent.actionType || '',
    usesMax,
    usesPer: ent.usesPer || 'short',
    usesUsed: 0,
    usesScale,
    usesScaleBonus: ent.usesScaleBonus || 0,
    levelAt,
    source,
  };
  // Switchable entries start switched off; `ends` says which rest switches them back off.
  if (ent.toggle) {
    feat.toggle = true;
    feat.on = false;
    if (ent.ends) feat.toggleEnds = ent.ends;
  }
  Object.assign(feat, libMechanics(ent));
  return feat;
}
// The optional mechanics a library entry can carry beyond uses/effects (see Feature in types.ts) —
// deep-copied so the sheet owns its own copy. Shared with the load-time upgrade of older cards.
export function libMechanics(ent: LibEntry): Partial<Feature> {
  const out: Partial<Feature> = {};
  if (ent.usesLv) out.usesLv = ent.usesLv.map(r => r.slice());
  if (ent.cost) out.cost = ent.cost;
  if (ent.costFrom) out.costFrom = ent.costFrom;
  if (ent.fills) out.fills = ent.fills;
  if (ent.state) out.state = ent.state;
  if (ent.modes) out.modes = ent.modes.map(m => ({ ...m, fx: (m.fx || []).map(x => ({ ...x })) }));
  if (ent.step) out.step = { ...ent.step };
  if (ent.form) out.form = true;
  if (ent.onTempHp) out.onTempHp = ent.onTempHp;
  if (ent.usesPerLv) out.usesPerLv = ent.usesPerLv.map(r => r.slice());
  if (ent.dieLv) out.dieLv = ent.dieLv.map(r => r.slice());
  if (ent.costOpts) out.costOpts = ent.costOpts.slice();
  if (ent.slotDice) out.slotDice = { ...ent.slotDice };
  if (ent.slotConvert) out.slotConvert = ent.slotConvert.slice();
  if (ent.slotRecover) out.slotRecover = { ...ent.slotRecover };
  if (ent.rounds) out.rounds = ent.rounds;
  if (ent.choices) out.choices = structuredClone(ent.choices);
  if (Object.keys(out).length || (ent.fx || []).some(x => x.t in NEW_FX)) out.mechV = MECH_V;
  return out;
}
// ----- Bringing older cards up to date -----
// A sheet keeps its own copy of every feature from the day it was added, so a card granted before
// the library learned a mechanic (Rage as a switch with a rage count and +2 damage) would never get
// it. On load, a card still tied to its library entry gains what it is missing — only fields it has
// no value for, and the newer effect kinds it has none of — once; mechV marks it done, so anything
// the player then removes stays removed.
// Version 2 (Monk, Sorcerer, Paladin, Cleric, Bard, Battle Master): formula and level-table uses, the
// recharge rest by level, the die on the card, chosen costs, slot spending/conversion/recovery.
// Version 3 (Encounter Clock): how many rounds a switch lasts (Rage, Reckless Attack, Starry Form…).
const MECH_V = 3;
/** Effect kinds, and the mechanics version that introduced them (only newer ones are added to a card). */
const NEW_FX: Record<string, number> = { dmg: 1, atknote: 1, resist: 1, attack: 1, acbase: 1 };
/** Card fields, and the version that introduced them. */
const MECH_KEYS = [
  ['cost', 1],
  ['costFrom', 1],
  ['state', 1],
  ['modes', 1],
  ['step', 1],
  ['form', 1],
  ['onTempHp', 1],
  ['usesPerLv', 2],
  ['dieLv', 2],
  ['costOpts', 2],
  ['slotDice', 2],
  ['slotConvert', 2],
  ['slotRecover', 2],
  ['rounds', 3],
] as const;
// A card the player has made their own gains nothing by itself: what it lacks is offered on it (Feature.news).
export function upgradeLibMechanics() {
  (S.features || []).forEach(f => {
    const was = num(f.mechV);
    if (was >= MECH_V || f.ownRule) return;
    const ent = cardRow(f);
    if (!ent) return;
    const m = libMechanics(ent);
    if (cardEdits(f).includes('d')) {
      offerMechanics(f, ent, was);
      return;
    }
    const old = toJS(f);
    let changed = false;
    // Tough and Dwarven Toughness used to be written down as the number they gave on the day they were added.
    for (const x of ent.fx || []) {
      if (was || x.stat !== 'hpmax' || !/LVL/.test(String(x.n))) continue;
      const own = (f.fx || []).find(y => y.t === 'stat' && y.stat === 'hpmax' && typeof y.n === 'number');
      const each = parseInt(String(x.n), 10) || 1;
      if (own && num(own.n) % each === 0 && num(own.n) <= each * num(S.level)) own.n = x.n;
    }
    // A hand-set use count stays the player's: the table/formula only moves in when the count is still one
    // the library itself would have given (or none at all).
    const mx = num(f.usesMax);
    const libCount = !mx || mx === num(ent.usesMax);
    if (was < 1 && m.usesLv && f.usesLv == null && (libCount || m.usesLv.some(r => r[1] === mx))) {
      f.usesLv = m.usesLv;
      if (ent.usesPer) f.usesPer = ent.usesPer;
      changed = true;
    }
    if (was < 2 && ent.usesScale && !f.usesScale && !f.usesLv && libCount) {
      f.usesScale = ent.usesScale;
      f.usesScaleBonus = ent.usesScaleBonus || 0;
      if (ent.usesPer) f.usesPer = ent.usesPer;
      changed = true;
    }
    for (const x of ent.fx || []) {
      // A flat bonus the library has since turned into a level table (Unarmored Movement +10 → +10…+30 ft.):
      // the card's own bonus moves over only while it still holds the library's old first-level amount.
      if (was < 2 && Array.isArray(x.lv) && x.t === 'stat') {
        const own = (f.fx || []).find(y => y.t === 'stat' && y.stat === x.stat && !y.lv);
        if (own && num(own.n) === num(x.lv[0]?.[1])) {
          own.lv = x.lv.map(r => r.slice());
          delete own.n;
          changed = true;
        }
      }
    }
    // Its own numbers are brought up above; anything else that isn't the library's makes it the player's card.
    // Fewer effects than the row has is only its age.
    const older = f.fx.every(x => (ent.fx || []).some(y => sameValue(x, y)));
    if (cardEdits(f).some(k => k !== 'fx' || !older)) {
      offerMechanics(f, ent, was);
      return;
    }
    for (const [k, v] of MECH_KEYS)
      if (was < v && m[k] != null && f[k] == null) {
        (f as any)[k] = m[k];
        changed = true;
      }
    if (was < 1 && ent.toggle && !f.toggle) {
      f.toggle = true;
      f.on = false;
      if (ent.ends) f.toggleEnds = ent.ends;
      changed = true;
    }
    if (ent.actionType && !f.actionType) f.actionType = ent.actionType;
    if (!f.combat && ent.combat && changed) f.combat = true;
    const have = new Set((f.fx || []).map(x => x.t));
    for (const x of ent.fx || []) {
      if (num(NEW_FX[x.t]) > was && !have.has(x.t)) {
        f.fx.push({ ...x });
        changed = true;
      }
    }
    if (changed || m.mechV) f.mechV = MECH_V;
    followed(f, old);
  });
}
/** What the row has and an edited card lacks, for the player to take or leave. */
function offerMechanics(f: Feature, ent: LibEntry, was: number) {
  const lacks: string[] = MECH_KEYS.filter(([k, v]) => was < v && ent[k] != null && f[k] == null).map(([k]) => k);
  if (was < 1 && ent.toggle && !f.toggle) lacks.push('toggle', ...(ent.ends ? ['ends'] : []));
  if (ent.actionType && !f.actionType) lacks.push('actionType');
  if ((ent.usesLv || ent.usesScale || ent.usesMax) && !num(f.usesMax) && !f.usesScale && !f.usesLv) lacks.push('uses');
  if ((ent.fx || []).some(x => num(NEW_FX[x.t]) > was && !f.fx.some(y => y.t === x.t))) lacks.push('fx');
  if (!lacks.length) return;
  f.mechV = MECH_V;
  f.news = { left: lacks, was: {} };
}
// Race traits and background features are wired exactly like class features; the source says which they are.
export const raceEntryToFeature = libEntryToFeature;
export const backgroundEntryToFeature = libEntryToFeature;
export function libEntryIsMine(e: LibEntry): boolean {
  if (e.g === 'Feats') return true;
  // Any of the character's classes, each at its own level (multiclass).
  return charClasses().some(cc => {
    const c = CLASSES[cc.classId];
    const own = e.g === c.name || (!!cc.subclass && e.g === c.name + ' — ' + cc.subclass);
    return own && num(e.l) <= cc.level;
  });
}
export function raceEntryIsMine(e: LibEntry) {
  const ri = raceInfo();
  if (!ri) return false;
  return e.g === ri.r.name && heritageHas(e.n, ri.sub);
}
export function backgroundEntryIsMine(e: LibEntry) {
  const bg = BACKGROUNDS[S.backgroundId];
  return !!bg && (e.g === bg.name || e.g === 'Any Background');
}
// ---------- Add buttons (attacks / equipment / features / notes) ----------
export const ADD_TEMPLATES = {
  attacks: (): Attack => ({
    name: '',
    weapon: 'custom',
    die: '',
    dmgStat: 'auto',
    magic: 0,
    miscAtk: 0,
    miscDmg: 0,
    rolled: '',
    buffs: [],
  }),
  features: (): Feature => ({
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
  }),
  notes: (): Note => ({
    title: '',
    body: '',
    tags: [],
    session: nextSessionLabel(),
  }),
};
// ---------- Smart build: class & race presets ----------
export const AB_NAMES = Object.fromEntries(ABILITIES);
// ---------- Themed suggestion dropdowns (subclass & feats) ----------
// The last two native pickers: Subclass and the ASI feat inputs used <datalist>, the browser's
// own unthemed autocomplete popup. Replaced with the same .lib-results dropdown every other
// search in the app already uses — but rendered as a single popover appended to <body> with
// position:fixed, computed from the input's own screen position, rather than the normal
// "absolute sibling" pattern the other search boxes use. Reason: the Subclass field lives
// inside .build-panel, which has overflow:hidden for its class-color glow effect — an absolute
// dropdown anchored inside that panel gets clipped against its edge, which is what looked like
// the dropdown "overlapping" the field. Escaping to <body> sidesteps any clipped ancestor,
// current or future, instead of special-casing this one panel.
// Feat suggestions merge FEATURE_LIB's detailed "Feats" group (name + mechanical blurb, so you
// can tell Alert from Mobile without alt-tabbing to look it up) with the fuller plain-name feat
// list, so every official feat is offered even though only some have a description pre-attached.
export const FEAT_SUGGESTIONS = (() => {
  const detailed = FEATURE_LIB.filter(e => e.g === 'Feats').map(e => ({
    n: e.n,
    d: e.d || '',
  }));
  const known = new Set(detailed.map(e => e.n.toLowerCase()));
  const extra = FEATS.filter(n => !known.has(n.toLowerCase())).map(n => ({
    n,
    d: '',
  }));
  return [...detailed, ...extra].sort((a, b) => a.n.localeCompare(b.n));
})();
