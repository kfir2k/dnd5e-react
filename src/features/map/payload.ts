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
/** The picture as composed for the players: covered areas already painted out. */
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

// The picture and the rest of the payload travel apart, so each could arrive first. The picture carries its own number
// in a JPEG comment, and a device only puts the two together when the numbers match.
const HEAD = 'data:image/jpeg;base64,';

export function tagPicture(url: string, rev: number): string {
  if (!url.startsWith(HEAD)) return url;
  const bin = atob(url.slice(HEAD.length));
  const text = `hc:${rev}`;
  const comment = `\xff\xfe\x00${String.fromCharCode(text.length + 2)}${text}`;
  return HEAD + btoa(bin.slice(0, 2) + comment + bin.slice(2));
}
/** 0 when the picture carries no number. */
export function pictureRev(url: string): number {
  if (!url.startsWith(HEAD)) return 0;
  try {
    const bytes = atob(url.slice(HEAD.length, HEAD.length + 64));
    // Start of image, then our comment: ff d8, ff fe, two bytes of length, the text.
    if (bytes.charCodeAt(2) !== 0xff || bytes.charCodeAt(3) !== 0xfe) return 0;
    const found = /^hc:(\d+)/.exec(bytes.slice(6, 4 + bytes.charCodeAt(5)));
    return found ? Number(found[1]) : 0;
  } catch {
    return 0;
  }
}
