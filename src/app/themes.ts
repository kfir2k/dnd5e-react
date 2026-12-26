// The themes of the new design: names for people here, colours in styles/themes.css under the same id.
export interface Theme {
  id: string;
  name: string;
  /** A few words for the card. */
  note: string;
  light?: boolean;
  /** Where it stands in the Appearance window; without one, among the dark or the light. */
  set?: 'simple' | 'pastel' | 'contrast' | 'style' | 'luxe';
  /** What drifts behind the page (components/atmosphere.tsx). */
  air?: Air;
  /** Its own colours for that, instead of the usual ones. */
  airColors?: string[];
}
export type Air =
  | 'dust'
  | 'snow'
  | 'embers'
  | 'fireflies'
  | 'stars'
  | 'spores'
  | 'mist'
  | 'gears'
  | 'petals'
  | 'bubbles'
  | 'rain'
  | 'sand'
  | 'aurora'
  | 'glints'
  | 'butterflies'
  | 'steam'
  | 'gulls'
  | 'code'
  | 'grid'
  | 'pixels';

export const THEMES: Theme[] = [
  { id: 'slate', name: 'Slate & Brass', note: 'Quiet stone, the hero’s own colour' },
  { id: 'vellum', name: 'Vellum', note: 'Light: ink, gold leaf, red titles', light: true, air: 'dust' },
  { id: 'rime', name: 'Rime', note: 'Light: a high pass at noon', light: true, air: 'snow' },
  { id: 'hellfire', name: 'Hellfire', note: 'Basalt over a lake of fire', air: 'embers' },
  { id: 'fey', name: 'Fey Grove', note: 'Dusk, moss and fireflies', air: 'fireflies' },
  { id: 'astral', name: 'Astral Sea', note: 'Silver, starlight and violet', air: 'stars' },
  { id: 'hollow', name: 'Deep Hollow', note: 'What glows down there is alive', air: 'spores' },
  { id: 'crimson', name: 'Crimson Court', note: 'Velvet, bone and garnet', air: 'mist' },
  { id: 'clockwork', name: 'Clockwork', note: 'Copper, verdigris and patience', air: 'gears' },
  { id: 'aurora', name: 'Northlight', note: 'Standing stones under the aurora', air: 'aurora' },
  { id: 'lapis', name: 'Lapis Tomb', note: 'A painted night with gold stars', air: 'sand' },
  { id: 'storm', name: 'Stormwatch', note: 'One lamp against the whole sea', air: 'rain' },
  { id: 'hoard', name: 'Dragon’s Hoard', note: 'It is asleep. Probably', air: 'glints' },
  {
    id: 'tome',
    name: 'Leather Tome',
    note: 'Brown hide, waxed thread and gilt',
    air: 'dust',
    airColors: ['#f0c46a', '#ffe2a6'],
  },
  {
    id: 'grimoire',
    name: 'Black Grimoire',
    note: 'Black and brown leather on open pages',
    air: 'dust',
    airColors: ['#8a5a1c', '#5f3d1c'],
  },
  {
    id: 'medieval',
    name: 'Medieval',
    note: 'Castle stone, heraldry and a tournament',
    air: 'gulls',
    airColors: ['#3b3440'],
  },
  { id: 'skyport', name: 'Skyport', note: 'Steampunk: brass, steam and airships', air: 'steam' },
  { id: 'corsair', name: 'Black Sails', note: 'Pirates, doubloons and a red sunset', air: 'gulls' },
  { id: 'evergreen', name: 'Snowy Pines', note: 'Green firs under fresh snow', air: 'snow' },
  // One colour each, plain or fading: no place, no weather, no ornament.
  { id: 'graphite', name: 'Graphite', note: 'One plain dark grey', set: 'simple' },
  { id: 'midnight', name: 'Midnight', note: 'Dark blue, fading to black', set: 'simple' },
  { id: 'plum', name: 'Plum', note: 'Dark purple, fading to black', set: 'simple' },
  { id: 'walnut', name: 'Walnut & Gold', note: 'Dark brown and gold, fading to black', set: 'simple' },
  { id: 'paper', name: 'Paper', note: 'Light: plain white and grey', light: true, set: 'simple' },
  { id: 'sky', name: 'Sky', note: 'Light: blue fading to white', light: true, set: 'simple' },
  { id: 'peach', name: 'Peach', note: 'Light: warm orange fading to cream', light: true, set: 'simple' },
  {
    id: 'blossom',
    name: 'Blossom Gate',
    note: 'Light: petals, plum and vermilion',
    light: true,
    set: 'pastel',
    air: 'petals',
  },
  { id: 'lagoon', name: 'Coral Lagoon', note: 'Light: a drowned temple at noon', light: true, air: 'bubbles' },
  {
    id: 'clouds',
    name: 'Cloud Castle',
    note: 'Light: sky blue, peach and a rainbow',
    light: true,
    set: 'pastel',
    air: 'petals',
    airColors: ['#ffffff', '#fff3f6', '#f1f4ff'],
  },
  {
    id: 'lavender',
    name: 'Lavender Mile',
    note: 'Light: lilac rows and sage hills',
    light: true,
    set: 'pastel',
    air: 'petals',
    airColors: ['#b79be0', '#d3c0f0', '#9c7fd0'],
  },
  {
    id: 'toadstool',
    name: 'Toadstool Tea',
    note: 'Light: mint, cream and strawberry',
    light: true,
    set: 'pastel',
    air: 'butterflies',
  },
  {
    id: 'lullaby',
    name: 'Lullaby',
    note: 'Dark, in soft colours',
    set: 'pastel',
    air: 'stars',
    airColors: ['#fff3d6', '#ffd3e6', '#cfe3ff'],
  },
  {
    id: 'bloodmoon',
    name: 'Blood Moon',
    note: 'Pure black, white and one red moon',
    set: 'contrast',
    air: 'embers',
    airColors: ['#ff5a4d', '#ff9a8a', '#c2181f'],
  },
  {
    id: 'spellstorm',
    name: 'Spellstorm',
    note: 'Black glass, cyan and magenta',
    set: 'contrast',
    air: 'spores',
    airColors: ['#2ff3ff', '#ff4fe0', '#ffffff'],
  },
  {
    id: 'cathedral',
    name: 'Rose Window',
    note: 'Stained glass in a dark nave',
    set: 'contrast',
    air: 'sand',
    airColors: ['#ffd75e', '#ff8fa0', '#7fc4ff'],
  },
  { id: 'woodcut', name: 'Woodcut', note: 'Light: black ink, white paper, red', light: true, set: 'contrast' },
  { id: 'cybercore', name: 'Cybercore', note: 'Green code, black glass and a glitch', air: 'code', set: 'style' },
  { id: 'synthwave', name: 'Synthwave', note: 'A neon sunset and a long road', air: 'grid', set: 'style' },
  {
    id: 'vaporwave',
    name: 'Vaporwave',
    note: 'Light: marble, palms and old windows',
    light: true,
    air: 'glints',
    airColors: ['#ffffff'],
    set: 'style',
  },
  { id: 'popart', name: 'Pop Art', note: 'Light: ink, dots and POW!', light: true, set: 'style' },
  { id: 'pixel', name: 'Pixel Quest', note: 'Eight bits, three hearts, one dragon', air: 'pixels', set: 'style' },
  {
    id: 'ethereal',
    name: 'Ethereal',
    note: 'Light: mist, pearl and silence',
    light: true,
    air: 'spores',
    airColors: ['#ffffff', '#f3e4ff', '#dff4ff'],
    set: 'style',
  },
  {
    id: 'borealis',
    name: 'Aurora',
    note: 'Silk made of light, mint to rose',
    air: 'aurora',
    airColors: ['#4dffd0', '#9a7bff', '#ff7ad0'],
    set: 'style',
  },
  {
    id: 'baroque',
    name: 'Baroque',
    note: 'Red damask, gilt and a painted heaven',
    air: 'dust',
    airColors: ['#ffe09a', '#f3c356'],
    set: 'style',
  },
  // Metal, lacquer and cut stone: everything in them is a gradient.
  {
    id: 'ruby',
    name: 'Molten Ruby',
    note: 'Red metal, polished, fading to black',
    air: 'glints',
    airColors: ['#ffd2c6'],
    set: 'luxe',
  },
  {
    id: 'wyrm',
    name: 'Red Wyrm',
    note: 'Scarlet scales and one gold eye',
    air: 'embers',
    airColors: ['#ffb63d', '#ff5a2e', '#ffdc8a'],
    set: 'luxe',
  },
  {
    id: 'regent',
    name: 'Grand Regent',
    note: 'Dark walnut lacquer inlaid with gold',
    air: 'dust',
    airColors: ['#ffe2a0', '#e6b552'],
    set: 'luxe',
  },
  {
    id: 'sapphire',
    name: 'Sapphire Court',
    note: 'Midnight blue, violet and rose gold',
    air: 'stars',
    airColors: ['#ffffff', '#d9c8ff', '#ffd9c4'],
    set: 'luxe',
  },
  {
    id: 'geode',
    name: 'Amethyst Geode',
    note: 'Blue agate, violet crystal, a vein of gold',
    air: 'spores',
    airColors: ['#c79bff', '#8fb4ff', '#ffe0ae'],
    set: 'luxe',
  },
];

/** The shelves of the Appearance window. */
export const THEME_SETS = [
  { id: 'dark', name: 'Dark themes' },
  { id: 'light', name: 'Light themes' },
  { id: 'simple', name: 'Simple themes' },
  { id: 'pastel', name: 'Pastel themes' },
  { id: 'contrast', name: 'High contrast themes' },
  { id: 'luxe', name: 'Luxury themes' },
  { id: 'style', name: 'Art styles' },
].map(s => ({ ...s, list: THEMES.filter(t => (t.set || (t.light ? 'light' : 'dark')) === s.id) }));
