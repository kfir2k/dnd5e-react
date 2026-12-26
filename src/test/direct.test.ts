// Pictures from the DM's device to the players', over a stand-in for the browser's direct link.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Direct, type DirectState, directPictures, type Links, type Signals } from '../party/direct';
import {
  type DmLive,
  type SeenShot,
  type SeenTiles,
  type SentMap,
  type SentTile,
  toBytes,
  toUrl,
} from '../party/dmLive';

// ---------- Two ends and what is between them ----------
let reachable = true;
/** The line is full: what is sent waits. */
let full = false;
const wire: (string | number)[] = [];
let pcs: FakePc[] = [];
const last = (...list: FakePc[]) => list.at(-1)!;

class FakeChannel extends EventTarget {
  readyState = 'connecting';
  bufferedAmountLowThreshold = 0;
  binaryType = '';
  other: FakeChannel | null = null;
  get bufferedAmount() {
    return full ? 10_000_000 : 0;
  }
  send(d: string | Uint8Array) {
    if (this.readyState !== 'open') throw new Error('closed');
    wire.push(typeof d === 'string' ? d : d.length);
    const data = typeof d === 'string' ? d : d.slice().buffer;
    this.other?.dispatchEvent(new MessageEvent('message', { data }));
  }
  is(s: 'open' | 'closed') {
    if (this.readyState === s) return;
    this.readyState = s;
    this.dispatchEvent(new Event(s === 'open' ? 'open' : 'close'));
  }
}
class FakePc extends EventTarget {
  iceGatheringState = 'complete';
  connectionState = 'new';
  signalingState = 'stable';
  localDescription: { sdp: string } | null = null;
  ch: FakeChannel | null = null;
  n = pcs.push(this) - 1;
  from = -1;
  createDataChannel() {
    this.ch = new FakeChannel();
    return this.ch;
  }
  async createOffer() {
    return { type: 'offer', sdp: String(this.n) };
  }
  createAnswer = this.createOffer;
  async setLocalDescription(d: { type: string; sdp: string }) {
    this.localDescription = d;
    if (d.type === 'offer') this.signalingState = 'have-local-offer';
  }
  async setRemoteDescription({ type, sdp }: { type: string; sdp: string }) {
    if (type === 'offer') {
      this.from = Number(sdp);
      return;
    }
    this.signalingState = 'stable';
    if (!reachable) return;
    const theirs = new FakeChannel();
    const dm = pcs[Number(sdp)];
    dm.ch = theirs;
    theirs.other = this.ch;
    this.ch!.other = theirs;
    dm.dispatchEvent(Object.assign(new Event('datachannel'), { channel: theirs }));
    this.ch!.is('open');
    theirs.is('open');
  }
  close() {
    this.ch?.is('closed');
    this.ch?.other?.is('closed');
  }
}
const make = () => new FakePc() as unknown as RTCPeerConnection;

/** The table's part: who wants a link, and what is answered. */
let offers: Record<string, string> = {};
let tellDm = (_: Record<string, string>) => {};
const answers: Record<string, (t: string) => void> = {};
const signals = (me: string): Signals => ({
  async offer(text) {
    if (text) offers[me] = text;
    else delete offers[me];
    tellDm({ ...offers });
  },
  async answer(to, text) {
    answers[to]?.(text);
  },
  onAnswer(cb) {
    answers[me] = cb;
    return () => delete answers[me];
  },
  onOffers(cb) {
    tellDm = cb;
    cb({ ...offers });
    return () => {
      tellDm = () => {};
    };
  },
});

const jpg = (mark: number, size = 40) => {
  const b = new Uint8Array(size).fill(mark);
  b.set([0xff, 0xd8, 0xff]);
  return b;
};
let v = 0;
const tile = (mark: number, covers = false, size = 40): SentTile => ({ v: ++v, data: jpg(mark, size), covers });
const map = (rev: number, tiles: [number, SentTile][]): SentMap => ({ rev, w: 2000, h: 1000, tiles: new Map(tiles) });
const live: DmLive = { map: { id: 'm', name: 'm', w: 2000, h: 1000, rev: 1, pins: [] }, feed: [] };

let dm: Direct;
let links: Links = {};
function player(id: string) {
  const d = directPictures(signals(id), make);
  const p = { d, tiles: null as SeenTiles | null, shot: null as SeenShot | null, state: 'off' as DirectState, id };
  d.api.subscribeMap(x => (p.tiles = x));
  d.api.subscribeShot(x => (p.shot = x));
  d.api.subscribeDirect(x => (p.state = x));
  return p;
}
const settle = () => vi.advanceTimersByTimeAsync(5);
const heads = () => wire.filter(w => typeof w === 'string').map(w => JSON.parse(w as string));
const mark = (p: { tiles: SeenTiles | null }, i: number) => {
  const url = p.tiles?.list.get(i);
  return url ? toBytes(url)[5] : null;
};

beforeEach(() => {
  vi.useFakeTimers();
  reachable = true;
  full = false;
  wire.length = 0;
  pcs = [];
  offers = {};
  links = {};
  dm = directPictures(signals('dm'), make);
  dm.api.subscribeLinks(l => (links = l));
});
afterEach(() => {
  dm.stop();
  vi.useRealTimers();
});

describe('pictures straight to the players', () => {
  it('a player who comes gets every open square, and later only what changed', async () => {
    const a = tile(1);
    await dm.api.publishMap(
      map(1, [
        [0, a],
        [3, tile(3, false, 50_000)],
      ]),
    );
    const p = player('p1');
    dm.seats(['p1']);
    expect(links).toEqual({ p1: 'connecting' });
    p.d.live(live);
    await settle();
    expect(p.state).toBe('on');
    expect(links).toEqual({ p1: 'on' });
    expect(p.tiles?.rev).toBe(1);
    expect([mark(p, 0), mark(p, 3), p.tiles?.list.size]).toEqual([1, 3, 2]);
    expect(p.tiles?.list.get(3)).toBe(toUrl(jpg(3, 50_000)));
    // The introduction isn't left lying about.
    expect(offers).toEqual({});

    wire.length = 0;
    await dm.api.publishMap(
      map(1, [
        [0, a],
        [3, tile(4)],
        [5, tile(5)],
      ]),
    );
    await settle();
    expect(heads().map(h => h.i ?? h.t)).toEqual([3, 5, 'done']);
    expect([mark(p, 0), mark(p, 3), mark(p, 5)]).toEqual([1, 4, 5]);
    // The same again is nothing to send.
    wire.length = 0;
    dm.seats(['p1']);
    await settle();
    expect(wire).toEqual([]);
  });

  it('what covers something goes first, and one that is out of date is given up', async () => {
    const first = map(1, [
      [0, tile(1)],
      [1, tile(2)],
      [2, tile(3)],
    ]);
    await dm.api.publishMap(first);
    const p = player('p1');
    dm.seats(['p1']);
    p.d.live(live);
    await settle();
    wire.length = 0;
    // The line is full while a large square is on its way…
    full = true;
    const tiles = new Map(first.tiles);
    dm.api.publishMap(map(1, [...tiles.set(4, tile(9, false, 90_000))]));
    await settle();
    // …and then one is covered in part and another all over.
    tiles.set(0, tile(7, true));
    tiles.delete(1);
    dm.api.publishMap(map(1, [...tiles]));
    await settle();
    full = false;
    pcs[1].ch!.dispatchEvent(new Event('bufferedamountlow'));
    await settle();
    expect(heads().map(h => [h.t, h.i])).toEqual([
      ['tile', 4],
      ['tile', 0],
      ['tile', 1],
      ['tile', 4],
      ['done', undefined],
    ]);
    expect([mark(p, 0), mark(p, 1), mark(p, 2), mark(p, 4)]).toEqual([7, null, 3, 9]);
    expect(p.tiles?.open).toEqual([0, 2, 4]);
  });

  it('another map starts from black', async () => {
    await dm.api.publishMap(map(1, [[0, tile(1)]]));
    const p = player('p1');
    dm.seats(['p1']);
    p.d.live(live);
    await settle();
    await dm.api.publishMap(map(2, []));
    await settle();
    expect(p.tiles).toEqual({ rev: 2, open: [], list: new Map() });
  });

  it('a picture shown goes with the time of its note', async () => {
    await dm.api.publishShot({ at: 77, data: jpg(8, 40_000) });
    const p = player('p1');
    dm.seats(['p1']);
    p.d.live({ map: null, feed: [{ at: 77, k: 'pic', text: '' }] });
    await settle();
    expect(p.shot).toEqual({ at: 77, url: toUrl(jpg(8, 40_000)) });
  });

  it('nobody is asked for a link when there is no picture, and nobody away from the table is answered', async () => {
    const p = player('p1');
    p.d.live({ map: null, feed: [{ at: 1, k: 'msg', text: 'hi' }] });
    await settle();
    expect(p.state).toBe('off');
    await dm.api.publishMap(map(1, [[0, tile(1)]]));
    p.d.live(live);
    await settle();
    expect(pcs).toHaveLength(1);
    expect(p.tiles).toBe(null);
    // Seated, they are.
    dm.seats(['p1']);
    await settle();
    expect(mark(p, 0)).toBe(1);
  });

  it('out of reach: both are told, it is tried again, and at once when asked', async () => {
    reachable = false;
    await dm.api.publishMap(map(1, [[0, tile(1)]]));
    const p = player('p1');
    dm.seats(['p1']);
    p.d.live(live);
    await vi.advanceTimersByTimeAsync(12_100);
    expect(p.state).toBe('failed');
    expect(links).toEqual({ p1: 'failed' });
    const tries = pcs.length;
    await vi.advanceTimersByTimeAsync(2_100);
    expect(pcs.length).toBeGreaterThan(tries);
    // While it is tried by itself the player goes on being told.
    expect(p.state).toBe('failed');
    reachable = true;
    p.d.api.retryDirect();
    expect(p.state).toBe('connecting');
    await settle();
    expect(p.state).toBe('on');
    expect(links).toEqual({ p1: 'on' });
    expect(mark(p, 0)).toBe(1);
  });

  it('a player whose binder never asks is told apart after a while', async () => {
    await dm.api.publishMap(map(1, []));
    dm.seats(['old']);
    await vi.advanceTimersByTimeAsync(20_100);
    expect(links).toEqual({ old: 'failed' });
    dm.seats([]);
    expect(links).toEqual({});
  });

  it('a link that breaks is made again, and what was covered meanwhile is gone', async () => {
    const [a, b] = [tile(1), tile(2)];
    await dm.api.publishMap(
      map(1, [
        [0, a],
        [1, b],
      ]),
    );
    const p = player('p1');
    dm.seats(['p1']);
    p.d.live(live);
    await settle();
    last(...pcs).close();
    expect(p.state).toBe('connecting');
    await dm.api.publishMap(map(1, [[1, b]]));
    // Until then the player keeps what they had.
    expect(mark(p, 0)).toBe(1);
    await vi.advanceTimersByTimeAsync(2_100);
    expect(p.state).toBe('on');
    expect([mark(p, 0), mark(p, 1)]).toEqual([null, 2]);
  });

  it('what isn’t a picture, or is more than was announced, is not taken', async () => {
    await dm.api.publishMap(map(1, [[0, tile(1)]]));
    const p = player('p1');
    dm.seats(['p1']);
    p.d.live(live);
    await settle();
    const say = (d: unknown) => pcs[0].ch!.dispatchEvent(new MessageEvent('message', { data: d }));
    say('{"t":"tile","i":2,"n":4}');
    say(new Uint8Array([60, 115, 118, 103]).buffer);
    say('{"t":"tile","i":2,"n":4}');
    say(jpg(1, 9).buffer);
    say('{"t":"tile","i":2,"n":999999999}');
    say('{"t":"tile","i":-1,"n":4}');
    say('not json');
    say('null');
    say(jpg(1, 4).buffer);
    expect(p.tiles?.open).toEqual([0]);
  });

  it('ends for everyone when the DM stops', async () => {
    await dm.api.publishMap(map(1, [[0, tile(1)]]));
    const p = player('p1');
    dm.seats(['p1']);
    p.d.live(live);
    await settle();
    await dm.api.publishMap(null);
    p.d.live(null);
    await settle();
    expect(p.state).toBe('off');
    expect(links).toEqual({});
    expect(mark(p, 0)).toBe(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(pcs).toHaveLength(2);
  });
});
