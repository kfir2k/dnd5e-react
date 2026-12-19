import { runInAction, toJS } from 'mobx';
import { MEDIA } from '../../store/media';
import type { Monster } from '../../types';
import { asset, genId } from '../../util';
import {
  addCombatants,
  blank,
  type Combatant,
  dmPicKey,
  type Fight,
  isPlayer,
  newFight,
  removeCombatant,
} from './fight';
import { DM, LIB, MAX_RECENT, type SavedEncounter } from './store';

// ---------- Monsters: the built-in ones and the DM's own ----------
export type Found = Monster & { custom?: boolean };

/** 1/8, 1/4, 1/2, or the number. */
export const crText = (cr: number) => (cr === 0.125 ? '1/8' : cr === 0.25 ? '1/4' : cr === 0.5 ? '1/2' : String(cr));
/** "1/4", "0.25", "2" or "1-3" / "1/2–2" → the range it asks for; null when it isn't a CR. */
export function readCr(q: string): [number, number] | null {
  const one = (s: string) => {
    const t = s.trim();
    const m = /^(\d+)\/(\d+)$/.exec(t);
    if (m) return Number(m[2]) ? Number(m[1]) / Number(m[2]) : null;
    return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
  };
  const parts = q.replace(/^cr\s*/i, '').split(/\s*[-–]\s*/);
  if (parts.length > 2) return null;
  const a = one(parts[0]);
  const b = parts.length === 2 ? one(parts[1]) : a;
  return a == null || b == null ? null : [Math.min(a, b), Math.max(a, b)];
}
/**
 * Words match the name, type or subtype, in any order. Names that begin with what was typed come first, then the DM's
 * favourites, then the rest by name. `only` leaves just the favourites.
 */
export function findMonsters(
  list: Found[],
  q: string,
  type: string,
  cr: string,
  favs: ReadonlySet<string> = new Set(),
  only = false,
): Found[] {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const range = cr ? readCr(cr) : null;
  const typed = words.join(' ');
  const starts = (m: Found) => !!typed && m.n.toLowerCase().startsWith(typed);
  return list
    .filter(m => {
      const hay = `${m.n} ${m.type} ${m.sub ?? ''}`.toLowerCase();
      return (
        (!only || favs.has(m.id)) &&
        words.every(w => hay.includes(w)) &&
        (!type || m.type === type) &&
        (!range || (m.cr >= range[0] && m.cr <= range[1]))
      );
    })
    .sort(
      (a, b) =>
        Number(starts(b)) - Number(starts(a)) ||
        Number(favs.has(b.id)) - Number(favs.has(a.id)) ||
        a.n.localeCompare(b.n),
    );
}
let loaded: Promise<Monster[]> | null = null;
/** Their own file, fetched the first time the list is opened. A failure is not remembered, so trying again can work. */
export function loadMonsters(): Promise<Monster[]> {
  loaded ??= import('../../data/monsters').then(
    m => m.MONSTERS,
    e => {
      loaded = null;
      throw e;
    },
  );
  return loaded;
}

let kept = false;
/**
 * Has the service worker keep every face, so the list looks right at a table without internet. Once per visit, a few at a
 * time, when the browser is idle; the pictures themselves are kept as they are opened.
 */
export function keepFaces(list: Monster[]) {
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
  if (kept || !nav.serviceWorker?.controller || !nav.onLine || nav.connection?.saveData) return;
  kept = true;
  const todo = list.flatMap(m => (m.art ? [asset(`monster-art/${m.art}-face.webp`)] : []));
  const some = async () => {
    const urls = todo.splice(0, 12);
    if (!urls.length) return;
    try {
      await Promise.all(urls.map(u => fetch(u)));
    } catch {
      kept = false; // offline after all: the next visit to the list goes on
      return;
    }
    (window.requestIdleCallback ?? setTimeout)(some);
  };
  setTimeout(some, 1500);
}

const kindOf = (c: Combatant) => c.stat.split('#')[0];
export const countOf = (f: Fight | null, id: string) => f?.list.filter(c => kindOf(c) === id).length ?? 0;
export function addMonster(m: Monster, count = 1, hidden = false) {
  const ids = addCombatants({ name: m.n, side: 'enemy', monster: m, count, hidden });
  if (ids.length && LIB.recent[0] !== m.id)
    runInAction(() => {
      LIB.recent = [m.id, ...LIB.recent.filter(x => x !== m.id)].slice(0, MAX_RECENT);
    });
  return ids;
}
/** The shelf above the list: the starred ones in the order they were starred, then the ones used lately. */
export function quickPicks(all: Found[], max = 10): Found[] {
  const ids = [...new Set([...LIB.favs, ...LIB.recent])];
  return ids.flatMap(id => all.find(m => m.id === id) ?? []).slice(0, max);
}
/** Takes the last one added back out. */
export function dropMonster(id: string) {
  const all = DM.fight?.list.filter(c => kindOf(c) === id) ?? [];
  const last = all.sort((a, b) => a.tag.length - b.tag.length || a.tag.localeCompare(b.tag)).at(-1);
  if (last) removeCombatant(last.id);
}

export const blankMonster = (): Monster => ({
  id: `my-${genId()}`,
  n: '',
  size: 'Medium',
  type: 'humanoid',
  cr: 0,
  ac: 10,
  hp: 10,
  speed: '30 ft.',
  ab: [10, 10, 10, 10, 10, 10],
  actions: [],
  custom: true,
});
export const cloneMonster = (m: Monster): Monster => ({
  ...toJS(m),
  id: `my-${genId()}`,
  n: `${m.n} (copy)`,
  custom: true,
});
export function saveMonster(m: Monster) {
  runInAction(() => {
    const i = LIB.monsters.findIndex(x => x.id === m.id);
    if (i < 0) LIB.monsters.push({ ...m, custom: true });
    else LIB.monsters[i] = { ...m, custom: true };
  });
}
export function deleteMonster(id: string) {
  runInAction(() => {
    LIB.monsters = LIB.monsters.filter(m => m.id !== id);
    LIB.favs = LIB.favs.filter(x => x !== id);
    LIB.recent = LIB.recent.filter(x => x !== id);
  });
}
export const isFav = (id: string) => LIB.favs.includes(id);
export function toggleFav(id: string) {
  runInAction(() => {
    LIB.favs = isFav(id) ? LIB.favs.filter(x => x !== id) : [...LIB.favs, id];
  });
}

// ---------- Saved encounters ----------
// A saved encounter is a copy, and so is the fight it starts: changing one never changes the other.

/** The same people with new ids (shared initiatives too), and their portraits copied along. */
function copyList(list: Combatant[], change: (c: Combatant) => Partial<Combatant>): Combatant[] {
  const groups = new Map<string, string>();
  return toJS(list).map(c => {
    const id = genId('m');
    if (c.group && !groups.has(c.group)) groups.set(c.group, genId('g'));
    if (c.pic) MEDIA.get(dmPicKey(c.id)).then(u => (u ? MEDIA.set(dmPicKey(id), u) : false));
    return blank({ ...c, id, group: groups.get(c.group) ?? '', ...change(c) });
  });
}
/** As at the start of a fight. */
const rested = (c: Combatant): Partial<Combatant> => ({
  init: null,
  hp: c.hpMax ?? c.hp,
  temp: 0,
  taken: 0,
  out: false,
  death: [0, 0],
});
const usedStats = (f: { stats: Record<string, Monster> }, list: Combatant[]) =>
  Object.fromEntries([...new Set(list.map(c => c.stat))].filter(k => f.stats[k]).map(k => [k, toJS(f.stats[k])]));
const dropPics = (list: Combatant[]) => {
  for (const c of list) if (c.pic) MEDIA.del(dmPicKey(c.id));
};

/** Saves the list as a new encounter, or over the one it came from. Returns its id. */
export function saveEncounter(asNew: boolean): string {
  const f = DM.fight;
  if (!f?.list.length) return '';
  const old = asNew ? undefined : LIB.encounters.find(e => e.id === f.tpl);
  const list = copyList(f.list, rested);
  const e: SavedEncounter = {
    id: old?.id ?? genId('enc'),
    name: f.name.trim() || old?.name || 'Encounter',
    t: Date.now(),
    goal: f.goal,
    tactics: f.tactics,
    list,
    stats: usedStats(f, list),
  };
  runInAction(() => {
    if (old) {
      dropPics(old.list);
      LIB.encounters[LIB.encounters.indexOf(old)] = e;
    } else LIB.encounters.push(e);
    f.tpl = e.id;
    f.name = e.name;
  });
  return e.id;
}
export function renameEncounter(id: string, name: string) {
  const e = LIB.encounters.find(x => x.id === id);
  if (!e || !name.trim()) return;
  runInAction(() => {
    e.name = name.trim();
    if (DM.fight?.tpl === id && !DM.fight.started) DM.fight.name = e.name;
  });
}
export function duplicateEncounter(id: string) {
  const e = LIB.encounters.find(x => x.id === id);
  if (!e) return;
  runInAction(() => {
    LIB.encounters.push({
      ...toJS(e),
      id: genId('enc'),
      name: `${e.name} (copy)`,
      t: Date.now(),
      list: copyList(e.list, () => ({})),
    });
  });
}
export function deleteEncounter(id: string) {
  const e = LIB.encounters.find(x => x.id === id);
  if (!e) return;
  dropPics(e.list);
  runInAction(() => {
    LIB.encounters = LIB.encounters.filter(x => x.id !== id);
    if (DM.fight?.tpl === id) DM.fight.tpl = '';
  });
}

/** Whether loading would throw away something other than the party. */
export const wouldLose = () => !!DM.fight && (DM.fight.started || DM.fight.list.some(c => !isPlayer(c)));
/**
 * Starts a fresh copy. The party already listed stays as it is, HP and all: a saved player with the same table id or name
 * doesn't come in a second time. Returns the ids that left, for their portraits.
 */
export function loadEncounter(id: string): string[] {
  const e = LIB.encounters.find(x => x.id === id);
  if (!e) return [];
  const was = DM.fight;
  const party = was ? toJS(was.list.filter(isPlayer)).map(c => ({ ...c, init: null, group: '' })) : [];
  const key = (s: string) => s.trim().toLowerCase();
  const here = (c: Combatant) =>
    isPlayer(c) && party.some(x => (c.member && x.member === c.member) || key(x.name) === key(c.name));
  const gone = was ? was.list.filter(c => !isPlayer(c)).map(c => c.id) : [];
  const f: Fight = {
    ...newFight(),
    name: e.name,
    goal: e.goal,
    tactics: e.tactics,
    tpl: e.id,
    list: [
      ...party,
      ...copyList(
        e.list.filter(c => !here(c)),
        rested,
      ),
    ],
    stats: toJS(e.stats),
  };
  runInAction(() => {
    DM.fight = f;
  });
  return gone;
}
/** "4 players, 3 enemies, 1 other" as numbers. */
export function sides(list: Combatant[]) {
  const pcs = list.filter(isPlayer).length;
  const foes = list.filter(c => c.side === 'enemy').length;
  return { pcs, foes, others: list.length - pcs - foes };
}
