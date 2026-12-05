import { compareStructural, observable, observableRef, reaction, runInAction, when } from 'mobx';
import { S } from '../store/state';
import { ui } from '../store/ui';
import { buildCard, newRoomCode, parseRoomCode } from './card';
import { FIREBASE_CONFIG } from './firebaseConfig';
import { localTransport, type Members, PartyError, type PartyTransport } from './transport';

// ---------- Party Table: the session ----------
// One table at a time. While joined, a reaction republishes this device's card whenever one of its numbers
// changes (not on every keystroke in the notes), and the subscription mirrors everyone's cards into PARTY for the
// panel to show. Nothing here touches S beyond reading it, and nothing here is saved with a character.

/** UI-only: the table this device last joined, so a reload rejoins it. Never part of a sheet or an export. */
const TABLE_KEY = 'dnd5e-binder-table-v1';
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
    error: '',
    /** A code from an invite link, waiting for the player to say "Join". */
    pending: '',
  },
  { members: observableRef },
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

function remember(code: string) {
  try {
    if (code) localStorage.setItem(TABLE_KEY, JSON.stringify({ code, t: Date.now() }));
    else localStorage.removeItem(TABLE_KEY);
  } catch {}
}
function remembered(): string {
  try {
    const v = JSON.parse(localStorage.getItem(TABLE_KEY) || 'null');
    if (v && typeof v.code === 'string' && Date.now() - Number(v.t) < REJOIN_MS) return v.code;
  } catch {}
  return '';
}

const failMsg = (e: unknown) =>
  e instanceof PartyError ? e.message : 'The table is unavailable right now. Your sheet works as normal.';

async function connect(code: string, create: boolean, quiet = false) {
  await disconnect();
  runInAction(() => {
    PARTY.status = 'connecting';
    PARTY.code = code;
    PARTY.error = '';
    PARTY.pending = '';
    PARTY.members = {};
  });
  try {
    const t = await makeTransport();
    // Set before joining, so a join that fails halfway still disconnects in the catch below.
    tp = t;
    const me = await t.join(code, create);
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
    runInAction(() => {
      PARTY.me = me;
      PARTY.status = 'on';
    });
    remember(code);
  } catch (e) {
    await disconnect();
    runInAction(() => {
      // A quiet rejoin after a reload that no longer works just ends; there is nothing for the player to fix.
      PARTY.status = quiet ? 'off' : 'error';
      PARTY.code = quiet ? '' : code;
      PARTY.error = quiet ? '' : failMsg(e);
    });
    if (quiet) remember('');
  }
}

/** Opens a new table with a fresh code. */
export const openTable = () => connect(newRoomCode(), true);

/** Joins with a typed code or a pasted invite link. Returns false when it isn't a code at all. */
export function joinTable(raw: string): boolean {
  const code = parseRoomCode(raw);
  if (!code) {
    runInAction(() => {
      PARTY.error = 'That code doesn’t look right: it is 6 letters and numbers, like K7F-Q2M.';
    });
    return false;
  }
  connect(code, false);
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
 * At boot: an invite link (#table=CODE) waits for the player's yes, shown once the roster screen and the
 * wizard are out of the way (so they first pick the character to bring). Otherwise a table joined in the last
 * few hours is quietly rejoined.
 */
export function initParty() {
  addEventListener('hashchange', takeInvite);
  if (takeInvite()) return;
  const code = remembered();
  if (code && partyAvailable()) connect(code, false, true);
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
    () => !ui.charSelect && !ui.wizard,
    () => {
      ui.party = true;
    },
  );
  return true;
}
