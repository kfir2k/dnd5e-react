import type { ArmorDef, WeaponDef } from '../types';
// ---------- PHB armor table (AC engine) ----------
// base AC, dexCap (99 = unlimited, 2 = medium, 0 = heavy), strReq, stealthDis
export const ARMORS: Record<string, ArmorDef> ={
 none:      {n:'No armor',                base:10,dex:99},
 padded:    {n:'Padded (light)',          base:11,dex:99,sd:1},
 leather:   {n:'Leather (light)',         base:11,dex:99},
 studded:   {n:'Studded Leather (light)', base:12,dex:99},
 hide:      {n:'Hide (medium)',           base:12,dex:2},
 chainshirt:{n:'Chain Shirt (medium)',    base:13,dex:2},
 scale:     {n:'Scale Mail (medium)',     base:14,dex:2,sd:1},
 breastplate:{n:'Breastplate (medium)',   base:14,dex:2},
 halfplate: {n:'Half Plate (medium)',     base:15,dex:2,sd:1},
 ringmail:  {n:'Ring Mail (heavy)',       base:14,dex:0,sd:1},
 chainmail: {n:'Chain Mail (heavy)',      base:16,dex:0,str:13,sd:1},
 splint:    {n:'Splint (heavy)',          base:17,dex:0,str:15,sd:1},
 plate:     {n:'Plate (heavy)',           base:18,dex:0,str:15,sd:1}
};


// ---------- PHB weapon table ----------
// d=damage die, ty=type, fin=finesse (use best of STR/DEX), rng=ranged (DEX), ver=versatile die,
// thrown=throw range, reach, h2=two-handed, light
export const WEAPONS: Record<string, WeaponDef> ={
 club:{n:'Club',d:'1d4',ty:'bludgeoning',light:1},
 dagger:{n:'Dagger',d:'1d4',ty:'piercing',fin:1,light:1,thrown:'20/60'},
 greatclub:{n:'Greatclub',d:'1d8',ty:'bludgeoning',h2:1},
 handaxe:{n:'Handaxe',d:'1d6',ty:'slashing',light:1,thrown:'20/60'},
 javelin:{n:'Javelin',d:'1d6',ty:'piercing',thrown:'30/120'},
 lighthammer:{n:'Light Hammer',d:'1d4',ty:'bludgeoning',light:1,thrown:'20/60'},
 mace:{n:'Mace',d:'1d6',ty:'bludgeoning'},
 quarterstaff:{n:'Quarterstaff',d:'1d6',ty:'bludgeoning',ver:'1d8'},
 sickle:{n:'Sickle',d:'1d4',ty:'slashing',light:1},
 spear:{n:'Spear',d:'1d6',ty:'piercing',thrown:'20/60',ver:'1d8'},
 lightcrossbow:{n:'Light Crossbow',d:'1d8',ty:'piercing',rng:'80/320',h2:1,loading:1},
 dart:{n:'Dart',d:'1d4',ty:'piercing',fin:1,thrown:'20/60'},
 shortbow:{n:'Shortbow',d:'1d6',ty:'piercing',rng:'80/320',h2:1},
 sling:{n:'Sling',d:'1d4',ty:'bludgeoning',rng:'30/120'},
 battleaxe:{n:'Battleaxe',d:'1d8',ty:'slashing',ver:'1d10'},
 flail:{n:'Flail',d:'1d8',ty:'bludgeoning'},
 glaive:{n:'Glaive',d:'1d10',ty:'slashing',h2:1,reach:1,heavy:1},
 greataxe:{n:'Greataxe',d:'1d12',ty:'slashing',h2:1,heavy:1},
 greatsword:{n:'Greatsword',d:'2d6',ty:'slashing',h2:1,heavy:1},
 halberd:{n:'Halberd',d:'1d10',ty:'slashing',h2:1,reach:1,heavy:1},
 lance:{n:'Lance',d:'1d12',ty:'piercing',reach:1,special:'Disadvantage attacking a target within 5 ft.; requires two hands to wield unless you\'re mounted.'},
 longsword:{n:'Longsword',d:'1d8',ty:'slashing',ver:'1d10'},
 maul:{n:'Maul',d:'2d6',ty:'bludgeoning',h2:1,heavy:1},
 morningstar:{n:'Morningstar',d:'1d8',ty:'piercing'},
 pike:{n:'Pike',d:'1d10',ty:'piercing',h2:1,reach:1,heavy:1},
 rapier:{n:'Rapier',d:'1d8',ty:'piercing',fin:1},
 scimitar:{n:'Scimitar',d:'1d6',ty:'slashing',fin:1,light:1},
 shortsword:{n:'Shortsword',d:'1d6',ty:'piercing',fin:1,light:1},
 trident:{n:'Trident',d:'1d6',ty:'piercing',thrown:'20/60',ver:'1d8'},
 warpick:{n:'War Pick',d:'1d8',ty:'piercing'},
 warhammer:{n:'Warhammer',d:'1d8',ty:'bludgeoning',ver:'1d10'},
 whip:{n:'Whip',d:'1d4',ty:'slashing',fin:1,reach:1},
 blowgun:{n:'Blowgun',d:'1',ty:'piercing',rng:'25/100',loading:1},
 handcrossbow:{n:'Hand Crossbow',d:'1d6',ty:'piercing',rng:'30/120',light:1,loading:1},
 heavycrossbow:{n:'Heavy Crossbow',d:'1d10',ty:'piercing',rng:'100/400',h2:1,heavy:1,loading:1},
 longbow:{n:'Longbow',d:'1d8',ty:'piercing',rng:'150/600',h2:1,heavy:1},
 net:{n:'Net',d:'',ty:'',thrown:'5/15',special:'A Large or smaller target hit is restrained until freed (its own action, DC 10 STR check) or the net takes 5 slashing damage (AC 10), destroying the net. No effect on formless or Huge+ creatures.'},
 unarmed:{n:'Unarmed Strike',d:'1',ty:'bludgeoning'}
};
// Property glossary — plain-language explanation of each weapon property flag, shown as a hover
// tooltip on the property tags rendered next to a picked weapon on the Combat tab (attackRowView
// in app.js). Keys match the WEAPONS flags above 1:1 except 'special', which reads its text
// straight from the weapon's own .special field instead of a shared description here.
export const WEAPON_PROPS: Record<string, { label: string; d: string }> ={
 fin:{label:'Finesse',d:'Use either STR or DEX (whichever is better) for its attack and damage rolls.'},
 light:{label:'Light',d:'Ideal for two-weapon fighting — attack with a second light weapon as a bonus action.'},
 ver:{label:'Versatile',d:'Usable with one or two hands — two-handed deals more damage. Tap to switch.'},
 reach:{label:'Reach',d:'Adds 5 ft. to your reach when attacking with it.'},
 heavy:{label:'Heavy',d:'Small creatures have disadvantage on attack rolls with this weapon.'},
 h2:{label:'Two-Handed',d:'Requires two hands to use.'},
 thrown:{label:'Thrown',d:'Can be thrown for a ranged attack, using the same ability modifier as its melee attack.'},
 rng:{label:'Ammunition',d:'Needs ammunition to fire; you recover about half of it after a fight.'},
 loading:{label:'Loading',d:'Only one piece of ammunition can be fired per action, bonus action, or reaction, no matter how many attacks you get.'},
};
// Damage types — used both for a custom weapon's own damage type and for damage-buff pills.
// Physical types stay muted/neutral (the norm); elemental/energy types get a distinct color so
// a buff visually reads as "extra", not baseline.
export const DMG_TYPES: [string, string][] =[['','— type —'],['acid','Acid'],['cold','Cold'],['fire','Fire'],['force','Force'],
 ['lightning','Lightning'],['necrotic','Necrotic'],['poison','Poison'],['psychic','Psychic'],
 ['radiant','Radiant'],['thunder','Thunder'],['bludgeoning','Bludgeoning'],['piercing','Piercing'],
 ['slashing','Slashing']];
export const DMG_COLOR: Record<string, string> ={acid:'#9ccb4a',cold:'#6fb8e0',fire:'#e0704a',force:'#8a8fe0',lightning:'#e0c94a',
 necrotic:'#9a7ab0',poison:'#6f9e63',psychic:'#c46fc0',radiant:'#e3c15c',thunder:'#7d8fa3',
 bludgeoning:'#a3906f',piercing:'#a3906f',slashing:'#a3906f'};
// Which ability governs an attack's to-hit AND damage. 'auto' follows the weapon's own rules
// (finesse → best of STR/DEX, ranged → DEX, else STR); custom weapons default to 'str' but any
// of these can be picked explicitly (spellcasting-stat weapons, Hex Warrior, homebrew, etc).
export const ATK_STATS: [string, string][] =[['auto','Auto'],['str','STR'],['dex','DEX'],
 ['con','CON'],['int','INT'],['wis','WIS'],['cha','CHA'],['none','None']];
// Quick-add damage buffs — spells/effects that add extra damage on a hit. "dice" is a reminder
// to fold into your physical roll (shown in the formula, not auto-rolled); "flat" is added to
// the numeric total automatically since it needs no rolling.
export const BUFF_PRESETS: { n: string; dice: string; flat: number; type: string; conc?: boolean }[] =[
 {n:"Hunter's Mark",dice:'1d6',flat:0,type:'',conc:true},
 {n:'Hex',dice:'1d6',flat:0,type:'necrotic',conc:true},
 {n:'Elemental Weapon +1',dice:'',flat:1,type:'',conc:true},
 {n:'Elemental Weapon +2',dice:'',flat:2,type:'',conc:true},
 {n:'Elemental Weapon +3',dice:'',flat:3,type:'',conc:true},
 {n:'Magic Weapon',dice:'',flat:1,type:'',conc:true},
 {n:'Bardic Inspiration',dice:'1d6',flat:0,type:''},
 {n:"Divine Smite (1st level)",dice:'2d8',flat:0,type:'radiant'},
 {n:'Sneak Attack',dice:'1d6',flat:0,type:''},
 {n:'Rage',dice:'',flat:2,type:''}
];
// Property tags for a weapon on its own (no attack context needed) — {key,label,title} per flag
// it actually has, in PHB reading order. Shared by the weapon-picker's browse list (each row's
// stat line) and by atkSummary below (which layers the live versatile-toggle state on top of the
// same tags for the open attack card).
export interface PropTag { key: string; label: string; title: string; }
export function weaponPropTags(w: WeaponDef | null | undefined): PropTag[] {
  if(!w) return [];
  const tag=(k: string,label: string)=>({key:k,label,title:(WEAPON_PROPS[k]&&WEAPON_PROPS[k].d)||''});
  return [
    w.fin&&tag('fin','Finesse'),
    w.light&&tag('light','Light'),
    w.ver&&tag('ver',`Versatile (${w.ver})`),
    w.heavy&&tag('heavy','Heavy'),
    w.h2&&tag('h2','Two-Handed'),
    w.reach&&tag('reach','Reach'),
    w.thrown&&tag('thrown',`Thrown ${w.thrown} ft.`),
    w.rng&&tag('rng',`Ammunition (${w.rng} ft.)`),
    w.loading&&tag('loading','Loading'),
    w.special&&{key:'special',label:'Special',title:w.special},
  ].filter(Boolean) as PropTag[];
}


