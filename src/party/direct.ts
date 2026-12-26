import { type DmLive, hasPictures, type SeenShot, type SeenTiles, type SentMap, type SentShot, toUrl } from './dmLive';

// ---------- Pictures, straight from the DM's device to each player's ----------
// A direct link between two browsers (WebRTC). The table only carries their introduction, one short text each way; the
// pictures never pass through it, or through any server.
//
// A player's device asks for a link while the DM is sharing something with a picture, and keeps asking when it is lost.
// The DM's device answers those who are at the table, remembers what each of them has, and sends what is missing. One
// thing at a time, in order: a line of JSON that says what comes, then its bytes in pieces.
//   {t:'map', rev, w, h, open}   this map, and the squares of it that aren't covered all over; {t:'none'} no map
//   {t:'tile', i, n}             square `i`, `n` bytes; 0: it is covered now
//   {t:'shot', at, n}            a picture shown as it is
//   {t:'done'}                   that is everything for now
// What covers something goes ahead of all the rest, and whatever has changed since it was started is dropped midway.

/** 'off': nothing to fetch. 'failed' is said while it goes on trying. */
export type DirectState = 'off' | 'connecting' | 'on' | 'failed';
export type Links = Record<string, DirectState>;

/** How two devices are introduced. `text` null takes an offer back. */
export interface Signals {
  offer(text: string | null): Promise<void>;
  answer(to: string, text: string): Promise<void>;
  onAnswer(cb: (text: string) => void): () => void;
  /** Every offer there is, by who made it, each time one of them changes. */
  onOffers(cb: (all: Record<string, string>) => void): () => void;
  /** Rejects when the table wouldn't carry an introduction. */
  check?(): Promise<void>;
}

export interface Pictures {
  /** What the players are to have; null for nothing. Rejects when the table can't introduce the devices. */
  publishMap(map: SentMap | null): Promise<void>;
  publishShot(shot: SentShot | null): Promise<void>;
  /** For the DM: how each player's link is doing. */
  subscribeLinks(cb: (links: Links) => void): () => void;
  subscribeMap(cb: (tiles: SeenTiles | null) => void): () => void;
  subscribeShot(cb: (shot: SeenShot | null) => void): () => void;
  /** For a player: how the link to the DM is doing. */
  subscribeDirect(cb: (s: DirectState) => void): () => void;
  retryDirect(): void;
}
export interface Direct {
  api: Pictures;
  /** What the DM shows, as it arrives: it says whether there is anything to fetch. */
  live(v: DmLive | null): void;
  /** For the DM: the players at the table. Nobody else is answered. */
  seats(ids: string[]): void;
  stop(): void;
}

const PIECE = 16 * 1024;
/** How much may wait in the line: little, so that something urgent isn't stuck behind it. */
const LINE = 256 * 1024;
const MAX_TILE = 2_000_000;
const MAX_SHOT = 12_000_000;
const MAX_INDEX = 1000;
/** How long an attempt may take, how long a silent link is given to come back, and the waits between attempts (s). */
const ATTEMPT = 12;
const SILENCE = 5;
const WAITS = [2, 5, 10, 30];
/** A player who hasn't asked at all by then is out of reach, or has an older binder. */
const NO_WORD = 20;

/** The browser's own addresses, all of them or as many as it finds in time: they go in the one text there is. */
const gathered = (pc: RTCPeerConnection) =>
  new Promise<void>(done => {
    if (pc.iceGatheringState === 'complete') return done();
    const t = setTimeout(done, 1500);
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState !== 'complete') return;
      clearTimeout(t);
      done();
    });
  });
const intro = (id: string, pc: RTCPeerConnection) => JSON.stringify({ id, sdp: pc.localDescription?.sdp });
function readIntro(text: string): { id: string; sdp: string } | null {
  try {
    const v = JSON.parse(text);
    return typeof v?.id === 'string' && typeof v.sdp === 'string' ? v : null;
  } catch {
    return null;
  }
}

/** Calls `lost` when a link has failed, or has been silent for too long. */
function watchLink(pc: RTCPeerConnection, lost: () => void) {
  let t: ReturnType<typeof setTimeout> | undefined;
  pc.addEventListener('connectionstatechange', () => {
    clearTimeout(t);
    if (pc.connectionState === 'failed') lost();
    else if (pc.connectionState === 'disconnected')
      t = setTimeout(() => pc.connectionState === 'disconnected' && lost(), SILENCE * 1000);
  });
}

function store<T>(value: T) {
  const subs = new Set<(v: T) => void>();
  return {
    get: () => value,
    set(v: T) {
      value = v;
      for (const cb of subs) cb(v);
    },
    subscribe(cb: (v: T) => void) {
      subs.add(cb);
      cb(value);
      return () => {
        subs.delete(cb);
      };
    },
  };
}

// ---------- The DM's end ----------
interface Link {
  pc: RTCPeerConnection;
  ch: RTCDataChannel | null;
  busy: boolean;
  timer: ReturnType<typeof setTimeout>;
  /** What this player has been sent: the map, its squares by the `v` they had, the picture. */
  rev: number;
  tiles: Map<number, number>;
  shot: number;
}
type Item =
  | { t: 'none' }
  | { t: 'map' }
  | { t: 'tile'; i: number; v: number; data?: Uint8Array<ArrayBuffer>; covers: boolean }
  | { t: 'shot'; at: number; data: Uint8Array<ArrayBuffer> };

function dmEnd(sig: Signals, make: () => RTCPeerConnection) {
  const links = new Map<string, Link>();
  const states = store<Links>({});
  const waits = new Map<string, ReturnType<typeof setTimeout>>();
  let offers: Record<string, string> = {};
  /** The last offer of each that was taken up: one is good for one link. */
  const taken = new Map<string, string>();
  let seats: string[] = [];
  let map: SentMap | null = null;
  let shot: SentShot | null = null;
  let stopOffers: (() => void) | null = null;
  const sharing = () => !!(map || shot);

  const say = (who: string, s: DirectState | null) => {
    const { [who]: was, ...rest } = states.get();
    if (was !== (s ?? undefined)) states.set(s ? { ...rest, [who]: s } : rest);
  };
  function drop(who: string, s: DirectState | null) {
    const l = links.get(who);
    links.delete(who);
    clearTimeout(l?.timer);
    l?.pc.close();
    say(who, s);
  }

  /** A square that is to be darker than what this player has. */
  function cover(l: Link): Item | null {
    if (!map || l.rev !== map.rev) return null;
    for (const [i, v] of l.tiles) {
      const now = map.tiles.get(i);
      if (!now) return { t: 'tile', i, v: 0, covers: true };
      if (now.v !== v && now.covers) return { t: 'tile', i, ...now };
    }
    return null;
  }
  function next(l: Link): Item | null {
    if (!map) {
      if (l.rev) return { t: 'none' };
    } else {
      if (l.rev !== map.rev) return { t: 'map' };
      const first = cover(l);
      if (first) return first;
      for (const [i, tile] of map.tiles) if (l.tiles.get(i) !== tile.v) return { t: 'tile', i, ...tile };
    }
    return shot && l.shot !== shot.at ? { t: 'shot', ...shot } : null;
  }
  /** It has changed since, or something has to be covered first. */
  const stale = (l: Link, it: Item) =>
    it.t === 'tile'
      ? map?.rev !== l.rev || map.tiles.get(it.i)?.v !== it.v || (!it.covers && !!cover(l))
      : it.t === 'shot' && (shot?.at !== it.at || !!cover(l) || (!!map && map.rev !== l.rev));

  const room = (ch: RTCDataChannel) =>
    new Promise<void>(done => {
      if (ch.bufferedAmount <= LINE || ch.readyState !== 'open') return done();
      const end = () => {
        ch.removeEventListener('bufferedamountlow', end);
        ch.removeEventListener('close', end);
        done();
      };
      ch.addEventListener('bufferedamountlow', end);
      ch.addEventListener('close', end);
    });

  async function send(l: Link, ch: RTCDataChannel, it: Item) {
    const head = (v: object) => ch.send(JSON.stringify(v));
    if (it.t === 'none') {
      l.rev = 0;
      l.tiles.clear();
      return head(it);
    }
    if (it.t === 'map') {
      const { rev, w, h, tiles } = map!;
      l.rev = rev;
      l.tiles.clear();
      return head({ t: 'map', rev, w, h, open: [...tiles.keys()] });
    }
    const data = it.data;
    head(it.t === 'tile' ? { t: 'tile', i: it.i, n: data?.length ?? 0 } : { t: 'shot', at: it.at, n: it.data.length });
    for (let at = 0; data && at < data.length; at += PIECE) {
      await room(ch);
      if (ch.readyState !== 'open' || stale(l, it)) return;
      ch.send(data.subarray(at, at + PIECE));
    }
    if (it.t === 'shot') l.shot = it.at;
    else if (data) l.tiles.set(it.i, it.v);
    else l.tiles.delete(it.i);
  }
  async function pump(who: string, l: Link) {
    const ch = l.ch;
    if (l.busy || ch?.readyState !== 'open') return;
    l.busy = true;
    let sent = false;
    try {
      for (let it = next(l); it && ch.readyState === 'open'; it = next(l)) {
        sent = true;
        await send(l, ch, it);
      }
      if (ch.readyState === 'open' && links.get(who) === l) {
        if (sent) ch.send('{"t":"done"}');
        say(who, 'on');
      }
    } catch {
      // The link closed under it; the player's device asks for another.
    } finally {
      l.busy = false;
    }
  }

  async function answer(who: string, id: string, sdp: string) {
    taken.set(who, id);
    drop(who, 'connecting');
    clearTimeout(waits.get(who));
    const pc = make();
    const l: Link = { pc, ch: null, busy: false, timer: undefined!, rev: 0, tiles: new Map(), shot: 0 };
    const mine = () => links.get(who) === l;
    const lost = () => {
      if (!mine()) return;
      // One that was open is likely to be asked for again in a moment (a reload, a tablet that slept).
      const was = !!l.ch;
      drop(who, was ? null : 'failed');
      if (was) look();
    };
    l.timer = setTimeout(lost, ATTEMPT * 1000);
    links.set(who, l);
    watchLink(pc, lost);
    pc.addEventListener('datachannel', e => {
      const ch = e.channel;
      if (!mine() || l.ch) return;
      l.ch = ch;
      ch.bufferedAmountLowThreshold = LINE / 2;
      const open = () => {
        clearTimeout(l.timer);
        pump(who, l);
      };
      ch.addEventListener('open', open);
      ch.addEventListener('close', lost);
      if (ch.readyState === 'open') open();
    });
    try {
      await pc.setRemoteDescription({ type: 'offer', sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      await gathered(pc);
      if (mine()) await sig.answer(who, intro(id, pc));
    } catch {
      lost();
    }
  }
  function look() {
    if (!sharing()) return;
    for (const who of seats) {
      const o = offers[who] ? readIntro(offers[who]) : null;
      if (o && taken.get(who) !== o.id) answer(who, o.id, o.sdp);
      else if (!links.has(who) && !states.get()[who]) {
        say(who, 'connecting');
        waits.set(
          who,
          setTimeout(() => links.has(who) || say(who, 'failed'), NO_WORD * 1000),
        );
      }
    }
  }
  function forget(who: string) {
    clearTimeout(waits.get(who));
    waits.delete(who);
    taken.delete(who);
    drop(who, null);
  }

  async function changed() {
    if (!sharing()) {
      stopOffers?.();
      stopOffers = null;
      offers = {};
      for (const who of [...seats, ...links.keys()]) forget(who);
      return;
    }
    if (!stopOffers) {
      let live = true;
      let stop = () => {};
      stopOffers = () => {
        live = false;
        stop();
      };
      try {
        await sig.check?.();
      } catch (e) {
        if (live) stopOffers = null;
        throw e;
      }
      if (!live) return;
      stop = sig.onOffers(all => {
        offers = all;
        look();
      });
    }
    look();
    for (const [who, l] of links) pump(who, l);
  }
  return {
    states,
    setMap(m: SentMap | null) {
      map = m;
      return changed();
    },
    setShot(s: SentShot | null) {
      shot = s;
      return changed();
    },
    seats(ids: string[]) {
      for (const who of seats) if (!ids.includes(who)) forget(who);
      seats = ids;
      look();
    },
    stop() {
      map = shot = null;
      changed().catch(() => {});
    },
  };
}

// ---------- A player's end ----------
function playerEnd(sig: Signals, make: () => RTCPeerConnection) {
  const state = store<DirectState>('off');
  const tiles = store<SeenTiles | null>(null);
  const shot = store<SeenShot | null>(null);
  let wanted = false;
  let id = '';
  let pc: RTCPeerConnection | null = null;
  let tries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopAnswers: (() => void) | null = null;
  /** What is arriving. */
  let coming: { i: number; at: number; got: number; data: Uint8Array } | null = null;

  const int = (v: unknown, max: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max ? v : -1);
  /** A square or a picture, whole. */
  function whole(c: NonNullable<typeof coming>) {
    if (c.data[0] !== 0xff || c.data[1] !== 0xd8 || c.data[2] !== 0xff) return;
    const url = toUrl(c.data);
    if (c.i < 0) return shot.set({ at: c.at, url });
    const now = tiles.get();
    if (!now) return;
    const open = now.open.includes(c.i) ? now.open : [...now.open, c.i];
    tiles.set({ rev: now.rev, open, list: new Map(now.list).set(c.i, url) });
  }
  function head(raw: string) {
    // Whatever was on its way has been given up for this.
    coming = null;
    let m: any;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    const now = tiles.get();
    if (m?.t === 'none') tiles.set(null);
    else if (m?.t === 'map' && Number.isFinite(m.rev) && Array.isArray(m.open)) {
      const open: number[] = m.open.filter((i: unknown) => int(i, MAX_INDEX) !== -1);
      // The same map after a break: what is still open is shown until it comes again.
      const kept = now?.rev === m.rev ? [...now!.list].filter(([i]) => open.includes(i)) : [];
      tiles.set({ rev: m.rev, open, list: new Map(kept) });
    } else if (m?.t === 'tile' && int(m.i, MAX_INDEX) !== -1 && now) {
      if (m.n === 0) {
        const list = new Map(now.list);
        list.delete(m.i);
        tiles.set({ rev: now.rev, open: now.open.filter(i => i !== m.i), list });
      } else if (int(m.n, MAX_TILE) !== -1) coming = { i: m.i, at: 0, got: 0, data: new Uint8Array(m.n) };
    } else if (m?.t === 'shot' && Number.isFinite(m.at) && int(m.n, MAX_SHOT) !== -1)
      coming = { i: -1, at: m.at, got: 0, data: new Uint8Array(m.n) };
  }
  function take(d: unknown) {
    if (typeof d === 'string') return head(d);
    if (!coming || !(d instanceof ArrayBuffer)) return;
    if (coming.got + d.byteLength > coming.data.length) {
      coming = null;
      return;
    }
    coming.data.set(new Uint8Array(d), coming.got);
    coming.got += d.byteLength;
    if (coming.got < coming.data.length) return;
    const c = coming;
    coming = null;
    whole(c);
  }

  function end() {
    clearTimeout(timer);
    id = '';
    coming = null;
    const was = pc;
    pc = null;
    was?.close();
  }
  async function attempt() {
    end();
    if (!wanted) return;
    if (state.get() !== 'failed') state.set('connecting');
    const mine = Math.random().toString(36).slice(2, 12);
    id = mine;
    const fail = () => {
      if (id !== mine) return;
      // A link that was there is quietly looked for again before anything is said.
      state.set(state.get() === 'on' ? 'connecting' : 'failed');
      end();
      sig.offer(null).catch(() => {});
      timer = setTimeout(attempt, WAITS[Math.min(tries++, WAITS.length - 1)] * 1000);
    };
    timer = setTimeout(fail, ATTEMPT * 1000);
    try {
      const p = make();
      pc = p;
      const ch = p.createDataChannel('pictures');
      ch.binaryType = 'arraybuffer';
      ch.addEventListener('open', () => {
        if (id !== mine) return;
        clearTimeout(timer);
        tries = 0;
        state.set('on');
        // The introduction has done its work.
        sig.offer(null).catch(() => {});
      });
      ch.addEventListener('message', e => {
        if (id === mine) take(e.data);
      });
      ch.addEventListener('close', fail);
      watchLink(p, fail);
      await p.setLocalDescription(await p.createOffer());
      await gathered(p);
      if (id === mine) await sig.offer(intro(mine, p));
    } catch {
      fail();
    }
  }
  const awake = () => {
    if (document.visibilityState === 'visible' && wanted && state.get() !== 'on' && !pc) attempt();
  };
  return {
    state,
    tiles,
    shot,
    want(on: boolean) {
      if (on === wanted) return;
      wanted = on;
      tries = 0;
      if (on) {
        stopAnswers = sig.onAnswer(text => {
          const a = readIntro(text);
          if (a && a.id === id && pc?.signalingState === 'have-local-offer')
            pc.setRemoteDescription({ type: 'answer', sdp: a.sdp }).catch(() => {});
        });
        document.addEventListener('visibilitychange', awake);
        attempt();
      } else {
        const had = !!id;
        end();
        if (had) sig.offer(null).catch(() => {});
        stopAnswers?.();
        stopAnswers = null;
        document.removeEventListener('visibilitychange', awake);
        state.set('off');
      }
    },
    retry() {
      if (!wanted) return;
      tries = 0;
      state.set('connecting');
      attempt();
    },
  };
}

export function directPictures(sig: Signals, make: () => RTCPeerConnection): Direct {
  const dm = dmEnd(sig, make);
  const player = playerEnd(sig, make);
  return {
    api: {
      publishMap: dm.setMap,
      publishShot: dm.setShot,
      subscribeLinks: dm.states.subscribe,
      subscribeMap: player.tiles.subscribe,
      subscribeShot: player.shot.subscribe,
      subscribeDirect: player.state.subscribe,
      retryDirect: player.retry,
    },
    live: v => player.want(hasPictures(v)),
    seats: dm.seats,
    stop() {
      dm.stop();
      player.want(false);
    },
  };
}
