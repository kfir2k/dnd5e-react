import { observer } from 'mobx-react-lite';
import { useState } from 'react';
import { PARTY } from '../../party/party';
import { S } from '../../store/state';
import { ui } from '../../store/ui';
import { fmt, num } from '../../util';
import {
  endEncounter,
  initBonus,
  nextTurn,
  rollInit,
  startEncounter,
  type TurnUndo,
  timers,
  undoTurn,
} from './encounter';
import { dmRuns, FOLLOW, undoFollowed, WENT_BACK } from './follow';

// ---------- Encounter bar (top of Combat) ----------
// Hidden while the DM runs the fight from the DM Screen. Otherwise — start: roll initiative or type it. Running: the round, "My turn" (tap it as each of your turns starts — the
// timers count down and whatever ran out ends, with Undo), and every timer with its rounds left.

const roundsLeft = (n: number) => (n === 1 ? '1 round left' : `${Math.max(0, n)} rounds left`);

function StartForm({ onDone }: { onDone: () => void }) {
  const [typed, setTyped] = useState('');
  const bonus = initBonus();
  const go = (n: number) => {
    startEncounter(n);
    onDone();
  };
  return (
    <form
      className="enc-start"
      onSubmit={e => {
        e.preventDefault();
        if (typed.trim() !== '' && Number.isFinite(Number(typed))) go(Number(typed));
      }}
    >
      <button type="button" className="ck-tbtn enc-roll" id="encRoll" onClick={() => go(rollInit())}>
        {`🎲 Roll for me (d20 ${fmt(bonus)})`}
      </button>
      <span className="enc-or">or my roll:</span>
      <input
        className="enc-typed"
        id="encTyped"
        inputMode="numeric"
        value={typed}
        onChange={e => setTyped(e.target.value.replace(/[^\d-]/g, ''))}
        aria-label="My initiative"
        placeholder="17"
      />
      <button type="submit" className="ck-tbtn" id="encStart" disabled={typed.trim() === ''}>
        Start
      </button>
      <button type="button" className="ck-tbtn enc-cancel" onClick={onDone}>
        Cancel
      </button>
    </form>
  );
}

const Timers = observer(() => {
  const list = timers();
  return list.length ? (
    <div className="enc-timers" id="encTimers">
      {list.map(t => (
        <span key={`${t.kind}-${t.name}`} className={`enc-timer ${t.kind}${t.left <= 1 ? ' soon' : ''}`}>
          <b>{t.kind === 'conc' ? `◎ ${t.name}` : t.name}</b>
          <small>{roundsLeft(t.left)}</small>
        </span>
      ))}
    </div>
  ) : null;
});

/** The DM turns the clock: only what is running, and what the last turn did. The round is in the strip above. */
const Followed = observer(() => {
  const n = FOLLOW.note;
  const said = !n ? '' : n.back ? WENT_BACK : n.ended.length ? `Ended: ${n.ended.join(', ')}` : '';
  if (!said && !timers().length) return null;
  return (
    <div className="enc-bar on" id="encBar">
      {said ? (
        <div className="enc-note" role="status">
          <span>{n?.mine && !n.back ? `Your turn — round ${n.round}.` : ''}</span>
          <span className="enc-ended">{said}</span>
          {n?.undo.length ? (
            <button type="button" className="enc-undo" onClick={undoFollowed}>
              Undo
            </button>
          ) : null}
        </div>
      ) : null}
      <Timers />
    </div>
  );
});

export const EncounterBar = observer(() => {
  const [starting, setStarting] = useState(false);
  const [note, setNote] = useState<{ round: number; ended: string[]; undo: TurnUndo } | null>(null);
  const enc = S.encounter;
  // The DM is running the fight at this table and showing its round (DmStrip, above): starting a second clock of one's
  // own here would only disagree with it. A clock that is already running stays, so it can be ended.
  if (!enc && PARTY.status === 'on' && !PARTY.watch && PARTY.dm) return null;
  if (!enc)
    return (
      <div className="enc-bar off" id="encBar">
        {starting ? (
          <StartForm onDone={() => setStarting(false)} />
        ) : (
          <button
            type="button"
            className="ck-tbtn enc-go"
            id="encGo"
            onClick={() => {
              setNote(null);
              setStarting(true);
            }}
            title="Roll initiative and count the rounds: durations tick down on each of your turns"
          >
            ⚔ Start encounter
          </button>
        )}
      </div>
    );
  if (dmRuns()) return <Followed />;
  const round = num(enc.round);
  return (
    <div className="enc-bar on" id="encBar">
      <div className="enc-row">
        <span className="enc-round" id="encRound">
          {round ? `Round ${round}` : 'Waiting for your first turn'}
        </span>
        <span className="enc-init">{`Initiative ${num(enc.init)}`}</span>
        <button
          type="button"
          className="ck-tbtn enc-turn"
          id="encTurn"
          onClick={() => {
            const r = nextTurn();
            if (r) setNote({ round: num(S.encounter?.round), ended: r.ended, undo: r.undo });
            ui.spentTurn.clear();
          }}
          title="Tap as your turn starts"
        >
          ▶ My turn
        </button>
        <button
          type="button"
          className="ck-tbtn enc-end"
          id="encEnd"
          onClick={() => {
            endEncounter();
            setNote(null);
          }}
        >
          End encounter
        </button>
      </div>
      {note && note.round === round ? (
        <div className="enc-note" role="status">
          <span>{`Your turn — round ${note.round}.`}</span>
          {note.ended.length ? <span className="enc-ended">{`Ended: ${note.ended.join(', ')}`}</span> : null}
          {note.ended.length || note.round > 1 ? (
            <button
              type="button"
              className="enc-undo"
              onClick={() => {
                undoTurn(note.undo);
                setNote(null);
              }}
            >
              Undo
            </button>
          ) : null}
        </div>
      ) : null}
      <Timers />
    </div>
  );
});
