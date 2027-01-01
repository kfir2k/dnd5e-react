// ---------- What each kind of magic is made of ----------
// One row per look. `shape` is a picture in shaders.ts, several looks may share one; the rest is colour and how its sparks
// move. These colours are light, not ink: they are painted on a dark ground of their own in every theme, so they aren't tokens.

/** The pictures the shader can paint, by number. */
export const SHAPE = {
  flame: 0,
  frost: 1,
  bolt: 2,
  rings: 3,
  fumes: 4,
  shafts: 5,
  shards: 6,
  dome: 7,
  portal: 8,
  eye: 9,
  ribbons: 10,
  ghosts: 11,
  glyph: 12,
  drips: 13,
} as const;
/** How the card comes apart: in flakes, in splinters, or along a crackle. */
export const GRAIN = { flakes: 0, splinters: 1, crackle: 2 } as const;
export type Motion = 'burst' | 'rise' | 'fall' | 'swirl';
export type Bit = 'mote' | 'streak' | 'shard' | 'flake' | 'star';

export interface Recipe {
  shape: number;
  grain: number;
  /** Its own colour, its light, its depth. */
  colors: [string, string, string];
  bit: Bit;
  motion: Motion;
  /** How many sparks, before the level adds its own. */
  n: number;
}
const row = (
  shape: keyof typeof SHAPE,
  grain: keyof typeof GRAIN,
  colors: Recipe['colors'],
  bit: Bit,
  motion: Motion,
  n: number,
): Recipe => ({ shape: SHAPE[shape], grain: GRAIN[grain], colors, bit, motion, n });

export const RECIPES = {
  fire: row('flame', 'flakes', ['#ff7a1f', '#ffe08a', '#b51d08'], 'mote', 'burst', 120),
  cold: row('frost', 'splinters', ['#6fc4f0', '#f0fbff', '#1d4f9c'], 'flake', 'burst', 90),
  lightning: row('bolt', 'crackle', ['#7fa6ff', '#fff7c4', '#3a2fb0'], 'streak', 'burst', 90),
  thunder: row('rings', 'splinters', ['#8fa9c9', '#f1f6ff', '#34486b'], 'mote', 'burst', 70),
  acid: row('drips', 'flakes', ['#a4e03a', '#f0ffb0', '#3c7010'], 'mote', 'fall', 90),
  poison: row('fumes', 'flakes', ['#5fae4c', '#d2f59a', '#1f4a26'], 'mote', 'rise', 70),
  necrotic: row('fumes', 'flakes', ['#8a5bb0', '#c9f0b4', '#1c0f2b'], 'mote', 'swirl', 70),
  radiant: row('shafts', 'flakes', ['#ffd257', '#fffbe6', '#b8741a'], 'star', 'rise', 90),
  force: row('shards', 'splinters', ['#8f7cff', '#eee6ff', '#3d22a8'], 'shard', 'burst', 90),
  psychic: row('rings', 'crackle', ['#e367cf', '#ffe0fa', '#5d1b7c'], 'star', 'swirl', 80),
  physical: row('shards', 'splinters', ['#b7a58c', '#fff6e2', '#54442f'], 'shard', 'burst', 90),
  heal: row('shafts', 'flakes', ['#6fdc8c', '#fff3b8', '#1f7a4d'], 'mote', 'rise', 110),
  abjuration: row('dome', 'crackle', ['#5fb2ff', '#e8f6ff', '#1c4c9e'], 'star', 'swirl', 70),
  conjuration: row('portal', 'flakes', ['#f0a53c', '#fff0c2', '#7c2f8a'], 'mote', 'swirl', 110),
  divination: row('eye', 'flakes', ['#8fd6e8', '#ffffff', '#22508f'], 'star', 'swirl', 100),
  enchantment: row('ribbons', 'flakes', ['#ff8ac0', '#fff0d6', '#8a2a78'], 'star', 'rise', 80),
  evocation: row('flame', 'crackle', ['#ff6f91', '#fff0c9', '#6a22b8'], 'streak', 'burst', 110),
  illusion: row('ghosts', 'crackle', ['#a79bff', '#d8fff4', '#3b3a9c'], 'star', 'swirl', 80),
  necromancy: row('fumes', 'flakes', ['#4fc7a0', '#e0ffe9', '#12352f'], 'mote', 'rise', 80),
  transmutation: row('glyph', 'splinters', ['#e8b84a', '#fff4c9', '#7a4a12'], 'shard', 'swirl', 80),
  arcane: row('glyph', 'crackle', ['#7fa8ff', '#f2f0ff', '#4a2f9e'], 'mote', 'burst', 90),
} satisfies Record<string, Recipe>;
