# Giant Spider (SRD 5.1 beast)

Source: https://api.open5e.com/v1/monsters/giant-spider/ (document: 5e Core Rules, wotc-srd)
Fetched: 2026-11-29 (curl; complete JSON record, verbatim)

```json
{
  "slug": "giant-spider",
  "desc": "To snare its prey, a **giant spider** spins elaborate webs or shoots sticky strands of webbing from its abdomen. Giant spiders are most commonly found underground, making their lairs on ceilings or in dark, web-filled crevices. Such lairs are often festooned with web cocoons holding past victims.",
  "name": "Giant Spider",
  "size": "Large",
  "type": "Beast",
  "subtype": "",
  "group": "Miscellaneous Creatures",
  "alignment": "unaligned",
  "armor_class": 14,
  "armor_desc": "natural armor",
  "hit_points": 26,
  "hit_dice": "4d10+4",
  "speed": {
    "walk": 30,
    "climb": 30
  },
  "strength": 14,
  "dexterity": 16,
  "constitution": 12,
  "intelligence": 2,
  "wisdom": 11,
  "charisma": 4,
  "strength_save": null,
  "dexterity_save": null,
  "constitution_save": null,
  "intelligence_save": null,
  "wisdom_save": null,
  "charisma_save": null,
  "perception": null,
  "skills": {
    "stealth": 7
  },
  "damage_vulnerabilities": "",
  "damage_resistances": "",
  "damage_immunities": "",
  "condition_immunities": "",
  "senses": "blindsight 10 ft., darkvision 60 ft., passive Perception 10",
  "languages": "",
  "challenge_rating": "1",
  "cr": 1,
  "actions": [
    {
      "name": "Bite",
      "desc": "Melee Weapon Attack: +5 to hit, reach 5 ft., one creature. Hit: 7 (1d8 + 3) piercing damage, and the target must make a DC 11 Constitution saving throw, taking 9 (2d8) poison damage on a failed save, or half as much damage on a successful one. If the poison damage reduces the target to 0 hit points, the target is stable but poisoned for 1 hour, even after regaining hit points, and is paralyzed while poisoned in this way.",
      "attack_bonus": 5,
      "damage_dice": "1d8",
      "damage_bonus": 3
    },
    {
      "name": "Web (Recharge 5-6)",
      "desc": "Ranged Weapon Attack: +5 to hit, range 30/60 ft., one creature. Hit: The target is restrained by webbing. As an action, the restrained target can make a DC 12 Strength check, bursting the webbing on a success. The webbing can also be attacked and destroyed (AC 10; hp 5; vulnerability to fire damage; immunity to bludgeoning, poison, and psychic damage).",
      "attack_bonus": 5
    }
  ],
  "bonus_actions": null,
  "reactions": null,
  "legendary_desc": "",
  "legendary_actions": null,
  "special_abilities": [
    {
      "name": "Spider Climb",
      "desc": "The spider can climb difficult surfaces, including upside down on ceilings, without needing to make an ability check."
    },
    {
      "name": "Web Sense",
      "desc": "While in contact with a web, the spider knows the exact location of any other creature in contact with the same web."
    },
    {
      "name": "Web Walker",
      "desc": "The spider ignores movement restrictions caused by webbing."
    }
  ],
  "spell_list": [],
  "page_no": 379,
  "environments": [
    "Underdark",
    "Urban",
    "Forest",
    "Ruin",
    "Swamp",
    "Jungle",
    "Feywild",
    "Shadowfell",
    "Caverns"
  ],
  "img_main": null,
  "document__slug": "wotc-srd",
  "document__title": "5e Core Rules",
  "document__license_url": "http://open5e.com/legal",
  "document__url": "http://dnd.wizards.com/articles/features/systems-reference-document-srd",
  "v2_converted_path": "/v2/creatures/srd_giant-spider/"
}
```
