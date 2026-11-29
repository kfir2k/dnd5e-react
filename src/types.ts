// Shapes of the saved character (the `S` object) and of the game-data tables.
// The saved JSON is a public format: players keep exported files on disk, so fields
// may be added here but never renamed or removed without a migration.

/** One mechanical effect carried by a feature (see rules/effects.ts). */
export interface Effect {
  t: string; // stat | skill | save | savenote | statformula | note | statnote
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
  /** The feature's drawback (a mutagen's side effect). */
  side?: boolean;
  /** Level table [[fromLevel, amount], …]. */
  lv?: number[][];
}
export interface LiveEffect extends Effect {
  src: string;
  on: boolean;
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
  brewed?: boolean;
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
  spellLevels: SpellLevel[];
  eqTab: string;
  invEqOpen: boolean;
  customCards: CustomCard[];
  states: Condition[];
  concentration: { name: string } | null;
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
  featureLevelsMigrated?: boolean;
  raceTraitSplitsMigrated?: boolean;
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
}
export interface RaceDef {
  name: string;
  group: string;
  speed: number;
  bonus?: Record<string, number>;
  dark?: number;
  subs?: Record<string, SubraceDef>;
  flex?: number;
  motm?: boolean;
  move?: string;
}
export interface BackgroundDef {
  name: string;
  skills: string[];
  tools: string[];
  languages: number;
  gold: number;
  silver?: number;
  equipment: { items: [string, number][]; packs: string[] };
  featureName: string;
  flavor: string;
  skillNote?: string;
}
/** A FEATURE_LIB / RACE_LIB / BACKGROUND_LIB row. */
export interface LibEntry {
  n: string;
  g: string;
  d: string;
  l?: number;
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
