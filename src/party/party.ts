import { compareStructural, observable, observableRef, reaction, runInAction, when } from 'mobx';
import { S } from '../store/state';
import { ui } from '../store/ui';
import { buildCard, buildMore, newRoomCode, parseRoomCode } from './card';
import type { DirectState, Links } from './direct';
import type { DmLive, SeenShot, SeenTiles, SentMap, SentShot } from './dmLive';
import type { DmTurn } from './dmTurn';
import type { DmView } from './dmView';
import { FIREBASE_CONFIG } from './firebaseConfig';
import { localTransport, type Members, PartyError, type PartyTransport } from './transport';

// ---------- Party Table: the session ----------
// One table at a time. While joined, a reaction republishes this device's card whenever one of its numbers
// changes (not on every keystroke in the notes), and the subscription mirrors everyone's cards into PARTY for the
// panel to show. Nothing here touches S beyond reading it, and nothing here is saved with a character.

/** UI-only: the table this device last joined, so a reload rejoins it. Never part of a sheet or an export. */
const TABLE_KEY = 'dnd5e-binder-table-v1';
/**
 * This tab's own part at the table, 'dm' or 'player'. TABLE_KEY is shared by every tab of the browser: without this, a DM's
 * tab reloading after a player's tab had joined would come back as a player and share that character.
 */
const ROLE_KEY = 'dnd5e-binder-table-role';
/** Set to '1' to carry cards between tabs of this browser instead of Firebase (development, end-to-end tests). */
export const PARTY_LOCAL_KEY = 'dnd5e-binder-party-local';
/** A remembered table is rejoined on reload for this long: one evening's session. */
const REJOIN_MS = 12 * 3600 * 1000;

export type PartyStatus = 'off' | 'connecting' | 'on' | 'error';
export const PARTY = observable(
  {
    status: 'off' as PartyStatus,
    code: '',
    /** This device's member id. */
    me: '',
    members: {} as Members,
    /** At the table as a DM: this device reads the cards and shares none of its own. */
    watch: false,
    /** This device opened the table as its DM, so it may show the players the round and their effects. */
    lead: false,
    /** For a player: what the DM is showing, while there is a fight. */
    dm: null as DmView | null,
    /** For a player: whose turn it is among the players, while the DM says. */
    turn: null as DmTurn | null,
    /** For a player: the DM's live map and feed, and the pictures as they arrive from the DM's own device. */
    live: null as DmLive | null,
    tiles: null as SeenTiles | null,
    shot: null as SeenShot | null,
    /** For a player: the link those come over. */
    direct: 'off' as DirectState,
    /** For the DM: each player's link, while something is shared. */
    links: {} as Links,
    error: '',
    /** A code from an invite link, waiting for the player to say "Join". */
    pending: '',
  },
  {
    members: observableRef,
    dm: observableRef,
    turn: observableRef,
    live: observableRef,
    tiles: observableRef,
    shot: observableRef,
    links: observableRef,
  },
);

export function partyMode(): 'firebase' | 'local' | '' {
  try {
    if (localStorage.getItem(PARTY_LOCAL_KEY) === '1') return 'local';
  } catch {}
  return FIREBASE_CONFIG.apiKey ? 'firebase' : '';
}
/** Whether this build can open a table at all (the Table button is hidden otherwise). */
export const partyAvailable = () => partyMode() !== '';

async function makeTransport(): Promise<PartyTransport> {
  const mode = partyMode();
  if (mode === 'local') return localTransport();
  if (!mode) throw new PartyError('The Party Table is not set up on this site yet.');
  // The Firebase SDK is its own chunk, fetched only when a table is opened or joined.
  const { firebaseTransport } = await import('./firebase');
  return firebaseTransport(FIREBASE_CONFIG);
}

let tp: PartyTransport | null = null;
let stops: (() => void)[] = [];

function stopAll() {
  for (const s of stops) s();
  stops = [];
}
async function disconnect() {
  stopAll();
  const t = tp;
  tp = null;
  if (t) await t.leave().catch(() => {});
}

/** The portrait, shrunk to a 64 px JPEG for the party grid ('' for none or on failure). */
function thumb(src: string): Promise<string> {
  if (!src) return Promise.resolve('');
  return new Promise(res => {
    const img = new Image();
    img.onerror = () => res('');
    img.onload = () => {
      const k = Math.min(1, 64 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = c.getContext('2d');
      if (!g) return res('');
      g.drawImage(img, 0, 0, c.width, c.height);
      res(c.toDataURL('image/jpeg', 0.7));
    };
    img.src = src;
  });
}

function remember(code: string, watch = false) {
  try {
    if (code) sessionStorage.setItem(ROLE_KEY, watch ? 'dm' : 'player');
    else sessionStorage.removeItem(ROLE_KEY);
    if (code) localStorage.setItem(TABLE_KEY, JSON.stringify({ code, t: Date.now(), ...(watch ? { watch } : {}) }));
    else localStorage.removeItem(TABLE_KEY);
  } catch {}
}
function remembered(): { code: string; watch: boolean } | null {
  try {
    const v = JSON.parse(localStorage.getItem(TABLE_KEY) || 'null');
    if (v && typeof v.code === 'string' && Date.now() - Number(v.t) < REJOIN_MS) {
      const role = sessionStorage.getItem(ROLE_KEY);
      return { code: v.code, watch: role ? role === 'dm' : v.watch === true };
    }
  } catch {}
  return null;
}

const failMsg = (e: unknown) =>
  e instanceof PartyError ? e.message : 'The table is unavailable right now. Your sheet works as normal.';

async function connect(code: string, create: boolean, quiet = false, watch = false) {
  await disconnect();
  runInAction(() => {
    PARTY.status = 'connecting';
    PARTY.code = code;
    PARTY.error = '';
    PARTY.pending = '';
    PARTY.members = {};
    PARTY.watch = watch;
    PARTY.lead = false;
    PARTY.dm = null;
    PARTY.turn = null;
    PARTY.live = null;
    PARTY.tiles = null;
    PARTY.shot = null;
    PARTY.direct = 'off';
    PARTY.links = {};
  });
  try {
    const t = await makeTransport();
    // Set before joining, so a join that fails halfway still disconnects in the catch below.
    tp = t;
    const me = await t.join(code, create, watch);
    const fail = (e: unknown) => runInAction(() => (PARTY.error = failMsg(e)));
    stops.push(
      t.subscribe(
        m =>
          runInAction(() => {
            PARTY.members = m;
            PARTY.error = '';
          }),
        fail,
      ),
    );
    // A DM shares nothing, least of all whichever character happens to be open on this device.
    if (!watch) {
      publishSheet(t, fail);
      stops.push(t.subscribeView(v => runInAction(() => (PARTY.dm = v))));
      stops.push(t.subscribeTurn(v => runInAction(() => (PARTY.turn = v))));
      stops.push(t.subscribeLive(v => runInAction(() => (PARTY.live = v))));
      stops.push(t.subscribeMap(v => runInAction(() => (PARTY.tiles = v))));
      stops.push(t.subscribeShot(v => runInAction(() => (PARTY.shot = v))));
      stops.push(t.subscribeDirect(v => runInAction(() => (PARTY.direct = v))));
    } else stops.push(t.subscribeLinks(v => runInAction(() => (PARTY.links = v))));
    runInAction(() => {
      PARTY.me = me;
      PARTY.lead = t.isDm();
      PARTY.status = 'on';
    });
    remember(code, watch);
  } catch (e) {
    await disconnect();
    runInAction(() => {
      // A quiet rejoin after a reload that no longer works just ends; there is nothing for the player to fix.
      // A DM in the middle of a session is told, and can try again with the same code.
      const drop = quiet && !watch;
      PARTY.status = drop ? 'off' : 'error';
      PARTY.code = drop ? '' : code;
      PARTY.error = drop ? '' : failMsg(e);
    });
    if (quiet && !watch) remember('');
  }
}
/** Keeps this device's card at the table up to date, until `stops` run. */
function publishSheet(t: PartyTransport, fail: (e: unknown) => void) {
  stops.push(
    reaction(
      () => buildCard(),
      card => {
        t.publish(card).catch(fail);
      },
      { equals: compareStructural, delay: 400, fireImmediately: true },
    ),
  );
  stops.push(
    reaction(
      () => S.portrait,
      p => {
        thumb(p)
          .then(u => t.publishPic(u))
          .catch(() => {});
      },
      { fireImmediately: true },
    ),
  );
  stops.push(
    reaction(
      () => buildMore(),
      more => {
        // After the card: the database wants that first.
        t.publish(buildCard())
          .then(() => t.publishMore(more))
          .catch(() => {});
      },
      { equals: compareStructural, delay: 600, fireImmediately: true },
    ),
  );
}

/** Opens a new table with a fresh code. */
export const openTable = (watch = false) => connect(newRoomCode(), true, false, watch);

/** Shows the players something (null: nothing any more). Only the DM who opened the table can. */
export function shareView(v: DmView | null) {
  if (PARTY.lead) tp?.publishView(v).catch(() => {});
}

/** Tells the players whose turn it is (null: nothing any more). A database with older rules refuses it, quietly. */
export function shareTurn(v: DmTurn | null) {
  if (PARTY.lead) tp?.publishTurn(v).catch(() => {});
}

/** For the DM who opened the table: the live map and feed (null: nothing any more). False when it didn't get there. */
export const shareLive = (v: DmLive | null) => asLead(t => t.publishLive(v));
/** The pictures go to the players' devices themselves. False when the table couldn't introduce them. */
export const shareMap = (m: SentMap | null) => asLead(t => t.publishMap(m));
export const shareShot = (s: SentShot | null) => asLead(t => t.publishShot(s));
/** For a player: look for the DM's device again, now. */
export const retryDirect = () => tp?.retryDirect();
async function asLead(send: (t: PartyTransport) => Promise<void>) {
  if (!PARTY.lead || !tp) return false;
  try {
    await send(tp);
    return true;
  } catch {
    return false;
  }
}

/** A DM's connection that failed: the same table again. */
export const retryTable = () => connect(PARTY.code, PARTY.watch, true, PARTY.watch);

/** Joins with a typed code or a pasted invite link. Returns false when it isn't a code at all. */
export function joinTable(raw: string, watch = false): boolean {
  const code = parseRoomCode(raw);
  if (!code) {
    runInAction(() => {
      PARTY.error = 'That code doesn’t look right: it is 6 letters and numbers, like K7F-Q2M.';
    });
    return false;
  }
  connect(code, false, false, watch);
  return true;
}

export async function leaveTable() {
  remember('');
  await disconnect();
  runInAction(() => {
    PARTY.status = 'off';
    PARTY.code = '';
    PARTY.me = '';
    PARTY.members = {};
    PARTY.watch = false;
    PARTY.lead = false;
    PARTY.dm = null;
    PARTY.turn = null;
    PARTY.live = null;
    PARTY.tiles = null;
    PARTY.shot = null;
    PARTY.direct = 'off';
    PARTY.links = {};
    PARTY.error = '';
  });
}

/**
 * Members in table order: this device first, then by rolled initiative when an encounter runs, then by name. With
 * `byInit`, a running encounter puts everyone (this device too) in initiative order — the turn order at the table.
 */
export function partyOrder(byInit = false): [string, Members[string]][] {
  const fight = byInit && Object.values(PARTY.members).some(m => m?.card?.enc);
  return Object.entries(PARTY.members)
    .filter(([, m]) => m?.card)
    .sort(([a, x], [b, y]) => {
      if (!fight && a === PARTY.me) return -1;
      if (!fight && b === PARTY.me) return 1;
      const ix = x.card.enc?.init ?? -99;
      const iy = y.card.enc?.init ?? -99;
      return iy - ix || x.card.name.localeCompare(y.card.name);
    });
}

/**
 * At boot: an invite link (#table=CODE) waits for the player's yes, shown once the roster screen, the DM Screen and
 * the wizard are out of the way (so they first pick the character to bring). Otherwise a table joined in the last
 * few hours is quietly rejoined.
 */
export function initParty() {
  addEventListener('hashchange', takeInvite);
  if (takeInvite()) return;
  const was = remembered();
  if (was && partyAvailable()) connect(was.code, was.watch, true, was.watch);
}
/** Reads an invite link from the address (at boot, or pasted into an open tab); true when there was one. */
function takeInvite(): boolean {
  if (!/[#&]table=/i.test(location.hash)) return false;
  const code = parseRoomCode(location.hash);
  try {
    history.replaceState(null, '', location.pathname + location.search);
  } catch {}
  if (!code) return false;
  if (code === PARTY.code && PARTY.status === 'on') {
    ui.party = true;
    return true;
  }
  PARTY.pending = code;
  when(
    () => !ui.charSelect && !ui.wizard && !ui.dm,
    () => {
      ui.party = true;
    },
  );
  return true;
}
