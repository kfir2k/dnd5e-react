import { BACKGROUNDS } from '../data/backgrounds';
import { ABILITIES, CLASS_COLOR, CLASSES, SKILLS } from '../data/classes-races';
import { FEATS, FEATURE_LIB } from '../data/libraries';
import { S } from '../store/state';
import type { Attack, Effect, Feature, FeatureSource, LibEntry, Note } from '../types';
import { num } from '../util';
import { fmtAmount, fxValLabel, raceInfo, usesScaleValue, xSkills } from './effects';
import { raceTraitApplies } from './grants';
import { nextSessionLabel } from './notes';
export const FX_STATS: Record<string, string> = {
  ac: 'AC',
  speed: 'Speed',
  init: 'Initiative',
  passive: 'Passive Perception',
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
              ? fmtAmount(x.n)
              : 'note';
    return `★ ${xSkills(x)
      .map(s => SKILL_NAMES[s])
      .join(', ')}: ${what}${x.cond ? ' (' + x.cond + ')' : ''}`;
  }
  if (x.t === 'statnote') {
    const amt = String(x.n ?? '').trim();
    return `★ ${FX_STATS[x.stat!]}${amt ? ' ' + fmtAmount(x.n) : ''}${x.cond ? ' (' + x.cond + ')' : ''}`;
  }
  return '?';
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
export function restEndsToggles() {
  (S.features || []).forEach(f => {
    if (f.toggle && f.toggleEnds) {
      f.on = false;
      f.sideOff = false;
      f.brewed = false;
    }
  });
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
  const L = num(S.level) || 1;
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
    (S.classId === 'bloodhunter' && /mutant/i.test(S.subclass || ''))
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
// (uses, usesScale, the Tough-scales-with-level special case) instead of the two drifting apart.
export function libEntryToFeature(ent: LibEntry, source: FeatureSource): Feature {
  let fx: Effect[] = (ent.fx || []).map(x => ({
    ...x,
  }));
  if (ent.n === 'Tough')
    fx = [
      {
        t: 'stat',
        stat: 'hpmax',
        n: 2 * Math.max(1, num(S.level)),
      },
    ];
  const usesScale = ent.usesScale || '';
  let usesMax: number = usesScale ? (usesScaleValue(usesScale, ent.usesScaleBonus) ?? 0) : ent.usesMax || 0;
  // Superiority dice: 4 at 3rd level, 5 at 7th, 6 at 15th — a level-breakpoint table, not a
  // formula usesScale can express. Same one-time-at-pick convenience as Tough/Dwarven Toughness
  // above; bump the uses count by hand on the Features tab after a level-up past 7th/15th.
  if (ent.n === 'Combat Superiority') usesMax = num(S.level) >= 15 ? 6 : num(S.level) >= 7 ? 5 : 4;
  // Feats carry no real level in the library (every entry is l:0, just a placeholder) — the level
  // actually taken lives on source.asiLevel instead, set by the level-up flow that called us.
  // Class/subclass entries DO carry a real level (when this feature unlocks), so use that.
  const levelAt =
    source.kind === 'feat'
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
  return feat;
}
// Same job for RACE_LIB entries — shared by the race-trait search box below and the heritage
// auto-grant (syncGrantedFeatures), so a trait added either way comes out identically wired.
export function raceEntryToFeature(ent: LibEntry, source: FeatureSource): Feature {
  // deep-copy effects; Dwarven Toughness scales with current level
  let fx: Effect[] = (ent.fx || []).map(x => ({
    ...x,
  }));
  if (ent.n === 'Dwarven Toughness (Hill Dwarf)')
    fx = [
      {
        t: 'stat',
        stat: 'hpmax',
        n: Math.max(1, num(S.level)),
      },
    ];
  // Traits like Orc's Adrenaline Rush (proficiency) or a CHA/WIS/etc-scaled one carry usesScale
  // so their max uses stay synced to that stat automatically as you level up.
  const usesScale = ent.usesScale || '';
  const usesMax: number = usesScale ? (usesScaleValue(usesScale, ent.usesScaleBonus) ?? 0) : ent.usesMax || 0;
  // Most race traits are granted at creation (no `l` field, so this defaults to 1); a handful
  // (e.g. Tiefling/Drow's later-tier spell-like traits) carry a real `l` and unlock at that level,
  // same convention as libEntryToFeature's class-feature levelAt.
  const levelAt = ent.l != null ? num(ent.l) : 1;
  return {
    title: ent.n,
    desc: ent.d,
    fx,
    combat: !!ent.combat,
    usesMax,
    usesPer: ent.usesPer || 'short',
    usesUsed: 0,
    usesScale,
    usesScaleBonus: ent.usesScaleBonus || 0,
    levelAt,
    source,
  };
}
// Same job for BACKGROUND_LIB entries — no level-scaling special case exists for any background.
export function backgroundEntryToFeature(ent: LibEntry, source: FeatureSource): Feature {
  const fx = (ent.fx || []).map(x => ({
    ...x,
  }));
  const usesScale = ent.usesScale || '';
  const usesMax: number = usesScale ? (usesScaleValue(usesScale, ent.usesScaleBonus) ?? 0) : ent.usesMax || 0;
  // Same as race traits: backgrounds are picked at creation, not gained at a later level.
  return {
    title: ent.n,
    desc: ent.d,
    fx,
    combat: !!ent.combat,
    usesMax,
    usesPer: ent.usesPer || 'short',
    usesUsed: 0,
    usesScale,
    usesScaleBonus: ent.usesScaleBonus || 0,
    levelAt: 1,
    source,
  };
}
export function libEntryIsMine(e: LibEntry): boolean {
  const c = CLASSES[S.classId];
  if (e.g === 'Feats') return true;
  if (!c) return false;
  const own = e.g === c.name || (!!S.subclass && e.g === c.name + ' — ' + S.subclass);
  return own && num(e.l) <= num(S.level);
}
export function raceEntryIsMine(e: LibEntry) {
  const ri = raceInfo();
  if (!ri) return false;
  return e.g === ri.r.name && raceTraitApplies(e.n, (ri.sub && ri.sub.name) || '');
}
export function backgroundEntryIsMine(e: LibEntry) {
  const bg = BACKGROUNDS[S.backgroundId];
  return !!bg && e.g === bg.name;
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
