import { compareStructural, reaction, runInAction, toJS } from 'mobx';
import type { PartyCard } from '../../party/card';
import { type DmView, type DmWhen, MAX_FX } from '../../party/dmView';
import { PARTY, shareView } from '../../party/party';
import type { Member } from '../../party/transport';
import { ui } from '../../store/ui';
import { num } from '../../util';
import { concentrating, effectsOn, type Fx, left } from './effects';
import { addCombatants, type Combatant, edit, type Fight, isPlayer, label, removeCombatant } from './fight';
import { DM } from './store';

// ---------- Players at the Party Table ----------
// The DM Screen only listens. A linked combatant mirrors that player's card: their HP, AC and the rest change on their own
// sheet and arrive here, outside Undo. Nothing is ever sent back.

const key = (s: string) => s.trim().toLowerCase();
/** Linked, and their device is at the table right now. */
export const isLive = (c: Combatant) => !!c.member && PARTY.status === 'on' && !!PARTY.members[c.member];
export const memberMore = (c: Combatant) => (c.member ? PARTY.members[c.member]?.more : undefined);

/** Takes in a card. A sheet with no maximum HP yet has unknown HP, not 0; the same goes for AC. */
function take(f: Fight, c: Combatant, card: PartyCard) {
  if (JSON.stringify(toJS(c.card)) === JSON.stringify(card) && c.name === card.name) return;
  const hp = card.hpMax > 0 ? card.hp : null;
  const lost = c.card && c.hp != null && hp != null ? c.hp - hp : 0;
  // The number alone can't tell damage from a correction, so this only asks. It asks once: after a reconnect the HP
  // are the ones already known. (Before the new card lands, so a player who then drops the spell is still asked.)
  if (lost > 0 && f.started) concentrating(f, c, lost, `hp/${c.id}/${f.round}/${c.hp}>${hp}`);
  c.name = card.name;
  c.hp = hp;
  c.hpMax = card.hpMax > 0 ? card.hpMax : null;
  c.temp = card.hpTemp;
  c.taken = 0;
  c.ac = card.ac > 0 ? card.ac : null;
  c.mod = /^[+-]?\d+$/.test(card.init) ? num(card.init) : c.mod;
  c.card = card;
}

/** Brings every linked combatant up to date. A player back on another device is recognised by name, when that is clear. */
export function syncParty() {
  const f = DM.fight;
  if (!f || PARTY.status !== 'on') return;
  runInAction(() => {
    const members = Object.entries(PARTY.members);
    const linked = new Set(f.list.map(c => c.member));
    for (const [id, m] of members) {
      if (linked.has(id)) continue;
      const lost = f.list.filter(c => c.member && !PARTY.members[c.member] && key(c.name) === key(m.card.name));
      const same = members.filter(([x, o]) => !linked.has(x) && key(o.card.name) === key(m.card.name));
      if (lost.length === 1 && same.length === 1) lost[0].member = id;
    }
    for (const c of f.list) {
      const m = c.member && PARTY.members[c.member];
      if (m) take(f, c, m.card);
    }
  });
}

/** Puts a player in the fight: a character already typed in by the same name becomes theirs, instead of a second row. */
export function addMember(id: string, m: Member) {
  if (DM.fight?.list.some(c => c.member === id)) return;
  const typed = DM.fight?.list.filter(c => isPlayer(c) && !c.member && key(c.name) === key(m.card.name)) ?? [];
  if (typed.length === 1)
    edit(f => {
      const c = f.list.find(x => x.id === typed[0].id);
      if (!c) return null;
      c.member = id;
      take(f, c, m.card);
      return { kind: 'fx', who: label(c), field: 'linked to their own sheet' };
    });
  else addCombatants({ name: m.card.name, side: 'pc', member: id });
  DM.absent = DM.absent.filter(x => x !== id);
  syncParty();
}
/** Not playing tonight: out of the order, and skipped by "Add everyone". */
export function setAbsent(id: string, absent: boolean) {
  const c = DM.fight?.list.find(x => x.member === id);
  if (absent && c) removeCombatant(c.id);
  runInAction(() => {
    DM.absent = [...DM.absent.filter(x => x !== id), ...(absent ? [id] : [])];
  });
}
/** The DM takes over: the last known numbers stay and can be edited here. The player's sheet isn't touched. */
export function unlink(id: string) {
  edit(f => {
    const c = f.list.find(x => x.id === id);
    if (!c?.member) return null;
    c.member = '';
    return { kind: 'fx', who: label(c), field: 'now tracked here, apart from their sheet' };
  });
}
/** Everyone at the table who isn't in the fight and isn't marked absent. */
export const waiting = () =>
  Object.entries(PARTY.members).filter(
    ([id, m]) => m?.card && !DM.absent.includes(id) && !DM.fight?.list.some(c => c.member === id),
  );

/** When it ends, in the player's own terms. Anything tied to someone else's turn is left unsaid: it would give them away. */
function ends(e: Fx, me: string): DmWhen {
  if (e.end.at === 'round') return 'r';
  if (e.end.who !== me) return '';
  return e.end.at === 'start' ? 's' : e.end.at === 'end' ? 'e' : '';
}
/** What the players get to see. Built only from what is named here, so nothing else can slip in. */
export function dmView(): DmView | null {
  const f = DM.fight;
  if (!f?.started) return null;
  const fx: DmView['fx'] = {};
  for (const c of f.list) {
    if (!c.member) continue;
    const list = effectsOn(f, c.id).filter(e => e.shared);
    if (!list.length) continue;
    fx[c.member] = list.slice(0, MAX_FX).map(e => {
      const w = ends(e, c.id);
      return { n: e.name.slice(0, 80), w, l: w ? left(e) : 0 };
    });
  }
  return { round: f.round, fx };
}

let stop: (() => void) | null = null;
/** Reads the party while the DM Screen is open, and keeps the players' view up to date while connected. */
export function startLink() {
  stop?.();
  // Goes on while the DM looks at something else in the app: the fight is still running.
  const stopView = reaction(
    () => (PARTY.status === 'on' && PARTY.lead ? (DM.share ? dmView() : null) : undefined),
    v => {
      if (v !== undefined) shareView(v);
    },
    { equals: compareStructural, fireImmediately: true, delay: 150 },
  );
  const stopSync = reaction(
    () => [ui.dm, PARTY.status, PARTY.members, DM.fight?.list.map(c => c.member).join()],
    () => {
      if (ui.dm) syncParty();
    },
    { fireImmediately: true },
  );
  stop = () => {
    stopView();
    stopSync();
  };
}
