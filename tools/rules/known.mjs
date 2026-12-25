// Differences from the site that are right as they are, each with its reason. `id` is what check.mjs prints
// ("<group>: <name>"), or a pattern. An entry nothing matches any more is reported, so the list stays true.
const INDEX = 'the spell’s own page says what the app says; the table on /spells is wrong';
export const KNOWN = [
  { id: 'spells: Tsunami time', why: INDEX },
  { id: 'spells: Create Homunculus range', why: INDEX },
  { id: 'spells: Control Weather range', why: INDEX },
  { id: /^classes: \w+( \w+)? Spellcasting$/, why: 'shown by the Spells tab, not as a card' },
  {
    id: /^classes: .*(Bard College|Druid Circle|Martial Archetype|Monastic Tradition|Sacred Oath|Ranger Conclave|Roguish Archetype|Sorcerous Origin|Arcane Tradition)$/,
    why: 'choosing the subclass: a step of Build and Level Up, not a card',
  },
  { id: 'classes: Blood Hunter Ability Score Improvemnt', why: 'the site’s misspelling of a level every class has' },
  {
    id: /^subclasses: .* \/ (Spell Slots|Cantrips|Spells Known of 1st Level and Higher)$/,
    why: 'part of the subclass’s Spellcasting card',
  },
  { id: /Arcane Archer \/ Arcane Shot Options$/, why: 'the heading over the options; each one is a row' },
  { id: 'backgrounds: optional features', why: 'an index page, not a background' },
  { id: /^gear: (Net|Unarmed Strike)$/, why: 'no damage die in the site’s table' },
];
