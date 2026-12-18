import type { PartyCard, PartyMore } from './card';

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

export interface PartyTransport {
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
  const emit = () => {
    for (const cb of subs) cb({ ...members });
  };
  const post = (m: Msg) => ch?.postMessage(m);
  const onMsg = (e: MessageEvent<Msg>) => {
    const m = e.data;
    if (m.from === me) return;
    if (m.t === 'hello') {
      // A newcomer: tell them who is here.
      if (mine) {
        post({ t: 'card', from: me, card: mine.card });
        if (mine.pic) post({ t: 'pic', from: me, pic: mine.pic });
        if (mine.more) post({ t: 'more', from: me, more: mine.more });
      }
      return;
    }
    if (m.t === 'bye') delete members[m.from];
    else if (m.t === 'card') members[m.from] = { ...members[m.from], card: m.card };
    else if (m.t === 'pic' && members[m.from]) members[m.from].pic = m.pic;
    else if (m.t === 'more' && members[m.from]) members[m.from] = { ...members[m.from], more: m.more };
    emit();
  };
  const bye = () => post({ t: 'bye', from: me });
  return {
    async join(code) {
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
    async leave() {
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
