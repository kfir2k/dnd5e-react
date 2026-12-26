import { autorun, compareShallow, observable, reaction, runInAction, toJS } from 'mobx';
import { uiAlert } from '../../components/dialogs';
import { type LiveNote, MAX_FEED, MAX_NOTE, type SentShot, toBytes } from '../../party/dmLive';
import { openTable, PARTY, partyAvailable, shareLive, shareMap, shareShot } from '../../party/party';
import { MEDIA } from '../../store/media';
import { ui } from '../../store/ui';
import { atlas, atlasStage, fogs, type GameMap, loadFog, loadPicture, mapById, type Pin, saveNow, st } from './atlas';
import { type Cut, composeShot, composeTiles } from './fog';
import { buildLive, type LiveSource } from './payload';

// ---------- The DM's live session ----------
// "Share with players" is the only way anything about a map leaves this device. The session (which map, the notes) is
// kept here so a reload of the DM's tab picks it up again as soon as the table is back.
//
// What a player's device does with a spot to look at (`focus`) is told by its time, so nothing new has to travel:
//   the same time as the note of a new map   "open this map on their screens"
//   the same time as the ping                "call everyone here"
//   a time of its own                        "my view moved": followed by a map that is open, and never news

const KEY = 'dnd5e-binder-live-dm-v1';
/** The last picture shown, kept so a reload doesn't take it back from the players. */
const SHOT_KEY = 'live:dm-shot';
/** A session left on is picked up after a reload for this long (one evening, as the table itself is). */
const RESUME_MS = 12 * 3600 * 1000;

export const LIVE = observable({
  on: false,
  /** The table the session belongs to. */
  code: '',
  /** The map the players see: not necessarily the one the DM is looking at. */
  mapId: '',
  feed: [] as LiveNote[],
  focus: null as LiveSource['focus'],
  ping: null as LiveSource['ping'],
  shot: '',
  /** The last send was refused. */
  failed: false,
  /** "Share with players" was pressed before there was a table: this map goes up as soon as there is one. */
  want: '',
  /** How sharing behaves, kept from one evening to the next. */
  set: {
    /** A map that is shown opens on the players' screens by itself. */
    open: true,
    /** The players' view moves with the DM's. */
    follow: false,
    /** A new pin is one the players see. */
    pins: false,
  },
});

(function load() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (v?.set)
      for (const k of ['open', 'follow', 'pins'] as const) if (typeof v.set[k] === 'boolean') LIVE.set[k] = v.set[k];
    if (v && typeof v.code === 'string') {
      LIVE.on = v.on === true && Date.now() - Number(v.t) < RESUME_MS;
      LIVE.code = v.code;
      LIVE.mapId = String(v.mapId || '');
      LIVE.feed = Array.isArray(v.feed) ? v.feed : [];
      LIVE.focus = v.focus || null;
      LIVE.ping = v.ping || null;
    }
  } catch {}
})();
const shotRead: Promise<void> = MEDIA.get(SHOT_KEY).then(u => {
  if (u && !LIVE.shot) runInAction(() => (LIVE.shot = u));
});

/** This device opened the table it is at, so it may show things there. */
export const canShare = () => PARTY.status === 'on' && PARTY.lead;
/** Live at the table as it is now. */
export const isOn = () => LIVE.on && (!PARTY.code || PARTY.code === LIVE.code);
const sending = () => LIVE.on && canShare() && PARTY.code === LIVE.code;

let last = 0;
/** A time that is never repeated, so each note, ping and picture is told apart. */
const stamp = () => {
  last = Math.max(last + 1, Date.now());
  return last;
};

function note(k: LiveNote['k'], text: string, pin?: string) {
  const n: LiveNote = { at: stamp(), k, text: text.slice(0, MAX_NOTE) };
  if (pin) n.pin = pin;
  // Only the latest picture can still be opened, and a pin is news once.
  const keep = LIVE.feed.filter(f => !(k === 'pic' && f.k === 'pic') && !(pin && f.pin === pin));
  LIVE.feed = [...keep, n].slice(-MAX_FEED);
}

/** The one button: this map in front of the players, with a table opened for them first where there is none. */
export function share(mapId: string) {
  if (canShare()) goLive(mapId);
  else if (partyAvailable() && PARTY.status === 'off') openTableFor(mapId);
}
/** A new table of this device's own, and then this map on it. */
export function openTableFor(mapId: string) {
  LIVE.want = mapId;
  openTable(true);
}
export function goLive(mapId: string) {
  if (!canShare()) return;
  runInAction(() => {
    if (LIVE.code !== PARTY.code) {
      // Another table: nothing from the last one goes with it.
      Object.assign(LIVE, { code: PARTY.code, feed: [], focus: null, ping: null, shot: '' });
      MEDIA.del(SHOT_KEY);
    }
    LIVE.on = true;
    LIVE.failed = false;
    LIVE.want = '';
    showMap(mapId, true);
  });
}
/** Puts this map in front of the players. */
export function showMap(mapId: string, again = false) {
  if (!again && mapId === LIVE.mapId) return;
  runInAction(() => {
    LIVE.mapId = mapId;
    LIVE.focus = null;
    const m = mapById(mapId);
    if (!m) return;
    // Shown again: told once, as the newest.
    const latest = [...LIVE.feed].reverse().find(f => f.k === 'map');
    if (latest?.text === m.name) LIVE.feed = LIVE.feed.filter(f => f.at !== latest.at);
    note('map', m.name);
    holdView();
    if (LIVE.set.open) LIVE.focus = { x: 50, y: 50, z: 1, at: last, map: mapId };
  });
}

export function stopLive() {
  generation++;
  running = false;
  runInAction(() => {
    LIVE.on = false;
    LIVE.failed = false;
  });
  sent = '';
  // Refused quietly where this device isn't the DM; players keep what they last saw.
  shareLive(null);
  shareMap(null);
  shareShot(null);
}

export function setPinShown(m: GameMap, p: Pin, shown: boolean) {
  runInAction(() => {
    p.shown = shown;
    LIVE.feed = LIVE.feed.filter(f => f.pin !== p.id);
    if (shown && isOn() && LIVE.mapId === m.id) note('pin', p.label, p.id);
  });
  saveNow();
}
export function sendMessage(text: string) {
  if (!text.trim() || !isOn()) return false;
  runInAction(() => note('msg', text.trim()));
  return true;
}
export async function showPicture(file: File) {
  let url: string;
  try {
    url = await composeShot(file);
  } catch {
    uiAlert('Could not load that image file.');
    return;
  }
  if (!isOn()) return;
  await MEDIA.set(SHOT_KEY, url);
  runInAction(() => {
    LIVE.shot = url;
    note('pic', '');
  });
}
/** Brings everyone to this spot, as far in as the DM is, and opens the map where it is closed. */
export function callEveryone({ x, y }: { x: number; y: number }) {
  holdView();
  runInAction(() => {
    const at = stamp();
    LIVE.focus = { x, y, z: atlasStage.middle().z, at, map: LIVE.mapId };
    LIVE.ping = { x, y, at, map: LIVE.mapId };
  });
}
export function ping(at: { x: number; y: number }) {
  runInAction(() => (LIVE.ping = { ...at, at: stamp(), map: LIVE.mapId }));
}

// ---- Following the DM's view ----
const leading = () => LIVE.set.follow && sending() && ui.dm && ui.map && atlas.active === LIVE.mapId;
let viewTimer: ReturnType<typeof setTimeout> | undefined;
/** Until when the view waits: a call or a new map takes the same place, and has to arrive first. */
let viewWaits = 0;
const CALL_MS = 2500;
function holdView() {
  clearTimeout(viewTimer);
  viewTimer = undefined;
  viewWaits = Date.now() + CALL_MS;
}
function sendView() {
  viewTimer = undefined;
  if (!leading()) return;
  const now = atlasStage.middle();
  const f = LIVE.focus;
  if (
    f?.map === LIVE.mapId &&
    Math.abs(f.x - now.x) < 0.3 &&
    Math.abs(f.y - now.y) < 0.3 &&
    Math.abs(f.z - now.z) < 0.02
  )
    return;
  runInAction(() => (LIVE.focus = { ...now, at: stamp(), map: LIVE.mapId }));
}
function viewMoved() {
  // The last position always goes: one send per pause this long, however much moves in between.
  if (viewTimer === undefined && leading()) viewTimer = setTimeout(sendView, Math.max(350, viewWaits - Date.now()));
}
export function setSharing(key: keyof typeof LIVE.set, on: boolean) {
  runInAction(() => {
    LIVE.set[key] = on;
    // Nothing is left on their screens that says there is a view to go back to.
    if (key === 'follow' && !on) LIVE.focus = null;
  });
  if (key === 'follow' && on) viewMoved();
}

// ---- Sending ----
// The words go through the table; the pictures go to the players' own devices (direct.ts), which are handed only the
// squares that have changed. One thing at a time and in order. A change while sending is sent after.
let generation = 0;
let running = false;
let dirty = false;
/** What is at the table now, so nothing is sent twice. */
let sent = '';
let composed: { id: string; cut: Cut } | null = null;
let shot: { url: string; at: number; sent: SentShot } | null = null;

async function picture(m: GameMap) {
  const [url, ops] = await Promise.all([loadPicture(m.id), loadFog(m.id)]);
  if (!url) return null;
  const was = composed?.id === m.id && composed.cut.url === url ? composed.cut : null;
  if (was?.ops === ops) return was;
  const cut = await composeTiles(url, ops, was?.rev ?? stamp(), was);
  composed = { id: m.id, cut };
  return cut;
}
/** The picture being shown, under the time of the note that speaks of it. */
function shown() {
  const at = LIVE.feed.findLast(f => f.k === 'pic')?.at;
  if (!at || !LIVE.shot) return null;
  if (shot?.at !== at || shot.url !== LIVE.shot) shot = { url: LIVE.shot, at, sent: { at, data: toBytes(LIVE.shot) } };
  return shot.sent;
}

async function send() {
  const mine = generation;
  const current = () => mine === generation && sending();
  running = true;
  while (dirty && current()) {
    dirty = false;
    try {
      await shotRead;
      const m = mapById(LIVE.mapId);
      const pic = m ? await picture(m) : null;
      // The map may have changed while it was being drawn.
      if (!current()) break;
      if (dirty) continue;
      let ok = (await shareMap(pic)) && (await shareShot(shown()));
      const live = buildLive(toJS({ feed: LIVE.feed, focus: LIVE.focus, ping: LIVE.ping }), toJS(m), pic);
      const text = JSON.stringify(live);
      if (current() && sent !== text) {
        if (await shareLive(live)) {
          if (mine === generation) sent = text;
        } else ok = false;
      }
      if (current()) runInAction(() => (LIVE.failed = !ok));
    } catch {
      if (current()) runInAction(() => (LIVE.failed = true));
    }
  }
  if (mine === generation) running = false;
}
function kick() {
  dirty = true;
  if (!running) send();
}
export const retrySend = () => kick();

/** Watches the session and the map it shows, for as long as the app runs. */
export function startDmShare() {
  let code = PARTY.code;
  atlasStage.onView(viewMoved);
  const stops = [
    // The table that "Share with players" opened is there, or it isn't going to be.
    reaction(
      () => [canShare(), PARTY.status] as const,
      ([ready, status]) => {
        if (!LIVE.want || status === 'connecting') return;
        if (ready) goLive(LIVE.want);
        else runInAction(() => (LIVE.want = ''));
      },
      { equals: compareShallow },
    ),
    autorun(() => {
      const v = JSON.stringify({
        t: Date.now(),
        on: LIVE.on,
        code: LIVE.code,
        mapId: LIVE.mapId,
        feed: LIVE.feed,
        focus: LIVE.focus,
        ping: LIVE.ping,
        set: LIVE.set,
      });
      // A device that has never shared a map keeps nothing.
      if (!LIVE.code) return;
      try {
        localStorage.setItem(KEY, v);
      } catch {}
    }),
    // Leaving the table ends the session; a reload doesn't pass through here.
    reaction(
      () => PARTY.code,
      now => {
        if (LIVE.on && code && !now) runInAction(() => (LIVE.on = false));
        code = now;
      },
    ),
    // The table is back, or newly ours: whatever was there is gone, so everything goes again.
    reaction(
      () => sending(),
      on => {
        generation++;
        running = false;
        sent = '';
        if (on) kick();
      },
      { fireImmediately: true },
    ),
    reaction(
      () => {
        if (!sending()) return null;
        const m = mapById(LIVE.mapId);
        return [
          m && st.img[m.id],
          m && fogs.get(m.id),
          LIVE.shot,
          JSON.stringify(buildLive(LIVE, m, { rev: 0, w: 1, h: 1 })),
        ];
      },
      v => {
        if (v) kick();
      },
      { equals: compareShallow, delay: 250 },
    ),
    // A map that has been deleted is not on show any more.
    reaction(
      () => atlas.maps.map(m => m.id).join(),
      () => {
        if (LIVE.mapId && !mapById(LIVE.mapId)) runInAction(() => (LIVE.mapId = ''));
      },
    ),
  ];
  return () => {
    atlasStage.onView(null);
    clearTimeout(viewTimer);
    viewTimer = undefined;
    for (const s of stops) s();
  };
}
