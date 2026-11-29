import type { GearOption } from './state';
// ---------- Character Wizard: guided, step-by-step creation ----------
// Loaded after app.js — reuses its globals ($, $$, esc, num, defaultState, createChar,
// openCharSelect, CLASSES, RACES, RACE_IMG, CLASS_COLOR, CLASS_ICON, CLASS_FLAVOR, SKILLS,
// ABILITIES, WEAPONS, ARMORS, ITEM_DB, PACKS, FEATURE_LIB, subclassNamesForClass,
// CLASS_SKILL_CHOICES).
// The wizard keeps its own isolated draft (WIZ) and never touches the live S — the only point
// it touches real storage is the single createChar(finalData) call when the hero is forged.
// Backgrounds are intentionally left out — the sheet doesn't model them yet.
/* ============ curated data the base sheet doesn't have on its own ============ */
export const WIZ_CONCEPTS = [
  {
    id: 'melee',
    label: 'Steel & Shield',
    ico: '⚔',
    classes: ['fighter', 'paladin', 'barbarian'],
    c: '#c0524a',
  },
  {
    id: 'caster',
    label: 'Arcane Power',
    ico: '📖',
    classes: ['wizard', 'sorcerer', 'warlock'],
    c: '#5aa9e0',
  },
  {
    id: 'sneak',
    label: 'Cunning & Shadow',
    ico: '🗡',
    classes: ['rogue', 'ranger', 'monk'],
    c: '#6b6f8a',
  },
  {
    id: 'wild',
    label: 'Nature & Faith',
    ico: '🍃',
    classes: ['cleric', 'druid'],
    c: '#7dc26a',
  },
  {
    id: 'face',
    label: 'Charm & Song',
    ico: '🎵',
    classes: ['bard', 'warlock'],
    c: '#d9599b',
  },
  {
    id: 'grim',
    label: 'Blood & Vengeance',
    ico: '🩸',
    classes: ['bloodhunter', 'ranger'],
    c: '#9c2b3c',
  },
  {
    id: 'tinker',
    label: 'Gears & Invention',
    ico: '\u2699\uFE0F',
    classes: ['artificer', 'wizard'],
    c: '#c98b4a',
  },
];
// What a level-1 subclass pick is actually *called* — only matters for classes that get one
// this early (see SUBCLASS_LEVEL in app.js: cleric/sorcerer/warlock all pick at level 1).
export const WIZ_SUBCLASS_LABEL: Record<string, string> = {
  cleric: 'Divine Domain',
  sorcerer: 'Sorcerous Origin',
  warlock: 'Otherworldly Patron',
};
// Reference-only proficiency summary shown on the Features scene.
export const WIZ_PROFS: Record<string, string> = {
  barbarian: 'Light and medium armor, shields; simple and martial weapons.',
  bard: 'Light armor; simple weapons, hand crossbows, longswords, rapiers, shortswords; three instruments of your choice.',
  cleric: 'Light and medium armor, shields; simple weapons.',
  druid:
    'Light and medium armor (nonmetal), shields (nonmetal); clubs, daggers, darts, javelins, maces, quarterstaffs, scimitars, sickles, slings, spears; herbalism kit.',
  fighter: 'All armor, shields; simple and martial weapons.',
  monk: "Simple weapons, shortswords; one type of artisan's tools or one musical instrument (your choice).",
  paladin: 'All armor, shields; simple and martial weapons.',
  ranger: 'Light and medium armor, shields; simple and martial weapons.',
  rogue: "Light armor; simple weapons, hand crossbows, longswords, rapiers, shortswords; thieves' tools.",
  sorcerer: 'Daggers, darts, slings, quarterstaffs, light crossbows.',
  warlock: 'Light armor; simple weapons.',
  wizard: 'Daggers, darts, slings, quarterstaffs, light crossbows.',
  bloodhunter: "Light and medium armor, shields; simple and martial weapons; alchemist's supplies.",
  artificer:
    "Light and medium armor, shields; simple weapons; thieves' tools, tinker's tools, and one type of artisan's tools of your choice.",
};
// PHB starting-equipment tables. Each class has a fixed grant (always given) plus zero or more
// lettered choice groups (pick exactly one option per group). "Any simple/martial weapon" slots
// resolve to one iconic representative — swap it for another of the same category in Combat
// afterward if you'd rather have something else; nothing here is locked in.
// Grant bundle shape: {weapons:[[weaponKey,qty],...], armor:ARMORS key, shield:bool,
//                      items:[[itemDbName,qty],...], packs:[packName,...]}
export const WIZ_EQUIPMENT: Record<string, { groups: GearOption[][]; fixed: GearOption['grant'] }> = {
  barbarian: {
    groups: [
      [
        {
          label: 'A greataxe',
          grant: {
            weapons: [['greataxe', 1]],
          },
        },
        {
          label: 'A martial weapon (Longsword)',
          grant: {
            weapons: [['longsword', 1]],
          },
        },
      ],
      [
        {
          label: 'Two handaxes',
          grant: {
            weapons: [['handaxe', 2]],
          },
        },
        {
          label: 'A simple weapon (Spear)',
          grant: {
            weapons: [['spear', 1]],
          },
        },
      ],
    ],
    fixed: {
      weapons: [['javelin', 4]],
      packs: ["Explorer's Pack"],
    },
  },
  bard: {
    groups: [
      [
        {
          label: 'A rapier',
          grant: {
            weapons: [['rapier', 1]],
          },
        },
        {
          label: 'A longsword',
          grant: {
            weapons: [['longsword', 1]],
          },
        },
        {
          label: 'A simple weapon (Dagger)',
          grant: {
            weapons: [['dagger', 1]],
          },
        },
      ],
      [
        {
          label: "A diplomat's pack",
          grant: {
            packs: ["Diplomat's Pack"],
          },
        },
        {
          label: "An entertainer's pack",
          grant: {
            packs: ["Entertainer's Pack"],
          },
        },
      ],
      [
        {
          label: 'A lute',
          grant: {
            items: [['Lute', 1]],
          },
        },
        {
          label: 'Another instrument (Flute)',
          grant: {
            items: [['Flute', 1]],
          },
        },
      ],
    ],
    fixed: {
      armor: 'leather',
      weapons: [['dagger', 1]],
    },
  },
  cleric: {
    groups: [
      [
        {
          label: 'A mace',
          grant: {
            weapons: [['mace', 1]],
          },
        },
        {
          label: 'A warhammer (if proficient)',
          grant: {
            weapons: [['warhammer', 1]],
          },
        },
      ],
      [
        {
          label: 'Scale mail',
          grant: {
            armor: 'scale',
          },
        },
        {
          label: 'Leather armor',
          grant: {
            armor: 'leather',
          },
        },
        {
          label: 'Chain mail (if proficient)',
          grant: {
            armor: 'chainmail',
          },
        },
      ],
      [
        {
          label: 'A light crossbow & 20 bolts',
          grant: {
            weapons: [['lightcrossbow', 1]],
            items: [['Crossbow Bolts (20)', 1]],
          },
        },
        {
          label: 'A simple weapon (Sickle)',
          grant: {
            weapons: [['sickle', 1]],
          },
        },
      ],
      [
        {
          label: "A priest's pack",
          grant: {
            packs: ["Priest's Pack"],
          },
        },
        {
          label: "An explorer's pack",
          grant: {
            packs: ["Explorer's Pack"],
          },
        },
      ],
    ],
    fixed: {
      shield: true,
      items: [['Holy Symbol', 1]],
    },
  },
  druid: {
    groups: [
      [
        {
          label: 'A wooden shield',
          grant: {
            shield: true,
            items: [['Wooden Shield', 1]],
          },
        },
        {
          label: 'A simple weapon (Sickle)',
          grant: {
            weapons: [['sickle', 1]],
          },
        },
      ],
      [
        {
          label: 'A scimitar',
          grant: {
            weapons: [['scimitar', 1]],
          },
        },
        {
          label: 'A simple melee weapon (Quarterstaff)',
          grant: {
            weapons: [['quarterstaff', 1]],
          },
        },
      ],
    ],
    fixed: {
      armor: 'leather',
      items: [['Druidic Focus', 1]],
      packs: ["Explorer's Pack"],
    },
  },
  fighter: {
    groups: [
      [
        {
          label: 'Chain mail',
          grant: {
            armor: 'chainmail',
          },
        },
        {
          label: 'Leather armor, a longbow & 20 arrows',
          grant: {
            armor: 'leather',
            weapons: [['longbow', 1]],
            items: [['Arrows (20)', 1]],
          },
        },
      ],
      [
        {
          label: 'A martial weapon & a shield (Longsword)',
          grant: {
            weapons: [['longsword', 1]],
            shield: true,
          },
        },
        {
          label: 'Two martial weapons (Battleaxe & Warhammer)',
          grant: {
            weapons: [
              ['battleaxe', 1],
              ['warhammer', 1],
            ],
          },
        },
      ],
      [
        {
          label: 'A light crossbow & 20 bolts',
          grant: {
            weapons: [['lightcrossbow', 1]],
            items: [['Crossbow Bolts (20)', 1]],
          },
        },
        {
          label: 'Two handaxes',
          grant: {
            weapons: [['handaxe', 2]],
          },
        },
      ],
      [
        {
          label: "A dungeoneer's pack",
          grant: {
            packs: ["Dungeoneer's Pack"],
          },
        },
        {
          label: "An explorer's pack",
          grant: {
            packs: ["Explorer's Pack"],
          },
        },
      ],
    ],
    fixed: {},
  },
  monk: {
    groups: [
      [
        {
          label: 'A shortsword',
          grant: {
            weapons: [['shortsword', 1]],
          },
        },
        {
          label: 'A simple weapon (Quarterstaff)',
          grant: {
            weapons: [['quarterstaff', 1]],
          },
        },
      ],
      [
        {
          label: "A dungeoneer's pack",
          grant: {
            packs: ["Dungeoneer's Pack"],
          },
        },
        {
          label: "An explorer's pack",
          grant: {
            packs: ["Explorer's Pack"],
          },
        },
      ],
    ],
    fixed: {
      weapons: [['dart', 10]],
    },
  },
  paladin: {
    groups: [
      [
        {
          label: 'A martial weapon & a shield (Longsword)',
          grant: {
            weapons: [['longsword', 1]],
            shield: true,
          },
        },
        {
          label: 'Two martial weapons (Longsword & Warhammer)',
          grant: {
            weapons: [
              ['longsword', 1],
              ['warhammer', 1],
            ],
          },
        },
      ],
      [
        {
          label: 'Five javelins',
          grant: {
            weapons: [['javelin', 5]],
          },
        },
        {
          label: 'A simple melee weapon (Mace)',
          grant: {
            weapons: [['mace', 1]],
          },
        },
      ],
      [
        {
          label: "A priest's pack",
          grant: {
            packs: ["Priest's Pack"],
          },
        },
        {
          label: "An explorer's pack",
          grant: {
            packs: ["Explorer's Pack"],
          },
        },
      ],
    ],
    fixed: {
      armor: 'chainmail',
      items: [['Holy Symbol', 1]],
    },
  },
  ranger: {
    groups: [
      [
        {
          label: 'Scale mail',
          grant: {
            armor: 'scale',
          },
        },
        {
          label: 'Leather armor',
          grant: {
            armor: 'leather',
          },
        },
      ],
      [
        {
          label: 'Two shortswords',
          grant: {
            weapons: [['shortsword', 2]],
          },
        },
        {
          label: 'Two simple melee weapons (Handaxes)',
          grant: {
            weapons: [['handaxe', 2]],
          },
        },
      ],
      [
        {
          label: "A dungeoneer's pack",
          grant: {
            packs: ["Dungeoneer's Pack"],
          },
        },
        {
          label: "An explorer's pack",
          grant: {
            packs: ["Explorer's Pack"],
          },
        },
      ],
    ],
    fixed: {
      weapons: [['longbow', 1]],
      items: [['Arrows (20)', 1]],
    },
  },
  rogue: {
    groups: [
      [
        {
          label: 'A rapier',
          grant: {
            weapons: [['rapier', 1]],
          },
        },
        {
          label: 'A shortsword',
          grant: {
            weapons: [['shortsword', 1]],
          },
        },
      ],
      [
        {
          label: 'A shortbow & quiver of 20 arrows',
          grant: {
            weapons: [['shortbow', 1]],
            items: [
              ['Arrows (20)', 1],
              ['Quiver', 1],
            ],
          },
        },
        {
          label: 'A shortsword',
          grant: {
            weapons: [['shortsword', 1]],
          },
        },
      ],
      [
        {
          label: "A burglar's pack",
          grant: {
            packs: ["Burglar's Pack"],
          },
        },
        {
          label: "A dungeoneer's pack",
          grant: {
            packs: ["Dungeoneer's Pack"],
          },
        },
        {
          label: "An explorer's pack",
          grant: {
            packs: ["Explorer's Pack"],
          },
        },
      ],
    ],
    fixed: {
      armor: 'leather',
      weapons: [['dagger', 2]],
      items: [["Thieves' Tools", 1]],
    },
  },
  sorcerer: {
    groups: [
      [
        {
          label: 'A light crossbow & 20 bolts',
          grant: {
            weapons: [['lightcrossbow', 1]],
            items: [['Crossbow Bolts (20)', 1]],
          },
        },
        {
          label: 'A simple weapon (Dagger)',
          grant: {
            weapons: [['dagger', 1]],
          },
        },
      ],
      [
        {
          label: 'A component pouch',
          grant: {
            items: [['Component Pouch', 1]],
          },
        },
        {
          label: 'An arcane focus',
          grant: {
            items: [['Arcane Focus', 1]],
          },
        },
      ],
      [
        {
          label: "A dungeoneer's pack",
          grant: {
            packs: ["Dungeoneer's Pack"],
          },
        },
        {
          label: "An explorer's pack",
          grant: {
            packs: ["Explorer's Pack"],
          },
        },
      ],
    ],
    fixed: {
      weapons: [['dagger', 2]],
    },
  },
  warlock: {
    groups: [
      [
        {
          label: 'A light crossbow & 20 bolts',
          grant: {
            weapons: [['lightcrossbow', 1]],
            items: [['Crossbow Bolts (20)', 1]],
          },
        },
        {
          label: 'A simple weapon (Sickle)',
          grant: {
            weapons: [['sickle', 1]],
          },
        },
      ],
      [
        {
          label: 'A component pouch',
          grant: {
            items: [['Component Pouch', 1]],
          },
        },
        {
          label: 'An arcane focus',
          grant: {
            items: [['Arcane Focus', 1]],
          },
        },
      ],
      [
        {
          label: "A scholar's pack",
          grant: {
            packs: ["Scholar's Pack"],
          },
        },
        {
          label: "A dungeoneer's pack",
          grant: {
            packs: ["Dungeoneer's Pack"],
          },
        },
      ],
    ],
    fixed: {
      armor: 'leather',
      weapons: [
        ['dagger', 2],
        ['sickle', 1],
      ],
    },
  },
  wizard: {
    groups: [
      [
        {
          label: 'A quarterstaff',
          grant: {
            weapons: [['quarterstaff', 1]],
          },
        },
        {
          label: 'A dagger',
          grant: {
            weapons: [['dagger', 1]],
          },
        },
      ],
      [
        {
          label: 'A component pouch',
          grant: {
            items: [['Component Pouch', 1]],
          },
        },
        {
          label: 'An arcane focus',
          grant: {
            items: [['Arcane Focus', 1]],
          },
        },
      ],
      [
        {
          label: "A scholar's pack",
          grant: {
            packs: ["Scholar's Pack"],
          },
        },
        {
          label: "An explorer's pack",
          grant: {
            packs: ["Explorer's Pack"],
          },
        },
      ],
    ],
    fixed: {
      items: [['Spellbook', 1]],
    },
  },
  bloodhunter: {
    groups: [
      [
        {
          label: 'A martial weapon (Longsword)',
          grant: {
            weapons: [['longsword', 1]],
          },
        },
        {
          label: 'Two simple weapons (Daggers)',
          grant: {
            weapons: [['dagger', 2]],
          },
        },
      ],
      [
        {
          label: 'A light crossbow & 20 bolts',
          grant: {
            weapons: [['lightcrossbow', 1]],
            items: [['Crossbow Bolts (20)', 1]],
          },
        },
        {
          label: 'A hand crossbow & 20 bolts',
          grant: {
            weapons: [['handcrossbow', 1]],
            items: [['Crossbow Bolts (20)', 1]],
          },
        },
      ],
      [
        {
          label: 'Studded leather armor',
          grant: {
            armor: 'studded',
          },
        },
        {
          label: 'Scale mail armor',
          grant: {
            armor: 'scale',
          },
        },
      ],
    ],
    fixed: {
      items: [["Alchemist's Supplies", 1]],
      packs: ["Explorer's Pack"],
    },
  },
  // Artificer: any two simple weapons, a light crossbow and 20 bolts, studded leather or scale mail,
  // thieves' tools and a dungeoneer's pack.
  artificer: {
    groups: [
      [
        {
          label: 'Two simple weapons (Handaxe & Dagger)',
          grant: {
            weapons: [
              ['handaxe', 1],
              ['dagger', 1],
            ],
          },
        },
        {
          label: 'Two simple weapons (Light hammer & Spear)',
          grant: {
            weapons: [
              ['lighthammer', 1],
              ['spear', 1],
            ],
          },
        },
      ],
      [
        {
          label: 'Studded leather armor',
          grant: {
            armor: 'studded',
          },
        },
        {
          label: 'Scale mail armor',
          grant: {
            armor: 'scale',
          },
        },
      ],
    ],
    fixed: {
      weapons: [['lightcrossbow', 1]],
      items: [
        ['Crossbow Bolts (20)', 1],
        ["Thieves' Tools", 1],
      ],
      packs: ["Dungeoneer's Pack"],
    },
  },
};
/* ============ wizard state ============ */
export const WIZ_STEP_META = [
  {
    key: 'concept',
    label: 'Concept',
    icon: '⚔',
    roman: 'I',
  },
  {
    key: 'race',
    label: 'Bloodline',
    icon: '🩸',
    roman: 'II',
  },
  {
    key: 'class',
    label: 'Calling',
    icon: '🎭',
    roman: 'III',
  },
  {
    key: 'abilities',
    label: 'Body & Mind',
    icon: '⚡',
    roman: 'IV',
  },
  {
    key: 'skills',
    label: 'Training',
    icon: '🎯',
    roman: 'V',
  },
  {
    key: 'features',
    label: 'Features',
    icon: '✦',
    roman: 'VI',
  },
  {
    key: 'equipment',
    label: 'Gear',
    icon: '🎒',
    roman: 'VII',
  },
  {
    key: 'name',
    label: 'Name',
    icon: '✒',
    roman: 'VIII',
  },
];
// Ability scores are free-form now (no point-buy pool): any score from 3 to 20 per ability, typed
// or stepped. Presets (standard array / 4d6-drop-lowest) are conveniences, not constraints.
export const WIZ_AB_MIN = 3,
  WIZ_AB_MAX = 20;
export const WIZ_STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];
export const WIZ_CLASS_PRIO: Record<string, string[]> = {
  barbarian: ['str', 'con', 'dex'],
  fighter: ['str', 'con', 'dex'],
  paladin: ['str', 'cha', 'con'],
  monk: ['dex', 'wis', 'con'],
  rogue: ['dex', 'int', 'con'],
  ranger: ['dex', 'wis', 'con'],
  bloodhunter: ['dex', 'int', 'con'],
  artificer: ['int', 'con', 'dex'],
  wizard: ['int', 'con', 'dex'],
  sorcerer: ['cha', 'con', 'dex'],
  warlock: ['cha', 'con', 'dex'],
  bard: ['cha', 'dex', 'con'],
  cleric: ['wis', 'con', 'str'],
  druid: ['wis', 'con', 'dex'],
};
export const WIZ_AB_COLOR: Record<string, string> = {
  str: '#c0524a',
  dex: '#7dc26a',
  con: '#d59a3a',
  int: '#5aa9e0',
  wis: '#b48ee0',
  cha: '#d9599b',
};
export const WIZ_AB_LORE: Record<string, string> = {
  str: 'Muscle & might',
  dex: 'Grace & reflex',
  con: 'Grit & endurance',
  int: 'Reason & memory',
  wis: 'Insight & instinct',
  cha: 'Presence & will',
};
export const WIZ_COMMON_RACES = [
  'human',
  'elf',
  'dwarf',
  'halfling',
  'dragonborn',
  'tiefling',
  'gnome',
  'halfelf',
  'halforc',
];
export const WIZ_RACE_LORE: Record<string, string> = {
  human: 'Restless, ambitious and everywhere — humans build fast, dream big and burn bright.',
  elf: 'Long-lived and graceful, elves move through the world like a breeze through ancient trees.',
  dwarf: 'Stone-stubborn and hearth-loyal, dwarves remember every grudge and every kindness.',
  halfling: 'Small, cheerful and impossibly lucky, halflings slip past danger with a grin.',
  dragonborn: 'Proud heirs of dragons, with a breath weapon and a code of honor to match.',
  tiefling: 'Marked by an infernal bloodline, tieflings carry both suspicion and quiet fire.',
  gnome: 'Curious tinkerers and tricksters, gnomes meet the world with wide-eyed delight.',
  halfelf: 'Caught between two peoples, half-elves belong to neither — and charm both.',
  halforc: 'Strong, fierce and relentless, half-orcs refuse to fall while there is a fight left.',
};
