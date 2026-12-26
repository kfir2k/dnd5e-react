// ---------- What the DM shows live: the map and the feed ----------
// Sent only by the device that opened the table as DM, and only while the DM has "Go live" on. The map's picture travels
// apart from the rest (`LivePicture`), so moving a pin doesn't resend it. Everything here is something the DM chose to
// show: the picture already has the covered areas painted out, and a pin the players mayn't see is simply not in the list.
// Checked on arrival, like dmView.ts.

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
  /** Changes whenever the picture does. */
  rev: number;
  pins: LivePin[];
  /** "Bring everyone here": the middle of the DM's view, and how far in (1 = the whole map fits). */
  focus?: LiveSpot & { z: number };
  ping?: LiveSpot;
}
export interface LiveNote {
  at: number;
  /** 'msg' the DM's words, 'pin' a pin now shown, 'pic' a picture (the 'shot' slot), 'map' a map now shown. */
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

/** 'map' the fogged map, 'shot' the last picture the DM showed. */
export type LivePicture = 'map' | 'shot';

export const MAX_PINS = 40;
export const MAX_FEED = 30;
export const MAX_NOTE = 300;
/** The longest a picture may be as a data URL; database.rules.json holds the same numbers. */
export const MAX_PICTURE: Record<LivePicture, number> = { map: 900_000, shot: 300_000 };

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
    w: Math.min(4000, n(r.w)),
    h: Math.min(4000, n(r.h)),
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

export const normalizePicture = (slot: LivePicture, raw: unknown) =>
  typeof raw === 'string' && raw.startsWith('data:image/jpeg;base64,') && raw.length <= MAX_PICTURE[slot] ? raw : '';
