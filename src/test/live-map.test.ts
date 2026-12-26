// The DM's live map: what goes into the payload, and whether the database takes it.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseFog } from '../features/map/fog';
import { buildLive, type LiveSource, pictureRev, type SourceMap, tagPicture } from '../features/map/payload';
import { type LiveNote, MAX_FEED, MAX_NOTE, MAX_PICTURE, MAX_PINS, normalizeLive } from '../party/dmLive';

const db = await vi.hoisted(async () => (await import('./rulesDb')).makeDb());
vi.mock('firebase/app', () => ({ getApps: () => [], initializeApp: () => ({}) }));
vi.mock('firebase/auth', () => ({
  getAuth: () => ({ currentUser: null }),
  signInAnonymously: async () => ({ user: { uid: db.uid } }),
}));
vi.mock('firebase/database', () => ({
  getDatabase: () => ({}),
  goOffline: () => {},
  goOnline: () => {},
  serverTimestamp: () => db.TIMESTAMP,
  ref: (_: unknown, path: string) => path,
  get: async (path: string) => db.read(path),
  set: async (path: string, v: unknown) => db.write({ [path]: v }),
  remove: async (path: string) => db.write({ [path]: null }),
  update: async (path: string, v: Record<string, unknown>) =>
    db.write(Object.fromEntries(Object.entries(v).map(([k, x]) => [`${path}/${k}`, x]))),
  onDisconnect: () => ({ remove: async () => {}, cancel: async () => {} }),
  onValue: (path: string, cb: (s: { val: () => unknown }) => void, err: (e: Error) => void) => {
    if (path === '.info/connected') {
      cb({ val: () => true });
      return () => {};
    }
    return db.listen(path, cb, err);
  },
}));

const source = (feed: LiveNote[] = []): LiveSource => ({ feed, focus: null, ping: null });
const pin = (id: string, shown?: boolean, over = {}) => ({
  id,
  type: 'place',
  label: id,
  note: '',
  x: 10,
  y: 20,
  shown,
  ...over,
});
const map: SourceMap = {
  id: 'm1',
  name: 'Old Mill',
  pins: [pin('mill', true), pin('lair', false, { label: 'The lich’s lair', note: 'under the floor' }), pin('new')],
};
const picture = { rev: 7, w: 1600, h: 900 };

describe('what goes to the players', () => {
  it('carries only pins marked for them, field by field', () => {
    const extra = { ...pin('mill', true), secret: 'the miller did it' };
    const live = buildLive(source(), { ...map, pins: [extra, ...map.pins.slice(1)] }, picture);
    expect(live.map?.pins).toEqual([{ id: 'mill', t: 'place', label: 'mill', note: '', x: 10, y: 20 }]);
    expect(JSON.stringify(live)).not.toMatch(/lich|floor|miller|shown|"new"/);
  });

  it('says nothing in the feed about a pin that is hidden, gone or on another map', () => {
    const feed: LiveNote[] = [
      { at: 1, k: 'map', text: 'Old Mill' },
      { at: 2, k: 'pin', text: 'The lich’s lair', pin: 'lair' },
      { at: 3, k: 'pin', text: 'a deleted one', pin: 'gone' },
      { at: 4, k: 'pin', text: 'its old name', pin: 'mill' },
    ];
    expect(buildLive(source(feed), map, picture).feed).toEqual([
      { at: 1, k: 'map', text: 'Old Mill' },
      { at: 4, k: 'pin', text: 'mill', pin: 'mill' },
    ]);
  });

  it('sends no map without its picture, and keeps a spot to its own map', () => {
    expect(buildLive(source(), map, null).map).toBe(null);
    const s = { ...source(), focus: { x: 1, y: 2, z: 3, at: 4, map: 'other' }, ping: { x: 5, y: 6, at: 7, map: 'm1' } };
    const live = buildLive(s, map, picture);
    expect(live.map?.focus).toBeUndefined();
    expect(live.map?.ping).toEqual({ x: 5, y: 6, at: 7 });
  });

  it('a picture keeps its number, so it is only put with its own pins', () => {
    const url = `data:image/jpeg;base64,${btoa('\xff\xd8\xff\xe0\x00\x10JFIF and the rest of it')}`;
    const tagged = tagPicture(url, 1_800_000_000_123);
    expect(pictureRev(tagged)).toBe(1_800_000_000_123);
    expect(atob(tagged.split(',')[1]).endsWith('JFIF and the rest of it')).toBe(true);
    expect(pictureRev(url)).toBe(0);
    expect(pictureRev('')).toBe(0);
  });

  it('covered areas that can’t be read mean everything covered', () => {
    expect(parseFog(null)).toEqual([]);
    expect(parseFog('{"ops"')).toEqual([]);
    expect(parseFog('[{"k":"all","hide":false},{"k":"nonsense"}]')).toEqual([{ k: 'all', hide: false }]);
  });
});

describe('under the rules in database.rules.json', () => {
  beforeEach(() => db.reset());
  const R = 'rooms/K7FQ2M';
  const open = async () => {
    const { firebaseTransport } = await import('../party/firebase');
    const t = firebaseTransport({} as never);
    await t.join('K7FQ2M', true, true);
    return t;
  };

  it('takes the fullest payload there can be', async () => {
    const t = await open();
    const pins = Array.from({ length: MAX_PINS + 5 }, (_, i) =>
      pin(`pin-${i}`.padEnd(60, 'x'), true, {
        type: 'waypoint',
        label: 'L'.repeat(60),
        note: 'N'.repeat(300),
        x: 100 / 3,
      }),
    );
    const feed: LiveNote[] = Array.from({ length: MAX_FEED + 5 }, (_, i) => ({
      at: i + 1,
      k: 'msg',
      text: 'x'.repeat(MAX_NOTE),
    }));
    const s: LiveSource = {
      feed,
      focus: { x: 1, y: 2, z: 3, at: 4, map: 'm1' },
      ping: { x: 5, y: 6, at: 7, map: 'm1' },
    };
    const live = buildLive(s, { id: 'm1', name: 'n'.repeat(60), pins }, picture);
    await t.publishLive(live);
    const read = normalizeLive(db.read(`${R}/dm/live`).val());
    expect(read).toEqual(live);
    expect(read?.map?.pins).toHaveLength(MAX_PINS);
    expect(read?.feed).toHaveLength(MAX_FEED);
    const big = tagPicture(`data:image/jpeg;base64,${btoa('\xff\xd8rest')}`, 5).padEnd(MAX_PICTURE.map, 'A');
    await t.publishPicture('map', big);
  });

  it('takes a session with only a message, one with nothing yet, and its end', async () => {
    const t = await open();
    await t.publishLive(buildLive(source([{ at: 1, k: 'msg', text: 'Sit tight' }]), null, null));
    expect(normalizeLive(db.read(`${R}/dm/live`).val())?.feed).toHaveLength(1);
    await t.publishLive(buildLive(source(), null, null));
    await t.publishLive(buildLive(source(), { ...map, pins: [] }, picture));
    await t.publishLive(null);
    expect(db.peek(`${R}/dm/live`)).toBe(null);
  });
});
