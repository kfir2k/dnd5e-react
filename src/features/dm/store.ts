import { autorun, observable, runInAction } from 'mobx';
import { normalizeCard } from '../../party/card';
import type { Monster, MonsterAction } from '../../types';
import { genId } from '../../util';
import type { Ask, Fx } from './effects';
import { blank, type Combatant, type Fight, type LogEntry, newFight, SIDES, type UndoStep } from './fight';

// ---------- The DM's own storage ----------
// Everything the DM Screen keeps lives under its own versioned key, on this device only. It is never part of S, a
// character export, "Back up all", or the card the Party Table shares.
export const DM_KEY = 'dnd5e-binder-dm-v1';
/** A saved fight that can't be read is moved here as it was, so starting over never destroys it. */
export const DM_RESCUE_PREFIX = 'dnd5e-binder-dm-rescue-';
const VERSION = 1;

export const DM = observable({
  fight: null as Fight | null,
  /** Party Table members who are not playing tonight, by member id. */
  absent: [] as string[],
  /** Show the players the round and the effects on them (those not kept secret). */
  share: true,
  /** The last write failed: what is on screen is not stored. */
  saveError: false,
  /** The text of a saved fight that could not be read. */
  damaged: '',
});

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const int = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : null);

/** A combatant as stored → one with every field present and of the right type; null without an id and a name. */
function readCombatant(v: unknown): Combatant | null {
  if (!isObj(v) || !str(v.id) || !str(v.name)) return null;
  return blank({
    id: str(v.id),
    name: str(v.name),
    tag: str(v.tag),
    side: SIDES.find(s => s[0] === v.side)?.[0] ?? 'enemy',
    init: int(v.init),
    mod: int(v.mod),
    group: str(v.group),
    ac: int(v.ac),
    hp: int(v.hp),
    hpMax: int(v.hpMax),
    temp: int(v.temp) ?? 0,
    taken: int(v.taken) ?? 0,
    out: v.out === true,
    notes: str(v.notes),
    pic: v.pic === true,
    hidden: v.hidden === true,
    stat: str(v.stat),
    member: str(v.member),
    card: v.card ? normalizeCard(v.card) : null,
    death: Array.isArray(v.death) ? [int(v.death[0]) ?? 0, int(v.death[1]) ?? 0] : [0, 0],
  });
}

/** A stored stat block, checked: the DM writes some of these, and an older or damaged save may hold anything. */
export function readMonster(v: unknown): Monster | null {
  if (!isObj(v) || !str(v.id) || !str(v.n)) return null;
  const acts = (x: unknown): MonsterAction[] =>
    Array.isArray(x)
      ? x.filter(isObj).map(a => ({
          n: str(a.n),
          d: str(a.d),
          ...(int(a.hit) != null ? { hit: int(a.hit) as number } : {}),
          ...(Array.isArray(a.dmg)
            ? {
                dmg: a.dmg
                  .filter(isObj)
                  .filter(d => !!str(d.d))
                  .map(d => ({
                    d: str(d.d),
                    t: str(d.t),
                    ...(d.alt ? { alt: str(d.alt) || (true as const) } : {}),
                    ...(d.save ? { save: true as const } : {}),
                  })),
              }
            : {}),
          ...(Array.isArray(a.dc) && int(a.dc[0]) != null
            ? { dc: [int(a.dc[0]), str(a.dc[1])] as [number, string] }
            : {}),
          ...(str(a.use) ? { use: str(a.use) } : {}),
        }))
      : [];
  const bonuses = (x: unknown) =>
    isObj(x)
      ? (Object.fromEntries(Object.entries(x).filter(([, n]) => int(n) != null)) as Record<string, number>)
      : undefined;
  const text = [
    'sub',
    'align',
    'acNote',
    'hpDice',
    'vuln',
    'resist',
    'immune',
    'condImmune',
    'senses',
    'lang',
  ] as const;
  const ab = Array.isArray(v.ab) ? v.ab : [];
  return {
    id: str(v.id),
    n: str(v.n),
    size: str(v.size),
    type: str(v.type),
    cr: typeof v.cr === 'number' && Number.isFinite(v.cr) ? v.cr : 0,
    ac: int(v.ac) ?? 10,
    hp: int(v.hp) ?? 1,
    speed: str(v.speed),
    // Part of a file name: nothing but the names the generator gives.
    ...(/^[a-z0-9-]+$/.test(str(v.art)) ? { art: str(v.art) } : {}),
    ...(int(v.artY) ? { artY: int(v.artY) as number } : {}),
    ab: [0, 1, 2, 3, 4, 5].map(i => int(ab[i]) ?? 10),
    ...Object.fromEntries(text.filter(k => str(v[k])).map(k => [k, str(v[k])])),
    ...(bonuses(v.saves) ? { saves: bonuses(v.saves) } : {}),
    ...(bonuses(v.skills) ? { skills: bonuses(v.skills) } : {}),
    ...(acts(v.traits).length ? { traits: acts(v.traits) } : {}),
    actions: acts(v.actions),
    ...(acts(v.reactions).length ? { reactions: acts(v.reactions) } : {}),
    ...(acts(v.legendary).length ? { legendary: acts(v.legendary) } : {}),
    ...(v.custom ? { custom: true } : {}),
  };
}
const readStats = (v: unknown) =>
  Object.fromEntries(
    Object.entries(isObj(v) ? v : {})
      .map(([k, m]) => [k, readMonster(m)] as const)
      .filter((e): e is [string, Monster] => !!e[1]),
  );
const AT = ['start', 'end', 'round', 'init', 'hand'];
const when = (v: unknown) => isObj(v) && AT.includes(str(v.at)) && typeof v.who === 'string';
const strs = (v: unknown) => Array.isArray(v) && v.every(x => typeof x === 'string');
/** Effects and questions are written only by this app: a row is either whole or dropped. */
const isFx = (v: unknown): v is Fx =>
  isObj(v) &&
  !!str(v.id) &&
  !!str(v.name) &&
  when(v.end) &&
  (v.tick === null || when(v.tick)) &&
  strs(v.targets) &&
  strs(v.seen);
const isAsk = (v: unknown): v is Ask => isObj(v) && !!str(v.id) && !!str(v.key) && !!str(v.kind) && !!str(v.state);
const rows = <T>(v: unknown, ok: (x: unknown) => x is T): T[] => (Array.isArray(v) ? v.filter(ok) : []);

/** Reads a save. Throws when it isn't one this version understands. */
export function parseDm(raw: string): Fight | null {
  const d = JSON.parse(raw);
  if (!isObj(d) || d.v !== VERSION) throw new Error('not a DM save');
  if (d.fight == null) return null;
  if (!isObj(d.fight) || !Array.isArray(d.fight.list)) throw new Error('not a fight');
  const f = d.fight;
  const list = (f.list as unknown[]).map(readCombatant).filter(c => !!c);
  const started = f.started === true;
  const active = list.find(c => c.id === f.active) ?? (started ? list.find(c => !c.out) : undefined);
  return {
    ...newFight(),
    id: str(f.id) || genId('f'),
    name: str(f.name),
    started,
    round: Math.max(1, int(f.round) ?? 1),
    active: active?.id ?? null,
    list,
    log: Array.isArray(f.log) ? f.log.filter((e): e is LogEntry => isObj(e) && !!str(e.id) && !!str(e.kind)) : [],
    undo: Array.isArray(f.undo)
      ? f.undo.filter(
          (u): u is UndoStep =>
            isObj(u) && Array.isArray(u.logs) && Array.isArray(u.order) && Array.isArray(u.gone) && isObj(u.fields),
        )
      : [],
    stats: readStats(f.stats),
    fx: rows(f.fx, isFx),
    asks: rows(f.asks, isAsk),
    back: Object.fromEntries(Object.entries(isObj(f.back) ? f.back : {}).filter(([, v]) => strs(v))) as Fight['back'],
    goal: str(f.goal),
    tactics: str(f.tactics),
    tpl: str(f.tpl),
  };
}

// ---------- The library: saved encounters and the DM's own creatures ----------
// Apart from the running fight, so ending or losing one never touches the other.
export const LIB_KEY = 'dnd5e-binder-dm-library-v1';
export interface SavedEncounter {
  id: string;
  name: string;
  /** Last changed. */
  t: number;
  goal: string;
  tactics: string;
  /** Everyone as they start: full HP, no initiative. */
  list: Combatant[];
  stats: Record<string, Monster>;
}
export const MAX_RECENT = 8;
export const LIB = observable({
  encounters: [] as SavedEncounter[],
  monsters: [] as Monster[],
  /** Monsters the DM starred, by id: built-in ones and their own. */
  favs: [] as string[],
  /** The monsters last put in a fight, newest first: a shelf to add them from again. */
  recent: [] as string[],
});

export function parseLib(raw: string): {
  encounters: SavedEncounter[];
  monsters: Monster[];
  favs: string[];
  recent: string[];
} {
  const d = JSON.parse(raw);
  if (!isObj(d) || d.v !== VERSION || !Array.isArray(d.encounters) || !Array.isArray(d.monsters))
    throw new Error('not a DM library');
  return {
    encounters: d.encounters
      .filter(isObj)
      .filter(e => !!str(e.id) && Array.isArray(e.list))
      .map(e => ({
        id: str(e.id),
        name: str(e.name) || 'Encounter',
        t: int(e.t) ?? 0,
        goal: str(e.goal),
        tactics: str(e.tactics),
        list: (e.list as unknown[]).map(readCombatant).filter(c => !!c),
        stats: readStats(e.stats),
      })),
    monsters: d.monsters.map(readMonster).filter(m => !!m),
    favs: strs(d.favs) ? [...new Set(d.favs as string[])] : [],
    recent: strs(d.recent) ? [...new Set(d.recent as string[])].slice(0, MAX_RECENT) : [],
  };
}

// ---------- Writing and reading ----------
interface Box {
  key: string;
  json: () => string;
  /** Nothing to say yet: an untouched DM Screen writes nothing. */
  empty: () => boolean;
  adopt: (raw: string | null) => void;
  /** What is in storage right now, as far as this tab knows. */
  stored: string | null;
  failed: boolean;
}
const fightBox: Box = {
  key: DM_KEY,
  json: () => JSON.stringify({ v: VERSION, fight: DM.fight, absent: DM.absent, share: DM.share }),
  empty: () => !DM.fight && !DM.absent.length && DM.share,
  adopt(raw) {
    const fight = raw ? parseDm(raw) : null;
    const { absent = [], share = true } = raw ? JSON.parse(raw) : {};
    DM.fight = fight;
    DM.share = share !== false;
    DM.absent = strs(absent) ? absent : [];
  },
  stored: null,
  failed: false,
};
const libBox: Box = {
  key: LIB_KEY,
  json: () =>
    JSON.stringify({
      v: VERSION,
      encounters: LIB.encounters,
      monsters: LIB.monsters,
      favs: LIB.favs,
      recent: LIB.recent,
    }),
  empty: () => !LIB.encounters.length && !LIB.monsters.length && !LIB.favs.length && !LIB.recent.length,
  adopt(raw) {
    Object.assign(LIB, raw ? parseLib(raw) : { encounters: [], monsters: [], favs: [], recent: [] });
  },
  stored: null,
  failed: false,
};
const BOXES = [fightBox, libBox];

function write(b: Box): boolean {
  const json = b.json();
  b.failed = false;
  if (json !== b.stored && !(b.stored == null && b.empty())) {
    try {
      localStorage.setItem(b.key, json);
      b.stored = json;
    } catch {
      b.failed = true;
    }
  }
  const bad = BOXES.some(x => x.failed);
  if (DM.saveError !== bad) runInAction(() => (DM.saveError = bad));
  return !b.failed;
}
/** Writes now. False (and a visible warning) when the browser refuses. */
export const saveDm = () => BOXES.map(write).every(Boolean);
function adopt(b: Box, raw: string | null) {
  runInAction(() => {
    b.adopt(raw);
    b.stored = raw;
  });
}

/** At boot: bring back the fight that was running, then write every later change the moment it happens. */
export function initDm() {
  for (const b of BOXES) {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(b.key);
      adopt(b, raw);
    } catch {
      if (raw != null) {
        const text = raw;
        runInAction(() => (DM.damaged = text));
        try {
          localStorage.setItem(DM_RESCUE_PREFIX + genId(), text);
          localStorage.removeItem(b.key);
        } catch {}
      }
    }
    autorun(() => write(b));
  }
  // The DM Screen open in a second tab: both show the same fight, instead of the older one overwriting the newer.
  addEventListener('storage', e => {
    const b = BOXES.find(x => x.key === e.key);
    if (!b || e.newValue === b.stored) return;
    try {
      adopt(b, e.newValue);
    } catch {}
  });
}
