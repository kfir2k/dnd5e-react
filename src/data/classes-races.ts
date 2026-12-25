import type { ClassDef, RaceDef, SkillChoice } from '../types';
// ---------- Constants ----------
export const ABILITIES: [string, string][] = [
  ['str','Strength'],['dex','Dexterity'],['con','Constitution'],
  ['int','Intelligence'],['wis','Wisdom'],['cha','Charisma']
];
export const SKILLS: [string, string, string][] = [
  ['acrobatics','Acrobatics','dex'],['animal','Animal Handling','wis'],
  ['arcana','Arcana','int'],['athletics','Athletics','str'],
  ['deception','Deception','cha'],['history','History','int'],
  ['insight','Insight','wis'],['intimidation','Intimidation','cha'],
  ['investigation','Investigation','int'],['medicine','Medicine','wis'],
  ['nature','Nature','int'],['perception','Perception','wis'],
  ['performance','Performance','cha'],['persuasion','Persuasion','cha'],
  ['religion','Religion','int'],['sleight','Sleight of Hand','dex'],
  ['stealth','Stealth','dex'],['survival','Survival','wis']
];
export const TABS: [string, string][] = [
  ['overview','Overview'],['build','Build'],['combat','Combat'],['skills','Skills'],
  ['spells','Spells'],['inventory','Inventory'],['features','Features'],
  ['character','Character'],['notes','Notes'],['bestiary','Bestiary']
];
export const STORE_KEY = 'dnd5e-binder-v1';

// ---------- 5e (2014 PHB) class data ----------
// hd = hit die size, saves = saving throw proficiencies,
// cast = 'full' | 'half' | 'pact', ab = spellcasting ability; halfUp = a half caster whose slots start at
// level 1 (Artificer: the full-caster table at ceil(level/2), level 1 included)
export const CLASSES: Record<string, ClassDef> = {
  artificer:{name:'Artificer',hd:8, saves:['con','int'],cast:'half',halfUp:true,ab:'int'},
  barbarian:{name:'Barbarian',hd:12,saves:['str','con']},
  bloodhunter:{name:'Blood Hunter',hd:10,saves:['dex','int']},
  bard:     {name:'Bard',     hd:8, saves:['dex','cha'],cast:'full',ab:'cha'},
  cleric:   {name:'Cleric',   hd:8, saves:['wis','cha'],cast:'full',ab:'wis'},
  druid:    {name:'Druid',    hd:8, saves:['int','wis'],cast:'full',ab:'wis'},
  fighter:  {name:'Fighter',  hd:10,saves:['str','con']},
  monk:     {name:'Monk',     hd:8, saves:['str','dex']},
  paladin:  {name:'Paladin',  hd:10,saves:['wis','cha'],cast:'half',ab:'cha'},
  ranger:   {name:'Ranger',   hd:10,saves:['str','dex'],cast:'half',ab:'wis'},
  rogue:    {name:'Rogue',    hd:8, saves:['dex','int']},
  sorcerer: {name:'Sorcerer', hd:6, saves:['con','cha'],cast:'full',ab:'cha'},
  warlock:  {name:'Warlock',  hd:8, saves:['wis','cha'],cast:'pact',ab:'cha'},
  wizard:   {name:'Wizard',   hd:6, saves:['int','wis'],cast:'full',ab:'int'}
};
// Which skills each class can choose its starting proficiencies from, and how many — the "choose N
// from this list" rule from the class's PHB proficiencies entry. Used both by the character-creation
// wizard (wizard.js) and by the Skills tab's live "Class Training" picker (app.js), so a player can
// revisit this choice at any time, not just once during creation.
export const CLASS_SKILL_CHOICES: Record<string, SkillChoice> ={
  barbarian:{count:2,options:['animal','athletics','intimidation','nature','perception','survival']},
  bard:{count:3,options:SKILLS.map(s=>s[0])},
  cleric:{count:2,options:['history','insight','medicine','persuasion','religion']},
  druid:{count:2,options:['arcana','animal','insight','medicine','nature','perception','religion','survival']},
  fighter:{count:2,options:['acrobatics','animal','athletics','history','insight','intimidation','perception','survival']},
  monk:{count:2,options:['acrobatics','athletics','history','insight','religion','stealth']},
  paladin:{count:2,options:['athletics','insight','intimidation','medicine','persuasion','religion']},
  ranger:{count:3,options:['animal','athletics','insight','investigation','nature','perception','stealth','survival']},
  rogue:{count:4,options:['acrobatics','athletics','deception','insight','intimidation','investigation','perception','performance','persuasion','sleight','stealth']},
  sorcerer:{count:2,options:['arcana','deception','insight','intimidation','persuasion','religion']},
  warlock:{count:2,options:['arcana','deception','history','intimidation','investigation','nature','religion']},
  wizard:{count:2,options:['arcana','history','insight','investigation','medicine','religion']},
  bloodhunter:{count:3,options:['acrobatics','arcana','athletics','history','insight','investigation','religion','survival']},
  artificer:{count:2,options:['arcana','history','investigation','medicine','nature','perception','sleight']},
};
// Flavor-color per class (the same elemental-accent language used everywhere else on the sheet)
// so the Build screen feels like it's forging a character instead of filling out a form.
// Filenames under icons/glyphs/ (monochrome game-icons.net silhouettes, CSS-masked via giView()
// in app.js) rather than emoji — see the credit line in the Settings tab for licensing.
export const CLASS_ICON: Record<string, string> ={artificer:'class-artificer.svg',barbarian:'class-barbarian.svg',bloodhunter:'class-bloodhunter.svg',bard:'class-bard.svg',
  cleric:'class-cleric.svg',druid:'class-druid.svg',fighter:'class-fighter.svg',monk:'class-monk.svg',
  paladin:'class-paladin.svg',ranger:'class-ranger.svg',rogue:'class-rogue.svg',sorcerer:'class-sorcerer.svg',
  warlock:'class-warlock.svg',wizard:'class-wizard.svg'};
export const CLASS_COLOR: Record<string, string> ={artificer:'#c98b4a',barbarian:'#c0524a',bloodhunter:'#9c2b3c',bard:'#d9599b',cleric:'#e3c15c',druid:'#7dc26a',
  fighter:'#8b98ab',monk:'#5fbfa0',paladin:'#c9a227',ranger:'#4f9e5c',rogue:'#6b6f8a',
  sorcerer:'#e0705a',warlock:'#8b5cc9',wizard:'#5aa9e0'};
// One-line character-select flavor text per class, shown beside the big portrait on the Build screen.
export const CLASS_FLAVOR: Record<string, string> ={
  artificer:'An inventor who treats magic as a craft — infusing everyday gear with power and building wonders out of tools, gears and spells.',
  barbarian:'Fury given form — she abandons defense for raw, unstoppable rage, striking hardest the closer death creeps.',
  bloodhunter:'A grim vigilante who trades their own blood for forbidden hemocraft magic, becoming something of a monster to hunt the monstrous.',
  bard:'A storyteller and spellsinger who turns wit, music and charm into magic that lifts allies and unravels foes.',
  cleric:'A conduit for divine power, channeling their god’s will into healing light or righteous judgment.',
  druid:'Keeper of the wild, shifting shape and bending nature itself to protect the balance of the world.',
  fighter:'A master of arms and tactics, trained to outlast and outfight anything the battlefield throws at them.',
  monk:'A disciplined martial artist who channels inner energy into strikes faster than the eye can follow.',
  paladin:'A sworn champion bound by sacred oath, wielding martial might and divine magic in equal measure.',
  ranger:'A hunter of the frontier, as deadly with a blade as with a bow, and never lost in hostile terrain.',
  rogue:'A shadow between heartbeats — precise, cunning, and lethal the moment an opening appears.',
  sorcerer:'Magic runs in their blood, wild and instinctive, reshaped on the fly to suit the moment’s need.',
  warlock:'Bound by pact to a power beyond mortal ken, trading service for magic that bends reality’s rules.',
  wizard:'A scholar of the arcane, wielding spells drawn from years of study and a mind as sharp as any blade.',
};
// Flavor-only power bars for the Build screen's stat readout (NOT mechanical stats) — derived from
// hit die size and casting progression so every class gets a value without hand-tuning 12 sets of
// numbers. Martial scales with hit die; Arcane scales with casting progression; Resilience blends
// hit die with a CON save (a real toughness signal 5e already encodes).
export const CAST_POWER: Record<string, number> ={undefined:8,full:100,half:70,pact:55};
export function classPowerBars(classId: string){
  const c=CLASSES[classId]; if(!c) return null;
  const hdScale=({6:35,8:55,10:75,12:100} as Record<number, number>)[c.hd]||55;
  const arcane=CAST_POWER[c.cast ?? 'undefined']||CAST_POWER['undefined'];
  const resilience=Math.round(hdScale*0.5+(c.saves.includes('con')?50:20));
  return [
    {label:'Martial',pct:hdScale},
    {label:'Arcane',pct:arcane},
    {label:'Resilience',pct:Math.min(100,resilience)},
  ];
}

// The PHB's own name for "subclass" varies by class — shown as the Level Up subclass-choice
// step's heading ("Choose Your Divine Domain"). wizard.js has its own narrower WIZ_SUBCLASS_LABEL
// (only the 3 classes that pick at level 1, for the creation wizard) — this is the full set, for
// every class, since a subclass pick can happen mid-level-up for the other 10.
export const SUBCLASS_TYPE_LABEL: Record<string, string> ={
  barbarian:'Primal Path', bard:'Bardic College', cleric:'Divine Domain', druid:'Druid Circle',
  fighter:'Martial Archetype', monk:'Monastic Tradition', paladin:'Sacred Oath',
  ranger:'Ranger Archetype', rogue:'Roguish Archetype', sorcerer:'Sorcerous Origin',
  warlock:'Otherworldly Patron', wizard:'Arcane Tradition', bloodhunter:'Blood Hunter Order',
  artificer:'Artificer Specialist'
};
// Full-caster spell slots by character level (index = level, values = slots for spell levels 1-9)
export const FULL_SLOTS: number[][] =[[],
  [2],[3],[4,2],[4,3],[4,3,2],[4,3,3],[4,3,3,1],[4,3,3,2],[4,3,3,3,1],[4,3,3,3,2],
  [4,3,3,3,2,1],[4,3,3,3,2,1],[4,3,3,3,2,1,1],[4,3,3,3,2,1,1],[4,3,3,3,2,1,1,1],
  [4,3,3,3,2,1,1,1],[4,3,3,3,2,1,1,1,1],[4,3,3,3,3,1,1,1,1],[4,3,3,3,3,2,1,1,1],[4,3,3,3,3,2,2,1,1]];
// ---------- Multiclassing (wikidot-cache/rules/multiclassing.md) ----------
// The SRD's Multiclassing Prerequisites table: every group must be met, a group is met by ANY of its
// [ability, minimum] pairs — Fighter is "Strength 13 or Dexterity 13", Monk "Dexterity 13 and Wisdom 13".
// Artificer from its own class page; Blood Hunter states none, so it has no entry.
export const MC_PREREQ: Record<string, [string, number][][]> = {
  bloodhunter: [[['int', 13]], [['str', 13], ['dex', 13]]],
  artificer:[[['int',13]]],
  barbarian:[[['str',13]]],
  bard:[[['cha',13]]],
  cleric:[[['wis',13]]],
  druid:[[['wis',13]]],
  fighter:[[['str',13],['dex',13]]],
  monk:[[['dex',13]],[['wis',13]]],
  paladin:[[['str',13]],[['cha',13]]],
  ranger:[[['dex',13]],[['wis',13]]],
  rogue:[[['dex',13]]],
  sorcerer:[[['cha',13]]],
  warlock:[[['cha',13]]],
  wizard:[[['int',13]]],
};
// The SRD's Multiclassing Proficiencies table: what a class grants when it is NOT your first class.
// profs = PROFICIENCIES names (added as chips); skill = how many skill picks it adds, from the class's
// own list (Bard: any skill); choice = a pick the player makes themselves (the Bard's instrument).
// Artificer's row is from secondary sources (see the cache file's notes).
export interface McProfs { profs: string[]; skill?: number; choice?: string }
const MC_ARMOR = ['Light Armor','Medium Armor','Shields'];
const MC_WEAPONS = ['Simple Weapons','Martial Weapons'];
export const MC_PROFS: Record<string, McProfs> = {
  artificer:{profs:[...MC_ARMOR,"Thieves' Tools","Tinker's Tools"]},
  barbarian:{profs:['Shields',...MC_WEAPONS]},
  bard:{profs:['Light Armor'],skill:1,choice:'one musical instrument of your choice'},
  cleric:{profs:MC_ARMOR},
  druid:{profs:MC_ARMOR},
  fighter:{profs:[...MC_ARMOR,...MC_WEAPONS]},
  monk:{profs:['Simple Weapons','Shortsword']},
  paladin:{profs:[...MC_ARMOR,...MC_WEAPONS]},
  ranger:{profs:[...MC_ARMOR,...MC_WEAPONS],skill:1},
  rogue:{profs:['Light Armor',"Thieves' Tools"],skill:1},
  sorcerer:{profs:[]},
  warlock:{profs:['Light Armor','Simple Weapons']},
  wizard:{profs:[]},
};
// One-third casters: the subclass, not the class, has Spellcasting (wikidot-cache/classes/subclasses/
// eldritch-knight.md, rogue-arcane-trickster.md). Slots are the full-caster table at ceil(level/3) from
// 3rd level; a multiclass adds a third of the class level, rounded down. cantrips/known: index = level − 1.
export interface ThirdCasterDef { sub: string; ab: string; cantrips: number[]; known: number[] }
const THIRD_KNOWN = [0,0,3,4,4,4,5,6,6,7,8,8,9,10,10,11,11,11,12,13];
export const THIRD_CASTERS: Record<string, ThirdCasterDef> = {
  fighter:{sub:'Eldritch Knight',ab:'int',cantrips:[0,0,2,2,2,2,2,2,2,3,3,3,3,3,3,3,3,3,3,3],known:THIRD_KNOWN},
  rogue:{sub:'Arcane Trickster',ab:'int',cantrips:[0,0,3,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4,4],known:THIRD_KNOWN},
};
// Warlock Pact Magic: a few slots, all at one spell level
export function pactSlots(l: number){
  const n = l<2?1 : l<11?2 : l<17?3 : 4;          // number of slots
  const sl = l<3?1 : l<5?2 : l<7?3 : l<9?4 : 5;   // slot level
  const a=[0,0,0,0,0,0,0,0,0]; a[sl-1]=n; return a;
}

// ---------- Race / lineage data (dnd5e.wikidot.com/lineage) ----------
// bonus = fixed ability bonuses; flex = number of free +1s (Half-Elf, Variant Human);
// motm = Monsters of the Multiverse lineage: player chooses +2 to one score and +1 to another, or three +1s;
// subs = subraces and other printings. The race itself is the first printing on its page; where only the others
// have a name it is the subrace with the empty id, so sheets from before keep it. `own` = its scores replace the
// race's, `drops` = traits it doesn't have or has in its own words (rows marked "(…)" with a word of its name).
// move = extra movement mode (fly/swim/climb), shown in the build note
// dark = darkvision range in feet (0/omitted = none); subrace "dark" overrides the race default
// (e.g. Drow get 120 instead of the base Elf's 60) — drives the Vitals "Darkvision" tile.
export const RACES: Record<string, RaceDef> = {
  // — Common —
  dwarf:{name:'Dwarf',group:'Common',speed:25,bonus:{con:2},dark:60,subs:{
    hill:{name:'Hill Dwarf',bonus:{wis:1}},
    mountain:{name:'Mountain Dwarf',bonus:{str:2}},
    warding:{name:'Mark of Warding Dwarf',bonus:{int:1}},
    kaladesh:{name:'Kaladesh Dwarf',bonus:{wis:1},drops:['Dwarven Combat Training','Tool Proficiency','Stonecunning']}}},
  elf:{name:'Elf',group:'Common',speed:30,bonus:{dex:2},dark:60,subs:{
    high:{name:'High Elf',bonus:{int:1}},
    wood:{name:'Wood Elf',bonus:{wis:1},speed:35},
    drow:{name:'Drow (Dark Elf)',bonus:{cha:1},dark:120},
    pallid:{name:'Pallid Elf',bonus:{wis:1}},
    shadow:{name:'Mark of Shadow Elf',bonus:{cha:1}},
    vahadar:{name:'Vahadar Elf',bonus:{wis:1}},
    tajuru:{name:'Tajuru Elf',own:true,bonus:{wis:2,cha:1}},
    joraga:{name:'Joraga Elf',own:true,bonus:{wis:2,dex:1},speed:35},
    muldaya:{name:'Mul Daya Elf',own:true,bonus:{wis:2,str:1},dark:120}}},
  halfling:{name:'Halfling',group:'Common',speed:25,bonus:{dex:2},subs:{
    lightfoot:{name:'Lightfoot Halfling',bonus:{cha:1}},
    stout:{name:'Stout Halfling',bonus:{con:1}},
    ghostwise:{name:'Ghostwise Halfling',bonus:{wis:1}},
    lotusden:{name:'Lotusden Halfling',bonus:{wis:1}},
    hospitality:{name:'Mark of Hospitality Halfling',bonus:{cha:1}},
    healing:{name:'Mark of Healing Halfling',bonus:{wis:1}}}},
  human:{name:'Human',group:'Common',speed:30,bonus:{},subs:{
    standard:{name:'Standard (+1 all)',bonus:{str:1,dex:1,con:1,int:1,wis:1,cha:1}},
    variant:{name:'Variant Human',bonus:{},flex:2},
    finding:{name:'Mark of Finding Human',own:true,bonus:{wis:2,con:1},dark:60},
    handling:{name:'Mark of Handling Human',own:true,bonus:{wis:2},flex:1},
    making:{name:'Mark of Making Human',own:true,bonus:{int:2},flex:1},
    passage:{name:'Mark of Passage Human',own:true,bonus:{dex:2},flex:1,speed:35},
    sentinel:{name:'Mark of Sentinel Human',own:true,bonus:{con:2,wis:1}},
    keldon:{name:'Keldon Human',own:true,bonus:{str:2,con:1}},
    kessig:{name:'Kessig Human',own:true,bonus:{dex:1,wis:1},speed:40},
    nephalia:{name:'Nephalia Human',own:true,bonus:{int:1,cha:1}},
    stensia:{name:'Stensia Human',own:true,bonus:{str:1,con:1}}}},
  dragonborn:{name:'Dragonborn',group:'Common',speed:30,bonus:{str:2,cha:1},subs:{
    '':{name:'Dragonborn'},
    draconblood:{name:'Draconblood Dragonborn',own:true,bonus:{int:2,cha:1},dark:60,drops:['Damage Resistance','Draconic Ancestry']},
    ravenite:{name:'Ravenite Dragonborn',own:true,bonus:{str:2,con:1},dark:60,drops:['Damage Resistance','Draconic Ancestry']},
    chromatic:{name:'Chromatic Dragonborn',own:true,drops:['Draconic Ancestry','Breath Weapon','Damage Resistance'],motm:true},
    metallic:{name:'Metallic Dragonborn',own:true,drops:['Draconic Ancestry','Breath Weapon','Damage Resistance'],motm:true},
    gem:{name:'Gem Dragonborn',own:true,drops:['Draconic Ancestry','Breath Weapon','Damage Resistance'],motm:true}}},
  gnome:{name:'Gnome',group:'Common',speed:25,bonus:{int:2},dark:60,subs:{
    forest:{name:'Forest Gnome',bonus:{dex:1}},
    rock:{name:'Rock Gnome',bonus:{con:1}},
    scribing:{name:'Mark of Scribing Gnome',bonus:{cha:1}}}},
  halfelf:{name:'Half-Elf',group:'Common',speed:30,bonus:{cha:2},flex:2,dark:60,subs:{
    '':{name:'Half-Elf'},
    detection:{name:'Mark of Detection Half-Elf',own:true,bonus:{wis:2},flex:1,drops:['Half-Elf Versatility','Skill Versatility','Elf Weapon Training','Cantrip','Fleet of Foot','Mask of the Wild','Drow Magic','Swim Speed']},
    storm:{name:'Mark of Storm Half-Elf',own:true,bonus:{cha:2,dex:1},drops:['Half-Elf Versatility','Skill Versatility','Elf Weapon Training','Cantrip','Fleet of Foot','Mask of the Wild','Drow Magic','Swim Speed']}}},
  halforc:{name:'Half-Orc',group:'Common',speed:30,bonus:{str:2,con:1},dark:60,subs:{
    '':{name:'Half-Orc'},
    finding:{name:'Mark of Finding Half-Orc',own:true,bonus:{wis:2,con:1},drops:['Menacing','Relentless Endurance','Savage Attacks']}}},
  tiefling:{name:'Tiefling',group:'Common',speed:30,bonus:{cha:2,int:1},dark:60,subs:{
    '':{name:'Tiefling'},
    baalzebul:{name:'Baalzebul Tiefling',own:true,bonus:{cha:2,int:1},drops:['Infernal Legacy','Infernal Legacy — Hellish Rebuke','Infernal Legacy — Darkness']},
    dispater:{name:'Dispater Tiefling',own:true,bonus:{cha:2,dex:1},drops:['Infernal Legacy','Infernal Legacy — Hellish Rebuke','Infernal Legacy — Darkness']},
    fierna:{name:'Fierna Tiefling',own:true,bonus:{cha:2,wis:1},drops:['Infernal Legacy','Infernal Legacy — Hellish Rebuke','Infernal Legacy — Darkness']},
    glasya:{name:'Glasya Tiefling',own:true,bonus:{cha:2,dex:1},drops:['Infernal Legacy','Infernal Legacy — Hellish Rebuke','Infernal Legacy — Darkness']},
    levistus:{name:'Levistus Tiefling',own:true,bonus:{cha:2,con:1},drops:['Infernal Legacy','Infernal Legacy — Hellish Rebuke','Infernal Legacy — Darkness']},
    mammon:{name:'Mammon Tiefling',own:true,bonus:{cha:2,int:1},drops:['Infernal Legacy','Infernal Legacy — Hellish Rebuke','Infernal Legacy — Darkness']},
    mephistopheles:{name:'Mephistopheles Tiefling',own:true,bonus:{cha:2,int:1},drops:['Infernal Legacy','Infernal Legacy — Hellish Rebuke','Infernal Legacy — Darkness']},
    zariel:{name:'Zariel Tiefling',own:true,bonus:{cha:2,str:1},drops:['Infernal Legacy','Infernal Legacy — Hellish Rebuke','Infernal Legacy — Darkness']},
    feral:{name:'Feral Tiefling',own:true,bonus:{dex:2,int:1}},
    devilstongue:{name:'Devil\'s Tongue Tiefling',drops:['Infernal Legacy','Infernal Legacy — Hellish Rebuke','Infernal Legacy — Darkness']},
    feraldevilstongue:{name:'Feral Devil\'s Tongue Tiefling',own:true,bonus:{dex:2,int:1},drops:['Infernal Legacy','Infernal Legacy — Hellish Rebuke','Infernal Legacy — Darkness']},
    hellfire:{name:'Hellfire Tiefling',drops:['Infernal Legacy — Hellish Rebuke']},
    feralhellfire:{name:'Feral Hellfire Tiefling',own:true,bonus:{dex:2,int:1},drops:['Infernal Legacy — Hellish Rebuke']},
    winged:{name:'Winged Tiefling',move:'fly 30 ft.',drops:['Infernal Legacy','Infernal Legacy — Hellish Rebuke','Infernal Legacy — Darkness']},
    feralwinged:{name:'Feral Winged Tiefling',own:true,bonus:{dex:2,int:1},move:'fly 30 ft.',drops:['Infernal Legacy','Infernal Legacy — Hellish Rebuke','Infernal Legacy — Darkness']}}},
  // — Exotic —
  aarakocra:{name:'Aarakocra',group:'Exotic',speed:30,motm:true,move:'fly = walking speed',subs:{
    '':{name:'Aarakocra'},
    ee:{name:'Aarakocra (Elemental Evil)',own:true,bonus:{dex:2,wis:1},speed:25,move:'fly 50 ft.',drops:['Flight','Talons','Wind Caller']}}},
  aasimar:{name:'Aasimar',group:'Exotic',speed:30,motm:true,dark:60,subs:{
    '':{name:'Aasimar'},
    protector:{name:'Protector Aasimar (Volo\'s)',own:true,bonus:{cha:2,wis:1},drops:['Healing Hands','Celestial Revelation','Necrotic Shroud','Radiant Consumption','Radiant Soul']},
    scourge:{name:'Scourge Aasimar (Volo\'s)',own:true,bonus:{cha:2,con:1},drops:['Healing Hands','Celestial Revelation','Necrotic Shroud','Radiant Consumption','Radiant Soul']},
    fallen:{name:'Fallen Aasimar (Volo\'s)',own:true,bonus:{cha:2,str:1},drops:['Healing Hands','Celestial Revelation','Necrotic Shroud','Radiant Consumption','Radiant Soul']}}},
  changeling:{name:'Changeling',group:'Exotic',speed:30,motm:true,subs:{
    '':{name:'Changeling'},
    eberron:{name:'Changeling (Eberron)',own:true,bonus:{cha:2},flex:1,drops:['Shapechanger','Changeling Instincts','Creature Type']}}},
  deepgnome:{name:'Deep Gnome',group:'Exotic',speed:30,motm:true,dark:120,subs:{
    '':{name:'Deep Gnome'},
    ee:{name:'Deep Gnome (Elemental Evil)',own:true,bonus:{int:2,dex:1},speed:25,drops:['Gift of the Svirfneblin — Disguise Self','Gift of the Svirfneblin — Nondetection','Gnomish Magic Resistance','Svirfneblin Camouflage']}}},
  duergar:{name:'Duergar',group:'Exotic',speed:30,motm:true,dark:120,subs:{
    '':{name:'Duergar'},
    scag:{name:'Duergar (Sword Coast)',own:true,bonus:{con:2,str:1},speed:25,drops:['Duergar Magic — Enlarge/Reduce','Duergar Magic — Invisibility','Dwarven Resilience','Psionic Fortitude']}}},
  eladrin:{name:'Eladrin',group:'Exotic',speed:30,motm:true,dark:60,subs:{
    '':{name:'Eladrin'},
    mtof:{name:'Eladrin (Mordenkainen\'s)',own:true,bonus:{dex:2,cha:1},drops:['Trance','Fey Step']}}},
  fairy:{name:'Fairy',group:'Exotic',speed:30,motm:true,move:'fly 30 ft.'},
  firbolg:{name:'Firbolg',group:'Exotic',speed:30,motm:true,subs:{
    '':{name:'Firbolg'},
    volo:{name:'Firbolg (Volo\'s)',own:true,bonus:{wis:2,str:1},drops:['Firbolg Magic','Firbolg Magic — Disguise Self','Hidden Step']}}},
  genasiair:{name:'Genasi (Air)',group:'Exotic',speed:35,motm:true,dark:60,subs:{
    '':{name:'Genasi (Air)'},
    ee:{name:'Air Genasi (Elemental Evil)',own:true,bonus:{con:2,dex:1},speed:30,dark:0,drops:['Darkvision','Lightning Resistance','Mingle with the Wind','Mingle with the Wind — Feather Fall','Mingle with the Wind — Levitate']}}},
  genasiearth:{name:'Genasi (Earth)',group:'Exotic',speed:30,motm:true,dark:60,subs:{
    '':{name:'Genasi (Earth)'},
    ee:{name:'Earth Genasi (Elemental Evil)',own:true,bonus:{con:2,str:1},dark:0,drops:['Darkvision','Earth Walk','Merge with Stone','Merge with Stone — Pass Without Trace']}}},
  genasifire:{name:'Genasi (Fire)',group:'Exotic',speed:30,motm:true,dark:60,subs:{
    '':{name:'Genasi (Fire)'},
    ee:{name:'Fire Genasi (Elemental Evil)',own:true,bonus:{con:2,int:1},drops:['Reach to the Blaze','Reach to the Blaze — Burning Hands','Reach to the Blaze — Flame Blade']}}},
  genasiwater:{name:'Genasi (Water)',group:'Exotic',speed:30,motm:true,move:'swim 30 ft.',dark:60,subs:{
    '':{name:'Genasi (Water)'},
    ee:{name:'Water Genasi (Elemental Evil)',own:true,bonus:{con:2,wis:1},dark:0,drops:['Darkvision','Call to the Wave','Call to the Wave — Create or Destroy Water','Call to the Wave — Water Walk']}}},
  githyanki:{name:'Githyanki',group:'Exotic',speed:30,motm:true,subs:{
    '':{name:'Githyanki'},
    mtof:{name:'Githyanki (Mordenkainen\'s)',own:true,bonus:{str:2,int:1},drops:['Astral Knowledge','Githyanki Psionics','Githyanki Psionics — Jump','Githyanki Psionics — Misty Step','Psychic Resilience']}}},
  githzerai:{name:'Githzerai',group:'Exotic',speed:30,motm:true,subs:{
    '':{name:'Githzerai'},
    mtof:{name:'Githzerai (Mordenkainen\'s)',own:true,bonus:{wis:2,int:1},drops:['Githzerai Psionics','Githzerai Psionics — Shield','Githzerai Psionics — Detect Thoughts','Psychic Resilience']}}},
  goliath:{name:'Goliath',group:'Exotic',speed:30,motm:true,subs:{
    '':{name:'Goliath'},
    ee:{name:'Goliath (Elemental Evil)',own:true,bonus:{str:2,con:1},drops:['Stone\'s Endurance']}}},
  hadozee:{name:'Hadozee',group:'Exotic',speed:30,motm:true,move:'climb = walking speed'},
  harengon:{name:'Harengon',group:'Exotic',speed:30,motm:true},
  kenku:{name:'Kenku',group:'Exotic',speed:30,motm:true,subs:{
    '':{name:'Kenku'},
    volos:{name:'Kenku (Volo\'s)',own:true,bonus:{dex:2,wis:1},drops:['Expert Duplication','Kenku Recall','Mimicry']}}},
  locathah:{name:'Locathah',group:'Exotic',speed:30,bonus:{str:2,dex:1},move:'swim 30 ft.'},
  owlin:{name:'Owlin',group:'Exotic',speed:30,motm:true,move:'fly = walking speed',dark:120},
  satyr:{name:'Satyr',group:'Exotic',speed:35,motm:true,subs:{
    '':{name:'Satyr'},
    theros:{name:'Satyr (Theros)',own:true,bonus:{cha:2,dex:1},drops:['Ram','Magic Resistance']}}},
  seaelf:{name:'Sea Elf',group:'Exotic',speed:30,motm:true,move:'swim 30 ft.',dark:60,subs:{
    '':{name:'Sea Elf'},
    mtof:{name:'Sea Elf (Mordenkainen\'s)',own:true,bonus:{dex:2,con:1},drops:['Fey Ancestry','Trance','Child of the Sea']}}},
  shadarkai:{name:'Shadar-Kai',group:'Exotic',speed:30,motm:true,dark:60,subs:{
    '':{name:'Shadar-Kai'},
    mtof:{name:'Shadar-Kai (Mordenkainen\'s)',own:true,bonus:{dex:2,con:1},drops:['Fey Ancestry','Trance','Blessing of the Raven Queen']}}},
  tabaxi:{name:'Tabaxi',group:'Exotic',speed:30,motm:true,move:'climb 30 ft.',dark:60,subs:{
    '':{name:'Tabaxi'},
    volos:{name:'Tabaxi (Volo\'s)',own:true,bonus:{dex:2,cha:1},move:'climb 20 ft.',drops:['Cat\'s Claws']}}},
  tortle:{name:'Tortle',group:'Exotic',speed:30,motm:true,subs:{
    '':{name:'Tortle'},
    package:{name:'Tortle (Tortle Package)',own:true,bonus:{str:2,wis:1},drops:['Claws','Natural Armor','Nature\'s Intuition']}}},
  triton:{name:'Triton',group:'Exotic',speed:30,motm:true,move:'swim 30 ft.',dark:60,subs:{
    '':{name:'Triton'},
    volos:{name:'Triton (Volo\'s)',own:true,bonus:{str:1,con:1,cha:1},drops:['Amphibious','Control Air and Water','Control Air and Water — Gust of Wind','Control Air and Water — Water Walk','Emissary of the Sea']}}},
  verdan:{name:'Verdan',group:'Exotic',speed:30,bonus:{cha:2,con:1}},
  // — Monstrous —
  bugbear:{name:'Bugbear',group:'Monstrous',speed:30,motm:true,dark:60,subs:{
    '':{name:'Bugbear'},
    volo:{name:'Bugbear (Volo\'s)',own:true,bonus:{str:2,dex:1},drops:['Fey Ancestry','Sneaky','Surprise Attack']}}},
  centaur:{name:'Centaur',group:'Monstrous',speed:40,motm:true,subs:{
    '':{name:'Centaur'},
    ravnica:{name:'Centaur (Ravnica)',own:true,bonus:{str:2,wis:1},drops:['Hooves']}}},
  goblin:{name:'Goblin',group:'Monstrous',speed:30,motm:true,dark:60,subs:{
    '':{name:'Goblin'},
    volo:{name:'Goblin (Volo\'s)',own:true,bonus:{dex:2,con:1},drops:['Fey Ancestry','Fury of the Small']},
    dankwood:{name:'Dankwood Goblin',own:true,bonus:{dex:2,wis:1},drops:['Fey Ancestry','Fury of the Small']},
    ixalan:{name:'Goblin (Ixalan)',own:true,bonus:{dex:2},speed:25,move:'climb 25 ft.',drops:['Fey Ancestry','Fury of the Small','Nimble Escape']},
    grotag:{name:'Grotag Goblin (Zendikar)',own:true,bonus:{con:2},speed:25,drops:['Fey Ancestry','Fury of the Small','Nimble Escape']},
    lavastep:{name:'Lavastep Goblin (Zendikar)',own:true,bonus:{con:2},speed:25,drops:['Fey Ancestry','Fury of the Small','Nimble Escape']},
    tuktuk:{name:'Tuktuk Goblin (Zendikar)',own:true,bonus:{con:2},speed:25,drops:['Fey Ancestry','Fury of the Small','Nimble Escape']}}},
  grung:{name:'Grung',group:'Monstrous',speed:25,bonus:{dex:2,con:1},move:'climb 25 ft.'},
  hobgoblin:{name:'Hobgoblin',group:'Monstrous',speed:30,motm:true,dark:60,subs:{
    '':{name:'Hobgoblin'},
    volos:{name:'Hobgoblin (Volo\'s)',own:true,bonus:{con:2,int:1},drops:['Fey Ancestry','Fey Gift','Fortune from the Many']}}},
  kobold:{name:'Kobold',group:'Monstrous',speed:30,motm:true,dark:60,subs:{
    '':{name:'Kobold'},
    volo:{name:'Kobold (Volo\'s)',own:true,bonus:{dex:2},drops:['Draconic Cry','Kobold Legacy','Craftiness','Defiance','Draconic Sorcery']}}},
  lizardfolk:{name:'Lizardfolk',group:'Monstrous',speed:30,motm:true,move:'swim 30 ft.',subs:{
    '':{name:'Lizardfolk'},
    volos:{name:'Lizardfolk (Volo\'s)',own:true,bonus:{con:2,wis:1},drops:['Bite','Swim Speed','Hungry Jaws','Hunter\'s Lore']}}},
  minotaur:{name:'Minotaur',group:'Monstrous',speed:30,motm:true,subs:{
    '':{name:'Minotaur'},
    ravnica:{name:'Minotaur (Ravnica)',own:true,bonus:{str:2,con:1},drops:['Labyrinthine Recall']},
    amonkhet:{name:'Minotaur (Amonkhet)',own:true,bonus:{str:2,con:1},drops:['Horns','Goring Rush','Hammering Horns','Labyrinthine Recall']}}},
  orc:{name:'Orc',group:'Monstrous',speed:30,motm:true,dark:60,subs:{
    '':{name:'Orc'},
    volo:{name:'Orc (Volo\'s)',own:true,bonus:{str:2,con:1},drops:['Adrenaline Rush','Relentless Endurance']},
    ixalan:{name:'Orc (Ixalan)',own:true,bonus:{str:2,con:1},drops:['Adrenaline Rush','Powerful Build']}}},
  shifter:{name:'Shifter',group:'Monstrous',speed:30,motm:true,dark:60,subs:{
    '':{name:'Shifter'},
    beasthide:{name:'Beasthide Shifter (Eberron)',own:true,bonus:{con:2,str:1},drops:['Bestial Instincts','Shifting']},
    longtooth:{name:'Longtooth Shifter (Eberron)',own:true,bonus:{str:2,dex:1},drops:['Bestial Instincts','Shifting']},
    swiftstride:{name:'Swiftstride Shifter (Eberron)',own:true,bonus:{dex:2,cha:1},drops:['Bestial Instincts','Shifting']},
    wildhunt:{name:'Wildhunt Shifter (Eberron)',own:true,bonus:{wis:2},drops:['Bestial Instincts','Shifting']}}},
  yuanti:{name:'Yuan-Ti',group:'Monstrous',speed:30,motm:true,dark:60,subs:{
    '':{name:'Yuan-Ti'},
    volos:{name:'Yuan-Ti (Volo\'s)',own:true,bonus:{cha:2,int:1},drops:['Serpentine Spellcasting','Serpentine Spellcasting — Suggestion','Magic Resistance','Poison Resilience']}}},
  kender:{name:'Kender',group:'Dragonlance',speed:30,motm:true},
  kalashtar:{name:'Kalashtar',group:'Eberron',speed:30,bonus:{wis:2,cha:1}},
  warforged:{name:'Warforged',group:'Eberron',speed:30,bonus:{con:2},flex:1},
  aetherborn:{name:'Aetherborn',group:'Plane Shift',speed:30,bonus:{cha:2},flex:2,dark:60},
  aven:{name:'Aven',group:'Plane Shift',speed:25,bonus:{dex:2},move:'fly 30 ft.',subs:{ibis:{name:'Ibis-Headed Aven',bonus:{int:1}},hawk:{name:'Hawk-Headed Aven',bonus:{wis:2}}}},
  khenra:{name:'Khenra',group:'Plane Shift',speed:35,bonus:{dex:2,str:1}},
  kor:{name:'Kor',group:'Plane Shift',speed:30,bonus:{dex:2,wis:1},move:'climb 30 ft.'},
  merfolk:{name:'Merfolk',group:'Plane Shift',speed:30,bonus:{cha:1},move:'swim 30 ft.',subs:{green:{name:'Green Merfolk',bonus:{wis:2}},blue:{name:'Blue Merfolk',bonus:{int:2}},emeria:{name:'Emeria Merfolk',bonus:{wis:2}},ula:{name:'Ula Merfolk',bonus:{int:2}},cosi:{name:'Cosi Merfolk',bonus:{cha:1,int:1}}}},
  naga:{name:'Naga',group:'Plane Shift',speed:30,bonus:{con:2,int:1}},
  siren:{name:'Siren',group:'Plane Shift',speed:25,bonus:{cha:2},move:'fly 30 ft.'},
  vampire:{name:'Vampire',group:'Plane Shift',speed:30,bonus:{cha:2,int:1},dark:60,subs:{'':{name:'Vampire'},zendikar:{name:'Vampire (Zendikar)',drops:['Bloodthirst','Feast of Blood']}}},
  dhampir:{name:'Dhampir',group:'Ravenloft',speed:35,motm:true,dark:60,move:'climb = walking speed'},
  hexblood:{name:'Hexblood',group:'Ravenloft',speed:30,motm:true,dark:60},
  reborn:{name:'Reborn',group:'Ravenloft',speed:30,motm:true},
  loxodon:{name:'Loxodon',group:'Ravnica',speed:30,bonus:{con:2,wis:1}},
  simichybrid:{name:'Simic Hybrid',group:'Ravnica',speed:30,bonus:{con:2},flex:1,dark:60},
  vedalken:{name:'Vedalken',group:'Ravnica',speed:30,bonus:{int:2,wis:1},subs:{'':{name:'Vedalken'},kaladesh:{name:'Vedalken (Kaladesh)',drops:['Vedalken Dispassion','Tireless Precision','Partially Amphibious']}}},
  elfastral:{name:'Astral Elf',group:'Spelljammer',speed:30,motm:true,dark:60},
  autognome:{name:'Autognome',group:'Spelljammer',speed:30,motm:true},
  giff:{name:'Giff',group:'Spelljammer',speed:30,motm:true,move:'swim = walking speed'},
  plasmoid:{name:'Plasmoid',group:'Spelljammer',speed:30,motm:true,dark:60},
  thrikreen:{name:'Thri-kreen',group:'Spelljammer',speed:30,motm:true,dark:60},
  leonin:{name:'Leonin',group:'Theros',speed:35,bonus:{con:2,str:1},dark:60},
  custom:{name:'Custom Lineage',group:'Custom',speed:30,flexBy:[2]}
};

// Short data-driven trait chips for the Build screen's heritage picker — built straight from
// RACES so every lineage gets an accurate line without hand-writing blurbs.
export function raceFlavorChips(raceId: string, subraceId: string){
  const r=RACES[raceId]; if(!r) return [];
  const sub=r.subs?r.subs[subraceId]:null;
  const chips=[r.group+' lineage','Speed '+((sub&&sub.speed)||r.speed)+' ft.'];
  const bonus: Record<string, number>={};
  if(!(sub&&sub.own)) Object.entries(r.bonus||{}).forEach(([k,v])=>bonus[k]=(bonus[k]||0)+v);
  Object.entries((sub&&sub.bonus)||{}).forEach(([k,v])=>bonus[k]=(bonus[k]||0)+v);
  Object.entries(bonus).forEach(([k,v])=>chips.push('+'+v+' '+k.toUpperCase()));
  if((sub&&sub.motm)||(r.motm&&!(sub&&sub.own))) chips.push('+2/+1 (your choice)');
  else {
    const free=(sub&&sub.flexBy)||(!(sub&&sub.own)&&r.flexBy)||[(sub&&sub.flex)||(!(sub&&sub.own)&&r.flex)||0];
    const n=free.reduce((a,b)=>a+b,0);
    if(n) chips.push('+'+n+' (your choice)');
  }
  const dark=(sub&&sub.dark!=null)?sub.dark:(r.dark||0);
  if(dark>0) chips.push('Darkvision '+dark+' ft.');
  const move=(sub&&sub.move)??r.move;
  if(move) chips.push(move[0].toUpperCase()+move.slice(1));
  return chips;
}

// Race portrait art (class-art/, race-art/ — see Build tab). Most exotic/monstrous lineages
// don't have dedicated art, so they borrow the closest available family/vibe match rather than
// go without a portrait; the 20 with real dedicated photos map to themselves.
export const RACE_IMG: Record<string, string> ={
  dwarf:'dwarf',elf:'elf',halfling:'halfling',human:'human',dragonborn:'dragonborn',
  gnome:'gnome',halfelf:'halfelf',halforc:'halforc',tiefling:'tiefling',
  eladrin:'eladrin',shadarkai:'shadarkai',deepgnome:'gnome',orc:'orc',aasimar:'aasimar',
  githyanki:'githyanki',githzerai:'githzerai',harengon:'harengon',hadozee:'hadozee',lizardfolk:'lizardfolk',owlin:'owlin',
  // borrowed — bird-folk
  aarakocra:'owlin',kenku:'owlin',
  // borrowed — small/mischievous
  goblin:'gnome',kobold:'lizardfolk',verdan:'halfling',
  // borrowed — fey
  fairy:'eladrin',satyr:'eladrin',
  // borrowed — elf-family
  seaelf:'elf',
  // borrowed — dwarf-family
  duergar:'dwarf',tortle:'dwarf',
  // borrowed — reptilian/aquatic
  locathah:'lizardfolk',triton:'lizardfolk',grung:'lizardfolk',yuanti:'lizardfolk',
  // borrowed — large & powerful
  goliath:'halforc',centaur:'halforc',shifter:'halforc',
  // borrowed — monstrous/militant
  bugbear:'orc',hobgoblin:'orc',minotaur:'orc',
  // borrowed — human-passing / no close match
  changeling:'human',firbolg:'human',
  // borrowed — elemental/otherworldly-touched
  genasiair:'tiefling',genasiearth:'tiefling',genasifire:'tiefling',genasiwater:'tiefling',
  // borrowed — anthro
  tabaxi:'harengon',
  kender:'halfling',
  kalashtar:'human',
  warforged:'halforc',
  aetherborn:'shadarkai',
  aven:'owlin',
  khenra:'harengon',
  kor:'elf',
  merfolk:'lizardfolk',
  naga:'lizardfolk',
  siren:'owlin',
  vampire:'human',
  dhampir:'shadarkai',
  hexblood:'eladrin',
  reborn:'human',
  loxodon:'halforc',
  simichybrid:'human',
  vedalken:'human',
  elfastral:'elf',
  autognome:'gnome',
  giff:'halforc',
  plasmoid:'githzerai',
  thrikreen:'lizardfolk',
  leonin:'human',
  custom:'human'
};

// Alternate art a player can pick per character (Build tab → the small swatches on each banner;
// saved as S.art). Classes with two extra wide scenes: class-art/<id>-scene-a.jpg / -scene-b.jpg.
// Heritage images (RACE_IMG values) with a male and a female figure: race-art/<img>-male.jpg /
// -female.jpg — a borrowed lineage (duergar → dwarf) gets them too.
export const CLASS_SCENES=['artificer','barbarian','bard','cleric','druid','fighter','monk','paladin','ranger','rogue','sorcerer','warlock','wizard'];
export const RACE_LOOKS=['aasimar','dragonborn','dwarf','elf','gnome','halfelf','halfling','halforc','human','tiefling'];

// ---------- ASI / Feat levels & feat names ----------
// Every class gets an Ability Score Improvement (or feat) at 4, 8, 12, 16, 19.
// Fighters get extras at 6 & 14; Rogues at 10.
export function asiLevels(classId: string){
  const base=[4,8,12,16,19];
  if(classId==='fighter') return [4,6,8,12,14,16,19];
  if(classId==='rogue')   return [4,8,10,12,16,19];
  return base;
}
// PHB 1-20 XP-to-reach-this-level table (index = level). Only used when a table tracks XP —
// tables that level by milestone just never fill the XP field, so the Overview XP bar stays
// hidden (see renderOverviewIdentity).
export const XP_THRESHOLDS=[0,0,300,900,2700,6500,14000,23000,34000,48000,64000,85000,
  100000,120000,140000,165000,195000,225000,265000,305000,355000];

// How many spells a caster knows or prepares, for the Level Up "Arcana" stage (shown, never enforced).
// cantrips/known: index = level − 1, copied from each class's level table on dnd5e.wikidot.com
// (wikidot-cache/classes/<class>.md). prep: spells prepared = ability modifier + class level ('full')
// or + half the class level, rounded down ('half'), minimum one — the class's own Spellcasting text.
// book: spells a wizard adds to the spellbook each level.
export interface SpellcastingDef {
  cantrips?: number[];
  known?: number[];
  prep?: 'full' | 'half';
  book?: number;
}
export const SPELLCASTING: Record<string, SpellcastingDef> = {
  artificer: { cantrips: [2,2,2,2,2,2,2,2,2,3,3,3,3,4,4,4,4,4,4,4], prep: 'half' },
  bard: { cantrips: [2,2,2,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4,4], known: [4,5,6,7,8,9,10,11,12,14,15,15,16,18,19,19,20,22,22,22] },
  cleric: { cantrips: [3,3,3,4,4,4,4,4,4,5,5,5,5,5,5,5,5,5,5,5], prep: 'full' },
  druid: { cantrips: [2,2,2,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4,4], prep: 'full' },
  paladin: { prep: 'half' },
  ranger: { known: [0,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11] },
  sorcerer: { cantrips: [4,4,4,5,5,5,5,5,5,6,6,6,6,6,6,6,6,6,6,6], known: [2,3,4,5,6,7,8,9,10,11,12,12,13,13,14,14,15,15,15,15] },
  warlock: { cantrips: [2,2,2,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4,4], known: [2,3,4,5,6,7,8,9,10,10,11,11,12,12,13,13,14,14,15,15] },
  wizard: { cantrips: [3,3,3,4,4,4,4,4,4,5,5,5,5,5,5,5,5,5,5,5], prep: 'full', book: 2 },
};
