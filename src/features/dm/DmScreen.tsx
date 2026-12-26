import { runInAction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { Fragment, useEffect, useRef, useState } from 'react';
import { CLASSIC } from '../../app/look';
import { LineIcon } from '../../components/common';
import { dialogOpen, uiConfirm } from '../../components/dialogs';
import { Field } from '../../components/fields';
import { Backdrop } from '../../components/scenery';
import { downloadBlob } from '../../store/roster';
import { ui } from '../../store/ui';
import { dateStamp, fmt } from '../../util';
import { DmMapButton } from '../map/MapModal';
import { dragRow } from './dragRow';
import { AddFxButtons, AllEffects, Asks, FxChips, FxWindow } from './EffectViews';
import { Counts, EncountersWindow, PlanBox } from './Encounters';
import {
  addCombatants,
  byId,
  type Combatant,
  clearFight,
  endFight,
  type Fight,
  isDown,
  isPlayer,
  label,
  missingRolls,
  moveCombatant,
  moveTo,
  newFight,
  nextTurn,
  parseNum,
  prevTurn,
  removeCombatant,
  rollMissing,
  SIDES,
  setInit,
  startFight,
  tiedWith,
  turnAfter,
  turnBefore,
  undo,
  undoTarget,
} from './fight';
import { Inspector, InspectorSheet } from './Inspector';
import { isLive } from './link';
import { EditorWindow, Finder, Preview } from './Monsters';
import { closeDm } from './open';
import { SearchWindow } from './Palette';
import { PartyStatus, PartyWindow, Roster } from './Party';
import { DmWindow, dropPics, focusSoon, HpBar, HpText, LogText, Menu, Name, Nm, Portrait, view } from './parts';
import { DM, LIB, saveDm } from './store';

// ---------- DM Screen ----------
// One page for the whole of a fight. Before it starts: names and initiative. While it runs: the turn bar (who is
// acting, who is next), the order, and whoever the DM is looking at. Those last two are separate things: looking at or
// hurting someone never touches the turn.

function useNarrow(query = '(max-width: 860px)') {
  const [on, set] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const h = () => set(m.matches);
    m.addEventListener('change', h);
    return () => m.removeEventListener('change', h);
  }, [query]);
  return on;
}

/** Passing the turn also brings the details back to whoever is acting now. */
function turnTo(step: () => boolean) {
  if (!step()) return;
  view.sel = null;
  view.preview = null;
  view.roll = null;
}
const resetView = () =>
  runInAction(() =>
    Object.assign(view, { sel: null, sheet: false, adding: false, reorder: false, preview: null, roll: null }),
  );

// ---------- Adding ----------
const EMPTY_FORM = { name: '', init: '', mod: '', ac: '', hp: '', count: '1' };
const AddForm = observer(({ started }: { started: boolean }) => {
  const [v, setV] = useState(EMPTY_FORM);
  const [grouped, setGrouped] = useState(true);
  const nameRef = useRef<HTMLInputElement>(null);
  const n = Math.max(1, parseNum(v.count) ?? 1);
  useEffect(() => {
    // Straight to typing, except where that would throw a keyboard over the screen.
    if (started && matchMedia('(pointer:fine)').matches) nameRef.current?.focus();
  }, [started]);
  const box = (k: keyof typeof EMPTY_FORM, l: string, ph: string, id: string) => (
    <label className="dm-fld">
      <span>{l}</span>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        id={id}
        value={v[k]}
        placeholder={ph}
        onChange={e => setV({ ...v, [k]: e.target.value })}
      />
    </label>
  );
  return (
    <form
      className="dm-add"
      id="dmAdd"
      onSubmit={e => {
        e.preventDefault();
        nameRef.current?.focus();
        const added = addCombatants({
          name: v.name,
          side: view.side,
          init: parseNum(v.init),
          mod: parseNum(v.mod),
          ac: parseNum(v.ac),
          hp: parseNum(v.hp),
          count: n,
          grouped,
        });
        if (added.length) setV(EMPTY_FORM);
      }}
    >
      <div className="dm-add-main">
        <label className="dm-fld dm-fld-name">
          <span>Name</span>
          <input
            ref={nameRef}
            type="text"
            id="dmName"
            autoComplete="off"
            dir="auto"
            maxLength={60}
            value={v.name}
            onChange={e => setV({ ...v, name: e.target.value })}
          />
        </label>
        {box('init', 'Initiative', 'Later', 'dmInit')}
        <button type="submit" className="dm-btn gold" id="dmAddBtn" disabled={!v.name.trim()}>
          Add
        </button>
      </div>
      <div className="dm-add-opts">
        <fieldset className="dm-sides">
          <legend className="dm-sr">Side</legend>
          {SIDES.map(([s, l]) => (
            <label key={s} data-side={s}>
              <input type="radio" name="dmSide" checked={view.side === s} onChange={() => (view.side = s)} />
              <span>{l}</span>
            </label>
          ))}
        </fieldset>
        <button
          type="button"
          className="dm-link"
          id="dmMore"
          aria-expanded={view.more}
          onClick={() => (view.more = !view.more)}
        >
          {view.more ? 'Fewer details' : 'AC, HP, how many…'}
        </button>
      </div>
      {view.more ? (
        <div className="dm-add-more">
          {box('ac', 'AC', '?', 'dmAc')}
          {box('hp', 'HP', '?', 'dmHp')}
          {box('mod', 'Initiative modifier', '+0', 'dmMod')}
          {box('count', 'How many', '1', 'dmCount')}
          {n > 1 ? (
            <div className="dm-seg sm" role="group" aria-label="Their initiative">
              <button type="button" aria-pressed={grouped} onClick={() => setGrouped(true)}>
                One initiative for all
              </button>
              <button type="button" aria-pressed={!grouped} onClick={() => setGrouped(false)}>
                Each their own
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      {started ? <p className="dm-hint">They join at their initiative. The turn stays where it is.</p> : null}
    </form>
  );
});

/** Two ways in: type a name, or pick from the monsters. */
const AddBox = observer(({ started }: { started: boolean }) => (
  <>
    <div className="dm-seg" role="group" aria-label="How to add">
      <button
        type="button"
        id="dmByName"
        aria-pressed={!view.finder}
        onClick={() => {
          view.finder = false;
          view.preview = null;
        }}
      >
        By name
      </button>
      <button
        type="button"
        id="dmByMonster"
        aria-pressed={view.finder}
        onClick={() => {
          view.finder = true;
        }}
      >
        Monsters
      </button>
    </div>
    {view.finder ? <Finder /> : <AddForm started={started} />}
  </>
));

// ---------- The order ----------
/** The initiative at the start of a row: a box to fill in until the fight starts (and for anyone not rolled yet). */
const InitBox = observer(({ c }: { c: Combatant }) => (
  <Field
    type="text"
    inputMode="numeric"
    autoComplete="off"
    className="dm-initbox"
    data-missing={c.init == null ? '' : undefined}
    data-init={c.id}
    aria-label={`Initiative for ${label(c)}`}
    placeholder="–"
    value={c.init ?? ''}
    onCommit={v => {
      const n = parseNum(v);
      if (n != null || !v.trim()) setInit(c.id, n);
    }}
    onKeyDown={e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      e.currentTarget.blur(); // stores it
      // On to whoever is still missing a roll, so totals can be typed as they are called out.
      focusSoon('[data-init][data-missing]', `[data-init="${c.id}"]`, '#dmNext');
    }}
  />
));

const MoveButtons = observer(({ f, c, i }: { f: Fight; c: Combatant; i: number }) => (
  <span className="dm-moves">
    {([-1, 1] as const).map(by => (
      <button
        key={by}
        type="button"
        data-move={`${c.id}:${by}`}
        disabled={i + by < 0 || i + by >= f.list.length}
        aria-label={`Move ${label(c)} ${by < 0 ? 'earlier' : 'later'}`}
        onClick={() => {
          moveCombatant(c.id, by);
          // The row moved and took the focus with it.
          focusSoon(`[data-move="${c.id}:${by}"]:enabled`, `[data-move="${c.id}:${-by}"]`);
        }}
      >
        <LineIcon size={16} d={by < 0 ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
      </button>
    ))}
  </span>
));

const Row = observer(
  ({ f, c, i, next, narrow }: { f: Fight; c: Combatant; i: number; next: boolean; narrow: boolean }) => {
    const acting = f.started && f.active === c.id;
    const shown = !narrow && (view.sel ? view.sel === c.id : acting);
    const tie = tiedWith(f, i, -1) || tiedWith(f, i, 1);
    const down = isDown(c);
    // Above the one acting: they have had their turn this round.
    const done = f.started && !acting && i < f.list.findIndex(x => x.id === f.active);
    const cls = [acting && 'acting', shown && 'shown', c.out && 'out', down && 'down', done && 'done']
      .filter(Boolean)
      .join(' ');
    return (
      <li
        className={`dm-row ${cls}`.trim()}
        data-side={c.side}
        data-id={c.id}
        aria-current={acting ? 'true' : undefined}
        onPointerDown={f.list.length > 1 ? e => dragRow(e, to => moveTo(c.id, to)) : undefined}
      >
        <span className="dm-init">
          {!f.started || c.init == null ? <InitBox c={c} /> : <b className="dm-ltr">{c.init}</b>}
        </span>
        <button
          type="button"
          className="dm-rowbtn"
          data-open={c.id}
          aria-pressed={narrow ? undefined : shown}
          onClick={() => {
            view.sel = c.id;
            view.preview = null;
            if (narrow) view.sheet = true;
          }}
        >
          <Portrait c={c} />
          <span className="dm-who">
            <span className="dm-line">
              <Name c={c} />
              {acting ? <span className="dm-flag now">Acting now</span> : null}
              {next && !acting ? <span className="dm-flag">Next</span> : null}
              {c.out ? <span className="dm-flag bad">Out</span> : null}
              {down ? <span className="dm-flag bad">Down</span> : null}
              {c.hidden ? <span className="dm-flag hid">Hidden</span> : null}
              {c.member && !isLive(c) ? (
                <span className="dm-flag" title="Not connected. These are the last numbers they shared.">
                  Out of date
                </span>
              ) : null}
            </span>
            <span className="dm-sub">
              <span className="dm-side">{SIDES.find(s => s[0] === c.side)?.[1]}</span>
              {c.group ? <span>Shared initiative</span> : null}
              {tie && !f.started ? <span className="dm-tie">Tied: choose who goes first</span> : null}
            </span>
            <FxChips f={f} c={c} />
          </span>
          <span className="dm-ac">
            <small>AC</small>
            <b>{c.ac ?? '?'}</b>
          </span>
          <span className="dm-hp">
            <span className="dm-hpl">
              <small>HP</small>
              <HpText c={c} />
            </span>
            <HpBar c={c} />
          </span>
        </button>
        {view.reorder || (tie && !f.started) ? <MoveButtons f={f} c={c} i={i} /> : null}
        {c.init == null && c.card?.enc ? (
          <button
            type="button"
            className="dm-btn sm"
            title="The total on their own sheet"
            onClick={() => c.card?.enc && setInit(c.id, c.card.enc.init)}
          >
            {`Use ${c.card.enc.init}`}
          </button>
        ) : null}
        {c.init == null && !isPlayer(c) ? (
          <button
            type="button"
            className="dm-roll"
            aria-label={`Roll initiative for ${label(c)}`}
            title={`Roll d20 ${fmt(c.mod ?? 0)}`}
            onClick={() => {
              rollMissing(c.id);
              focusSoon('[data-init][data-missing]', `[data-open="${c.id}"]`);
            }}
          >
            🎲
          </button>
        ) : null}
        {f.started ? null : (
          <button
            type="button"
            className="dm-x dm-rm"
            data-remove={c.id}
            aria-label={`Take ${label(c)} off the list`}
            title="Undo brings them back"
            onClick={() => {
              if (view.sel === c.id) view.sel = null;
              removeCombatant(c.id);
              focusSoon('#dmName', '#dmUndo');
            }}
          >
            <LineIcon d="M6 6l12 12M18 6L6 18" size={15} />
          </button>
        )}
        {f.list.length > 1 ? (
          <span className="dm-grip" title="Drag to change the order" aria-hidden="true">
            <svg viewBox="0 0 10 18" width="10" height="18" fill="currentColor" aria-hidden="true">
              {[3, 9, 15].map(y => (
                <Fragment key={y}>
                  <circle cx="2" cy={y} r="1.6" />
                  <circle cx="8" cy={y} r="1.6" />
                </Fragment>
              ))}
            </svg>
          </span>
        ) : null}
      </li>
    );
  },
);

async function askEnd() {
  const ok = await uiConfirm(
    'Players and guests stay listed for the next fight, with their HP and notes. Everyone else and the log are cleared. This can’t be undone.',
    { title: 'End this fight?', ok: 'End fight', cancel: 'Keep fighting', danger: true },
  );
  if (!ok) return;
  dropPics(endFight());
  resetView();
  focusSoon('#dmTitle');
}
async function askClear() {
  const ok = await uiConfirm('Everyone on the list is removed. This can’t be undone.', {
    title: 'Clear the list?',
    ok: 'Clear',
    danger: true,
  });
  if (!ok) return;
  dropPics(clearFight());
  resetView();
  focusSoon('#dmTitle');
}

const Order = observer(({ f, narrow }: { f: Fight; narrow: boolean }) => {
  const next = f.started ? turnAfter(f, f.active)?.active : null;
  return (
    <section className="panel dm-order" aria-labelledby="dmOrderH">
      <div className="dm-h">
        <h2 id="dmOrderH">{f.started ? 'Initiative order' : 'Who is in the fight'}</h2>
        {f.started ? (
          <button
            type="button"
            className={`dm-btn sm${view.adding ? ' on' : ''}`}
            id="dmAddOpen"
            aria-expanded={view.adding}
            onClick={() => (view.adding = !view.adding)}
          >
            + Add
          </button>
        ) : null}
        {f.started ? (
          // In plain view, and it asks before it ends anything.
          <button type="button" className="dm-btn sm danger" id="dmEnd" onClick={askEnd}>
            End fight
          </button>
        ) : null}
        <Menu
          id="dmOrderMenu"
          label="More for this fight"
          items={[
            f.list.length > 1 && {
              id: 'dmReorder',
              label: view.reorder ? 'Done reordering' : 'Reorder with arrows',
              on: view.reorder,
              onPick: () => {
                view.reorder = !view.reorder;
              },
            },
            !!f.list.length && {
              id: 'dmSaveEnc',
              label: 'Save as an encounter',
              onPick: () => {
                view.encounters = true;
              },
            },
            !!f.log.length && {
              id: 'dmLogToggle',
              label: view.log ? 'Hide the log' : 'Show the log',
              onPick: () => {
                view.log = !view.log;
              },
            },
            !f.started && !!f.list.length && { id: 'dmClear', label: 'Clear the list', danger: true, onPick: askClear },
          ]}
        />
      </div>
      {!f.started || view.adding ? <AddBox started={f.started} /> : null}
      {f.list.length ? (
        <ol className="dm-list" id="dmList">
          {f.list.map((c, i) => (
            <Row key={c.id} f={f} c={c} i={i} next={next === c.id} narrow={narrow} />
          ))}
        </ol>
      ) : (
        <p className="dm-empty" id="dmEmpty">
          {f.started
            ? 'Nobody is left in the order. Add someone, or end the fight.'
            : 'Nobody here yet. A name is enough to begin; initiative, AC and hit points can come later.'}
        </p>
      )}
      {f.list.length ? (
        <div className="dm-order-foot">
          <PlanBox key={`${f.id}${f.started}`} f={f} />
          <AddFxButtons who="" />
        </div>
      ) : null}
      {f.started && f.list.some(c => c.init == null) ? (
        <p className="dm-hint">Anyone without an initiative acts last until you enter a total.</p>
      ) : null}
    </section>
  );
});

// ---------- The bar on top ----------
const UndoButton = observer(({ f }: { f: Fight }) => {
  const e = undoTarget(f);
  return (
    <button
      type="button"
      className="dm-btn"
      id="dmUndo"
      disabled={!f.undo.length}
      title={e ? `Undo the last change (${e.who}) (U)` : 'Nothing to undo'}
      onClick={undo}
    >
      Undo
    </button>
  );
});

const PrepBar = observer(({ f }: { f: Fight }) => {
  const missing = missingRolls(f).length;
  const unrolled = f.list.filter(c => c.init == null).length;
  return (
    <section className="dm-bar prep" aria-label="Prepare the fight">
      <Field
        type="text"
        className="dm-fname"
        id="dmFightName"
        aria-label="Name of the fight"
        placeholder="Name this fight (optional)"
        dir="auto"
        maxLength={60}
        value={f.name}
        onText={v => {
          f.name = v;
        }}
      />
      <span className="dm-count" role="status">
        <Counts list={f.list} />
        {unrolled ? <span>{`${unrolled} without initiative`}</span> : null}
      </span>
      <div className="dm-ctl">
        <UndoButton f={f} />
        {missing ? (
          <button type="button" className="dm-btn" id="dmRollAll" onClick={() => rollMissing()}>
            {missing === 1 ? '🎲 Roll 1 missing' : `🎲 Roll ${missing} missing`}
          </button>
        ) : null}
        <button
          type="button"
          className="dm-btn go"
          id="dmStart"
          disabled={!f.list.some(c => !c.out)}
          onClick={() => {
            if (!startFight()) return;
            resetView();
            scrollTo(0, 0);
            focusSoon('#dmNext');
          }}
        >
          Start fight
        </button>
      </div>
    </section>
  );
});

/** Who acts after the one acting now, in order, until the round comes back to them. */
function upcoming(f: Fight, max: number): { c: Combatant; round: number }[] {
  const out: { c: Combatant; round: number }[] = [];
  let t = turnAfter(f, f.active);
  while (t && t.active !== f.active && out.length < max && !out.some(x => x.c.id === t?.active)) {
    const c = byId(t.active);
    if (!c) break;
    out.push({ c, round: t.round });
    t = turnAfter({ ...f, round: t.round }, t.active);
  }
  return out;
}

const TurnBar = observer(({ f, narrow }: { f: Fight; narrow: boolean }) => {
  const now = byId(f.active);
  const after = turnAfter(f, f.active);
  const [next, ...then] = upcoming(f, 5);
  const look = (id: string | null) => {
    view.sel = id;
    view.preview = null;
    if (narrow) view.sheet = true;
  };
  return (
    <section className="dm-bar turn" aria-label="Turn">
      <div className="dm-round" id="dmRound">
        <small>Round</small>
        <b>{f.round}</b>
      </div>
      <div className="dm-now" data-side={now?.side} aria-live="polite" aria-atomic="true">
        {now ? <Portrait c={now} /> : null}
        <div>
          <small>Acting now</small>
          {now ? (
            <button type="button" id="dmNow" title="Show their details" onClick={() => look(null)}>
              <Name c={now} />
            </button>
          ) : (
            <b>Nobody</b>
          )}
        </div>
      </div>
      <div className="dm-upnext" id="dmUpNext">
        <small>Next</small>
        {next && after ? (
          <span>
            <Name c={next.c} />
            {after.round > f.round ? <i>{`round ${after.round}`}</i> : null}
          </span>
        ) : (
          <span>Nobody can act</span>
        )}
      </div>
      {then.length ? (
        <ol className="dm-track" aria-label="Then">
          {then.map(({ c, round }, i) => (
            <li
              key={c.id}
              data-side={c.side}
              className={round > (then[i - 1]?.round ?? next.round) ? 'newround' : undefined}
            >
              <button type="button" aria-label={label(c)} title={label(c)} onClick={() => look(c.id)}>
                <Portrait c={c} />
              </button>
            </li>
          ))}
        </ol>
      ) : null}
      <div className="dm-ctl">
        <UndoButton f={f} />
        <button
          type="button"
          className="dm-btn"
          id="dmPrev"
          disabled={!turnBefore(f, f.active)}
          title="Go back one turn (P). Damage and other changes stay; Undo takes those back."
          onClick={() => turnTo(prevTurn)}
        >
          Previous
        </button>
        <button
          type="button"
          className="dm-btn go"
          id="dmNext"
          disabled={!after}
          title="Next turn (N)"
          onClick={() => turnTo(nextTurn)}
        >
          Next turn
        </button>
      </div>
    </section>
  );
});

// ---------- The log ----------
const Log = observer(({ f }: { f: Fight }) => {
  const list = [...f.log].reverse();
  if (!list.length || !view.log) return null;
  return (
    <section className="panel dm-log" aria-labelledby="dmLogH">
      <div className="dm-h">
        <h2 id="dmLogH">Private log</h2>
      </div>
      {view.log ? (
        <ul id="dmLog">
          {list.map((e, i) => (
            <li key={e.id} className={e.undone ? 'undone' : undefined}>
              {i === 0 || list[i - 1].round !== e.round ? (
                <h3>{e.round ? `Round ${e.round}` : 'Before the fight'}</h3>
              ) : null}
              <span className="dm-entry">
                <LogText e={e} />
                {e.undone ? <i>undone</i> : null}
              </span>
              {e.turn && e.turn !== e.who ? (
                <small>
                  <span>during the turn of</span> <bdi translate="no">{e.turn}</bdi>
                </small>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
});

// ---------- The page ----------
const Notices = observer(() => (
  <>
    {DM.saveError ? (
      <div className="dm-alert" role="alert" id="dmSaveError">
        <span>
          This fight is not being saved: the browser refused to store it, probably because its storage is full. Keep
          this page open, free some space, then try again.
        </span>
        <button type="button" className="dm-btn sm" onClick={() => saveDm()}>
          Try again
        </button>
      </div>
    ) : null}
    {DM.damaged ? (
      <div className="dm-alert" role="alert" id="dmDamaged">
        <span>The saved fight could not be read, so this is a fresh start. Its data was set aside, unchanged.</span>
        <button
          type="button"
          className="dm-btn sm"
          onClick={() =>
            downloadBlob(new Blob([DM.damaged], { type: 'application/json' }), `damaged fight ${dateStamp()}.json`)
          }
        >
          Download it
        </button>
        <button type="button" className="dm-btn sm" onClick={() => (DM.damaged = '')}>
          Dismiss
        </button>
      </div>
    ) : null}
  </>
));

/** The first thing on the screen: nothing is being built until the DM says which way to go. */
const Start = observer(() => {
  const n = LIB.encounters.length;
  return (
    <section className="dm-start" id="dmStartScreen" aria-labelledby="dmStartH">
      <h2 id="dmStartH">What are you running?</h2>
      <div className="dm-choices">
        <button
          type="button"
          className="dm-choice"
          id="dmLoad"
          disabled={!n}
          onClick={() => {
            view.encounters = true;
          }}
        >
          <LineIcon
            d="M4 7a2 2 0 012-2h4l2 2.5h6a2 2 0 012 2V17a2 2 0 01-2 2H6a2 2 0 01-2-2zM12 10.5v5M9.5 13.5L12 16l2.5-2.5"
            size={34}
          />
          <b>Load a saved encounter</b>
          <small>
            {n === 0
              ? 'Nothing saved yet. Put a fight together, then save it to use again.'
              : n === 1
                ? '1 saved encounter, ready to run again'
                : `${n} saved encounters, ready to run again`}
          </small>
        </button>
        <button
          type="button"
          className="dm-choice"
          id="dmNew"
          onClick={() => {
            view.building = true;
            if (matchMedia('(pointer:fine)').matches) focusSoon('#dmName');
          }}
        >
          <LineIcon d="M12 5v14M5 12h14M12 21a9 9 0 100-18 9 9 0 000 18z" size={34} />
          <b>Create a new encounter</b>
          <small>Add the party and the monsters, then roll initiative.</small>
        </button>
      </div>
    </section>
  );
});

/** Shown until the first name is added, so just opening the workspace stores nothing. */
const EMPTY = newFight();

export const DmScreen = observer(() => {
  const narrow = useNarrow();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = "DM Screen — Hero's Codex";
    scrollTo(0, 0);
    title.current?.focus({ preventScroll: true });
    view.building = false; // every visit starts with the question, unless a fight is already there
  }, []);
  useEffect(() => {
    // By the key's place on the keyboard, so they work with a Hebrew layout too.
    const keys: Record<string, string> = { KeyN: '#dmNext', KeyP: '#dmPrev', KeyU: '#dmUndo' };
    const h = (e: KeyboardEvent) => {
      const busy = dialogOpen() || !!document.querySelector('.modal-bg.open,.dm-menu-pop');
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') {
        e.preventDefault();
        if (view.search || !busy) view.search = !view.search;
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || busy) return;
      if ((e.target as HTMLElement).closest?.('input,textarea,select,[contenteditable]')) return;
      if (e.code === 'Slash') {
        e.preventDefault();
        view.search = true;
      } else if (keys[e.code]) document.querySelector<HTMLButtonElement>(keys[e.code])?.click();
    };
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, []);
  const f = DM.fight ?? EMPTY;
  const shown = byId(view.sel) ?? (f.started ? byId(f.active) : null);
  const asking = !f.started && !f.list.length && !view.building;
  return (
    <div className={`dm${f.started ? ' live' : ''}`} id="dmScreen">
      {CLASSIC ? <div className="dm-scene" aria-hidden="true" /> : <Backdrop />}
      <div className="dm-top">
        <button type="button" className="dm-btn quiet" id="dmBack" onClick={closeDm}>
          <span className="dm-back-ic">
            <LineIcon d="M14.5 6L8.5 12l6 6" size={16} />
          </span>
          <span>Back to Characters</span>
        </button>
        <h1 id="dmTitle" ref={title} tabIndex={-1}>
          DM Screen
        </h1>
        {f.started && f.name.trim() ? (
          <span className="dm-fight-name">
            <bdi translate="no">{f.name}</bdi>
          </span>
        ) : null}
        <span className="dm-top-btns">
          <button
            type="button"
            className="dm-btn dm-searchbtn"
            id="dmSearchBtn"
            aria-label="Search"
            title="Search everyone, the monsters, your encounters and what to do (Ctrl+K or /)"
            onClick={() => {
              view.search = true;
            }}
          >
            <LineIcon d="M10.5 17a6.5 6.5 0 100-13 6.5 6.5 0 000 13zM15.3 15.3L20 20" size={17} />
            <span>Search</span>
            <kbd aria-hidden="true">/</kbd>
          </button>
          <button
            type="button"
            className="dm-btn"
            id="dmEncBtn"
            onClick={() => {
              view.encounters = true;
            }}
          >
            Encounters
          </button>
          <DmMapButton />
          <PartyStatus />
        </span>
        <span className={`dm-saved${DM.saveError ? ' bad' : ''}`} id="dmSaved">
          {DM.saveError ? 'Not saved' : 'Saved on this device'}
        </span>
        <button
          type="button"
          className="dm-btn sq"
          id="dmWide"
          aria-label="Toggle wide layout"
          aria-pressed={ui.wide}
          title={ui.wide ? 'Back to normal width' : 'Widen the layout for more room'}
          onClick={() => {
            ui.wide = !ui.wide;
          }}
        >
          <LineIcon d="M14.5 4H20v5.5M20 4l-6.5 6.5M9.5 20H4v-5.5M4 20l6.5-6.5" size={16} />
        </button>
      </div>
      <main className="dm-main">
        <Notices />
        {f.started ? <TurnBar f={f} narrow={narrow} /> : f.list.length ? <PrepBar f={f} /> : null}
        <Asks f={f} />
        {asking ? <Start /> : null}
        <div className="dm-cols" hidden={asking}>
          <div className="dm-col">
            {/* First who is playing tonight; once the fight runs, the order comes first. */}
            {f.started ? null : <Roster narrow={narrow} />}
            <Order f={f} narrow={narrow} />
            <AllEffects f={f} />
            {f.started ? <Roster narrow={narrow} /> : null}
            <Log f={f} />
          </div>
          {narrow ? null : (
            <aside className="panel dm-aside" aria-label="Details">
              {view.preview ? (
                <Preview m={view.preview} />
              ) : shown ? (
                <Inspector key={shown.id} f={f} c={shown} />
              ) : (
                <div className="dm-guide">
                  <h2>How it works</h2>
                  <ol>
                    <li>Add everyone: invite the players, type a name, or pick from the monsters.</li>
                    <li>Type the initiative totals, and roll for the monsters with one button.</li>
                    <li>Start the fight. Pick anyone in the order to hurt, heal or put an effect on them.</li>
                  </ol>
                  <p className="dm-keyshelp">
                    <kbd>/</kbd>
                    <span>search</span>
                    <kbd>N</kbd>
                    <span>next turn</span>
                    <kbd>P</kbd>
                    <span>previous</span>
                    <kbd>U</kbd>
                    <span>undo</span>
                  </p>
                  <p className="dm-hint">
                    The fight is saved on this device after every change. It is not shared with the party and not part
                    of any character backup. Anyone using this device can open it.
                  </p>
                </div>
              )}
            </aside>
          )}
        </div>
      </main>
      {narrow ? (
        <>
          <InspectorSheet f={f} c={view.sheet ? shown : null} />
          <DmWindow
            open={!!view.preview}
            onClose={() => {
              view.preview = null;
            }}
            id="dmPreviewSheet"
            title={view.preview ? <Nm>{view.preview.n}</Nm> : null}
            quiet
            under
          >
            {view.preview ? <Preview m={view.preview} /> : null}
          </DmWindow>
        </>
      ) : null}
      <SearchWindow narrow={narrow} />
      <PartyWindow />
      <EncountersWindow />
      <FxWindow />
      <EditorWindow />
    </div>
  );
});
