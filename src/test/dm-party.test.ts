// DM Screen, part 03: reading the party live, and never writing anything back.
import { configure, runInAction } from 'mobx';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openAsks } from '../features/dm/effects';
import { addCombatants, byId, damage, heal, label, nextTurn, setNum, startFight, undo } from '../features/dm/fight';
import { addMember, isLive, setAbsent, syncParty, unlink, waiting } from '../features/dm/link';
import { DM, LIB } from '../features/dm/store';
import { buildMore, normalizeCard, normalizeMore, type PartyCard } from '../party/card';
import { PARTY } from '../party/party';

configure({ enforceActions: 'never' });

// ---------- A database in memory, refusing what database.rules.json refuses ----------
const db = vi.hoisted(() => {
  const state = {
    data: {} as Record<string, unknown>,
    writes: [] as string[],
    uid: 'me',
    allowMore: true,
    listeners: [] as { path: string; cb: (s: unknown) => void; err: (e: Error) => void }[],
  };
  const denied = () => Object.assign(new Error('permission_denied'), { code: 'PERMISSION_DENIED' });
  const room = (path: string) => path.split('/')[1];
  const open = (code: string) => `rooms/${code}/created` in state.data;
  const members = (code: string) => Object.keys(state.data).some(k => k.startsWith(`rooms/${code}/members/`));
  const snap = (path: string) => {
    const kids = new Map<string, Record<string, unknown>>();
    for (const [k, v] of Object.entries(state.data)) {
      if (!k.startsWith(`${path}/`)) continue;
      const [uid, part, field] = k.slice(path.length + 1).split('/');
      const m = kids.get(uid) ?? {};
      if (field) m[part] = { ...(m[part] as object), [field]: v };
      else m[part] = v;
      kids.set(uid, m);
    }
    return {
      val: () => state.data[path],
      exists: () => path in state.data,
      forEach: (fn: (c: { key: string; val: () => unknown }) => void) => {
        for (const [key, v] of kids) fn({ key, val: () => v });
      },
    };
  };
  const tell = () => {
    for (const l of [...state.listeners]) {
      if (l.path === '.info/connected') continue;
      if (open(room(l.path))) l.cb(snap(l.path));
      else {
        state.listeners = state.listeners.filter(x => x !== l);
        l.err(denied());
      }
    }
  };
  const put = async (path: string, v: unknown) => {
    const code = room(path);
    if (path.endsWith('/created')) {
      if (v !== null && path in state.data) throw denied();
      if (v === null && members(code)) throw denied();
    } else if (!path.startsWith(`rooms/${code}/members/${state.uid}`) || !open(code)) throw denied();
    if (path.includes('/more') && !state.allowMore) throw denied();
    state.writes.push(path);
    if (v === null) {
      for (const k of Object.keys(state.data)) if (k === path || k.startsWith(`${path}/`)) delete state.data[k];
    } else state.data[path] = v;
    tell();
  };
  return { state, snap, put, denied, open, room, tell };
});
vi.mock('firebase/app', () => ({ getApps: () => [], initializeApp: () => ({}) }));
vi.mock('firebase/auth', () => ({
  getAuth: () => ({ currentUser: null }),
  signInAnonymously: async () => ({ user: { uid: db.state.uid } }),
}));
vi.mock('firebase/database', () => ({
  getDatabase: () => ({}),
  goOffline: () => {},
  goOnline: () => {},
  serverTimestamp: () => Date.now(),
  ref: (_: unknown, path: string) => path,
  get: async (path: string) => {
    if (!db.open(db.room(path))) throw db.denied();
    return db.snap(path);
  },
  set: (path: string, v: unknown) => db.put(path, v),
  remove: (path: string) => db.put(path, null),
  update: async (path: string, v: Record<string, unknown>) => {
    for (const [k, x] of Object.entries(v)) await db.put(`${path}/${k}`, x);
  },
  onDisconnect: () => ({ remove: async () => {}, cancel: async () => {} }),
  onValue: (path: string, cb: (s: unknown) => void, err: (e: Error) => void) => {
    const l = { path, cb, err };
    db.state.listeners.push(l);
    if (path !== '.info/connected') {
      if (db.open(db.room(path))) cb(db.snap(path));
      else err(db.denied());
    }
    return () => {
      db.state.listeners = db.state.listeners.filter(x => x !== l);
    };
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

describe('the Firebase table', () => {
  const start = async () => {
    const { firebaseTransport } = await import('../party/firebase');
    return firebaseTransport({} as never);
  };
  beforeEach(() => {
    Object.assign(db.state, { data: {}, writes: [], uid: 'me', allowMore: true, listeners: [] });
  });

  it('a DM writes nothing but the table itself, and leaves no member behind', async () => {
    const t = await start();
    await t.join('K7FQ2M', true, true);
    const seen: string[][] = [];
    t.subscribe(m => seen.push(Object.keys(m)));
    db.state.uid = 'p1';
    await db.put('rooms/K7FQ2M/members/p1/card/name', 'Darcy');
    db.state.uid = 'me';
    expect(seen.at(-1)).toEqual(['p1']);
    await t.leave();
    expect(db.state.writes.filter(w => w.includes('/members/me'))).toEqual([]);
    expect('rooms/K7FQ2M/members/p1/card/name' in db.state.data).toBe(true);
  });

  it('a DM keeps the table open when the last player leaves, and can come back to it', async () => {
    const t = await start();
    const errors: Error[] = [];
    await t.join('K7FQ2M', true, true);
    let names: string[] = [];
    t.subscribe(
      m => {
        names = Object.values(m).map(x => x.card.name);
      },
      e => errors.push(e),
    );
    delete db.state.data['rooms/K7FQ2M/created'];
    db.tell();
    await vi.waitFor(() => expect(db.open('K7FQ2M')).toBe(true));
    db.state.uid = 'p1';
    await db.put('rooms/K7FQ2M/members/p1/card/name', 'Darcy');
    expect([names, errors.length]).toEqual([['Darcy'], 0]);
  });

  it('a wrong code is refused instead of opening a table', async () => {
    const t = await start();
    await expect(t.join('AAAAAA', false, true)).rejects.toThrow(/no open table/);
    expect(db.state.writes).toEqual([]);
  });

  it('a player’s card gets through even where the rules don’t know the extra stats', async () => {
    db.state.allowMore = false;
    const t = await start();
    await t.join('K7FQ2M', true);
    await t.publish(card());
    await t.publishMore(buildMore());
    await t.publish(card({ hp: 5 }));
    expect(db.state.data['rooms/K7FQ2M/members/me/card/hp']).toBe(5);
    expect(Object.keys(db.state.data).some(k => k.includes('/more'))).toBe(false);
  });
});
