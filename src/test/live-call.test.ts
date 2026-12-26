import { runInAction } from 'mobx';
import { beforeEach, describe, expect, it } from 'vitest';
import { isCall, SEEN } from '../features/map/seen';
import type { LiveMap } from '../party/dmLive';

// Three things are told by one spot, and only by its time: see the top of dmShare.ts.
const map = (focusAt: number | null, pingAt?: number): LiveMap => ({
  id: 'm',
  name: 'The Valley',
  w: 10,
  h: 10,
  rev: 1,
  pins: [],
  ...(focusAt == null ? {} : { focus: { x: 1, y: 2, z: 1, at: focusAt } }),
  ...(pingAt == null ? {} : { ping: { x: 1, y: 2, at: pingAt } }),
});
const seen = (m: LiveMap | null, at = 5) =>
  runInAction(() => Object.assign(SEEN, { map: m, feed: [{ at, k: 'map', text: 'The Valley' }] }));

describe('what a spot from the DM asks for', () => {
  beforeEach(() => seen(null));
  it('the time of a new map’s note: the map opens', () => {
    seen(map(5));
    expect(isCall()).toBe(true);
  });
  it('the time of the ping: everyone is called there', () => {
    seen(map(9, 9));
    expect(isCall()).toBe(true);
  });
  it('a time of its own: the DM’s view only moved', () => {
    seen(map(9));
    expect(isCall()).toBe(false);
    seen(map(9, 7));
    expect(isCall()).toBe(false);
  });
  it('a ping alone calls nobody', () => {
    seen(map(null, 9));
    expect(isCall()).toBe(false);
    seen(null);
    expect(isCall()).toBe(false);
  });
});
