import { observable, observableRef, reaction, runInAction } from 'mobx';
import { CLASSIC } from '../../app/look';
import { PARTY } from '../../party/party';
import { ROSTER } from '../../store/roster';
import { S } from '../../store/state';
import { eqToast, ui } from '../../store/ui';
import { num } from '../../util';
import { endEncounter, nextTurn, setClock, startEncounter, type TurnUndo, undoTurn } from './encounter';

// ---------- The player's clock follows the DM's fight (new design) ----------
// While the DM runs a fight this player is in, "My turn" is pressed for them: the Encounter Clock starts, moves on as each
// of their turns starts and ends with the fight. `S.encounter.dm` holds which fight and how many of its turns this sheet
// has counted, so a turn arriving twice (a reload, a dropped connection, the DM going back and forth) counts once. When
// the DM can't be heard any more the clock stays, with its own buttons back.

export interface FollowNote {
  round: number;
  /** It is still their turn, as opposed to one that went by while they were away. */
  mine: boolean;
  ended: string[];
  undo: TurnUndo[];
  /** The DM has gone back to before this turn. */
  back: boolean;
}
export const FOLLOW = observable({ note: null as FollowNote | null }, { note: observableRef });

const heard = () => (!CLASSIC && PARTY.status === 'on' && !PARTY.watch ? PARTY.turn : null);
/** The DM is turning this sheet's clock right now. */
export const dmRuns = () => {
  const t = heard();
  return !!t && !t.end && !!t.at[PARTY.me] && S.encounter?.dm?.f === t.f;
};
/** It is this player's turn, by the DM's word. */
export const myTurn = () => dmRuns() && PARTY.turn?.now === PARTY.me;

export const WENT_BACK = 'The DM went back to before your turn.';
/** What a turn that just started did, in one line. */
export const noteText = (n: FollowNote) =>
  n.back
    ? WENT_BACK
    : [n.mine ? `Your turn — round ${n.round}.` : '', n.ended.length ? `Ended: ${n.ended.join(', ')}` : '']
        .filter(Boolean)
        .join(' ');

export function undoFollowed() {
  const n = FOLLOW.note;
  if (!n) return;
  runInAction(() => {
    for (const u of [...n.undo].reverse()) undoTurn(u);
    // Counted as far as the DM is now: a turn taken back here comes again only when the DM passes over it again.
    const r = heard()?.at[PARTY.me]?.r;
    if (S.encounter?.dm && r != null) S.encounter.dm.r = r;
    FOLLOW.note = null;
  });
}
function say(n: FollowNote) {
  FOLLOW.note = n;
  // Combat shows it on the page; anywhere else in the sheet it has to come to the player.
  if (ui.tab !== 'combat' && noteText(n)) eqToast(noteText(n), n.undo.length ? undoFollowed : undefined);
}

/** Brings the clock to where the DM's fight is. */
export function follow() {
  const t = heard();
  // Not onto a sheet that is only waiting behind the character list.
  if (!t || ui.charSelect || ui.wizard) return;
  if (t.end) {
    if (S.encounter?.dm?.f !== t.f) return;
    endEncounter();
    ui.spentTurn.clear();
    FOLLOW.note = null;
    return;
  }
  const row = t.at[PARTY.me];
  if (!row) return;
  const mine = t.now === PARTY.me;
  const known = S.encounter?.dm;
  if (S.encounter && known?.f === t.f) {
    if (row.i != null) S.encounter.init = row.i;
    if (row.r < known.r && FOLLOW.note && !FOLLOW.note.back) say({ ...FOLLOW.note, back: true });
    if (row.r === known.r && FOLLOW.note?.back) FOLLOW.note = { ...FOLLOW.note, back: false };
    if (row.r <= known.r) return;
    const undo: TurnUndo[] = [];
    const ended: string[] = [];
    while (S.encounter?.dm && S.encounter.dm.r < row.r) {
      const done = nextTurn();
      if (!done) break;
      undo.push(done.undo);
      ended.push(...done.ended);
    }
    ui.spentTurn.clear();
    say({ round: num(S.encounter?.round), mine, ended, undo, back: false });
    return;
  }
  // A fight this sheet hasn't met. A clock the player had started for it goes on under the DM's count.
  if (S.encounter && known) endEncounter();
  if (!S.encounter) startEncounter(row.i ?? 0);
  setClock(row.r);
  if (!S.encounter) return;
  if (row.i != null) S.encounter.init = row.i;
  S.encounter.dm = { f: t.f, r: row.r };
  ui.spentTurn.clear();
  FOLLOW.note = null;
  if (mine) say({ round: row.r, mine, ended: [], undo: [], back: false });
}

/** Listens for as long as the app runs. The old design keeps its own "My turn". */
export function startFollow() {
  if (CLASSIC) return () => {};
  return reaction(
    () => [PARTY.turn, PARTY.me, PARTY.status, ui.charSelect, ui.wizard, ROSTER.active],
    () => runInAction(follow),
    // Another hero is chosen first and read a moment later: not before that.
    { delay: 50 },
  );
}
