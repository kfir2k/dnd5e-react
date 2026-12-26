// ---------- What the DM shows live: the map and the feed ----------
// Sent only by the device that opened the table as DM, and only while the DM is sharing. What is words and numbers goes
// through the table. **No picture does**: those go straight from the DM's device to each player's (direct.ts), the map in
// squares. Everything here is something the DM chose to show: the squares already have the covered areas painted out, and
// a pin the players mayn't see is simply not in the list. Checked on arrival, like dmView.ts.

export interface LivePin {
  id: string;
  /** Pin type, as in the map window ('party', 'place', 'quest', 'waypoint', 'danger'). */
  t: string;
  label: string;
  note: string;
  /** Percent of the picture. */
  x: number;
  y: number;
}
/** A spot to look at. `at` (ms) is new each time, so a device acts on it once. */
export interface LiveSpot {
  x: number;
  y: number;
  at: number;
}
export interface LiveMap {
  id: string;
  name: string;
  w: number;
  h: number;
  /** Which picture these pins belong to: changes with the map or its picture, not with what is uncovered. */
  rev: number;
  pins: LivePin[];
  /** "Bring everyone here": the middle of the DM's view, and how far in (1 = the whole map fits). */
  focus?: LiveSpot & { z: number };
  ping?: LiveSpot;
}
export interface LiveNote {
  at: number;
  /** 'msg' the DM's words, 'pin' a pin now shown, 'pic' a picture (the shot with the same `at`), 'map' a map now shown. */
  k: 'msg' | 'pin' | 'pic' | 'map';
  text: string;
  /** For 'pin': which one. */
  pin?: string;
}
export interface DmLive {
  map: LiveMap | null;
  /** Oldest first. */
  feed: LiveNote[];
}

/** The side of a square of the map, in its own pixels. */
export const TILE = 512;
/** The most an iPad's browser can draw as one picture. */
export const MAX_PIXELS = 4096 * 4096;
export const MAX_SIDE = 8192;
/** One square as it is sent: what is covered in it is black. `v` is new each time it is drawn. */
export interface SentTile {
  v: number;
  data: Uint8Array<ArrayBuffer>;
  /** Something in it was open before and isn't any more: it goes ahead of the others. */
  covers: boolean;
}
/** The map as the players are to have it. A square that isn't in `tiles` is covered all over, and is never sent. */
export interface SentMap {
  rev: number;
  w: number;
  h: number;
  tiles: ReadonlyMap<number, SentTile>;
}
/** A picture shown as it is; `at` is the note that speaks of it. */
export interface SentShot {
  at: number;
  data: Uint8Array<ArrayBuffer>;
}
/** The map as it has arrived so far: `open` are the squares there are, `list` those that are here (data URLs). */
export interface SeenTiles {
  rev: number;
  open: readonly number[];
  list: ReadonlyMap<number, string>;
}
export interface SeenShot {
  at: number;
  url: string;
}

export const MAX_PINS = 40;
export const MAX_FEED = 30;
export const MAX_NOTE = 300;

const rec = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : Object.values(rec(v) ?? {}));
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const pct = (v: unknown) => Math.min(100, Math.max(0, n(v)));

function spot(raw: unknown): LiveSpot | null {
  const r = rec(raw);
  return r && n(r.at) ? { x: pct(r.x), y: pct(r.y), at: n(r.at) } : null;
}

export function normalizeMap(raw: unknown): LiveMap | null {
  const r = rec(raw);
  if (!r || !str(r.id, 60) || n(r.w) <= 0 || n(r.h) <= 0) return null;
  const map: LiveMap = {
    id: str(r.id, 60),
    name: str(r.name, 40),
    w: Math.min(MAX_SIDE, n(r.w)),
    h: Math.min(MAX_SIDE, n(r.h)),
    rev: n(r.rev),
    pins: list(r.pins)
      .map(rec)
      .filter(p => p && str(p.id, 40))
      .slice(0, MAX_PINS)
      .map(p => ({
        id: str(p!.id, 40),
        t: str(p!.t, 12),
        label: str(p!.label, 40),
        note: str(p!.note, 160),
        x: pct(p!.x),
        y: pct(p!.y),
      })),
  };
  const focus = spot(r.focus);
  if (focus) map.focus = { ...focus, z: Math.min(12, Math.max(0.2, n(rec(r.focus)!.z) || 1)) };
  const ping = spot(r.ping);
  if (ping) map.ping = ping;
  return map;
}

/** As it arrives from another device: null when there is nothing to show. */
export function normalizeLive(raw: unknown): DmLive | null {
  const r = rec(raw);
  if (!r) return null;
  const map = normalizeMap(r.map);
  const feed = list(r.feed)
    .map(rec)
    .filter(f => f && n(f.at) && (f.k === 'msg' || f.k === 'pin' || f.k === 'pic' || f.k === 'map'))
    .slice(-MAX_FEED)
    .map(f => {
      const note: LiveNote = { at: n(f!.at), k: f!.k as LiveNote['k'], text: str(f!.text, MAX_NOTE) };
      if (str(f!.pin, 40)) note.pin = str(f!.pin, 40);
      return note;
    });
  return map || feed.length ? { map, feed } : null;
}

/** There are pictures to fetch from the DM's device. */
export const hasPictures = (v: DmLive | null) => !!v && (!!v.map || v.feed.some(f => f.k === 'pic'));

const JPEG = 'data:image/jpeg;base64,';
export const normalizePicture = (raw: unknown) => (typeof raw === 'string' && raw.startsWith(JPEG) ? raw : '');
export function toUrl(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return JPEG + btoa(s);
}
export function toBytes(url: string): Uint8Array<ArrayBuffer> {
  const s = atob(url.slice(url.indexOf(',') + 1));
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b;
}
