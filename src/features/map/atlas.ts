import { observable, runInAction } from 'mobx';
import { uiAlert } from '../../components/dialogs';
import { MEDIA } from '../../store/media';
import { ui } from '../../store/ui';
import { genId } from '../../util';
import { type FogOp, parseFog } from './fog';
import type { SourcePin } from './payload';
import { createStage } from './stage';

// ---------- Atlas: several campaign maps, each a picture with pins on it ----------
// Independent of character-sheet state: the maps belong to the device, not to one character.
//
// Storage: the list of maps (name, size, pins) lives in localStorage under MAPS_KEY; each map's picture is in MEDIA
// under 'map:<id>', and what the DM has uncovered of it under 'fog:<id>'. The older single-map save (picture inline) is
// moved across once by migrate().
const MAPS_KEY = 'dnd5e-binder-maps-v3';
const MAP_OLD_KEY = 'dnd5e-binder-map-v2';

export type Pin = SourcePin;
export interface GameMap {
  id: string;
  name: string;
  w: number;
  h: number;
  pins: Pin[];
}
export const PIN_TYPES = [
  ['party', '📍', 'Party', 'Mark where your party is'],
  ['place', '🏰', 'Place', 'Mark a town, a keep, a landmark'],
  ['quest', '⭐', 'Quest', 'Mark a quest'],
  ['waypoint', '🚩', 'Waypoint', 'Mark a waypoint'],
  ['danger', '☠️', 'Danger', 'Mark a danger'],
];
export const pinIcon = (t: string) => PIN_TYPES.find(p => p[0] === t)?.[1] || '📍';
export const pinName = (t: string) => PIN_TYPES.find(p => p[0] === t)?.[2] || 'Pin';

export const atlas = observable({ maps: [] as GameMap[], active: null as string | null });
export const st = observable({
  img: {} as Record<string, string>,
  sel: null as string | null,
  armed: null as string | null,
  menu: false,
  list: false,
  focusLabel: false,
  /** The window shows the DM's live map instead of this device's own. */
  liveTab: false,
  /** The DM's tools: what a drag on the map does. */
  tool: 'move' as 'move' | 'reveal' | 'hide',
  shape: 'rect' as 'rect' | 'brush',
  /** The brush's radius on screen. */
  brush: 32,
  /** The DM looks at the map as the players see it: what is covered is black, and their own pins are gone. */
  preview: false,
  /** What is open over the map, one at a time. */
  pop: '' as '' | 'pins' | 'share',
  /** The menu of one spot: where it was asked for on the stage, and on the picture (percent). */
  spot: null as { left: number; top: number; x: number; y: number } | null,
});
/** Everything that is open over the map is put away. */
export const closePops = () =>
  runInAction(() => {
    st.pop = '';
    st.spot = null;
  });

let saveTimer: ReturnType<typeof setTimeout>;
export function saveNow() {
  clearTimeout(saveTimer);
  try {
    localStorage.setItem(MAPS_KEY, JSON.stringify(atlas));
  } catch {
    uiAlert("Could not save the map pins — this browser's storage is full.");
  }
}
export function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 350);
}
export const mapById = (id: string | null) => atlas.maps.find(m => m.id === id) || null;
export const cur = () => mapById(atlas.active);
export const selPin = () => cur()?.pins.find(p => p.id === st.sel) || null;
/** Pan and zoom of this device's own maps (and so of the DM's). */
export const atlasStage = createStage(cur, () => (ui.dm ? 88 : 0));

/** The map's picture, read in if it isn't yet; '' when there is none. */
export async function loadPicture(id: string): Promise<string> {
  if (st.img[id]) return st.img[id];
  const url = await MEDIA.get(`map:${id}`);
  if (url)
    runInAction(() => {
      st.img[id] = url;
    });
  return url || '';
}

// ---- Covered areas ----
/** By map id; missing = not read in yet. Each change is a new list, so a change of list is a change of picture. */
export const fogs = observable.map<string, FogOp[]>(undefined, { deep: false });
const fogKey = (id: string) => `fog:${id}`;
export async function loadFog(id: string): Promise<FogOp[]> {
  if (!fogs.has(id)) {
    const ops = parseFog(await MEDIA.get(fogKey(id)));
    // Something may have been drawn, or the map covered anew, while it was being read.
    if (!fogs.has(id)) runInAction(() => fogs.set(id, ops));
  }
  return fogs.get(id)!;
}
export async function setFog(id: string, ops: FogOp[]) {
  runInAction(() => fogs.set(id, ops));
  if (!(await MEDIA.set(fogKey(id), JSON.stringify(ops))))
    uiAlert("Could not save the covered areas — this device's storage is full.");
}
export async function dropFog(id: string) {
  runInAction(() => fogs.delete(id));
  await MEDIA.del(fogKey(id));
}
/** Everything covered again, as a map is before anything was uncovered. */
export const coverAgain = (id: string) => (fogs.has(id) ? setFog(id, []) : dropFog(id));

(function load() {
  try {
    const d = JSON.parse(localStorage.getItem(MAPS_KEY) || 'null');
    if (d && Array.isArray(d.maps)) {
      atlas.maps = d.maps;
      atlas.active = d.active;
    }
  } catch {}
  for (const m of atlas.maps) if (!Array.isArray(m.pins)) m.pins = [];
  if (!cur()) atlas.active = atlas.maps[0]?.id ?? null;
  migrate();
})();
// One-time move of the old single map into the atlas. The old key is only removed once its picture is safely stored.
async function migrate() {
  let old: any;
  try {
    old = JSON.parse(localStorage.getItem(MAP_OLD_KEY) || 'null');
  } catch {
    return;
  }
  if (!old?.image) return;
  const id = genId('map');
  if (!(await MEDIA.set(`map:${id}`, old.image))) return;
  runInAction(() => {
    st.img[id] = old.image;
    atlas.maps.push({ id, name: 'World map', w: old.w, h: old.h, pins: Array.isArray(old.pins) ? old.pins : [] });
    if (!atlas.active) atlas.active = id;
  });
  saveNow();
  try {
    localStorage.removeItem(MAP_OLD_KEY);
  } catch {}
}
