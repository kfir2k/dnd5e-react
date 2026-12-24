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
export type Air = 'dust' | 'snow' | 'embers' | 'fireflies' | 'stars' | 'spores' | 'mist' | 'gears';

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
];
