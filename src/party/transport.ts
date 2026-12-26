import type { PartyCard, PartyMore } from './card';
import { type Direct, directPictures, type Pictures } from './direct';
import type { DmLive } from './dmLive';
import type { DmTurn } from './dmTurn';
import type { DmView } from './dmView';

// ---------- How cards travel between devices ----------
// One small interface, two ways to carry it: Firebase (firebase.ts, loaded only when a table is opened) for real
// play across devices, and a BroadcastChannel between tabs of one browser (below) for development and the
// end-to-end tests, which must not depend on a live Firebase project.

export interface Member {
  card: PartyCard;
  /** 64 px portrait thumbnail (data URL), sent apart from the card so a number change doesn't resend it. */
  pic?: string;
  /** Extra numbers for a DM; missing when that player's table doesn't accept them yet. */
  more?: PartyMore;
}
export type Members = Record<string, Member>;

export interface PartyTransport extends Pictures {
  /**
   * Opens (`create`) or joins the room; resolves to this device's member id. Rejects with a readable message.
   * `watch`: only to read (a DM). Nothing is published, so no member appears, and the table is kept open.
   */
  join(code: string, create: boolean, watch?: boolean): Promise<string>;
  publish(card: PartyCard): Promise<void>;
  publishPic(pic: string): Promise<void>;
  publishMore(more: PartyMore): Promise<void>;
  /** Every member's card (this device's own included), each time any of them changes. */
  subscribe(cb: (members: Members) => void, onError?: (e: Error) => void): () => void;
  /** Whether this device opened the table as its DM, and so may show the players something. A code is not enough. */
  isDm(): boolean;
  /** The DM's word to the players; null takes it back. Does nothing unless `isDm()`. */
  publishView(view: DmView | null): Promise<void>;
  subscribeView(cb: (view: DmView | null) => void): () => void;
  /** Whose turn it is among the players; null takes it back. Does nothing unless `isDm()`. */
  publishTurn(turn: DmTurn | null): Promise<void>;
  subscribeTurn(cb: (turn: DmTurn | null) => void): () => void;
  /** The DM's live map and feed; null takes them back. Does nothing unless `isDm()`. Rejects when refused. */
  publishLive(live: DmLive | null): Promise<void>;
  subscribeLive(cb: (live: DmLive | null) => void): () => void;
  /** Removes this device's card and disconnects. */
  leave(): Promise<void>;
}

/** Thrown with a message the panel can show as is. */
export class PartyError extends Error {}

// ---------- BroadcastChannel transport (same browser, other tabs) ----------
type Msg =
  | { t: 'hello'; from: string }
  | { t: 'card'; from: string; card: PartyCard }
  | { t: 'pic'; from: string; pic: string }
  | { t: 'more'; from: string; more: PartyMore }
  | { t: 'view'; from: string; view: DmView | null }
  | { t: 'turn'; from: string; turn: DmTurn | null }
  | { t: 'live'; from: string; live: DmLive | null }
  | { t: 'offer'; from: string; text: string | null }
  | { t: 'answer'; from: string; to: string; text: string }
  | { t: 'bye'; from: string };

export function localTransport(): PartyTransport {
  // The same after a reload, like a Firebase user id.
  const ID = 'dnd5e-binder-party-local-id';
  const me = sessionStorage.getItem(ID) || `l${Math.random().toString(36).slice(2, 10)}`;
  sessionStorage.setItem(ID, me);
  const members: Members = {};
  const subs = new Set<(m: Members) => void>();
  let ch: BroadcastChannel | null = null;
  let mine: Member | null = null;
  let dm = false;
  let view: DmView | null = null;
  /** Which device is the DM, by what it has sent. */
  let dmFrom = '';
  const viewSubs = new Set<(v: DmView | null) => void>();
  const seen = (v: DmView | null) => {
    view = v;
    for (const cb of viewSubs) cb(v);
  };
  let turn: DmTurn | null = null;
  const turnSubs = new Set<(v: DmTurn | null) => void>();
  const seenTurn = (v: DmTurn | null) => {
    turn = v;
    for (const cb of turnSubs) cb(v);
  };
  let live: DmLive | null = null;
  const liveSubs = new Set<(v: DmLive | null) => void>();
  const seenLive = (v: DmLive | null) => {
    live = v;
    direct.live(v);
    for (const cb of liveSubs) cb(v);
  };
  const post = (m: Msg) => ch?.postMessage(m);
  const offers: Record<string, string> = {};
  let onOffers = (_: Record<string, string>) => {};
  let onAnswer = (_: string) => {};
  // Pictures go tab to tab over a real direct link here too, so the tests go the same way as a game does.
  const direct: Direct = directPictures(
    {
      offer: async text => post({ t: 'offer', from: me, text }),
      answer: async (to, text) => post({ t: 'answer', from: me, to, text }),
      onAnswer(cb) {
        onAnswer = cb;
        return () => {
          onAnswer = () => {};
        };
      },
      onOffers(cb) {
        onOffers = cb;
        return () => {
          onOffers = () => {};
        };
      },
    },
    () => new RTCPeerConnection(),
  );
  const emit = () => {
    direct.seats(Object.keys(members).filter(id => id !== me));
    for (const cb of subs) cb({ ...members });
  };
  const onMsg = (e: MessageEvent<Msg>) => {
    const m = e.data;
    if (m.from === me) return;
    if (m.t === 'hello') {
      if (dm && view) post({ t: 'view', from: me, view });
      if (dm && turn) post({ t: 'turn', from: me, turn });
      if (dm && live) post({ t: 'live', from: me, live });
      // A newcomer: tell them who is here.
      if (mine) {
        post({ t: 'card', from: me, card: mine.card });
        if (mine.pic) post({ t: 'pic', from: me, pic: mine.pic });
        if (mine.more) post({ t: 'more', from: me, more: mine.more });
      }
      return;
    }
    if (m.t === 'view') {
      dmFrom = m.from;
      return seen(m.view);
    }
    if (m.t === 'turn') {
      dmFrom = m.from;
      return seenTurn(m.turn);
    }
    if (m.t === 'live') {
      dmFrom = m.from;
      return seenLive(m.live);
    }
    if (m.t === 'offer') {
      if (m.text) offers[m.from] = m.text;
      else delete offers[m.from];
      return onOffers({ ...offers });
    }
    if (m.t === 'answer') {
      if (m.to === me) onAnswer(m.text);
      return;
    }
    // The DM is gone: so is everything they were showing.
    if (m.t === 'bye' && m.from === dmFrom) {
      seen(null);
      seenTurn(null);
      seenLive(null);
    }
    if (m.t === 'bye') delete members[m.from];
    else if (m.t === 'card') members[m.from] = { ...members[m.from], card: m.card };
    else if (m.t === 'pic' && members[m.from]) members[m.from].pic = m.pic;
    else if (m.t === 'more' && members[m.from]) members[m.from] = { ...members[m.from], more: m.more };
    emit();
  };
  const bye = () => post({ t: 'bye', from: me });
  return {
    ...direct.api,
    async join(code, _create, watch = false) {
      dm = watch;
      ch = new BroadcastChannel(`dnd5e-binder-party-${code}`);
      ch.onmessage = onMsg;
      addEventListener('pagehide', bye);
      post({ t: 'hello', from: me });
      return me;
    },
    async publish(card) {
      mine = { ...mine, card };
      members[me] = mine;
      post({ t: 'card', from: me, card });
      emit();
    },
    async publishPic(pic) {
      if (!mine) return;
      mine.pic = pic;
      members[me] = mine;
      post({ t: 'pic', from: me, pic });
      emit();
    },
    async publishMore(more) {
      if (!mine) return;
      mine = { ...mine, more };
      members[me] = mine;
      post({ t: 'more', from: me, more });
      emit();
    },
    subscribe(cb) {
      subs.add(cb);
      cb({ ...members });
      return () => subs.delete(cb);
    },
    isDm: () => dm,
    async publishView(v) {
      if (!dm) return;
      view = v;
      post({ t: 'view', from: me, view: v });
    },
    subscribeView(cb) {
      viewSubs.add(cb);
      cb(view);
      return () => viewSubs.delete(cb);
    },
    async publishTurn(v) {
      if (!dm) return;
      turn = v;
      post({ t: 'turn', from: me, turn: v });
    },
    subscribeTurn(cb) {
      turnSubs.add(cb);
      cb(turn);
      return () => turnSubs.delete(cb);
    },
    async publishLive(v) {
      if (!dm) return;
      live = v;
      post({ t: 'live', from: me, live: v });
    },
    subscribeLive(cb) {
      liveSubs.add(cb);
      cb(live);
      return () => liveSubs.delete(cb);
    },
    async leave() {
      direct.stop();
      bye();
      removeEventListener('pagehide', bye);
      ch?.close();
      ch = null;
      mine = null;
      for (const k of Object.keys(members)) delete members[k];
      emit();
    },
  };
}
