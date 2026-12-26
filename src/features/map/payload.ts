import { type DmLive, type LiveNote, type LivePin, type LiveSpot, MAX_FEED, MAX_PINS } from '../../party/dmLive';

// ---------- What leaves the DM's device ----------
// No DOM and no state here, so it can be tested as it stands. The payload is built field by field from what is named,
// like dmView(): a pin the players mayn't see is not copied, not mentioned in the feed, and nothing else can slip in.

/** A pin of the DM's atlas. `shown`: "Players see it". */
export interface SourcePin {
  id: string;
  type: string;
  label: string;
  note: string;
  x: number;
  y: number;
  shown?: boolean;
}
export interface SourceMap {
  id: string;
  name: string;
  pins: SourcePin[];
}
/** The picture the players get, by its number and size. */
export interface SentPicture {
  rev: number;
  w: number;
  h: number;
}
export interface LiveSource {
  /** Every note of the session, oldest first. */
  feed: LiveNote[];
  /** Belong to one map each, and go only while that map is the one shown. */
  focus: (LiveSpot & { z: number; map: string }) | null;
  ping: (LiveSpot & { map: string }) | null;
}

const hundredth = (v: number) => Math.round(v * 100) / 100;

function livePins(map: SourceMap): LivePin[] {
  return map.pins
    .filter(p => p.shown === true)
    .slice(0, MAX_PINS)
    .map(p => ({
      id: p.id.slice(0, 40),
      t: p.type.slice(0, 12),
      label: p.label.slice(0, 40),
      note: p.note.slice(0, 160),
      x: hundredth(p.x),
      y: hundredth(p.y),
    }));
}

/** The whole payload. `map` and `picture` go together: without a composed picture there is no map to show. */
export function buildLive(s: LiveSource, map: SourceMap | null, picture: SentPicture | null): DmLive {
  const pins = map ? livePins(map) : [];
  const feed: LiveNote[] = [];
  for (const f of s.feed) {
    if (f.k === 'pin') {
      const p = pins.find(x => x.id === f.pin);
      // Said in the pin's words as they are now; a pin that isn't shown any more isn't spoken of.
      if (p) feed.push({ at: f.at, k: 'pin', text: p.label, pin: p.id });
    } else feed.push({ at: f.at, k: f.k, text: f.text });
  }
  const out: DmLive = { map: null, feed: feed.slice(-MAX_FEED) };
  if (!map || !picture) return out;
  out.map = {
    id: map.id.slice(0, 60),
    name: map.name.slice(0, 40),
    w: picture.w,
    h: picture.h,
    rev: picture.rev,
    pins,
  };
  if (s.focus && s.focus.map === map.id) {
    const { x, y, z, at } = s.focus;
    out.map.focus = { x: hundredth(x), y: hundredth(y), z: hundredth(z), at };
  }
  if (s.ping && s.ping.map === map.id) {
    const { x, y, at } = s.ping;
    out.map.ping = { x: hundredth(x), y: hundredth(y), at };
  }
  return out;
}
