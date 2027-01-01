// Shapes of the saved character (the `S` object) and of the game-data tables.
// The saved JSON is a public format: players keep exported files on disk, so fields
// may be added here but never renamed or removed without a migration.

/** One mechanical effect carried by a feature (see rules/effects.ts). */
export interface Effect {
  t: string; // stat | skill | save | savenote | statformula | note | statnote | dmg | atknote | resist | attack | acbase
  // | savebonus | halfprof | immune | move | hit (a bonus to the attack roll, with the same filters as dmg)
  stat?: string;
  n?: number | string;
  skills?: string[];
  /** Pre-`skills` format: a single key. */
  skill?: string;
  grant?: string;
  ab?: string;
  kind?: string;
  cond?: string;
  label?: string;
  text?: string;
  /** Counts only in this armor: 'armor', 'no-armor', 'no-armor-shield' (Monk) or 'no-heavy' (Fast Movement). */
  needs?: 'armor' | 'no-armor' | 'no-armor-shield' | 'no-heavy' | 'light';
  /** The amount is never less than this (Aura of Protection: at least +1). */
  min?: number;
  /** halfprof: only checks with these abilities (all without it), and rounded up (Remarkable Athlete). */
  abs?: string[];
  up?: boolean;
  /** The feature's drawback (a mutagen's side effect). */
  side?: boolean;
  /** Level table [[fromLevel, amount], …]. A dmg effect's table may hold dice ('1d6') instead. */
  lv?: (number | string)[][];
  /** dmg: extra dice rolled with the damage ('1d6'). attack: the attack's damage ('2d6+3'). */
  dice?: string;
  /** dmg / attack: damage type. */
  type?: string;
  /** hit / dmg / atknote: only melee weapon attacks. */
  melee?: boolean;
  /** hit / dmg / atknote: only ranged weapons (Archery); only a melee weapon held in one hand (Dueling); only a weapon
   *  that can be thrown, and only when it is (Thrown Weapon Fighting). */
  ranged?: boolean;
  onehand?: boolean;
  thrown?: boolean;
  /** dmg: once per turn (Divine Fury's first hit) — shown on the attack, not added to every swing. */
  once?: boolean;
  /** resist: damage types ('bludgeoning', …, or 'all-but:psychic'). immune: damage types and conditions ('poisoned'). */
  types?: string[];
  /** attack: the attack's name. */
  name?: string;
  /** attack: fixed to-hit bonus. Without it: proficiency + the `ab` modifier ('best' = the better of STR/DEX). */
  hit?: number;
  /** attack: reach / range text. */
  reach?: string;
}
export interface LiveEffect extends Effect {
  src: string;
  on: boolean;
  /** The level its feature's numbers read: its class's level (multiclass), else the character level. */
  lvl?: number;
}

/** Something the player decides once, on the card (Resilient's ability, Skilled's skills), and what it then does. */
export interface LibChoice {
  /** What is chosen; the pick is stored under it, so it is unique on its card and must not change. */
  label: string;
  kind: 'ab' | 'skill' | 'opt' | 'spell' | 'row';
  /** How many (1 without it). */
  n?: number;
  /** Only these abilities or skills are offered (all without it). */
  of?: string[];
  /** 'opt': what is offered. 'skill': offered besides the skills ('a tool'). */
  opts?: string[];
  /** The class level it is first made at (a Rogue's second Expertise: 6). */
  from?: number;
  /** What each pick does; `$` stands for it. */
  fx?: Effect[];
  /** On a card with a switch: this pick counts while it is off too (a feat's +1 beside an aura it lets you switch on). */
  always?: boolean;
  /** 'ab': it is also what the card's own spells are cast with. */
  cast?: boolean;
  /** 'spell': which are offered: of this level, on these classes' lists (or the list of the class picked under another
   *  label), of these schools (letters, as in the spell index), rituals only. `of` names them outright. */
  lv?: number;
  lists?: string[];
  listFrom?: string;
  schools?: string[];
  ritual?: boolean;
  /** Only spells with an attack roll (Spell Sniper). */
  attack?: boolean;
  /** 'spell': how the picked one is cast (without a slot, n times a rest). */
  give?: Omit<LibSpell, 's'>;
  /** 'row': the pool whose option is picked and becomes a card of its own (a maneuver for Martial Adept). Without a
   *  pool it is a feat: one of those named in `of`, or any (a Variant Human's). */
  pool?: string;
}
export interface FeatureSource {
  kind: string;
  classId?: string;
  className?: string;
  subclassName?: string;
  raceName?: string;
  backgroundName?: string;
  asiLevel?: number;
  asiExtraId?: string;
  grantKey?: string;
  custom?: boolean;
  [k: string]: any;
}
export interface Feature {
  title: string;
  desc: string;
  fx: Effect[];
  combat?: boolean;
  combatEdited?: boolean;
  csShow?: boolean;
  actionType?: string;
  actionTypes?: string[];
  cond?: string;
  usesMax?: number;
  usesPer?: string;
  usesUsed?: number;
  usesScale?: string;
  usesScaleBonus?: number;
  levelAt?: number | string | null;
  source?: FeatureSource;
  toggle?: boolean;
  on?: boolean;
  sideOff?: boolean;
  toggleEnds?: string;
  /** How long it lasts once switched on, in rounds (Rage: 10); the Encounter Clock counts it down. */
  rounds?: number;
  /** The round it runs out, set when switched on during an encounter. */
  endsAt?: number;
  brewed?: boolean;
  /** Max uses from a level table [[fromLevel, uses], …]; -1 = unlimited. */
  usesLv?: number[][];
  /** Switching on spends this many of its own uses… */
  cost?: number;
  /** …or of the feature with this title (Wild Companion spends a Wild Shape use). */
  costFrom?: string;
  /** Its uses also pay for what costs that feature's (Martial Adept's die fuels maneuvers as Combat Superiority does). */
  fills?: string;
  /** While switched on, counts as this Combat condition being active ('raging'). */
  state?: string;
  /** Pick-one variants of a switchable feature; only the chosen one's effects count. */
  modes?: FeatureMode[];
  mode?: string;
  /** A number that climbs each time the feature is used and resets on a rest (Relentless Rage's DC). */
  step?: FeatureStep;
  stepAt?: number;
  /** Switching on opens the beast-form picker (Wild Shape). */
  form?: boolean;
  /** Temp HP formula granted when switched on (Symbiotic Entity: '4*LVL'). */
  onTempHp?: string;
  /** Library mechanics version this card was brought up to (see upgradeLibMechanics). */
  mechV?: number;
  /** The rest that recharges it, by level [[fromLevel, 'long' | 'short'], …] (Font of Inspiration). */
  usesPerLv?: (number | string)[][];
  /** A die that grows with level, shown on the card [[fromLevel, 'd6'], …] (Bardic Inspiration). */
  dieLv?: (number | string)[][];
  /** The cost is chosen each time from these amounts (Focused Aim 1–3 ki; Twinned Spell = spell level). */
  costOpts?: number[];
  /** Using it spends a spell slot of the player's choice; the dice it deals by slot level (Divine Smite). */
  slotDice?: SlotDice;
  /** Points ⇄ slots: what a slot of 1st, 2nd … level costs in this feature's uses (Flexible Casting). */
  slotConvert?: number[];
  /** Using it recovers spent spell slots (Arcane Recovery, Harness Divine Power). */
  slotRecover?: SlotRecover;
  /** Decisions made on the card, and what was picked under each one's label. */
  choices?: LibChoice[];
  chosen?: Record<string, string[]>;
  news?: RuleNews;
}
/** The card's rule was corrected in the library: what is offered, or what was replaced (rules/ruleNews.ts). */
export interface RuleNews {
  /** Library fields the corrected rule would change: offered beside what the card says, never applied by itself. */
  left: string[];
  /** What the card said before the new rule was taken, by card field (null = nothing). */
  was: Record<string, unknown>;
}
export interface SlotDice {
  /** Dice with a 1st-level slot ('2d8'). */
  dice: string;
  /** Dice added per slot level above 1st ('1d8'). */
  per: string;
  /** Most dice it can reach. */
  max: number;
  type?: string;
  /** One more die against these targets ('undead or fiend'), up to vsMax dice. */
  vs?: string;
  vsMax?: number;
}
export interface SlotRecover {
  /** Combined slot levels recovered — a formula ('(LVL+1)/2' = half your level, rounded up). */
  budget?: string;
  /** …or this many slots. */
  count?: number;
  /** Highest slot level it can recover (a number or a formula). */
  maxLv: number | string;
}
export interface FeatureMode {
  n: string;
  d?: string;
  fx: Effect[];
}
export interface FeatureStep {
  label: string;
  start: number;
  by: number;
  reset: string;
}
/** A creature shape the character can take (Wild Shape) — an SRD stat block or the player's own. */
export interface BeastAttack {
  n: string;
  hit: number | null;
  dmg: string;
  type: string;
  reach?: string;
  note?: string;
}
export interface BeastForm {
  n: string;
  cr: number;
  size: string;
  ac: number;
  hp: number;
  hpDice: string;
  speed: { walk?: number; climb?: number; swim?: number; fly?: number };
  str: number;
  dex: number;
  con: number;
  senses?: string;
  multi?: string;
  attacks: BeastAttack[];
  traits: string[];
  custom?: boolean;
}
/** One attack, action or trait of a monster. */
export interface MonsterAction {
  n: string;
  /** The full rules text. */
  d: string;
  /** Attack bonus. */
  hit?: number;
  /** Damage: dice and type. `alt` = instead of the first one (two-handed, at range); `save` = after its saving throw. */
  dmg?: { d: string; t: string; alt?: string | true; save?: true }[];
  /** Saving throw: DC and ability ('dex'). */
  dc?: [number, string];
  /** "Recharge 5–6", "1/Day". */
  use?: string;
}
/** A creature's full stat block (data/monsters.ts, and the DM's own). */
export interface Monster {
  id: string;
  n: string;
  size: string;
  type: string;
  sub?: string;
  /** Picture files in public/monster-art: "<art>.webp" and "<art>-face.webp". */
  art?: string;
  /** How far down the face is, in percent, for a strip cut across the picture (0 = at the top). */
  artY?: number;
  align?: string;
  cr: number;
  ac: number;
  acNote?: string;
  hp: number;
  hpDice?: string;
  speed: string;
  /** STR, DEX, CON, INT, WIS, CHA. */
  ab: number[];
  saves?: Record<string, number>;
  skills?: Record<string, number>;
  vuln?: string;
  resist?: string;
  immune?: string;
  condImmune?: string;
  senses?: string;
  lang?: string;
  traits?: MonsterAction[];
  actions: MonsterAction[];
  reactions?: MonsterAction[];
  legendary?: MonsterAction[];
  /** Made or changed by the DM. */
  custom?: boolean;
}
/** The form the character is in right now — a copy, so a later data edit never changes a saved sheet. */
export interface ShapeState {
  form: BeastForm | null;
  hp: number;
  /** Title of the feature that put the character in this form. */
  by: string;
}

export interface Buff {
  name: string;
  n?: string;
  dice: string;
  flat: number;
  type: string;
  on?: boolean;
  conc?: boolean;
  rolled?: string;
}
export interface Attack {
  name: string;
  weapon: string;
  die: string;
  dmgStat: string;
  dmgType?: string;
  magic: number;
  miscAtk: number;
  miscDmg: number;
  rolled: string;
  buffs: Buff[];
  note?: string;
  cond?: string;
  legacyNote?: string;
  actionType?: string;
  actionTypes?: string[];
  [legacy: string]: any;
}
export interface Item {
  name: string;
  qty: string;
  type: string;
  desc: string;
  combat: boolean;
  att: boolean;
  wt?: number;
  price?: string;
  cond?: string;
  actionType?: string;
  actionTypes?: string[];
}
export interface Spell {
  name: string;
  prep: boolean;
  meta: string;
  desc: string;
  castTag: string;
  conc: boolean;
  ritual: boolean;
  dmg: string;
  dmgType: string;
  heal?: boolean;
  cond?: string;
  actionType?: string;
  actionTypes?: string[];
  /** Whose spell it is: a classId (its spellcasting ability sets the DC), or 'race' | 'feat' | 'item'. Absent = the main caster. */
  cls?: string;
  /** Spellcasting ability for this spell only (a racial spell cast with CHA). Wins over the class's. */
  ab?: string;
  /** Can be cast without a spell slot (racial, feat or item magic; Mystic Arcanum). */
  free?: FreeCast;
  /** grantKey of the feature that added it; the spell goes when that feature does, if untouched. */
  grant?: string;
  /** Always prepared or known, and not counted: the subclass (library group) that gives it, or 'own' when the player says so. */
  always?: string;
}
/** Casting a spell without a slot: n times per rest, or at will. */
export interface FreeCast {
  n: number;
  per: 'long' | 'short' | 'will';
  used: number;
  /** The level it is cast at (Tiefling Hellish Rebuke: 2nd). Absent = the spell's own level. */
  lv?: number;
  /** Only this way — the spell isn't known through a class, so no slot can be spent on it. */
  noSlot?: boolean;
}
export interface SpellLevel {
  total: number;
  used: number;
  spells: Spell[];
}
export interface CustomCard {
  title: string;
  body: string;
  cond?: string;
  type?: string;
  actionType?: string;
  actionTypes?: string[];
  usesMax: number;
  usesUsed: number;
}
export interface Condition {
  id: string;
  name: string;
  key: string;
  dur: number | null;
  /** Exhaustion level (1–6). Absent = 1, written only once changed. */
  lvl?: number;
}
export interface PlanStep {
  key: string;
  name: string;
  type?: string;
  note?: string;
}
export interface TurnPlan {
  name: string;
  steps: PlanStep[];
}
export interface TempMod {
  id?: string;
  name?: string;
  to: string;
  kind: string;
  n?: number;
  dice?: string;
  ends?: string;
  on?: boolean;
  when?: string;
  src?: string;
  state?: string;
  own?: boolean;
}
export interface Note {
  title: string;
  body: string;
  tags: string[];
  session: string;
}
export interface AsiEntry {
  choice: string;
  a: string;
  b: string;
  feat: string;
  id?: string;
  label?: string;
}
export interface Equip {
  armor: string;
  armorMagic: number;
  shield: boolean;
  shieldMagic: number;
  acAuto: boolean;
  [slot: string]: any;
}
export interface Cockpit {
  hidden: string[];
  pins: string[];
  showAllSpells: boolean;
  showDeath: boolean;
  atkOpen: boolean;
  hiddenZones: string[];
  planCollapsed: boolean;
  quickRef: Record<string, boolean>;
}

/** A class beyond the first (multiclassing). The first class stays in classId/subclass. */
export interface ClassEntry {
  classId: string;
  level: number;
  subclass: string;
  /** The skill a Bard, Ranger or Rogue taken as a later class lets you pick (Skills tab). */
  skills?: string[];
  /** The player's own values over the class's defaults (Build ▸ Multiclass ▸ Customize). A custom class
   *  (classId 'custom-…', a DM's story class or homebrew) is defined entirely by these. */
  ov?: ClassOverrides;
}
/** A class row's values taken over from the class defaults. Absent = the class's own. */
export interface ClassOverrides {
  name?: string;
  hd?: number;
  /** Spellcasting progression: 'none' = doesn't cast. */
  cast?: 'none' | 'full' | 'half' | 'third' | 'pact';
  ab?: string;
  /** Saving throw proficiencies this class adds (a multiclass normally adds none). */
  saves?: string[];
}
/** Warlock Pact Magic slots: all of one level, back on a short rest. */
export interface PactPool {
  total: number;
  used: number;
  lv: number;
}
/** The whole sheet. Exactly what is stored in localStorage and in an exported file. */
export interface Character {
  name: string;
  classLevel: string;
  background: string;
  playerName: string;
  race: string;
  alignment: string;
  xp: string;
  inspiration: boolean;
  profBonus: number;
  classId: string;
  level: number;
  subclass: string;
  subclassClassId: string;
  raceId: string;
  subraceId: string;
  flexBonus: string[];
  asi: Record<string, AsiEntry>;
  asiExtra: AsiEntry[];
  backgroundId: string;
  buildOverride: Record<string, any>;
  autoGrant: boolean;
  buildCustomOpen: boolean;
  buildMigrated: boolean;
  abilities: Record<string, number>;
  tempAbility: Record<string, number>;
  saveProf: Record<string, boolean>;
  skills: Record<string, number>;
  classSkillPicks: string[];
  classSkillsMigrated: boolean;
  raceSkillPicks: Record<string, string[]>;
  raceSkillsMigrated: boolean;
  favSkills: string[];
  ovHidden: string[];
  ac: number;
  initiativeMisc: number;
  speed: string;
  vision: string;
  hpMax: number;
  hpCurrent: number;
  hpTemp: number;
  hdTotal: string;
  hd: string;
  hdUsed: number;
  deathS: boolean[];
  deathF: boolean[];
  stress: number;
  attacks: Attack[];
  atkNotes: string;
  equip: Equip;
  money: Record<string, number>;
  equipment: Item[];
  treasure: string;
  features: Feature[];
  profLang: string;
  languages: string[];
  otherProfs: string[];
  featuresLocked: boolean;
  featuresView: string;
  spellClass: string;
  spellAbility: string;
  spellsLocked: boolean;
  /** The spells as a book or a deck of cards (new design); written only once it is chosen. */
  spellsView?: 'book' | 'deck';
  spellLevels: SpellLevel[];
  eqTab: string;
  /** The pack as a table; written only once it is chosen. */
  eqView?: 'cards' | 'table';
  /** How the skills are shown (new design); written only once it is chosen. */
  skillsView?: 'list' | 'tiles' | 'icons';
  invEqOpen: boolean;
  customCards: CustomCard[];
  states: Condition[];
  /** `endsAt`: the round the spell runs out, when cast during an encounter. */
  concentration: { name: string; endsAt?: number } | null;
  turnPlans: TurnPlan[];
  turnPlanIdx: number;
  cockpit: Cockpit;
  portrait: string;
  art: { cls: string; race: string };
  tempMods: TempMod[];
  age: string;
  height: string;
  weight: string;
  eyes: string;
  skin: string;
  hair: string;
  personality: string;
  ideals: string;
  bonds: string;
  flaws: string;
  goals: string;
  secrets: string;
  allies: string;
  factionName: string;
  backstory: string;
  notes: Note[];
  /** Wild Shape forms the player defined. Written only once one is added. */
  forms?: BeastForm[];
  /** The form the character is in. Written only once a form is first taken. */
  shape?: ShapeState;
  /** Encounter Clock: the round and the rolled initiative. Written only while an encounter runs. */
  /** `dm`: the clock follows a DM's fight: which one, and how many of its turns are counted (features/combat/follow.ts). */
  encounter?: { round: number; init: number; dm?: { f: string; r: number } } | null;
  /** Classes beyond the first. Written only once a second class is added. level stays the TOTAL character level. */
  multiclass?: ClassEntry[];
  /** Pact Magic slots, kept apart from spellLevels. Written only for a sheet with Warlock levels. */
  pact?: PactPool;
  /** Flat bonuses to a casting class's spell save DC and attack (a Rod of the Pact Keeper, a DM's boon), by
   *  classId; 'other' = racial / feat / item magic. Written only once set. */
  spellMods?: Record<string, { dc?: number; atk?: number }>;
  /** Spent hit dice of other sizes than the first class's (whose spent count stays in hdUsed), by die ('d6'). */
  hdSpent?: Record<string, number>;
  featureLevelsMigrated?: boolean;
  raceTraitSplitsMigrated?: boolean;
  /** The rules library version the cards were brought up to (rules/libUpdate.ts). */
  libV?: number;
  [k: string]: any;
}

// ---------- Game data ----------
export interface ClassDef {
  name: string;
  hd: number;
  saves: string[];
  cast?: string;
  halfUp?: boolean;
  ab?: string;
}
export interface SubraceDef {
  name: string;
  bonus?: Record<string, number>;
  speed?: number;
  dark?: number;
  flex?: number;
  /** Its scores replace the race's (its fixed ones and any free pick) instead of adding to them. */
  own?: boolean;
  flexBy?: number[];
  /** As a race's: +2 to one score and +1 to another, or three +1s. */
  motm?: boolean;
  /** Another way to move, instead of the race's; '' = none. */
  move?: string;
  /** Traits of the race this one doesn't have (it replaces them), by row name. */
  drops?: string[];
}
/** A race's own printing, when only variants have a name, is the subrace with the empty id: no save changes. */
export interface RaceDef {
  name: string;
  group: string;
  speed: number;
  bonus?: Record<string, number>;
  dark?: number;
  subs?: Record<string, SubraceDef>;
  flex?: number;
  /** Free picks of other sizes than +1 each: Custom Lineage's single +2 is [2]. */
  flexBy?: number[];
  motm?: boolean;
  move?: string;
}
export interface BackgroundDef {
  name: string;
  skills: string[];
  tools: string[];
  languages: number;
  /** Said instead of "+N languages of your choice" where the choice isn't free. */
  languageNote?: string;
  gold: number;
  silver?: number;
  equipment: { items: [string, number][]; packs: string[] };
  featureName: string;
  flavor: string;
  skillNote?: string;
}
/** A FEATURE_LIB / RACE_LIB / BACKGROUND_LIB row. */
/** A spell a library feature gives (racial magic, a feat's spell): added to the Spells tab with it. */
export interface LibSpell {
  /** Spell name, exactly as in the spell index. */
  s: string;
  /** Cast as a spell of this level (Tiefling Hellish Rebuke: 2nd). */
  lv?: number;
  /** Uses before a rest (default 1); per: 'long' (default) | 'short' | 'will' (at will — and every cantrip) | 'slot' (known, slots only). */
  n?: number;
  per?: 'long' | 'short' | 'will' | 'slot';
  /** Spellcasting ability for it. */
  ab?: string;
  /** Only this way: no slot can be spent on it. */
  noSlot?: boolean;
}
export interface LibEntry {
  n: string;
  g: string;
  d: string;
  l?: number;
  /** Spells the feature gives, cast as its text says (see LibSpell). */
  spells?: LibSpell[];
  fx?: Effect[];
  combat?: boolean;
  actionType?: string;
  usesMax?: number;
  usesPer?: string;
  usesScale?: string;
  usesScaleBonus?: number;
  pool?: string;
  poolLabel?: string;
  pickCap?: Record<number, number>;
  req?: { level?: number; feature?: string };
  toggle?: boolean;
  ends?: string;
  /** Duration in rounds once switched on (see Feature.rounds). */
  rounds?: number;
  usesLv?: number[][];
  cost?: number;
  costFrom?: string;
  fills?: string;
  /** Spells it adds to the lists of the character's classes (a dragonmark, a Ravnica guild): not given, only learnable. */
  adds?: string[];
  /** The uses are those of the spell it gives: once that is on the Spells tab, only the spell counts them. */
  spellUses?: boolean;
  state?: string;
  modes?: FeatureMode[];
  step?: FeatureStep;
  form?: boolean;
  onTempHp?: string;
  usesPerLv?: (number | string)[][];
  dieLv?: (number | string)[][];
  costOpts?: number[];
  slotDice?: SlotDice;
  slotConvert?: number[];
  slotRecover?: SlotRecover;
  choices?: LibChoice[];
  /** An optional class feature (Tasha's): offered, never added by itself. */
  optional?: boolean;
}
export interface SpellDef {
  n: string;
  lv: number;
  sc: string;
  t: string;
  rg: string;
  du: string;
  cp: string;
  d?: string;
}
export interface WeaponDef {
  n: string;
  d: string;
  ty: string;
  light?: number;
  fin?: number;
  thrown?: string;
  h2?: number;
  ver?: string;
  rng?: string;
  loading?: number;
  reach?: number;
  heavy?: number;
  special?: string;
}
export interface ArmorDef {
  n: string;
  base: number;
  dex: number;
  sd?: number;
  str?: number;
}
export interface GearDef {
  n: string;
  t: string;
  d: string;
  q: number;
  cb: boolean;
}
export interface PackDef {
  n: string;
  price: string;
  items: [string, number][];
}
export interface SkillChoice {
  count: number;
  options: string[];
}
export interface NamedEntry {
  n: string;
  g: string;
  d?: string;
}

/** One card of Combat's "Do Something" grid. */
export interface CockpitCard {
  key: string;
  kind: string; // atk | sp | ft | cc | it
  name: string;
  types: string[];
  type: string;
  cond: string;
  zone: string;
  i: number;
  L: number;
  gi: number;
  conc?: boolean;
  isFeat?: boolean;
  out?: boolean;
  pin: boolean;
}
