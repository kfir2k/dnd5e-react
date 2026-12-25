import { observable, runInAction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { useEffect, useRef } from 'react';
import { LineIcon } from '../../../components/common';
import { uiConfirm } from '../../../components/dialogs';
import { Field, Pick } from '../../../components/fields';
import { ckPlan, cockpitCards } from '../../../rules/cockpit';
import { S } from '../../../store/state';
import { ui } from '../../../store/ui';
import { num } from '../../../util';
import { removeStep } from '../cards';
import { openTurnWizard } from '../TurnWizard';
import { Mark } from './art';
import { draw, HAND, moveStep } from './board';

// ---------- The turn plan, as a chain ----------
// A turn is a sequence, so it is drawn as one: numbered links in order, each in the shape of what it takes. The tools that
// change it (name it, add another, reorder) appear only while it is being made; then tapping a row on the board adds it.

const PEN = 'M4 20l1-4.500L16.500 4l3.500 3.500L8.500 19zM14.500 6l3.500 3.500';
const PLUS = 'M12 5v14M5 12h14';
const BIN = 'M5 7h14M9.500 7V4.500h5V7M7 7l1 13h8l1-13M10.500 11v5M13.500 11v5';

/** A link being dragged to another one's place. */
const DRAG = observable({ from: -1, to: -1, x: 0, y: 0 });
function startDrag(e: React.PointerEvent<HTMLLIElement>, from: number) {
  if (!HAND.planning || e.button || (e.target as Element).closest('.pl-x')) return;
  const boxes = [...e.currentTarget.parentElement!.children].map(x => x.getBoundingClientRect());
  const { clientX: x0, clientY: y0 } = e;
  const move = (ev: PointerEvent) => {
    const x = ev.clientX - x0;
    const y = ev.clientY - y0;
    if (DRAG.from < 0 && Math.hypot(x, y) < 7) return;
    const far = boxes.map(b =>
      Math.hypot(ev.clientX - (b.left + b.width / 2), 2 * (ev.clientY - (b.top + b.height / 2))),
    );
    runInAction(() => Object.assign(DRAG, { from, x, y, to: far.indexOf(Math.min(...far)) }));
  };
  const end = (ev: PointerEvent) => {
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', end);
    document.removeEventListener('pointercancel', end);
    if (DRAG.from < 0) return;
    // The press that ends a drag is not a tap on the link.
    const eat = (c: Event) => {
      c.stopPropagation();
      c.preventDefault();
    };
    document.addEventListener('click', eat, { capture: true, once: true });
    setTimeout(() => document.removeEventListener('click', eat, { capture: true }), 60);
    runInAction(() => {
      if (ev.type === 'pointerup') moveStep(DRAG.from, DRAG.to);
      DRAG.from = DRAG.to = -1;
    });
  };
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
}

function newPlan() {
  S.turnPlans.push({ name: `Plan ${S.turnPlans.length + 1}`, steps: [] });
  S.turnPlanIdx = S.turnPlans.length - 1;
}
function deletePlan() {
  const at = num(S.turnPlanIdx);
  const p = S.turnPlans[at];
  const n = p.steps.length;
  uiConfirm(`Delete plan "${p.name || `Plan ${at + 1}`}"${n ? ` and its ${n} step${n > 1 ? 's' : ''}` : ''}?`, {
    title: 'Delete plan',
    ok: 'Delete',
    danger: true,
  }).then(ok => {
    if (!ok) return;
    S.turnPlans.splice(at, 1);
    S.turnPlanIdx = Math.max(0, at - 1);
  });
}
function clearPlan() {
  const cur = ckPlan();
  const n = cur.steps.length;
  uiConfirm(`Clear all ${n} step${n > 1 ? 's' : ''} from "${cur.name}"?`, {
    title: 'Clear plan',
    ok: 'Clear',
    danger: true,
  }).then(ok => {
    if (ok) ckPlan().steps = [];
  });
}

const canRoll = () => ckPlan().steps.some(p => p.key.startsWith('atk:')) || S.attacks.some(a => (a.name || '').trim());
/** Roll the turn, and make or change the plan. */
const PlanKeys = observer(() => {
  const making = HAND.planning;
  return (
    <span className="pl-do">
      {canRoll() && !making ? (
        <button type="button" className="bkey" id="ckPlanWizard" onClick={() => openTurnWizard()}>
          Roll This Turn
        </button>
      ) : null}
      <button
        type="button"
        className={`bkey${making ? ' go' : ''}`}
        id="ckPlanEdit"
        title={making || ckPlan().steps.length ? undefined : 'Line your turn up before it comes.'}
        aria-pressed={making}
        onClick={() => {
          HAND.planning = !making;
          ui.ckPlanRename = false;
        }}
      >
        {making ? 'Done' : ckPlan().steps.length ? 'Change the plan' : 'Make a plan'}
      </button>
    </span>
  );
});
/** No plan and none being made, with no other to switch to: its two keys stand beside the search, and it takes no panel. */
const noPlan = () => !ckPlan().steps.length && !HAND.planning && S.turnPlans.length < 2;
export const PlanStart = observer(() => (noPlan() ? <PlanKeys /> : null));

export const PlanChain = observer(() => {
  const cur = ckPlan();
  const cards = cockpitCards();
  const making = HAND.planning;
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ui.ckPlanRename) nameRef.current?.select();
  }, [ui.ckPlanRename]);
  // Leaving the tab, or another hero, ends the making of a plan.
  useEffect(
    () => () =>
      runInAction(() => {
        HAND.planning = false;
        ui.ckPlanRename = false;
      }),
    [],
  );
  // A step just added is brought into sight, where the chain is longer than the screen.
  const chain = useRef<HTMLOListElement>(null);
  const count = cur.steps.length;
  const had = useRef(count);
  useEffect(() => {
    if (making && count > had.current)
      chain.current?.lastElementChild?.scrollIntoView({ block: 'nearest', inline: 'end' });
    had.current = count;
  }, [count, making]);
  // The key that was pressed moves between the row above and this panel: the keyboard goes along with it.
  const was = useRef(making);
  useEffect(() => {
    if (was.current !== making && document.activeElement === document.body)
      document.getElementById('ckPlanEdit')?.focus({ preventScroll: true });
    was.current = making;
  }, [making]);
  if (noPlan()) return null;
  return (
    <section
      className={`plan${making ? ' making' : ''}${cur.steps.length ? '' : ' bare'}`}
      id="ckPlanPanel"
      aria-label="Turn Plan"
    >
      <div className="pl-top">
        <h2>Turn Plan</h2>
        {S.turnPlans.length > 1 || making ? (
          ui.ckPlanRename ? (
            <Field
              type="text"
              className="pl-name"
              id="ckPlanNameIn"
              maxLength={24}
              placeholder="Plan name"
              value={cur.name}
              inputRef={nameRef}
              onText={v => {
                ckPlan().name = v;
              }}
              onKeyDown={e => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                ui.ckPlanRename = false;
              }}
            />
          ) : (
            <Pick
              className="pl-sel"
              id="ckPlanSel"
              title="Switch turn plan"
              value={num(S.turnPlanIdx)}
              onPick={v => {
                S.turnPlanIdx = +v;
              }}
            >
              {S.turnPlans.map((p, i) => (
                <option key={i} value={i}>
                  {p.name || `Plan ${i + 1}`}
                </option>
              ))}
            </Pick>
          )
        ) : null}
        {making ? (
          <span className="pl-tools">
            <button
              type="button"
              id="ckPlanRenameBtn"
              className={ui.ckPlanRename ? 'on' : ''}
              title={ui.ckPlanRename ? 'Done renaming' : 'Rename this plan'}
              aria-label={ui.ckPlanRename ? 'Done renaming' : 'Rename this plan'}
              onClick={() => {
                ui.ckPlanRename = !ui.ckPlanRename;
              }}
            >
              <LineIcon d={PEN} />
            </button>
            <button type="button" id="ckPlanAddBtn" title="New plan" aria-label="New plan" onClick={newPlan}>
              <LineIcon d={PLUS} />
            </button>
            {S.turnPlans.length > 1 ? (
              <button
                type="button"
                id="ckPlanDelBtn"
                title="Delete this plan"
                aria-label="Delete this plan"
                onClick={deletePlan}
              >
                <LineIcon d={BIN} />
              </button>
            ) : null}
            {cur.steps.length ? (
              <button type="button" id="ckPlanClear" className="word" onClick={clearPlan}>
                Clear
              </button>
            ) : null}
          </span>
        ) : null}
        {cur.steps.length || making ? null : <span className="pl-say">Line your turn up before it comes.</span>}
        <PlanKeys />
      </div>
      {cur.steps.length ? (
        <ol className="pl-chain" id="ckPlan" ref={chain}>
          {cur.steps.map((p, i) => {
            const card = cards.find(x => x.key === p.key);
            const type = p.type || card?.type || 'other';
            const held = DRAG.from === i;
            return (
              <li
                key={i}
                className={`ln-${type}${card ? '' : ' gone'}${held ? ' held' : ''}${DRAG.to === i && !held ? ' drop' : ''}`}
                style={held ? { transform: `translate(${DRAG.x}px,${DRAG.y}px)` } : undefined}
                onPointerDown={e => startDrag(e, i)}
                data-planstep={i}
              >
                <button type="button" className="pl-step" onClick={e => draw(p.key, type, e.currentTarget, i)}>
                  <Mark kind={type}>{i + 1}</Mark>
                  <span className="pl-t">
                    <span className="pl-n">{card?.name || p.name}</span>
                    {p.note ? (
                      <small>
                        <bdi>{p.note}</bdi>
                      </small>
                    ) : null}
                  </span>
                </button>
                {making ? (
                  <button
                    type="button"
                    className="pl-x"
                    onClick={() => removeStep(i)}
                    title="Remove step"
                    aria-label="Remove step"
                  >
                    ✕
                  </button>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : null}
      {making ? (
        <p className="pl-say">
          <span>Tap anything on the board to add it, in order.</span>{' '}
          <span className="wide">Drag a step to move it.</span>
          <span className="thin">Tap a step to move it.</span>
        </p>
      ) : null}
    </section>
  );
});
