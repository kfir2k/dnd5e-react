// DM Screen, part 03: reading the party live, and never writing anything back.
import { configure, runInAction } from 'mobx';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addFx, type NewFx, openAsks } from '../features/dm/effects';
import { addCombatants, byId, damage, heal, label, nextTurn, setNum, startFight, undo } from '../features/dm/fight';
import { addMember, dmView, isLive, setAbsent, syncParty, unlink, waiting } from '../features/dm/link';
import { DM, LIB } from '../features/dm/store';
import { buildMore, normalizeCard, normalizeMore, type PartyCard } from '../party/card';
import { type DmLive, normalizeLive, normalizePicture } from '../party/dmLive';
import { normalizeTurn } from '../party/dmTurn';
import { normalizeView } from '../party/dmView';
import { PARTY } from '../party/party';

configure({ enforceActions: 'never' });

// ---------- Firebase, replaced by a database in memory that runs database.rules.json ----------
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
  onDisconnect: (path: string) => ({
    remove: async () => {
      db.armed.push(path);
    },
    cancel: async () => {
      db.armed.splice(0, db.armed.length, ...db.armed.filter(x => x !== path));
    },
  }),
  onValue: (path: string, cb: (s: { val: () => unknown }) => void, err: (e: Error) => void) => {
    if (path === '.info/connected') {
      cb({ val: () => true });
      return () => {};
    }
    return db.listen(path, cb, err);
  },
}));

const card = (over: Partial<PartyCard> = {}): PartyCard => ({
  ...normalizeCard({ v: 1, name: 'Darcy', cls: 'Cleric 5', hp: 38, hpMax: 38, ac: 16, init: '+1', pp: 14, pi: 14 })!,
  ...over,
});
const f = () => DM.fight!;
const join = (id: string, c: PartyCard) =>
  runInAction(() => {
    PARTY.members = { ...PARTY.members, [id]: { card: c } };
    syncParty();
  });
const gone = (id: string) =>
  runInAction(() => {
    PARTY.members = Object.fromEntries(Object.entries(PARTY.members).filter(([k]) => k !== id));
    syncParty();
  });

beforeEach(() => {
  localStorage.clear();
  runInAction(() => {
    Object.assign(DM, { fight: null, absent: [] });
    LIB.encounters = [];
    Object.assign(PARTY, { status: 'on', watch: true, members: {}, error: '', code: 'K7FQ2M' });
  });
});

describe('a linked player', () => {
  it('shows their HP as it changes, without moving the turn or becoming an Undo step', () => {
    join('d1', card());
    addMember('d1', PARTY.members.d1);
    addCombatants({ name: 'Wolf', init: 20, side: 'enemy', hp: 37 });
    startFight();
    const c = f().list.find(x => x.member === 'd1')!;
    const steps = f().undo.length;
    join('d1', card({ hp: 21, hpTemp: 4 }));
    expect([c.hp, c.hpMax, c.temp, c.ac, c.mod]).toEqual([21, 38, 4, 16, 1]);
    expect(label(byId(f().active)!)).toBe('Wolf');
    expect(f().undo.length).toBe(steps);
  });

  it('cannot be hurt, healed or corrected from here, and Undo never brings old numbers back', () => {
    join('d1', card());
    addMember('d1', PARTY.members.d1);
    const c = f().list[0];
    damage(c.id, 10);
    heal(c.id, 10);
    setNum(c.id, 'hp', 3);
    setNum(c.id, 'ac', 30);
    expect([c.hp, c.ac]).toEqual([38, 16]);
    addCombatants({ name: 'Rat', side: 'enemy' });
    join('d1', card({ hp: 12 }));
    undo();
    expect([f().list.length, f().list[0].hp]).toEqual([1, 12]);
  });

  it('keeps the last numbers while disconnected, and comes back as the same row, twice', () => {
    join('d1', card({ hp: 20 }));
    addMember('d1', PARTY.members.d1);
    const id = f().list[0].id;
    for (let i = 0; i < 2; i++) {
      gone('d1');
      expect([isLive(f().list[0]), f().list[0].hp]).toEqual([false, 20]);
      join('d1', card({ hp: 20 }));
      expect([f().list.length, f().list[0].id, isLive(f().list[0])]).toEqual([1, id, true]);
    }
  });

  it('is recognised by name on another device, but only when that is unmistakable', () => {
    join('d1', card());
    addMember('d1', PARTY.members.d1);
    gone('d1');
    join('phone', card({ hp: 9 }));
    expect([f().list.length, f().list[0].member, f().list[0].hp]).toEqual([1, 'phone', 9]);
    gone('phone');
    runInAction(() => {
      PARTY.members = { a: { card: card() }, b: { card: card() } };
      syncParty();
    });
    expect(f().list[0].member).toBe('phone');
  });

  it('tells unknown from zero', () => {
    join('n', card({ name: 'New', hp: 0, hpMax: 0, ac: 0 }));
    addMember('n', PARTY.members.n);
    expect([f().list[0].hp, f().list[0].hpMax, f().list[0].ac]).toEqual([null, null, null]);
    join('n', card({ name: 'New', hp: 0, hpMax: 20, ac: 12 }));
    expect([f().list[0].hp, f().list[0].out]).toEqual([0, false]);
  });

  it('a typed-in character becomes theirs instead of a second row; "track here" lets go again', () => {
    const id = addCombatants({ name: 'darcy', init: 14, side: 'pc', hp: 30 })[0];
    join('d1', card());
    addMember('d1', PARTY.members.d1);
    expect(f().list.map(c => [c.id, c.name, c.init, c.hp])).toEqual([[id, 'Darcy', 14, 38]]);
    unlink(id);
    damage(id, 8);
    join('d1', card({ hp: 38 }));
    expect([f().list[0].hp, PARTY.members.d1.card.hp]).toEqual([30, 38]);
  });

  it('absent players stay out of "add everyone"', () => {
    join('a', card({ name: 'Ann' }));
    join('b', card({ name: 'Bob' }));
    addMember('a', PARTY.members.a);
    setAbsent('a', true);
    expect([f().list.length, waiting().map(([id]) => id)]).toEqual([0, ['b']]);
    setAbsent('a', false);
    expect(waiting().length).toBe(2);
  });

  it('an HP drop while concentrating only asks, and asks once', () => {
    join('d1', card({ conc: 'Bless' }));
    addMember('d1', PARTY.members.d1);
    addCombatants({ name: 'Wolf', init: 5, side: 'enemy' });
    startFight();
    join('d1', card({ conc: 'Bless', hp: 14 }));
    expect(openAsks(f()).map(a => [a.kind, a.dc, a.n])).toEqual([['conc', 12, 24]]);
    gone('d1');
    join('d1', card({ conc: 'Bless', hp: 14 }));
    expect(openAsks(f()).length).toBe(1);
    nextTurn();
    join('d1', card({ conc: 'Bless', hp: 20 }));
    expect(openAsks(f()).length).toBe(1);
  });
});

describe('the extra stats', () => {
  it('are numbers and short words, checked on arrival', () => {
    expect(Object.keys(buildMore()).sort()).toEqual(['dv', 'resist', 'saves', 'stress']);
    expect(normalizeMore({ saves: [1, 2, 3, 4, 5, '6'], dv: 60, stress: 3 })).toEqual({
      saves: [1, 2, 3, 4, 5, 0],
      dv: '',
      resist: '',
      stress: 3,
    });
    expect(normalizeMore(undefined)).toBe(undefined);
  });
});

describe('what the players get to see', () => {
  const fx = (o: Partial<NewFx>) =>
    addFx({
      kind: 'effect',
      name: 'X',
      note: 'the note',
      source: '',
      targets: [],
      conc: false,
      shared: true,
      end: { at: 'hand', who: '', init: 0, n: 1 },
      tick: null,
      ...o,
    });
  it('is the round and the effects on them, in their own terms, and nothing else', () => {
    join('d1', card());
    addMember('d1', PARTY.members.d1);
    const darcy = f().list[0].id;
    const wight = addCombatants({ name: 'Wight', init: 20, side: 'enemy', hidden: true })[0];
    expect(dmView()).toBe(null); // nothing before the fight
    startFight();
    fx({ name: 'Poisoned', targets: [darcy], source: wight, end: { at: 'end', who: darcy, init: 0, n: 2 } });
    fx({ name: 'Frightened', targets: [darcy, wight], end: { at: 'end', who: wight, init: 0, n: 2 } });
    fx({ name: 'Marked by the hag', targets: [darcy], shared: false });
    fx({ name: 'Bleeding', targets: [wight] });
    fx({ kind: 'reminder', name: 'Werewolf check', end: { at: 'start', who: darcy, init: 0, n: 1 } });
    expect(dmView()).toEqual({
      round: 1,
      fx: {
        d1: [
          { n: 'Poisoned', w: 'e', l: 2 },
          { n: 'Frightened', w: '', l: 0 },
        ],
      },
    });
    expect(JSON.stringify(dmView())).not.toMatch(/Wight|note|hag|Bleeding|Werewolf|Darcy/);
    for (let i = 0; i < 2; i++) nextTurn();
    expect(dmView()).toMatchObject({ round: 2, fx: { d1: [{ n: 'Poisoned', l: 1 }, {}] } });
  });
  it('is checked on arrival', () => {
    expect(
      normalizeView({ round: 3, fx: { a: { 0: { n: 'Prone', w: 'x', l: 'y' }, 1: { w: 's' } }, b: 'no' } }),
    ).toEqual({
      round: 3,
      fx: { a: [{ n: 'Prone', w: '', l: 0 }], b: [] },
    });
    expect([normalizeView(null), normalizeView({ round: 'x' })]).toEqual([null, null]);
  });
});

describe('the Firebase table, under the rules in database.rules.json', () => {
  const R = 'rooms/K7FQ2M';
  const start = async () => {
    const { firebaseTransport } = await import('../party/firebase');
    return firebaseTransport({} as never);
  };
  const as = <T>(uid: string, fn: () => T) => {
    const was = db.uid;
    db.uid = uid;
    try {
      return fn();
    } finally {
      db.uid = was;
    }
  };
  /** A player arriving and leaving on another device. */
  const arrive = (uid: string, name: string) =>
    as(uid, () => db.write({ [`${R}/members/${uid}/card`]: { v: 1, name } }));
  const depart = (uid: string) =>
    as(uid, () => {
      db.write({ [`${R}/members/${uid}`]: null });
      try {
        db.write({ [`${R}/created`]: null });
      } catch {}
    });
  const view = { round: 2, fx: { p1: [{ n: 'Prone', w: '' as const, l: 0 }] } };
  beforeEach(() => db.reset());

  it('the DM who opens the table can show things, and leaves no member and nothing else behind', async () => {
    const t = await start();
    await t.join('K7FQ2M', true, true);
    expect(t.isDm()).toBe(true);
    arrive('p1', 'Darcy');
    await t.publishView(view);
    const seen: unknown[] = [];
    as('p1', () =>
      db.listen(
        `${R}/dm/view`,
        s => seen.push(s.val()),
        () => {},
      ),
    );
    expect(seen).toEqual([view]);
    // All gone if the DM's connection drops.
    expect(db.armed).toEqual(['view', 'turn', 'live'].map(k => `${R}/dm/${k}`));
    await t.leave();
    expect(seen.at(-1)).toBe(null);
    expect([db.peek(`${R}/dm`), db.peek(`${R}/members/me`), db.peek(`${R}/members/p1/card/name`)]).toEqual([
      null,
      null,
      'Darcy',
    ]);
    expect(db.writes.filter(w => w.includes('/members/me'))).toEqual([]);
    depart('p1');
    expect(db.peek(R)).toBe(null);
  });

  it('knowing the code is not enough: nobody else can be the DM, speak as them, or close their table', async () => {
    const t = await start();
    await t.join('K7FQ2M', true, true);
    await t.publishView(view);
    const tries: Record<string, unknown>[] = [
      { [`${R}/dm/uid`]: 'mallory' },
      { [`${R}/dm/uid`]: null },
      { [`${R}/dm/view`]: { round: 99 } },
      { [`${R}/dm/view`]: null },
      { [`${R}/dm`]: null },
      { [`${R}/created`]: null },
      { [`${R}/created`]: db.TIMESTAMP, [`${R}/dm/uid`]: 'mallory' },
      { [R]: null },
    ];
    for (const x of tries) expect(() => as('mallory', () => db.write(x)), JSON.stringify(x)).toThrow('permission');
    // …and a DM who comes in with the code of someone else's table only reads.
    db.reset();
    as('p1', () => db.write({ [`${R}/created`]: db.TIMESTAMP }));
    const u = await start();
    await u.join('K7FQ2M', false, true);
    expect(u.isDm()).toBe(false);
    await u.publishView(view);
    expect(db.peek(`${R}/dm`)).toBe(null);
    expect(() => db.write({ [`${R}/dm/uid`]: 'me' })).toThrow('permission');
  });

  it('the view holds only what it should', async () => {
    const t = await start();
    await t.join('K7FQ2M', true, true);
    const bad = [
      { round: 1, enemies: 3 },
      { round: 'one' },
      { fx: { p1: [{ n: 'Prone', w: '', l: 0 }] } },
      { round: 1, fx: { p1: [{ n: 'Prone', w: '', l: 0, note: 'x' }] } },
      { round: 1, fx: { p1: [{ n: 'x'.repeat(81), w: '', l: 0 }] } },
    ];
    for (const v of bad) await expect(t.publishView(v as never), JSON.stringify(v).slice(0, 60)).rejects.toThrow();
    await t.publishView({ round: 1, fx: {} });
  });

  it('whose turn it is comes only from the DM’s seat, in its own shape, and goes when the DM does', async () => {
    const t = await start();
    await t.join('K7FQ2M', true, true);
    const turn = { f: 'f1', now: 'p1', at: { p1: { r: 2, i: 14 }, p2: { r: 1, i: null } } };
    await t.publishTurn(turn);
    expect(normalizeTurn(as('p1', () => db.read(`${R}/dm/turn`)).val())).toEqual(turn);
    expect(() => as('p1', () => db.write({ [`${R}/dm/turn`]: turn }))).toThrow('permission');
    const bad = [
      { now: 'p1' },
      { f: 'f1', next: 'the lich' },
      { f: 'f1', at: { p1: { r: 1, name: 'Mira' } } },
      { f: 'f1', at: { p1: { i: 3 } } },
    ];
    for (const v of bad) await expect(t.publishTurn(v as never), JSON.stringify(v)).rejects.toThrow('permission');
    await t.publishTurn({ f: 'f1', end: true, now: '', at: {} });
    expect(normalizeTurn(db.peek(`${R}/dm/turn`))).toEqual({ f: 'f1', end: true, now: '', at: {} });
    await t.leave();
    expect(db.peek(`${R}/dm`)).toBe(null);
  });

  it('the table stays open for the DM while players come and go, and the seat survives a reload', async () => {
    const t = await start();
    await t.join('K7FQ2M', true, true);
    const errors: Error[] = [];
    let names: string[] = [];
    t.subscribe(
      m => {
        names = Object.values(m).map(x => x.card.name);
      },
      e => errors.push(e),
    );
    arrive('p1', 'Darcy');
    depart('p1');
    arrive('p2', 'Mira');
    expect([names, errors.length]).toEqual([['Mira'], 0]);
    // A reload is a new transport that never said goodbye.
    const again = await start();
    await again.join('K7FQ2M', true, true);
    expect(again.isDm()).toBe(true);
    await again.publishView(view);
    expect(db.peek(`${R}/dm/view/round`)).toBe(2);
  });

  it('a wrong code is refused instead of opening a table', async () => {
    const t = await start();
    await expect(t.join('AAAAAA', false, true)).rejects.toThrow(/no open table/);
    expect(db.writes).toEqual([]);
  });

  it('a player publishes a whole card, and only their own', async () => {
    const t = await start();
    await t.join('K7FQ2M', true);
    const full = card({ conds: ['Prone'], slots: [[1, 2, 4]], enc: { init: 12, round: 1 }, conc: 'Bless' });
    await t.publish(full);
    await t.publishMore(buildMore());
    expect(normalizeCard(db.peek(`${R}/members/me/card`))).toEqual(full);
    expect(db.peek(`${R}/members/me/more/saves`).length).toBe(6);
    expect(() => db.write({ [`${R}/members/p1/card`]: { v: 1, name: 'X' } })).toThrow('permission');
  });

  it('with the older rules still in the database, everything but the new parts goes on working', async () => {
    db.reset(true);
    const t = await start();
    await t.join('K7FQ2M', true, true);
    expect(t.isDm()).toBe(false);
    await t.publishView(view);
    let names: string[] = [];
    const errors: Error[] = [];
    t.subscribe(
      m => {
        names = Object.values(m).map(x => x.card.name);
      },
      e => errors.push(e),
    );
    arrive('p1', 'Darcy');
    expect(names).toEqual(['Darcy']);
    depart('p1'); // the old rules let the last player close the table: the DM opens it again
    await vi.waitFor(() => expect(db.peek(`${R}/created`)).not.toBe(null));
    arrive('p2', 'Mira');
    await vi.waitFor(() => expect(names).toEqual(['Mira']));
    expect(errors).toEqual([]);

    db.reset(true);
    const player = await start();
    await player.join('K7FQ2M', true);
    await player.publish(card());
    await player.publishMore(buildMore());
    await player.publish(card({ hp: 5 }));
    expect([db.peek(`${R}/members/me/card/hp`), db.peek(`${R}/members/me/more`)]).toEqual([5, null]);
  });

  it('a table more than a day old can no longer be read or written', async () => {
    const t = await start();
    await t.join('K7FQ2M', true, true);
    db.pass(25 * 3600 * 1000);
    expect(() => db.read(`${R}/members`)).toThrow('permission');
    await expect(t.publishView(view)).rejects.toThrow('permission');
  });

  const jpg = (length = 100) => 'data:image/jpeg;base64,'.padEnd(length, 'A');
  const live: DmLive = {
    map: {
      id: 'm1',
      name: 'Old Mill',
      w: 1600,
      h: 900,
      rev: 1,
      pins: [{ id: 'pin1', t: 'place', label: 'Mill', note: '', x: 10, y: 20 }],
      focus: { x: 50, y: 50, z: 2, at: 5 },
      ping: { x: 1, y: 2, at: 6 },
    },
    feed: [{ at: 7, k: 'pin', text: 'Mill', pin: 'pin1' }],
  };

  it('the DM who opened the table shows a live map, and it goes when the DM does', async () => {
    const t = await start();
    await t.join('K7FQ2M', true, true);
    await t.publishLive(live);
    expect(normalizeLive(as('p1', () => db.read(`${R}/dm/live`)).val())).toEqual(live);
    await t.leave();
    expect(db.peek(`${R}/dm`)).toBe(null);
  });

  it('only the DM’s seat can write the live map, and only in its shape and size', async () => {
    const t = await start();
    await t.join('K7FQ2M', true, true);
    expect(() => as('mallory', () => db.write({ [`${R}/dm/live`]: live }))).toThrow('permission');
    const pin = live.map!.pins[0];
    const bad = [
      { map: { ...live.map!, secret: 'the lich is here' }, feed: [] },
      { map: { ...live.map!, pins: [{ ...pin, hidden: true }] }, feed: [] },
      { map: { ...live.map!, pins: [{ ...pin, note: 'x'.repeat(161) }] }, feed: [] },
      { map: null, feed: [{ at: 1, k: 'msg', text: 'x'.repeat(301) }] },
    ];
    for (const v of bad) await expect(t.publishLive(v as never), JSON.stringify(v).slice(0, 80)).rejects.toThrow();
  });

  it('no picture of the DM’s can be put in the database, by anyone', async () => {
    const t = await start();
    await t.join('K7FQ2M', true, true);
    for (const path of ['dm/mapPic', 'dm/shot', 'dm/tiles', 'dm/live/pic'])
      expect(() => db.write({ [`${R}/${path}`]: jpg() }), path).toThrow('permission');
    expect(normalizePicture(jpg())).toBe(jpg());
    expect(normalizePicture('data:image/svg+xml,x')).toBe('');
  });

  it('two devices are introduced by themselves alone: a player asks, the table’s DM answers', async () => {
    const t = await start();
    await t.join('K7FQ2M', true, true);
    const rtc = `${R}/rtc/p1`;
    // An answer to nobody's question is not taken.
    expect(() => db.write({ [`${rtc}/answer`]: 'a' })).toThrow('permission');
    expect(() => as('mallory', () => db.write({ [rtc]: { offer: 'o' } }))).toThrow('permission');
    as('p1', () => db.write({ [rtc]: { offer: 'o' } }));
    expect(() => as('mallory', () => db.write({ [`${rtc}/answer`]: 'a' }))).toThrow('permission');
    db.write({ [`${rtc}/answer`]: 'a' });
    expect(as('p1', () => db.read(`${rtc}/answer`)).val()).toBe('a');
    // Nothing the size of a picture, and nothing else.
    expect(() => as('p1', () => db.write({ [rtc]: { offer: 'x'.repeat(10_001) } }))).toThrow('permission');
    expect(() => as('p1', () => db.write({ [rtc]: { offer: 'o', pic: jpg() } }))).toThrow('permission');
    // Their own can always be taken back, also once the table has run out.
    db.pass(25 * 3600 * 1000);
    expect(() => as('p1', () => db.write({ [rtc]: { offer: 'o' } }))).toThrow('permission');
    as('p1', () => db.write({ [rtc]: null }));
    expect(db.peek(`${R}/rtc`)).toBe(null);
  });

  it('a database with the older rules is noticed at once, and nothing is left behind by asking', async () => {
    const t = await start();
    await t.join('K7FQ2M', true, true);
    const map = { rev: 1, w: 10, h: 10, tiles: new Map() };
    await t.publishMap(map);
    expect(db.peek(`${R}/rtc`)).toBe(null);
    await t.publishMap(null);
    db.reset(true);
    await expect(t.publishMap(map)).rejects.toThrow('permission');
    // Asked again once they are up to date.
    db.reset();
    await t.join('K7FQ2M', true, true);
    await t.publishMap(map);
  });
});
