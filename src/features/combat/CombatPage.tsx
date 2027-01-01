import { reaction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { useEffect } from 'react';
import { hdCount, hdPools, hdSpend } from '../../rules/build';
import { calc } from '../../rules/hud';
import { S } from '../../store/state';
import { eqToast, ui } from '../../store/ui';
import { num } from '../../util';
import { MutagenStation } from '../features/FeaturesPage';
import { AttacksPanel } from './Attacks';
import { warmUp } from './board/cast/cast';
import { BattleBoard, RoundCall, SearchBox } from './board/Lanes';
import { PlanChain, PlanStart } from './board/Plan';
import { undoLast } from './cards';
import { DmStrip } from './DmStrip';
import { EncounterBar } from './EncounterBar';
import { ActiveFeatures, Reminders, RulesDrawer } from './extras';
import { FormCard } from './FormCard';

/** One hit die spent or put back; with two sizes of them, each has its own line. */
const HitDice = observer(() => {
  const pools = hdPools();
  const line = (
    key: string,
    label: string,
    n: React.ReactNode,
    change: (d: number) => void,
    ids?: [string, string],
  ) => (
    <div key={key} className="hd-row">
      <span className="stat-label">{label}</span>
      <span className="big">{n}</span>
      <div className="hp-btns">
        <button type="button" className="hp-btn dmg" id={ids?.[0]} aria-label="Spend one" onClick={() => change(1)}>
          −
        </button>
        <button
          type="button"
          className="hp-btn heal"
          id={ids?.[1]}
          aria-label="Get one back"
          onClick={() => change(-1)}
        >
          +
        </button>
      </div>
    </div>
  );
  return pools.length > 1 ? (
    <>
      {pools.map(p =>
        line(p.die, `Hit Dice Left (${p.die})`, `${p.n - p.used}/${p.n}${p.die}`, d => hdSpend(p.die, d)),
      )}
    </>
  ) : (
    line(
      'hd',
      'Hit Dice Left',
      calc('hd'),
      d => {
        S.hdUsed = Math.max(0, Math.min(hdCount().n, num(S.hdUsed) + d));
      },
      ['hdSpend', 'hdRegain'],
    )
  );
});

// ---------- Combat ----------
// From the top: the fight (its round, what is running), the turn you planned, and the board: what your action, your bonus
// action and your reaction can still do. What a turn does not need (weapons to set up, reminders, hit dice, rules) is under it.
export const CombatPage = observer(() => {
  useEffect(warmUp, []);
  // Whatever was just used says so at the foot of the screen, with Undo, like every other change on the sheet.
  useEffect(
    () =>
      reaction(
        () => ui.ckUndo,
        u => {
          if (u) queueMicrotask(() => eqToast(u.msg, u.noop && !u.spent ? undefined : undoLast));
        },
      ),
    [],
  );
  // A fight that starts, starts with a whole turn.
  useEffect(
    () =>
      reaction(
        () => !!S.encounter,
        on => on && ui.spentTurn.clear(),
      ),
    [],
  );
  return (
    <div className="cbt">
      <RoundCall />
      <DmStrip />
      <div className="bb-top">
        <EncounterBar />
        {!S.encounter && ui.spentTurn.size ? (
          <button type="button" className="ck-tbtn bnew" id="ckNewTurn" onClick={() => ui.spentTurn.clear()}>
            New turn
          </button>
        ) : null}
        <PlanStart />
        <SearchBox />
      </div>
      <ActiveFeatures />
      <FormCard />
      <div className="mut-station">
        <MutagenStation />
      </div>
      <PlanChain />
      <BattleBoard />
      <div className="bb-under">
        <AttacksPanel />
        <div className="panel" id="ckRemPanel">
          <h2>Reminders</h2>
          <div id="ckRems">
            <Reminders />
          </div>
        </div>
        <div className="panel cb-hd">
          <h2>Hit Dice</h2>
          <HitDice />
          <p className="prep-note">
            Spend one on a short rest: roll it, add your CON modifier, heal that much. Rest is in the hero panel.
          </p>
        </div>
        <div className="panel">
          <h2>Rules</h2>
          <div id="ckRules">
            <RulesDrawer />
          </div>
        </div>
      </div>
    </div>
  );
});
