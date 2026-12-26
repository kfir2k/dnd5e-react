import { autorun, compareShallow, observable, reaction, runInAction, toJS } from 'mobx';
import { uiAlert } from '../../components/dialogs';
import { type LiveNote, MAX_FEED, MAX_NOTE } from '../../party/dmLive';
import { PARTY, shareLive, sharePicture } from '../../party/party';
import { MEDIA } from '../../store/media';
import { atlas, fogs, type GameMap, loadFog, loadPicture, mapById, type Pin, saveNow, st } from './atlas';
import { composeMap, composeShot, type FogOp } from './fog';
import { buildLive, type LiveSource, type SentPicture } from './payload';

// ---------- The DM's live session ----------
// "Go live" is the only way anything about a map leaves this device. The session (which map, the notes) is kept here
// so a reload of the DM's tab picks it up again as soon as the table is back.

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
});

(function load() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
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
    showMap(mapId, true);
  });
}
/** Puts this map in front of the players. */
export function showMap(mapId: string, again = false) {
  if (!again && mapId === LIVE.mapId) return;
  LIVE.mapId = mapId;
  const m = mapById(mapId);
  const latest = [...LIVE.feed].reverse().find(f => f.k === 'map');
  if (m && latest?.text !== m.name) note('map', m.name);
}

export function stopLive() {
  generation++;
  running = false;
  runInAction(() => {
    LIVE.on = false;
    LIVE.failed = false;
  });
  sent = {};
  if (st.tool === 'ping') st.tool = 'move';
  // Refused quietly where this device isn't the DM; players keep what they last saw.
  shareLive(null);
  sharePicture('map', '');
  sharePicture('shot', '');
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
export function bringHere(at: { x: number; y: number; z: number }) {
  runInAction(() => (LIVE.focus = { ...at, at: stamp(), map: LIVE.mapId }));
}
export function ping(at: { x: number; y: number }) {
  runInAction(() => (LIVE.ping = { ...at, at: stamp(), map: LIVE.mapId }));
}

// ---- Sending ----
// One thing at a time and in order: the picture first, then what goes on it. A change while sending is sent after.
let generation = 0;
let running = false;
let dirty = false;
/** What is at the table now, so nothing is sent twice. */
let sent: { map?: string; shot?: string; live?: string } = {};
let composed: (SentPicture & { url: string; id: string; from: string; ops: FogOp[] }) | null = null;

async function picture(m: GameMap) {
  const [url, ops] = await Promise.all([loadPicture(m.id), loadFog(m.id)]);
  if (!url) return null;
  if (!composed || composed.id !== m.id || composed.from !== url || composed.ops !== ops)
    composed = { ...(await composeMap(url, ops, stamp())), id: m.id, from: url, ops };
  return composed;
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
      let ok = true;
      const put = async (key: 'map' | 'shot' | 'live', value: string, go: () => Promise<boolean>) => {
        if (!current() || sent[key] === value) return;
        if (await go()) {
          if (mine === generation) sent[key] = value;
        } else ok = false;
      };
      const mapUrl = pic?.url ?? '';
      await put('map', mapUrl, () => sharePicture('map', mapUrl));
      const shot = LIVE.feed.some(f => f.k === 'pic') ? LIVE.shot : '';
      await put('shot', shot, () => sharePicture('shot', shot));
      const live = buildLive(toJS({ feed: LIVE.feed, focus: LIVE.focus, ping: LIVE.ping }), toJS(m), pic);
      await put('live', JSON.stringify(live), () => shareLive(live));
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
  const stops = [
    autorun(() => {
      const v = JSON.stringify({
        t: Date.now(),
        on: LIVE.on,
        code: LIVE.code,
        mapId: LIVE.mapId,
        feed: LIVE.feed,
        focus: LIVE.focus,
        ping: LIVE.ping,
      });
      // A device that has never gone live keeps nothing.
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
        sent = {};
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
    for (const s of stops) s();
  };
}
