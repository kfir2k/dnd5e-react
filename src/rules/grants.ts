import { BACKGROUND_LIB, BACKGROUNDS } from '../data/backgrounds';
import { CLASSES } from '../data/classes-races';
import { FEATURE_LIB, RACE_LIB } from '../data/libraries';
import { S } from '../store/state';
import type { Feature, FeatureSource, LibEntry, SubraceDef } from '../types';
import { num } from '../util';
import { cardEdits } from './cardEdits';
import { charClasses, classesAfterLevel, classIdByName, featureLevel, subclassOf } from './classes';
import { raceInfo } from './effects';
import { backgroundEntryToFeature, libEntryToFeature, raceEntryToFeature } from './features';
import { dropLibSpells, grantLibSpells } from './innate';
import { cardOrigin, isLibraryName, isLibraryText, libRow } from './library';
// ---------- Granted features (class / subclass / heritage) ----------
// Choosing a class, subclass or heritage used to grant exactly nothing — you had to know to go to
// the Features tab and search each entry out by hand, and the subclass in particular had no CRUD
// at all: nothing created its features, nothing listed them, nothing cleaned them up when you
// changed your mind. Every entry you qualify for is now mirrored into S.features automatically,
// stamped with a grantKey saying where it came from, and is a completely normal editable card
// from that moment on.
//
// The retire rule is the same paper-trail philosophy as the ASI feat mirror above: a granted card
// you never touched is removed when you stop qualifying for it (no litter after a level-down or a
// subclass swap), but one you've *edited* is only unlinked — it stays on the sheet as a plain
// feature, because deleting someone's writing to tidy up is never the right trade.
export const GRANT_SEP = '|';
export const GENERIC_SUB_WORDS = new Set(
  'elf dwarf halfling human gnome orc aasimar of the mark plane shift guide tome s and'.split(' '),
);
// Race traits mark subrace-only entries with a parenthetical suffix — "Fleet of Foot (Wood Elf)",
// "Elf Weapon Training (High/Wood Elf)". Unmarked traits belong to everyone; a marked one is
// granted only when the chosen subrace shares a distinctive word with the marker, so a High Elf
// gets Cantrip but not Superior Darkvision. A marker that's really a level note ("3rd level+")
// isn't a subrace marker at all, so it counts as unmarked.
export function raceTraitApplies(name: string, subName: string) {
  const m = /\(([^)]*)\)\s*$/.exec(name || '');
  if (!m) return true;
  const marker = m[1];
  if (/level/i.test(marker)) return true;
  if (!subName) return false;
  const words = (s: any) =>
    String(s)
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter(w => w && !GENERIC_SUB_WORDS.has(w));
  const sub = new Set(words(subName));
  return words(marker).some(w => sub.has(w));
}
/** Does this trait of the hero's race belong to the chosen heritage: marked for it, and not one a variant replaces? */
export const heritageHas = (name: string, sub: SubraceDef | null | undefined) =>
  !sub?.drops?.includes(name) && raceTraitApplies(name, sub?.name || '');
/** One thing the build entitles you to. */
export interface Grant {
  key: string;
  ent: LibEntry;
  lib: string;
  source: FeatureSource;
}
// Everything the current class + level + subclass + heritage entitles you to, as {key,ent,source}.
// atLevel overrides S.level — used by the Level Up modal to preview what a not-yet-applied level
// would grant, without touching real state. Pure pool options (a maneuver, an invocation, etc. —
// `pool` set with no `pickCap`) are never "automatically" granted; they're a choice the player
// makes via the pool picker (see poolOptions/poolCapAt below), so they're excluded here the same
// way an ASI's ability choice isn't auto-granted either.
// Multiclass: every class is walked at its OWN level, with its own subclass. A preview (atLevel above
// the current level) is one more level in `cls` — the class Level Up is advancing (default: the first).
export function grantedPlan(atLevel?: number, cls: string = S.classId, sub = '') {
  const out: Grant[] = [],
    L = atLevel != null ? num(atLevel) : num(S.level);
  const classes = atLevel != null && L > num(S.level) ? classesAfterLevel(cls, sub) : charClasses();
  // An optional feature is offered beside these, never handed out (see optionalPlan).
  const notPoolOnly = (e: LibEntry) => !(e.pool && !e.pickCap) && !e.optional;
  for (const cc of classes) {
    const c = CLASSES[cc.classId];
    if (!c) continue;
    FEATURE_LIB.forEach(e => {
      if (e.g === c.name && num(e.l) <= cc.level && notPoolOnly(e))
        out.push({
          key: ['class', cc.classId, e.n].join(GRANT_SEP),
          ent: e,
          lib: 'feature',
          source: {
            kind: 'class',
            classId: cc.classId,
            className: c.name,
          },
        });
    });
    if (cc.subclass) {
      const g = c.name + ' — ' + cc.subclass;
      FEATURE_LIB.forEach(e => {
        if (e.g === g && num(e.l) <= cc.level && notPoolOnly(e))
          out.push({
            key: ['sub', cc.classId, cc.subclass, e.n].join(GRANT_SEP),
            ent: e,
            lib: 'feature',
            source: {
              kind: 'subclass',
              classId: cc.classId,
              className: g,
              subclassName: cc.subclass,
            },
          });
      });
    }
  }
  const ri = raceInfo();
  if (ri) {
    const g = ri.r.name;
    RACE_LIB.forEach(e => {
      if (e.g === g && num(e.l || 1) <= L && notPoolOnly(e) && heritageHas(e.n, ri.sub))
        out.push({
          key: ['race', g, e.n].join(GRANT_SEP),
          ent: e,
          lib: 'race',
          source: {
            kind: 'race',
            raceName: g,
          },
        });
    });
  }
  const bg = BACKGROUNDS[S.backgroundId];
  if (bg) {
    BACKGROUND_LIB.forEach(e => {
      if (e.g === bg.name && !e.optional)
        out.push({
          key: ['background', bg.name, e.n].join(GRANT_SEP),
          ent: e,
          lib: 'background',
          source: {
            kind: 'background',
            backgroundName: bg.name,
          },
        });
    });
  }
  return out;
}
/** The optional class features (Tasha's Cauldron) that open at this very level: the table decides about them. */
export function optionalPlan(classId: string, level: number, subclass = ''): Grant[] {
  const c = CLASSES[classId];
  if (!c) return [];
  const sub = subclass ? `${c.name} — ${subclass}` : '';
  return FEATURE_LIB.filter(e => e.optional && num(e.l) === level && (e.g === c.name || e.g === sub)).map(e => {
    const own = e.g === c.name;
    return {
      key: (own ? ['class', classId, e.n] : ['sub', classId, subclass, e.n]).join(GRANT_SEP),
      ent: e,
      lib: 'feature',
      source: own
        ? { kind: 'class', classId, className: c.name }
        : { kind: 'subclass', classId, className: sub, subclassName: subclass },
    };
  });
}
export function grantLibEntry(key: string) {
  const parts = String(key).split(GRANT_SEP),
    name = parts[parts.length - 1];
  // The row of that very group first: some names are used by more than one (Expertise, Channel Divinity…).
  const own = cardOrigin({ title: name, desc: '', fx: [], source: { kind: '', grantKey: key } });
  if (own) return libRow(own.g, own.n);
  const lib = parts[0] === 'race' ? RACE_LIB : parts[0] === 'background' ? BACKGROUND_LIB : FEATURE_LIB;
  return lib.find(e => e.n === name);
}
// "Still exactly what the library handed you" — safe to remove without losing anyone's work.
export function featureIsPristine(f: Feature) {
  if (!f.source?.grantKey || !cardOrigin(f)) return false;
  // A condition or a listing set on Combat is the player's writing too.
  return !cardEdits(f).length && !num(f.usesUsed) && !f.combatEdited && !f.cond && !f.actionTypes?.length;
}
/** A maneuver, invocation, fighting style or optional feature the player picked: theirs for as long as they still have what offered it. */
function pickStands(key: string) {
  const [kind, owner, sub] = key.split(GRANT_SEP);
  const ent = grantLibEntry(key);
  if (!ent || !(ent.optional || (ent.pool && !ent.pickCap))) return false;
  if (kind === 'race') return raceInfo()?.r.name === owner;
  return charClasses().some(c => c.classId === owner && (kind === 'class' || c.subclass === sub));
}
/** `keep`: only add. A card the build no longer gives stays, unlinked: opening a sheet never takes a card away. */
export function syncGrantedFeatures(keep = false) {
  if (!S.autoGrant) return;
  const plan = grantedPlan();
  const want = new Set(plan.map(p => p.key));
  S.features = S.features.filter(f => {
    const k = f.source && f.source.grantKey;
    if (!k || want.has(k) || pickStands(k)) return true;
    if (!keep && featureIsPristine(f)) {
      dropLibSpells(grantLibEntry(k));
      return false;
    }
    delete f.source!.grantKey; // edited — keep the card, just stop managing it
    return true;
  });
  const have = new Set(S.features.map(f => (f.source || {}).grantKey).filter(Boolean));
  let added = 0;
  plan.forEach(p => {
    if (have.has(p.key)) return;
    // Already added by hand from the search box, untouched since? Adopt that card instead of
    // stacking a twin. Only counts as "untouched" when title AND description still exactly match
    // the library — a card the player has edited is their own customized thing now, not a stand-in
    // for the granted one, so it's left alone and a fresh copy is added alongside it instead.
    const dup = S.features.find(
      f =>
        !(f.source && f.source.grantKey) &&
        isLibraryName(p.ent.g, p.ent.n, f.title) &&
        isLibraryText(p.ent.g, p.ent.n, f.desc || ''),
    );
    if (dup) {
      dup.source = {
        ...(dup.source || {}),
        ...p.source,
        grantKey: p.key,
      };
      return;
    }
    const f =
      p.lib === 'race'
        ? raceEntryToFeature(p.ent, p.source)
        : p.lib === 'background'
          ? backgroundEntryToFeature(p.ent, p.source)
          : libEntryToFeature(p.ent, p.source);
    f.source!.grantKey = p.key;
    S.features.push(f);
    grantLibSpells(p.ent);
    added++;
  });
  // defaultState() seeds one blank feature row; once real cards land it's just an empty box at
  // the top of the list. Only swept when something was actually granted, so a blank row you just
  // added yourself on the Features tab isn't yanked out from under you.
  if (added)
    S.features = S.features.filter(f => (f.title || '').trim() || (f.desc || '').trim() || (f.fx || []).length);
}
// One-tap add/remove for a single grantedPlan() entry — used by the Level Up modal so a single
// new feature (or a single chosen Battle Master maneuver) can be added without needing
// S.autoGrant switched on. Links onto an existing same-titled card only when it's untouched
// (title AND description still exactly match the library — same test as featureIsPristine's
// "still exactly what the library handed you"); this app is built around letting the player
// customize everything, so a card they've edited — even just the description — is their own
// thing now, and "+ Add" here adds a fresh independent copy alongside it instead of silently
// claiming it.
export function quickAddFeature(ent: LibEntry, source: FeatureSource, key: string, lib?: string | undefined) {
  const have = S.features.find(f => (f.source || {}).grantKey === key);
  if (have) return have;
  const dup = S.features.find(
    f =>
      !(f.source && f.source.grantKey) &&
      isLibraryName(ent.g, ent.n, f.title) &&
      isLibraryText(ent.g, ent.n, f.desc || ''),
  );
  if (dup) {
    dup.source = {
      ...(dup.source || {}),
      ...source,
      grantKey: key,
    };
    return dup;
  }
  const f =
    lib === 'race'
      ? raceEntryToFeature(ent, source)
      : lib === 'background'
        ? backgroundEntryToFeature(ent, source)
        : libEntryToFeature(ent, source);
  f.source!.grantKey = key;
  S.features.push(f);
  grantLibSpells(ent);
  // Same blank-seed-row sweep as syncGrantedFeatures — a real card just landed, so the empty row
  // defaultState() seeds every new sheet with is no longer "the only thing here", just clutter.
  S.features = S.features.filter(x => (x.title || '').trim() || (x.desc || '').trim() || (x.fx || []).length);
  return f;
}
export function quickRemoveFeature(key: string) {
  const idx = S.features.findIndex(f => (f.source || {}).grantKey === key);
  if (idx < 0) return;
  if (featureIsPristine(S.features[idx])) {
    S.features.splice(idx, 1);
    dropLibSpells(grantLibEntry(key));
  } else delete S.features[idx].source!.grantKey; // edited — keep the card, just stop managing it
}
// ----- "Choose N from a pool" features (Battle Master maneuvers, Fighting Style, Invocations,
// Totem Warrior's per-tier animal picks, Aasimar's Celestial Revelation, ... — same tags — `pool`
// on each option, `pool`+`pickCap` on the umbrella feature that introduces them — work for any
// class OR race feature with this shape, with no code changes here. Options can live in either
// FEATURE_LIB (class/subclass) or RACE_LIB (race/subrace), so both libs are searched.
export function poolOptions(poolId: string) {
  return FEATURE_LIB.filter(e => e.pool === poolId && !e.pickCap).concat(
    RACE_LIB.filter(e => e.pool === poolId && !e.pickCap),
  );
}
export function poolCapAt(ent: LibEntry, level: number) {
  if (!ent || !ent.pickCap) return 0;
  const at = Object.keys(ent.pickCap)
    .map(Number)
    .filter(L => L <= level);
  return at.length ? ent.pickCap[Math.max(...at)] : 0;
}
// Advisory only, per this app's existing philosophy (see subclassLevel's comment above) — this is
// a live readout of what's already on the Features tab, not an enforced/persisted selection, so
// there's nothing stopping a player from adding a 4th if their table allows it.
export function poolChosenCount(poolId: string) {
  const names = new Set(poolOptions(poolId).map(e => e.n));
  // What a feat brought (Martial Adept's maneuvers) is on top of the class's own number.
  return S.features.filter(f => names.has((f.title || '').trim()) && !f.source?.by).length;
}
// The umbrella entry (the one carrying `pickCap`) that introduces a given pool id — e.g. looking
// up "Fighting Style" from one of its "Archery"/"Dueling"/... options' `pool` tag.
export function poolUmbrella(poolId: string) {
  return FEATURE_LIB.find(e => e.pool === poolId && e.pickCap) || RACE_LIB.find(e => e.pool === poolId && e.pickCap);
}
// Base-class pool (Fighting Style, Metamagic, Invocations, Pact Boon), subclass pool (Battle
// Master maneuvers, Totem Warrior's animal picks), or race pool (Aasimar's Celestial Revelation) —
// same branches grantedPlan() already uses for ordinary features, so a pool option's grant
// key/source is tagged correctly instead of always assuming subclass.
export function poolSourceFor(ent: LibEntry): FeatureSource {
  // The class whose list it is: the base class by its name, or the class of a "Class — Sub" group
  // (multiclass: a Warlock invocation on a Paladin 6 / Warlock 3 is the Warlock's, not the Paladin's).
  // (A class joined in this very Level Up isn't on the sheet yet, but its list is still its own.)
  const id = classIdByName(ent.g || '');
  const own = id || S.classId;
  const c = CLASSES[own] || {};
  if (ent.g === c.name)
    return {
      kind: 'class',
      classId: own,
      className: c.name,
    };
  const ri = raceInfo();
  if (ri && ent.g === ri.r.name)
    return {
      kind: 'race',
      raceName: ent.g,
    };
  return {
    kind: 'subclass',
    classId: own,
    className: ent.g,
    subclassName: subclassOf(own) || S.subclass,
  };
}
// Same grant-key shape grantedPlan() uses per source kind, so a pool pick and an ordinary granted
// feature with the same name/source always resolve to the same key.
export function poolKeyFor(src: any, name: string) {
  if (src.kind === 'race') return ['race', src.raceName, name].join(GRANT_SEP);
  if (src.kind === 'class') return ['class', src.classId, name].join(GRANT_SEP);
  return ['sub', src.classId, src.subclassName, name].join(GRANT_SEP);
}
// Advisory-only prerequisite check for a pool option's optional `req` tag ({level:N} and/or
// {feature:'Exact Title'}) — never blocks tapping the chip, just greys it out with a reason, per
// this app's existing "annotate, don't block" philosophy (see subclassLevel's comment above).
export function poolOptionEligible(o: LibEntry) {
  const req = o.req;
  if (!req) return true;
  if (req.level != null && featureLevel(o) < num(req.level)) return false;
  if (req.feature && !S.features.some(f => (f.title || '').trim() === req.feature)) return false;
  return true;
}
export function poolOptionLockReason(o: LibEntry) {
  const req = o.req || {};
  if (req.level != null && featureLevel(o) < num(req.level)) return `usually taken at level ${req.level}+`;
  if (req.feature) return `usually requires ${req.feature}`;
  return 'an unusual pick for your build';
}
