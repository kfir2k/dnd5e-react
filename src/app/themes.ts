// The themes of the new design: names for people here, colours in styles/themes.css under the same id.
export interface Theme {
  id: string;
  name: string;
  /** A few words for the card. */
  note: string;
  light?: boolean;
  /** What drifts behind the page (components/atmosphere.tsx). */
  air?: Air;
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
  | 'glints';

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
  { id: 'blossom', name: 'Blossom Gate', note: 'Light: petals, plum and vermilion', light: true, air: 'petals' },
  { id: 'lagoon', name: 'Coral Lagoon', note: 'Light: a drowned temple at noon', light: true, air: 'bubbles' },
];
