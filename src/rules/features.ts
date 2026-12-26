import { BACKGROUNDS } from '../data/backgrounds';
import { ABILITIES, CLASS_COLOR, CLASSES, SKILLS } from '../data/classes-races';
import { FEATS, FEATURE_LIB } from '../data/libraries';
import { S } from '../store/state';
import type { Attack, Effect, Feature, FeatureSource, LibEntry, Note } from '../types';
import { num } from '../util';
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
    // One that is a switch (a mutagen) pays only while it is on.
    if (own && usesLeft(own) > 0) return own;
    const more = list.filter(o => o.fills === f.costFrom && (!o.toggle || o.on));
    return more.find(o => usesLeft(o) > 0) || own || more[0] || null;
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
/** The mechanics a new card is made with (Feature.mechV); older cards lack some of them (libUpdate.ts). */
const MECH_V = 3;
/** Effect kinds, and the mechanics version that introduced them. */
export const NEW_FX: Record<string, number> = { dmg: 1, atknote: 1, resist: 1, attack: 1, acbase: 1 };
// The optional mechanics a library entry can carry beyond uses/effects (see Feature in types.ts) —
// deep-copied so the sheet owns its own copy.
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
