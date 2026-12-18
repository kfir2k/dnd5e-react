import { observer } from 'mobx-react-lite';
import { intersperse } from '../../components/common';
import { hdCount, hdPools, hdSpend } from '../../rules/build';
import { ck } from '../../rules/cockpit';
import { calc } from '../../rules/hud';
import { S } from '../../store/state';
import { ui } from '../../store/ui';
import { num } from '../../util';
import { MutagenStation } from '../features/FeaturesPage';
import { SlotTracker } from '../spells/SpellsPage';
import { AttacksPanel, WeaponModal } from './Attacks';
import { CombatHud } from './CombatHud';
import { CkPop, DoSomething, PlanDragGhost, startPlanDrag, TurnPlanPanel } from './cards';
import { DmStrip } from './DmStrip';
import { EncounterBar } from './EncounterBar';
import {
  ActiveFeatures,
  ConcentrationChip,
  ConditionsModal,
  EdgePanels,
  Reminders,
  RulesDrawer,
  StatesList,
} from './extras';
import { FeaturePickers, FormCard } from './FormCard';
import { TurnWizard } from './TurnWizard';

const deathDots = (arr: boolean[], cls: string) =>
  intersperse(
    arr.map((on, i) => (
      <button
        key={i}
        className={`ds-dot ${cls} ${on ? 'on' : ''}`}
        onClick={() => {
          arr[i] = !arr[i];
        }}
      />
    )),
    ' ',
  );
export const CombatPage = observer(() => {
  // Death saves stay out of sight while you're up and take over at 0 HP; the header is always tappable to peek.
  const down = Math.max(0, num(S.hpCurrent)) <= 0;
  return (
    <div className="cbt" style={{ display: 'contents' }} onPointerDown={startPlanDrag}>
      <DmStrip />
      <EncounterBar />
      <CombatHud />
      <ActiveFeatures />
      <div className="ck-cond-row" id="ckCondRow">
        <span className="ck-conc ck-conc-chip">
          <ConcentrationChip />
        </span>
        <div className="ck-states-list" id="ckStates">
          <StatesList />
        </div>
        <button
          className="ck-tbtn"
          id="ckAddConditionBtn"
          onClick={() => {
            ui.conditions = true;
          }}
          title="Add a condition"
        >
          + Condition
        </button>
      </div>
      <FormCard />
      <div className="mut-station">
        <MutagenStation />
      </div>
      <div className={`ck-duo${ck().planCollapsed ? ' ck-plan-collapsed' : ''}`} id="ckDuo">
        <DoSomething />
        <TurnPlanPanel />
      </div>
      <div className="ck-grid">
        <div className="ck-col ck-left">
          <div
            className={`panel ck-death${!down && !ck().showDeath ? ' ck-collapsed' : ''}${down ? ' ck-down' : ''}`}
            id="ckDeathPanel"
          >
            <h2
              id="ckDeathHead"
              onClick={() => {
                ck().showDeath = !ck().showDeath;
              }}
            >
              💀 Death Saves
            </h2>
            <div className="ck-death-body">
              <div className="ds-row">
                <span>Successes</span>
                <div id="dsS">{deathDots(S.deathS, 's')}</div>
              </div>
              <div className="ds-row">
                <span>Failures</span>
                <div id="dsF">{deathDots(S.deathF, 'f')}</div>
              </div>
              <p
                className="prep-note"
                style={{
                  margin: '8px 0 0',
                }}
              >
                At 0 HP, roll a d20 at the start of each turn: 10+ is a success. 3 successes = stable, 3 failures =
                dead. Natural 20 = back up with 1 HP; natural 1 = two failures. Taking damage at 0 HP = one failure
                (critical hit = two).
              </p>
            </div>
          </div>
          <div className="panel">
            <h2>Hit Dice</h2>
            {hdPools().length > 1 ? (
              // Multiclass with different hit dice: one row per die size, spent separately.
              hdPools().map(p => (
                <div key={p.die} className="hd-row">
                  <span className="stat-label">{`Hit Dice Left (${p.die})`}</span>
                  <span className="big">{`${p.n - p.used}/${p.n}${p.die}`}</span>
                  <div className="hp-btns">
                    <button className="hp-btn dmg" onClick={() => hdSpend(p.die, 1)}>
                      −
                    </button>
                    <button className="hp-btn heal" onClick={() => hdSpend(p.die, -1)}>
                      +
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <div className="hd-row">
                <span className="stat-label">Hit Dice Left</span>
                <span className="big">{calc('hd')}</span>
                <div className="hp-btns">
                  <button
                    className="hp-btn dmg"
                    id="hdSpend"
                    onClick={() => {
                      S.hdUsed = Math.min(hdCount().n, num(S.hdUsed) + 1);
                    }}
                  >
                    −
                  </button>
                  <button
                    className="hp-btn heal"
                    id="hdRegain"
                    onClick={() => {
                      S.hdUsed = Math.max(0, num(S.hdUsed) - 1);
                    }}
                  >
                    +
                  </button>
                </div>
              </div>
            )}
            <p
              className="prep-note"
              style={{
                margin: '6px 0 0',
              }}
            >
              Spend one on a short rest: roll it, add your CON modifier, heal that much. Rest buttons are in the top
              bar.
            </p>
          </div>
        </div>
        <div className="ck-col ck-center">
          <AttacksPanel />
        </div>
        <div className="ck-col ck-right">
          <div
            className="panel ov-spellslots-panel"
            id="combatSlotsPanel"
            style={S.spellAbility ? undefined : { display: 'none' }}
          >
            <h2>🔮 Spell Slots</h2>
            <div
              className="stats-row"
              style={{
                gridTemplateColumns: '1fr 1fr',
              }}
            >
              <div className="stat computed stat-dc">
                <span className="stat-label">🔮 Spell Save DC</span>
                <span className="big">{calc('spellDC')}</span>
              </div>
              <div className="stat computed stat-dc">
                <span className="stat-label">✨ Spell Attack</span>
                <span className="big">{calc('spellAtk')}</span>
              </div>
            </div>
            <div className="ov-spellslots-list" id="combatSlots">
              <SlotTracker />
            </div>
          </div>
          <div className="panel" id="ckRemPanel">
            <h2>★ Reminders</h2>
            <div id="ckRems">
              <Reminders />
            </div>
          </div>
          <div className="panel">
            <h2>📖 Rules</h2>
            <div id="ckRules">
              <RulesDrawer />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
/** Combat's modals and edge panels; mounted once by the shell so a tab switch never tears them down. */
export const CombatOverlays = () => (
  <>
    <CkPop />
    <WeaponModal />
    <ConditionsModal />
    <EdgePanels />
    <PlanDragGhost />
    <TurnWizard />
    <FeaturePickers />
  </>
);
