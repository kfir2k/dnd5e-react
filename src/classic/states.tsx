import { observer } from 'mobx-react-lite';
import { Children, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { CloseX, gi } from '../components/common';
import { AB_ICON } from '../components/glyphs';
import { ABILITIES } from '../data/classes-races';
import { customStatsPanelView, hasCustomStats, quickRefPanelView } from '../features/combat/extras';
import { ck } from '../rules/cockpit';
import { statePresetFor } from '../rules/conditions';
import { tempAbilityDelta } from '../rules/effects';
import { S } from '../store/state';
import { ui } from '../store/ui';
import { fmt } from '../util';

/** Temporary ability changes and conditions, woven into the HUD strip. (Switched-on features: ActiveFeatures.) */
export const TopStates = observer(() => {
  const abChips = ABILITIES.filter(([k]) => tempAbilityDelta(k)).map(([k]) => (
    <span
      key={k}
      className={`ck-state ${tempAbilityDelta(k) < 0 ? 'down' : 'up'}`}
      title="Temporary adjustment — clear it from the Ability Scores card on Overview"
    >
      {gi(AB_ICON[k])}
      {` ${k.toUpperCase()} ${fmt(tempAbilityDelta(k))}`}
    </span>
  ));
  const all = [
    ...abChips,
    ...S.states.map(s => {
      const p = s.key ? statePresetFor(s.key) : null;
      const durTag = s.dur != null ? ` ${s.dur}` : '';
      return <span key={s.id} className={`ck-state ${p ? (p.bad ? 'bad' : 'buff') : ''}`}>{`${s.name}${durTag}`}</span>;
    }),
  ];

  return <>{Children.toArray(all)}</>;
});

// ----- Edge panels -----
// Slim handles fixed to the viewport edges rather than overlays: on a wide window that is empty margin
// outside the centered column. No dimming backdrop — closing is the handle or the ✕ only.
export const EdgePanels = observer(() => {
  const onCombat = ui.tab === 'combat';
  useEffect(() => {
    if (onCombat) return;
    ui.customStats = false;
    ui.quickRef = false;
  }, [onCombat]);
  const hasStats = hasCustomStats();
  const qr = ck().quickRef;
  const o = (on: boolean) => (on ? ' open' : '');
  return createPortal(
    <>
      <button
        className={`ck-customstats-handle${o(ui.customStats)}`}
        id="customStatsHandle"
        title="Custom stats"
        hidden={!onCombat || !hasStats}
        onClick={() => {
          ui.customStats = !ui.customStats;
        }}
      >
        <span>Custom Stats</span>
      </button>
      <div className={`ck-customstats-panel${o(ui.customStats)}`} id="customStatsPanel">
        <div className="ck-cust-head">
          <h2>Custom Stats</h2>
          <CloseX
            onClick={() => {
              ui.customStats = false;
            }}
          />
        </div>
        <p className="prep-note" style={{ margin: '0 0 4px' }}>
          Any formula you add on the Features tab (e.g. 8+PROF+STR, or 4+LVL) shows up here as its own tile — or flag a
          whole feature with its "Stats" button to park its full text here too.
        </p>
        <div id="customStatsBody">{ui.customStats ? customStatsPanelView() : null}</div>
      </div>
      <button
        className={`ck-quickref-handle${o(ui.quickRef)}`}
        id="quickRefHandle"
        title="Quick view"
        hidden={!onCombat}
        onClick={() => {
          ui.quickRef = !ui.quickRef;
        }}
      >
        <span>Quick View</span>
      </button>
      <div className={`ck-quickref-panel${o(ui.quickRef)}`} id="quickRefPanel">
        <div className="ck-cust-head">
          <h2>Quick View</h2>
          <CloseX
            onClick={() => {
              ui.quickRef = false;
            }}
          />
        </div>
        <p className="prep-note" style={{ margin: '0 0 4px' }}>
          Pick what to keep in view while you fight.
        </p>
        <div className="ck-qr-toggles" id="quickRefToggles">
          {[
            ['items', 'Items'],
            ['attacks', 'Attacks'],
            ['saves', 'Saves'],
            ['skills', 'Skills'],
          ].map(([k, l]) => (
            <button
              key={k}
              type="button"
              className={qr[k] ? 'on' : ''}
              onClick={() => {
                qr[k] = !qr[k];
              }}
            >
              {l}
            </button>
          ))}
        </div>
        <div id="quickRefBody">{ui.quickRef ? quickRefPanelView() : null}</div>
      </div>
    </>,
    document.body,
  );
});
