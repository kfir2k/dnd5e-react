import { autorun, observable, observableRef, reaction, runInAction, toJS } from 'mobx';
import { type LiveMap, type LiveNote, normalizeLive, normalizePicture, type SeenTiles } from '../../party/dmLive';
import { PARTY } from '../../party/party';
import { MEDIA } from '../../store/media';

// ---------- What the DM has shown this device ----------
// The last map, pins and notes seen are kept here, so they can still be read after the session. Never part of a sheet.

const KEY = 'dnd5e-binder-live-map-v1';
/** The map in one piece, as binders kept it before it came in squares. */
const MAP_KEY = 'live:map';
const SHOT_KEY = 'live:shot';
const tileKey = (rev: number, i: number) => `live:tile:${rev}:${i}`;

export const SEEN = observable(
  {
    /** The table it came from. */
    code: '',
    map: null as LiveMap | null,
    feed: [] as LiveNote[],
    /** The map's picture, in squares; `pic` is an older one, in one piece. */
    tiles: null as SeenTiles | null,
    pic: '',
    shot: '',
    /** The note that shot belongs to. */
    shotAt: 0,
    /** The newest note, spot and ping already noticed: the DM's clock, only ever compared with itself. */
    noteAt: 0,
    focusAt: 0,
    pingAt: 0,
  },
  { map: observableRef, feed: observableRef, tiles: observableRef },
);

/** The DM is showing it right now. */
export const isLiveNow = () => PARTY.status === 'on' && !PARTY.watch && !!PARTY.live;
/** There is a picture for the map. */
export const hasPicture = () => !!SEEN.map && (SEEN.tiles?.rev === SEEN.map.rev || !!SEEN.pic);
/** A picture that has been spoken of is still on its way (or, when the DM's device can't be reached, isn't coming). */
const awaited = (f: LiveNote) =>
  isLiveNow() &&
  PARTY.direct !== 'failed' &&
  ((f.k === 'map' && !!PARTY.live?.map && PARTY.live.map.rev !== SEEN.map?.rev) ||
    (f.k === 'pic' && f.at !== SEEN.shotAt && f === SEEN.feed.findLast(x => x.k === 'pic')));
export const hasSeen = () => !!(SEEN.map || SEEN.feed.length);

(function load() {
  let v: any;
  try {
    v = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    return;
  }
  if (!v) return;
  const live = normalizeLive(v);
  runInAction(() => {
    SEEN.code = String(v.code || '');
    SEEN.map = live?.map ?? null;
    SEEN.feed = live?.feed ?? [];
    SEEN.noteAt = Number(v.noteAt) || 0;
    SEEN.focusAt = Number(v.focusAt) || 0;
    SEEN.pingAt = Number(v.pingAt) || 0;
    SEEN.shotAt = Number(v.shotAt) || 0;
  });
  const open: number[] = Array.isArray(v.open) ? v.open.filter(Number.isInteger) : [];
  const rev = Number(v.rev) || 0;
  if (rev) readTiles(rev, open);
  else
    MEDIA.get(MAP_KEY).then(u => {
      // A newer one may have arrived while this was being read.
      if (!SEEN.tiles) runInAction(() => (SEEN.pic = normalizePicture(u)));
    });
  MEDIA.get(SHOT_KEY).then(u => {
    if (!SEEN.shot) runInAction(() => (SEEN.shot = normalizePicture(u)));
  });
})();
async function readTiles(rev: number, open: number[]) {
  runInAction(() => (SEEN.tiles = { rev, open, list: new Map() }));
  const read = await Promise.all(open.map(async i => [i, normalizePicture(await MEDIA.get(tileKey(rev, i)))] as const));
  const now = SEEN.tiles as SeenTiles | null;
  if (now?.rev !== rev) return;
  // What has come from the DM meanwhile is newer.
  const list = new Map(read.filter(([i, u]) => u && now.open.includes(i)));
  for (const [i, u] of now.list) list.set(i, u);
  runInAction(() => (SEEN.tiles = { ...now, list }));
}
/** The squares now on this device, in memory and in its store. */
function keepTiles(next: SeenTiles | null) {
  const was = SEEN.tiles;
  if (was === next) return;
  SEEN.tiles = next;
  if (SEEN.pic) SEEN.pic = '';
  if (!was) MEDIA.del(MAP_KEY);
  for (const i of was?.open ?? [])
    if (was!.rev !== next?.rev || !next.open.includes(i)) MEDIA.del(tileKey(was!.rev, i));
  if (next)
    for (const [i, u] of next.list)
      if (was?.rev !== next.rev || was.list.get(i) !== u) MEDIA.set(tileKey(next.rev, i), u);
}

/**
 * A spot the DM asked everyone to look at, or a map put on their screens; otherwise only where the DM’s view
 * is (dmShare.ts says how the two are told apart).
 */
export function isCall() {
  const f = SEEN.map?.focus;
  return !!f && (SEEN.map?.ping?.at === f.at || SEEN.feed.some(n => n.k === 'map' && n.at === f.at));
}
/** The DM's view is there to be followed. */
export const isLed = () => isLiveNow() && !!SEEN.map?.focus && !isCall();

/** What the DM has that this device hasn't noticed yet. */
export function news() {
  const m = SEEN.map;
  return {
    notes: SEEN.feed.filter(f => f.at > SEEN.noteAt && !awaited(f)),
    focus: m?.focus && m.focus.at !== SEEN.focusAt ? m.focus : null,
    ping: m?.ping && m.ping.at !== SEEN.pingAt ? m.ping : null,
  };
}
export function markSeen() {
  runInAction(() => {
    // Up to a picture that hasn't come yet: that one is still to be told.
    const wait = SEEN.feed.find(f => f.at > SEEN.noteAt && awaited(f))?.at ?? Number.POSITIVE_INFINITY;
    SEEN.noteAt = Math.max(SEEN.noteAt, ...SEEN.feed.map(f => f.at).filter(at => at < wait));
    if (SEEN.map?.focus) SEEN.focusAt = SEEN.map.focus.at;
    if (SEEN.map?.ping) SEEN.pingAt = SEEN.map.ping.at;
  });
}

export function forgetSeen() {
  runInAction(() => {
    keepTiles(null);
    Object.assign(SEEN, { code: '', map: null, feed: [], pic: '', shot: '', shotAt: 0 });
  });
  MEDIA.del(MAP_KEY);
  MEDIA.del(SHOT_KEY);
}

/** Takes in what arrives. Nothing is ever taken away because the DM stopped showing it. */
function take() {
  if (PARTY.watch || PARTY.status !== 'on') return;
  if (PARTY.shot && PARTY.shot.at !== SEEN.shotAt) {
    SEEN.shot = PARTY.shot.url;
    SEEN.shotAt = PARTY.shot.at;
    MEDIA.set(SHOT_KEY, PARTY.shot.url);
  }
  const live = PARTY.live;
  if (!live) return;
  if (SEEN.code !== PARTY.code) {
    // Another table: start afresh.
    keepTiles(null);
    Object.assign(SEEN, { code: PARTY.code, map: null, feed: [], noteAt: 0, focusAt: 0, pingAt: 0, pic: '' });
  }
  SEEN.feed = live.feed;
  if (!live.map) return;
  // The picture and the pins travel apart: they are only put together when they belong to each other.
  const now = PARTY.tiles;
  if (now?.rev === live.map.rev) {
    // Coming back to a map that is here already: each square stays until it has come again.
    const had = SEEN.tiles?.rev === now.rev ? SEEN.tiles.list : null;
    const list = new Map(now.list);
    if (had) for (const i of now.open) if (!list.has(i) && had.has(i)) list.set(i, had.get(i)!);
    keepTiles({ ...now, list });
  }
  if (SEEN.tiles?.rev === live.map.rev) SEEN.map = live.map;
}

/** Watches the table, for as long as the app runs. */
export function startPlayerFeed() {
  const stops = [
    reaction(
      () => [PARTY.status, PARTY.code, PARTY.watch, PARTY.live, PARTY.tiles, PARTY.shot],
      () => runInAction(take),
      { fireImmediately: true },
    ),
    autorun(
      () => {
        const { code, map, feed, noteAt, focusAt, pingAt, shotAt, tiles } = SEEN;
        const v = { code, map: toJS(map), feed, noteAt, focusAt, pingAt, shotAt, rev: tiles?.rev, open: tiles?.open };
        try {
          if (code) localStorage.setItem(KEY, JSON.stringify(v));
          else localStorage.removeItem(KEY);
        } catch {}
      },
      { delay: 100 },
    ),
  ];
  return () => {
    for (const s of stops) s();
  };
}
