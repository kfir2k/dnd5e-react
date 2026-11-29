import { observable } from 'mobx';
import { SKILLS } from '../data/classes-races';
import type { Character } from '../types';

// The one character on screen. S is a deep MobX observable: rules read it, handlers write it, and
// every observer component that read a changed field re-renders. It is never replaced, only refilled
// (replaceState), so imports of it stay valid across character switches.
export function defaultState(): Character {
  return {
    // Page 1 header
    name: '',
    classLevel: '',
    background: '',
    playerName: '',
    race: '',
    alignment: '',
    xp: '',
    inspiration: false,
    profBonus: 2,
    // Smart build (class/race presets)
    classId: '',
    level: 1,
    subclass: '',
    subclassClassId: '',
    raceId: '',
    subraceId: '',
    flexBonus: ['', ''],
    asi: {},
    asiExtra: [],
    backgroundId: '',
    // Build-derived fields the player has taken manual control of (see BUILD_FIELDS). A key being
    // present at all means "hands off" — applyBuild still computes the rules value to show as a
    // reference, but writes yours. autoGrant mirrors class/subclass/race features into S.features;
    // off by default, because which features you actually want on the sheet is the player's call,
    // not something to decide for them the moment they tap a class.
    buildOverride: {},
    autoGrant: false,
    buildCustomOpen: false,
    buildMigrated: false,
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    // Temporary in-session penalty/bonus per ability (poison, ability drain, a buff spell…) —
    // folded straight into score()/amod() so every derived number (mod, saves, skills, attacks,
    // spell DC) stays correct without hand-editing the base score and having to remember to undo it.
    tempAbility: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 },
    saveProf: { str: false, dex: false, con: false, int: false, wis: false, cha: false },
    skills: Object.fromEntries(SKILLS.map(s => [s[0], 0])), // 0 none, 1 proficient, 2 expertise
    classSkillPicks: [], // which skills came from the class's "choose N" budget (see CLASS_SKILL_CHOICES)
    classSkillsMigrated: false, // true once the one-time backfill in migrateClassSkillPicks() has run
    raceSkillPicks: {}, // per race-trait "choose N" budget, keyed by RACE_LIB entry name (see RACE_SKILL_CHOICES)
    raceSkillsMigrated: false, // true once the one-time backfill in migrateRaceSkillPicks() has run
    favSkills: [], // skills pinned onto Overview's Trained Skills card despite 0 proficiency
    ovHidden: [], // trained/expertise skills the player has hidden from Overview's Trained Skills card
    // Combat
    ac: 10,
    initiativeMisc: 0,
    speed: '30 ft.',
    vision: 'None',
    hpMax: 10,
    hpCurrent: 10,
    hpTemp: 0,
    hdTotal: '',
    hd: '',
    hdUsed: 0,
    deathS: [false, false, false],
    deathF: [false, false, false],
    stress: 0, // homebrew: subtract this from every d20 roll while it's above 0 — tracked, not auto-applied
    attacks: [
      {
        name: 'Longsword',
        weapon: 'longsword',
        die: '1d8',
        dmgStat: 'auto',
        magic: 0,
        miscAtk: 0,
        miscDmg: 0,
        rolled: '',
        buffs: [],
      },
    ],
    atkNotes: '',
    // Inventory
    equip: {
      armor: 'none',
      armorMagic: 0,
      shield: false,
      shieldMagic: 0,
      acAuto: false,
      head: '',
      neck: '',
      cloak: '',
      hands: '',
      ring1: '',
      ring2: '',
      boots: '',
      mainhand: '',
      offhand: '',
    },
    money: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 },
    equipment: [],
    treasure: '',
    // Features
    features: [{ title: '', desc: '', fx: [], levelAt: null }],
    profLang: '',
    languages: [],
    otherProfs: [],
    featuresLocked: false,
    featuresView: 'source',
    // Spells (page 3): level 0 = cantrips
    spellClass: '',
    spellAbility: '',
    spellsLocked: false,
    spellLevels: Array.from({ length: 10 }, () => ({ total: 0, used: 0, spells: [] })),
    // Inventory UI: active pack chip, folded Equipped panel
    eqTab: 'ALL',
    invEqOpen: true,
    // Combat cockpit
    customCards: [],
    states: [],
    concentration: null,
    turnPlans: [{ name: 'Default', steps: [] }],
    turnPlanIdx: 0,
    cockpit: {
      hidden: [],
      pins: [],
      showAllSpells: false,
      showDeath: false,
      atkOpen: false,
      hiddenZones: [],
      planCollapsed: false,
      quickRef: { items: false, attacks: false, saves: false, skills: false },
    },
    // Page 2
    portrait: '',
    // Chosen art (Build tab swatches): cls '' | 'a' | 'b' (class scene), race '' | 'male' | 'female'.
    // '' = the original art. Picture only — nothing reads it for rules.
    art: { cls: '', race: '' },
    // Temporary effects on checks/saves (Skills tab) — see the Temporary effects block. [] = none.
    tempMods: [],
    age: '',
    height: '',
    weight: '',
    eyes: '',
    skin: '',
    hair: '',
    personality: '',
    ideals: '',
    bonds: '',
    flaws: '',
    goals: '',
    secrets: '',
    allies: '',
    factionName: '',
    backstory: '',
    notes: [{ title: 'Session notes', body: '', tags: [], session: '' }],
  };
}
export const S: Character = observable(defaultState());

/** Swap the whole sheet (load, switch, import, reset) without changing the identity of S. */
export function replaceState(next: Character) {
  for (const k of Object.keys(S)) delete S[k];
  Object.assign(S, next);
}
