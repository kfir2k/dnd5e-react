import { CLASS_SKILL_CHOICES, SKILLS } from '../data/classes-races';
import { WEAPONS } from '../data/equipment';
import { FEATURE_LIB, RACE_LIB, RACE_SKILL_CHOICES } from '../data/libraries';
import { BUILD_FIELDS, bovBlank, bovHas } from '../rules/build';
import { pactFor } from '../rules/casting';
import { STATE_PRESETS } from '../rules/conditions';
import { fxSkillGrant, raceInfo } from '../rules/effects';
import { GRANT_SEP, grantLibEntry, raceTraitApplies } from '../rules/grants';
import type { Attack } from '../types';
import { genId, num } from '../util';
import { S } from './state';
// S.states used to be a flat array of free-text strings ("Raging", "Hidden"...); it's now an
// array of {id,name,key,dur} so conditions can carry an icon/blurb (via STATE_PRESETS) and an
// optional round-countdown. A string entry becomes an object here, matched case-insensitively
// against STATE_PRESETS so an old "Frightened" typed by hand quietly picks up its icon.
export function migrateStates() {
  if (!Array.isArray(S.states)) {
    S.states = [];
    return;
  }
  S.states = S.states.map((s: any) => {
    if (typeof s !== 'string') return s;
    const preset = STATE_PRESETS.find(p => p.name.toLowerCase() === s.trim().toLowerCase());
    return {
      id: genId('st'),
      name: s,
      key: preset ? preset.key : '',
      dur: null,
    };
  });
}
// Pact Magic used to sit in the ordinary slot rows: a Warlock 5's two 3rd-level slots were
// spellLevels[3].total = 2, so a short rest refilled every slot on the sheet. It is its own pool now
// (S.pact). A Warlock whose slots were never taken over by hand moves them across, spent ones included,
// and the ordinary rows go back to what Spellcasting grants (nothing, for a Warlock alone). A table set
// by hand stays exactly as typed — the pact pool is set to none for it (an override, so it shows ↺ and
// nothing is counted twice). Runs before migrateBuild, which would otherwise read the old pact slots as
// a hand-made change. Done once: afterwards S.pact or the override exists.
export function migratePactPool() {
  const p = pactFor();
  if (!p || S.pact || bovHas('pact')) return;
  if (!S.buildOverride || typeof S.buildOverride !== 'object') S.buildOverride = {};
  if (bovHas('slots')) {
    S.buildOverride.pact = [0, p.lv];
    return;
  }
  const row = S.spellLevels[p.lv];
  S.pact = { total: p.total, used: Math.min(num(row?.total) ? num(row.used) : 0, p.total), lv: p.lv };
  for (let L = 1; L <= 9; L++) {
    const lv = S.spellLevels[L];
    if (!lv) continue;
    lv.total = 0;
    lv.used = 0;
  }
}
export function migrateBuild() {
  if (!S.buildOverride || typeof S.buildOverride !== 'object') S.buildOverride = {};
  if (S.subclass && !S.subclassClassId) S.subclassClassId = S.classId;
  if (S.buildMigrated) return;
  S.buildMigrated = true;
  const authored = (S.features || []).some(f => (f.title || '').trim() || (f.desc || '').trim());
  if (!authored && !S.classId && !S.raceId) return; // brand-new sheet: nothing to preserve
  BUILD_FIELDS.forEach(f => {
    if (!f.avail()) return;
    const cur = f.get();
    if (bovBlank(cur)) return;
    if (JSON.stringify(cur) !== JSON.stringify(f.rules())) S.buildOverride[f.key] = cur;
  });
}
// Class skill *picks* (which proficient skills came from the class's "choose N" budget) is new
// bookkeeping — older saves have the proficiencies (S.skills) but no record of which ones were the
// class's choice vs. anything else. Backfilled once, best-effort: skills in the class's option list
// that are plain proficient (not expertise) and not already covered by a race/background/feat grant
// (so a grant elsewhere never gets miscredited as a class pick). Gated by classSkillsMigrated so it
// never re-fires and re-adds skills a player has since deliberately unpicked down to fewer than the max.
export function migrateClassSkillPicks() {
  if (S.classSkillsMigrated) return;
  S.classSkillsMigrated = true;
  if (!Array.isArray(S.classSkillPicks)) S.classSkillPicks = [];
  if (S.classSkillPicks.length) return; // already has picks (e.g. from the wizard) — nothing to backfill
  const spec = CLASS_SKILL_CHOICES[S.classId];
  if (!spec) return;
  SKILLS.forEach(([k]) => {
    if (S.classSkillPicks.length >= spec.count) return;
    if (spec.options.includes(k) && S.skills[k] === 1 && fxSkillGrant(k) === 0) S.classSkillPicks.push(k);
  });
}
// Same story one level down: a race trait's own "N skills of your choice" grant (RACE_SKILL_CHOICES)
// is new bookkeeping too. Backfilled once per matching trait, same heuristic as
// migrateClassSkillPicks() — and explicitly skips anything already claimed by a class pick, so a
// skill shared by both budgets (plausible given how much overlap class/race skill lists have)
// isn't double-credited as "chosen" in two places for one single proficiency.
export function migrateRaceSkillPicks() {
  if (S.raceSkillsMigrated) return;
  S.raceSkillsMigrated = true;
  if (!S.raceSkillPicks || typeof S.raceSkillPicks !== 'object') S.raceSkillPicks = {};
  const ri = raceInfo();
  if (!ri) return;
  const raceEntries = RACE_LIB.filter(
    e => e.g === ri.r.name && RACE_SKILL_CHOICES[e.n] && raceTraitApplies(e.n, (ri.sub && ri.sub.name) || ''),
  );
  raceEntries.forEach(e => {
    if (Array.isArray(S.raceSkillPicks[e.n]) && S.raceSkillPicks[e.n].length) return; // already has picks
    const rspec = RACE_SKILL_CHOICES[e.n],
      picks: string[] = [];
    SKILLS.forEach(([k]) => {
      if (picks.length >= rspec.count) return;
      if (!rspec.options.includes(k)) return;
      if ((S.classSkillPicks || []).includes(k)) return;
      if (S.skills[k] === 1 && fxSkillGrant(k) === 0) picks.push(k);
    });
    S.raceSkillPicks[e.n] = picks;
  });
}
// levelAt (when a feature was gained, used by the Features tab's "By Level" arrangement) is new
// bookkeeping — backfill once for saves written before it existed. Race/background traits are
// always level 1 (granted at creation, not gained later). Feats use the ASI slot they were linked
// to, if any. Class/subclass features get a best-effort name match against FEATURE_LIB to recover
// the level they unlock at. Anything left unmatched (hand-written features, no library hit) is
// left unset — it lands in "Along the Way" until the player sets one, same as any new custom entry.
export function migrateFeatureLevels() {
  if (S.featureLevelsMigrated) return;
  S.featureLevelsMigrated = true;
  (S.features || []).forEach(f => {
    if (f.levelAt !== undefined) return; // field already present (even if explicitly null) — leave it
    const kind = (f.source || {}).kind;
    if (kind === 'race' || kind === 'background') {
      f.levelAt = 1;
      return;
    }
    if (kind === 'feat') {
      f.levelAt = f.source!.asiLevel != null ? num(f.source!.asiLevel) : null;
      return;
    }
    if (kind === 'class' || kind === 'subclass') {
      const match = FEATURE_LIB.find(
        e => e.n === f.title && e.l != null && (f.source!.className ? e.g === f.source!.className : true),
      );
      f.levelAt = match ? num(match.l) : null;
      return;
    }
    f.levelAt = null;
  });
}
// "Infernal Legacy" (Tiefling) and "Drow Magic (Drow)" (Elf) used to be a single card whose
// description covered all three tiers at once (1st-level cantrip + 3rd-level spell + 5th-level
// spell); each is now three separate RACE_LIB entries so the 3rd/5th-level unlock actually shows
// up as its own "What You Gain" card at the level-up screen. The base entry keeps the same name,
// so an existing character's card is still linked (same grantKey) but its stored description is
// the old combined text — rewrite it to match the new cantrip-only entry so it stops showing
// stale "cast Hellish Rebuke/Darkness" text on what's now a 1st-level-only card. The two newly
// split higher-tier cards aren't created here — they're backfilled the normal way, either by
// syncGrantedFeatures() if S.autoGrant is on, or by the player adding them from Features search.
export function migrateRaceTraitSplits() {
  if (S.raceTraitSplitsMigrated) return;
  S.raceTraitSplitsMigrated = true;
  const splitKeys = [
    'race' + GRANT_SEP + 'Tiefling' + GRANT_SEP + 'Infernal Legacy',
    'race' + GRANT_SEP + 'Elf' + GRANT_SEP + 'Drow Magic (Drow)',
  ];
  (S.features || []).forEach(f => {
    const key = (f.source || {}).grantKey;
    if (!splitKeys.includes(key || '')) return;
    const ent = grantLibEntry(key!);
    if (ent && f.desc !== ent.d) f.desc = ent.d;
  });
}
// Notes predate tags/session (the Session Timeline layout) — backfill both on any older save
// so every note has a shape renderNotes() can rely on instead of scattering `||[]` everywhere.
export function migrateNotes() {
  S.notes = (S.notes || []).map(n => ({
    title: n.title || '',
    body: n.body || '',
    tags: n.tags || [],
    session: n.session || '',
  }));
}
// Attacks have gone through a few shapes across rebuilds of this panel. Fold every earlier shape
// into today's unified one (weapon:'longsword'|'custom', die, dmgStat, buffs[]) on load, so
// nothing a player already typed in gets silently dropped just because the schema changed again.
export function migrateAttacks() {
  // The weapon dropdown and the nickname field used to be separate, so a blank name relied on
  // the dropdown's own label to show what weapon it was. Now name is the only visible identity,
  // so any weapon-matched row with no name gets backfilled with the weapon's own name.
  S.attacks = (S.attacks || []).map((a: Attack): Attack => {
    if (a.weapon === 'custom' || (a.weapon && WEAPONS[a.weapon] && a.die !== undefined && a.buffs !== undefined)) {
      if (!a.name && WEAPONS[a.weapon]) a.name = WEAPONS[a.weapon].n;
      if (a.miscDmg === undefined) a.miscDmg = 0; // introduced after this row's shape already existed
      return a; // already today's shape
    }
    if (a.weapon !== undefined && WEAPONS[a.weapon]) {
      // v2 shape: smart weapon attack, damage riders instead of buffs (its "miscDmg" was a dice
      // string back then, not the numeric misc-damage field of today — fold it into a buff)
      const buffs = (a.riders || []).map((r: any) => ({
        name: '',
        dice: r.dice || '',
        flat: 0,
        type: r.type || '',
        on: true,
      }));
      if (a.miscDmg)
        buffs.push({
          name: '',
          dice: String(a.miscDmg).trim(),
          flat: 0,
          type: '',
          on: true,
        });
      return {
        name: a.name || WEAPONS[a.weapon].n,
        weapon: a.weapon,
        die: WEAPONS[a.weapon].d,
        dmgStat: 'auto',
        magic: num(a.magic),
        miscAtk: num(a.miscAtk),
        miscDmg: 0,
        rolled: '',
        buffs,
      };
    }
    // v1 shape: fully freeform {name,bonus,dmg}. Bonus/damage were single strings that can't be
    // safely split into stat/magic/buffs automatically, so keep them visible as a legacy note
    // instead of guessing — the player can rebuild the row properly using the new fields.
    const legacyNote = [a.bonus, a.dmg].filter(Boolean).join(' · ');
    const dieMatch = /(\d*d\d+)/.exec(a.dmg || '');
    return {
      name: a.name || 'Custom weapon',
      weapon: 'custom',
      die: dieMatch ? dieMatch[1] : '1d6',
      dmgStat: 'none',
      dmgType: '',
      magic: 0,
      miscAtk: 0,
      miscDmg: 0,
      rolled: '',
      buffs: [],
      legacyNote: legacyNote || undefined,
    };
  });
}
