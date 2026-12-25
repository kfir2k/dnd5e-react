import { autorun } from 'mobx';
import { ITEM_TYPES } from '../data/items';
import { spellDescDefault, spellMetaDefault, spellRulesCallout, spellTagsDefault } from '../data/spells';
import { computedBaseAC } from '../rules/attacks';
import { dropForeignSkillPicks, dropUnearnedAsi } from '../rules/build';
import { featureLevel } from '../rules/classes';
import { normalizeCockpit } from '../rules/cockpit';
import { fxStat, lvAt, usesLvValue, usesScaleValue } from '../rules/effects';
import { upgradeLibMechanics } from '../rules/features';
import { updateLibraryCards } from '../rules/libUpdate';
import { spellDmgTypeFromLabel } from '../rules/spells';
import { num } from '../util';
import {
  migrateAttacks,
  migrateBuild,
  migrateClassSkillPicks,
  migrateFeatureLevels,
  migrateNotes,
  migratePactPool,
  migrateRaceSkillPicks,
  migrateRaceTraitSplits,
  migrateStates,
} from './migrations';
import { S } from './state';

/** Every saved shape the app has ever written, normalised forward. Runs on each load. */
export function migrateAll() {
  migrateAttacks();
  migrateNotes();
  migratePactPool();
  migrateBuild();
  migrateClassSkillPicks();
  migrateRaceSkillPicks();
  migrateFeatureLevels();
  migrateStates();
  migrateRaceTraitSplits();
  normalize();
}

/** Fields older saves never had. Done once here so no renderer has to patch the sheet while drawing it. */
function normalize() {
  normalizeCockpit();
  S.asiExtra = S.asiExtra || [];
  S.asi = S.asi || {};
  dropUnearnedAsi();
  S.favSkills = S.favSkills || [];
  S.ovHidden = S.ovHidden || [];
  S.tempAbility = S.tempAbility || {};
  if (!Array.isArray(S.tempMods)) S.tempMods = [];
  if (!Array.isArray(S.classSkillPicks)) S.classSkillPicks = [];
  dropForeignSkillPicks();
  if (!S.raceSkillPicks || typeof S.raceSkillPicks !== 'object') S.raceSkillPicks = {};
  S.languages = S.languages || [];
  S.otherProfs = S.otherProfs || [];
  S.equipment = S.equipment || [];
  if (!S.eqTab) S.eqTab = 'ALL';
  // Rows saved before items had types.
  for (const e of S.equipment) {
    if (e.type == null) e.type = ITEM_TYPES[S.eqTab] ? S.eqTab : 'G';
    if (e.desc == null) e.desc = '';
    if (e.combat == null) e.combat = false;
    if (e.att == null) e.att = false;
  }
  for (const f of S.features) f.fx = f.fx || [];
  // The newer mechanics first, then corrections to what the library already said.
  upgradeLibMechanics();
  updateLibraryCards();
  // Older saves only stored {name,prep}; fill the editable fields from the spell index. From then on
  // every one of these is fully owned by the player.
  for (const lv of S.spellLevels)
    for (const sp of lv.spells) {
      if (sp.meta == null) sp.meta = spellMetaDefault(sp.name);
      if (sp.desc == null) sp.desc = spellDescDefault(sp.name);
      if (sp.castTag == null || sp.conc == null || sp.ritual == null) Object.assign(sp, spellTagsDefault(sp.name));
      if (sp.dmg == null) {
        const d = spellRulesCallout(sp.desc).damage;
        sp.dmg = d ? d.label : '';
      }
      // dmgType replaced the old heal boolean.
      if (sp.dmgType == null) {
        sp.dmgType = sp.heal ? 'heal' : spellDmgTypeFromLabel(sp.dmg);
        delete sp.heal;
      }
    }
}

/** Values the sheet stores but the rules own; kept in step with whatever they depend on. */
export function startDerived() {
  // Features whose uses-per-rest are tied to a stat rescale as that stat changes.
  autorun(() => {
    for (const f of S.features) {
      // A level table (Rages 2…6, unlimited at 20 — kept as 0 with the ∞ shown instead) wins over a stat scale.
      const lv = usesLvValue(f);
      const sv = lv != null ? Math.max(0, lv) : usesScaleValue(f.usesScale, f.usesScaleBonus, f);
      if (sv == null) continue;
      if (num(f.usesMax) !== sv) f.usesMax = sv;
      if (num(f.usesUsed) > sv) f.usesUsed = sv;
    }
  });
  // …and the rest that recharges them, where that changes with level (Font of Inspiration at 5th).
  autorun(() => {
    for (const f of S.features) {
      const per = lvAt(f.usesPerLv, featureLevel(f));
      if ((per === 'short' || per === 'long') && f.usesPer !== per) f.usesPer = per;
    }
  });
  // With Auto AC on, armor + DEX + shield + features drive the AC field.
  autorun(() => {
    if (S.equip?.acAuto) {
      const ac = computedBaseAC() + fxStat('ac');
      if (S.ac !== ac) S.ac = ac;
    }
  });
}
