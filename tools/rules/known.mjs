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
  { id: /^classes: Barbarian Brutal Critical \(/, why: 'one card whose dice grow (dieLv), not a card per die' },
  {
    id: 'classes: Sorcerer Font of Magic',
    why: 'the card is called Sorcery Points: that is the pool everything spends',
  },
  {
    id: /^subclasses: Warlock — .* \/ Expanded Spell List$/,
    why: 'the spells themselves are offered (data/spell-lists.ts)',
  },
  {
    id: /^subclasses: Monk — Way of the Four Elements \/ /,
    why: 'a discipline is one option of the pool that opens at 3rd level; its own level is its prerequisite (req)',
  },
  {
    id: /^subclasses: Wizard — .*(Master Scriviner|Benign Transportation)$/,
    why: 'misspelled on the page (Scrivener, Transposition)',
  },
  { id: 'feats: dwarven resilience', why: 'the site’s address for the page of Dwarven Fortitude' },
  { id: 'backgrounds: optional features', why: 'an index page: its features are the "Any Background" rows' },
  {
    id: 'backgrounds: dissenter',
    why: 'a feature that replaces the Initiate’s or the Vizier’s: an optional row there',
  },
  { id: /^backgrounds: .* heroic chronicle$/, why: 'tables for writing a backstory, not a background' },
  { id: /^gear: (Net|Unarmed Strike)$/, why: 'no damage die in the site’s table' },
];
