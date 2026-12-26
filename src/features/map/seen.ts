import { autorun, observable, observableRef, reaction, runInAction, toJS } from 'mobx';
import { type LiveMap, type LiveNote, normalizeLive, normalizePicture } from '../../party/dmLive';
import { PARTY } from '../../party/party';
import { MEDIA } from '../../store/media';
import { pictureRev } from './payload';

// ---------- What the DM has shown this device ----------
// The last map, pins and notes seen are kept here, so they can still be read after the session. Never part of a sheet.

const KEY = 'dnd5e-binder-live-map-v1';
const MAP_KEY = 'live:map';
const SHOT_KEY = 'live:shot';

export const SEEN = observable(
  {
    /** The table it came from. */
    code: '',
    map: null as LiveMap | null,
    feed: [] as LiveNote[],
    pic: '',
    shot: '',
    /** The newest note, spot and ping already noticed: the DM's clock, only ever compared with itself. */
    noteAt: 0,
    focusAt: 0,
    pingAt: 0,
  },
  { map: observableRef, feed: observableRef },
);

/** The DM is showing it right now. */
export const isLiveNow = () => PARTY.status === 'on' && !PARTY.watch && !!PARTY.live;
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
  });
  MEDIA.get(MAP_KEY).then(u => {
    // A newer one may have arrived while this was being read.
    if (!SEEN.pic) runInAction(() => (SEEN.pic = normalizePicture('map', u)));
  });
  MEDIA.get(SHOT_KEY).then(u => {
    if (!SEEN.shot) runInAction(() => (SEEN.shot = normalizePicture('shot', u)));
  });
})();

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
    notes: SEEN.feed.filter(f => f.at > SEEN.noteAt),
    focus: m?.focus && m.focus.at !== SEEN.focusAt ? m.focus : null,
    ping: m?.ping && m.ping.at !== SEEN.pingAt ? m.ping : null,
  };
}
export function markSeen() {
  runInAction(() => {
    SEEN.noteAt = Math.max(SEEN.noteAt, ...SEEN.feed.map(f => f.at));
    if (SEEN.map?.focus) SEEN.focusAt = SEEN.map.focus.at;
    if (SEEN.map?.ping) SEEN.pingAt = SEEN.map.ping.at;
  });
}

export function forgetSeen() {
  runInAction(() => Object.assign(SEEN, { code: '', map: null, feed: [], pic: '', shot: '' }));
  MEDIA.del(MAP_KEY);
  MEDIA.del(SHOT_KEY);
}

/** Takes in what arrives. Nothing is ever taken away because the DM stopped showing it. */
function take() {
  if (PARTY.watch || PARTY.status !== 'on') return;
  if (PARTY.shot && PARTY.shot !== SEEN.shot) {
    SEEN.shot = PARTY.shot;
    MEDIA.set(SHOT_KEY, PARTY.shot);
  }
  const live = PARTY.live;
  if (!live) return;
  if (SEEN.code !== PARTY.code) {
    // Another table: start afresh.
    Object.assign(SEEN, { code: PARTY.code, map: null, feed: [], noteAt: 0, focusAt: 0, pingAt: 0, pic: '' });
    MEDIA.del(MAP_KEY);
  }
  SEEN.feed = live.feed;
  if (!live.map) return;
  // The picture and the pins travel apart: they are only put together when they belong to each other.
  if (PARTY.mapPic && pictureRev(PARTY.mapPic) === live.map.rev) {
    if (SEEN.pic !== PARTY.mapPic) {
      SEEN.pic = PARTY.mapPic;
      MEDIA.set(MAP_KEY, PARTY.mapPic);
    }
    SEEN.map = live.map;
  } else if (SEEN.pic && pictureRev(SEEN.pic) === live.map.rev) SEEN.map = live.map;
}

/** Watches the table, for as long as the app runs. */
export function startPlayerFeed() {
  const stops = [
    reaction(
      () => [PARTY.status, PARTY.code, PARTY.watch, PARTY.live, PARTY.mapPic, PARTY.shot],
      () => runInAction(take),
      { fireImmediately: true },
    ),
    autorun(
      () => {
        const { code, map, feed, noteAt, focusAt, pingAt } = SEEN;
        try {
          if (code) localStorage.setItem(KEY, JSON.stringify({ code, map: toJS(map), feed, noteAt, focusAt, pingAt }));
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
