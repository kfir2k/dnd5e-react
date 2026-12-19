import { observer } from 'mobx-react-lite';
import { useState } from 'react';
import { uiConfirm } from '../../components/dialogs';
import { Area } from '../../components/fields';
import type { Fight } from './fight';
import {
  deleteEncounter,
  duplicateEncounter,
  loadEncounter,
  renameEncounter,
  saveEncounter,
  sides,
  wouldLose,
} from './library';
import { DmWindow, dropPics, focusSoon, Nm, view } from './parts';
import { DM, LIB, type SavedEncounter } from './store';

// ---------- Saved encounters ----------

/** "4 players, 3 enemies": creatures counted one by one, so two wolves and a wight are three. */
export const Counts = ({ list }: { list: Fight['list'] }) => {
  const n = sides(list);
  return (
    <>
      <span>{n.pcs === 1 ? '1 player' : `${n.pcs} players`}</span>
      <span>{n.foes === 1 ? '1 enemy' : `${n.foes} enemies`}</span>
      {n.others ? <span>{n.others === 1 ? '1 other' : `${n.others} others`}</span> : null}
    </>
  );
};

/** Starts a fresh copy of a saved encounter, asking first when that would throw something away. */
export async function loadSaved(e: SavedEncounter) {
  const f = DM.fight;
  if (wouldLose()) {
    const ok = await uiConfirm(
      f?.started
        ? 'A fight is running. Starting this encounter ends it: the order, its HP and its log are lost. The party stays, with its HP.'
        : 'The creatures on the current list are replaced. The party stays, with its HP.',
      {
        title: f?.started ? 'End the running fight?' : 'Replace the list?',
        ok: f?.started ? 'End it and load' : 'Replace',
        cancel: 'Keep it',
        danger: true,
      },
    );
    if (!ok) return;
  }
  dropPics(loadEncounter(e.id));
  Object.assign(view, {
    sel: null,
    sheet: false,
    preview: null,
    encounters: false,
    reorder: false,
    roll: null,
    adding: false,
  });
  scrollTo(0, 0);
  focusSoon('#dmTitle');
}

const Item = observer(({ e }: { e: SavedEncounter }) => {
  const [name, setName] = useState<string | null>(null);
  const done = () => {
    if (name != null) renameEncounter(e.id, name);
    setName(null);
    focusSoon(`[data-rename="${e.id}"]`);
  };
  return (
    <li data-enc={e.id}>
      {name == null ? (
        <div className="dm-who">
          <Nm>{e.name}</Nm>
          <span className="dm-sub">
            <Counts list={e.list} />
          </span>
        </div>
      ) : (
        <form
          className="dm-rename"
          onSubmit={ev => {
            ev.preventDefault();
            done();
          }}
        >
          <input
            type="text"
            aria-label="New name"
            dir="auto"
            maxLength={60}
            autoFocus
            value={name}
            onChange={ev => setName(ev.target.value)}
          />
          <button type="submit" className="dm-btn sm gold">
            Rename
          </button>
        </form>
      )}
      <div className="dm-act-btns">
        <button type="button" className="dm-btn sm gold" data-load={e.id} onClick={() => loadSaved(e)}>
          Load a fresh copy
        </button>
        <button type="button" className="dm-btn sm" data-rename={e.id} onClick={() => setName(e.name)}>
          Rename
        </button>
        <button type="button" className="dm-btn sm" onClick={() => duplicateEncounter(e.id)}>
          Duplicate
        </button>
        <button
          type="button"
          className="dm-btn sm danger"
          onClick={async () => {
            const ok = await uiConfirm('The saved encounter is deleted. A fight already started from it goes on.', {
              title: 'Delete this encounter?',
              ok: 'Delete',
              danger: true,
            });
            if (ok) deleteEncounter(e.id);
          }}
        >
          Delete
        </button>
      </div>
    </li>
  );
});

export const EncountersWindow = observer(() => {
  const f = DM.fight;
  const from = LIB.encounters.find(e => e.id === f?.tpl);
  const list = [...LIB.encounters].sort((a, b) => b.t - a.t);
  return (
    <DmWindow
      open={view.encounters}
      onClose={() => {
        view.encounters = false;
      }}
      id="dmEncs"
      title="Saved encounters"
      back="#dmEncBtn"
    >
      {f?.list.length ? (
        <div className="dm-savebox">
          <p className="dm-sub">
            <span>On the list now:</span>
            <Counts list={f.list} />
          </p>
          <div className="dm-act-btns">
            {from ? (
              <button type="button" className="dm-btn sm gold" id="dmSaveOver" onClick={() => saveEncounter(false)}>
                <span>Save over</span> <Nm>{from.name}</Nm>
              </button>
            ) : null}
            <button
              type="button"
              className={`dm-btn sm${from ? '' : ' gold'}`}
              id="dmSaveNew"
              onClick={() => saveEncounter(true)}
            >
              Save as a new encounter
            </button>
          </div>
          <p className="dm-hint">Everyone is saved with full HP and no initiative.</p>
        </div>
      ) : null}
      {list.length ? (
        <ul className="dm-encs" id="dmEncList">
          {list.map(e => (
            <Item key={e.id} e={e} />
          ))}
        </ul>
      ) : (
        <p className="dm-empty">Nothing saved yet. Put a fight together, then save it here to use again.</p>
      )}
    </DmWindow>
  );
});

/** What the party wants and how the enemies fight: the DM's eyes only. */
export const PlanBox = observer(({ f }: { f: Fight }) => {
  const [open, setOpen] = useState(!f.started && !!(f.goal || f.tactics));
  const some = !!(f.goal || f.tactics);
  return (
    <section className="dm-plan">
      <button type="button" className="dm-link" id="dmPlanBtn" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Hide the plan' : some ? 'Show the plan' : 'Add a goal and tactics'}
      </button>
      {open ? (
        <div className="dm-two">
          <label className="dm-fld">
            <span>Goal</span>
            <Area
              id="dmGoal"
              rows={2}
              placeholder="What is at stake, how it can end"
              dir={f.goal ? 'auto' : undefined}
              value={f.goal}
              onText={v => {
                f.goal = v;
              }}
            />
          </label>
          <label className="dm-fld">
            <span>Private tactics</span>
            <Area
              id="dmTactics"
              rows={2}
              placeholder="Who they go for, when they run"
              dir={f.tactics ? 'auto' : undefined}
              value={f.tactics}
              onText={v => {
                f.tactics = v;
              }}
            />
          </label>
        </div>
      ) : null}
    </section>
  );
});
