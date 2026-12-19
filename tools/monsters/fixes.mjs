// What was found when the records were compared with a second copy of the SRD (open5e.com), and, where the two differed, with
// a third (5thsrd.org) and with the game's own arithmetic: attack bonus = ability modifier + proficiency bonus.

/** Changes the text of one action or trait, and its attack bonus when `hit` is given. */
const edit = (list, name, from, to, hit) =>
  list.map(a => {
    if (a.name !== name) return a;
    if (!a.desc.includes(from)) throw new Error(`fixes.mjs: "${from}" is not in ${name}`);
    return { ...a, desc: a.desc.replace(from, to), ...(hit != null ? { attack_bonus: hit } : {}) };
  });
const toHit = (names, from, to) => m => ({
  actions: names.reduce((l, n) => edit(l, n, `+${from} to hit`, `+${to} to hit`, to), m.actions),
});
const changeShape = m => ({
  actions: [
    ...m.actions,
    {
      name: 'Change Shape',
      desc: "The dragon magically polymorphs into a humanoid or beast that has a challenge rating no higher than its own, or back into its true form. It reverts to its true form if it dies. Any equipment it is wearing or carrying is absorbed or borne by the new form (the dragon's choice). In a new form, the dragon retains its alignment, hit points, Hit Dice, ability to speak, proficiencies, Legendary Resistance, lair actions, and Intelligence, Wisdom, and Charisma scores, as well as this action. Its statistics and capabilities are otherwise replaced by those of the new form, except any class features or legendary actions of that form.",
    },
  ],
});

/** Mistakes in the source records, each with the reason it is one. */
export const FIXES = {
  // Both copies say 22 HP. Constitution 12 gives 6d8+6, which averages 33, as on 5thsrd.org.
  'cult-fanatic': () => ({ hit_points: 33, hit_points_roll: '6d8+6' }),
  // Left out of these three records; the second and third copies have it, and so do the other metallic dragons here.
  'adult-bronze-dragon': changeShape,
  'adult-gold-dragon': changeShape,
  'adult-silver-dragon': changeShape,
  // Strength 28 (+9) and proficiency +5 make +14, as in the second copy. +9 is the Strength alone.
  'purple-worm': toHit(['Bite', 'Tail Stinger'], 9, 14),
  // Strength 18 (+4) and proficiency +4; the second and third copies say +8.
  gynosphinx: toHit(['Claw'], 9, 8),
  // Strength 15 and 19 with proficiency +2; the second copy, and the Wild Shape bears in data/beasts.ts, say the same.
  'black-bear': toHit(['Bite', 'Claws'], 3, 4),
  'brown-bear': toHit(['Bite', 'Claws'], 5, 6),
  // 4d6 averages 14, as on 5thsrd.org.
  assassin: m => ({ special_abilities: edit(m.special_abilities, 'Sneak Attack (1/Turn)', '13 (4d6)', '14 (4d6)') }),
  // 1d4+2 averages 4, as for the ordinary giant rat.
  'giant-rat-diseased': m => ({ actions: edit(m.actions, 'Bite', '3 (1d4 + 2)', '4 (1d4 + 2)') }),
  // It has no swimming speed in the other two copies.
  'giant-wasp': () => ({ speed: { walk: '10 ft.', fly: '50 ft.' } }),
};

/** Differences that were looked up and are right as they are here ("<id>: <what>" as --check prints it). */
export const KNOWN = Object.fromEntries(
  [
    // The second copy is wrong: the third one, and the arithmetic, agree with ours.
    'assassin: Sneak Attack (1/Turn) numbers',
    'bone-devil: senses',
    'chain-devil: cr',
    'chain-devil: constitution save',
    'chain-devil: wisdom save',
    'chain-devil: charisma save',
    'chain-devil: senses',
    'cult-fanatic: hp',
    'druid: Quarterstaff numbers',
    'giant-elk: ac',
    'lich: skill arcana',
    'priest: skill religion',
    'reef-shark: hit dice',
    'young-blue-dragon: speed',
    // Darkvision in rat form only.
    'wererat-human: senses',
    'wererat-hybrid: senses',
    // Shriek is a reaction.
    'shrieker: actions: Shriek',
    'shrieker: reactions: Shriek',
    // The second copy lists only what the disease adds to the ordinary giant rat.
    'giant-rat-diseased: traits: Keen Smell',
    'giant-rat-diseased: traits: Pack Tactics',
    // Written differently, the same numbers.
    'air-elemental: speed',
    'copper-dragon-wyrmling: Breath Weapons numbers',
    'shadow: Shadow Stealth numbers',
  ].map(k => [k, true]),
);
/** Optional rules that only the second copy prints, by name. They are not part of the creature unless the DM wants them. */
export const OPTIONAL = /^Variant:|^Hag Coven$|\(Coven Only\)$/;

/** Shapechangers: one entry in the second copy, one for each form here. */
export const SAME = {
  'succubus-incubus': 'succubusincubus',
  'vampire-vampire': 'vampire',
  'vampire-bat': 'vampire',
  'vampire-mist': 'vampire',
  ...Object.fromEntries(
    [
      ['werebear', 'bear'],
      ['wereboar', 'boar'],
      ['wererat', 'rat'],
      ['weretiger', 'tiger'],
      ['werewolf', 'wolf'],
    ].flatMap(([w, beast]) => ['human', 'hybrid', beast].map(f => [`${w}-${f}`, w])),
  ),
};
