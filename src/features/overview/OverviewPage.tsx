import { observer } from 'mobx-react-lite';
import { useRef } from 'react';
import { useHeroPanel } from '../../app/layout';
import { pick } from '../../app/look';
import { gi } from '../../components/common';
import { Field, Pick } from '../../components/fields';
import { AB_ICON } from '../../components/glyphs';
import { attuneLimit, coinsInGold, STRESS_MAX } from '../../rules/build';
import { calc } from '../../rules/hud';
import { showTab } from '../../store/roster';
import { S } from '../../store/state';
import { fmt, num } from '../../util';
import { ConcentrationLine, StatesList } from '../combat/extras';
import { addConditionByName, skillInlineFxView } from '../skills/SkillsPage';
import { SlotTracker } from '../spells/SpellsPage';
import { Banners, Pips } from './Banners';
import { Identity } from './Road';
import { addSkillChip, hideSkill, type ShownSkill, shownSkills, unpinSkill } from './shown';

// ---------- What they are good at: a pennon each, the best first ----------
const Pennon = observer(({ r }: { r: ShownSkill }) => {
  const fx = skillInlineFxView(r.k, r.ab);
  return (
    <div className={`pn ab-${r.ab}${r.eff ? '' : ' fav'}`}>
      <button type="button" className="pn-go" onClick={() => showTab('skills')}>
        <span className="ov-seal">{gi(AB_ICON[r.ab])}</span>
        <b>{fmt(r.b)}</b>
        <span className="pn-name">{r.label}</span>
        <Pips n={r.eff} />
      </button>
      {fx ? <span className="ov-skfx">{fx}</span> : null}
      <button
        type="button"
        className="ov-skhide"
        onClick={() => (r.eff ? hideSkill(r.k) : unpinSkill(r.k))}
        title={r.eff ? 'Hide from Overview' : 'Unpin from Overview'}
      >
        ✕
      </button>
    </div>
  );
});
const Skills = observer(() => {
  const { trained, hidden, pinned, pickable } = shownSkills();
  const rows = [...trained, ...pinned].sort((a, b) => b.b - a.b || b.eff - a.eff);
  return (
    <div className="panel ov-skills-panel">
      <div className="ov-head">
        <h2>Trained Skills</h2>
        {hidden.length + pickable.length ? (
          <Pick className="add-btn" onPick={addSkillChip}>
            <option value="">+ Show a skill…</option>
            {hidden.map(r => (
              <option key={r.k} value={`h:${r.k}`}>{`${r.label} (trained, hidden)`}</option>
            ))}
            {pickable.map(r => (
              <option key={r.k} value={`p:${r.k}`}>
                {r.label}
              </option>
            ))}
          </Pick>
        ) : null}
      </div>
      {rows.length ? (
        <div className="pn-list" id="ovSkillChips">
          {rows.map(r => (
            <Pennon key={r.k} r={r} />
          ))}
        </div>
      ) : (
        <p className="prep-note">
          No skills to show yet. Choose proficiencies on the Skills tab, or show one from the list above.
        </p>
      )}
      <p className="ov-passive">
        {[
          ['Passive Perception', 'passive'],
          ['Passive Investigation', 'passiveInv'],
          ['Passive Insight', 'passiveIns'],
        ].map(([name, k]) => (
          <span key={k}>
            <span>{name}</span> <b>{calc(k)}</b>
          </span>
        ))}
      </p>
    </div>
  );
});

// ---------- Stress ----------
// Stress is tracked, not wired into every number the way a feature effect would be: the sheet tells you the
// penalty, you apply it yourself when you roll.
export function stepStress(d: number) {
  S.stress = Math.max(0, Math.min(STRESS_MAX, num(S.stress) + d));
}
/** The i-th of ten pieces of a half circle, from the reading side to the other. */
const arc = (i: number) => {
  const at = (deg: number) => {
    const a = (Math.PI * (180 - deg)) / 180;
    return `${(60 + 50 * Math.cos(a)).toFixed(2)} ${(60 - 50 * Math.sin(a)).toFixed(2)}`;
  };
  return `M${at(i * 18 + 1.6)}A50 50 0 0 1 ${at(i * 18 + 16.4)}`;
};
const ARCS = Array.from({ length: STRESS_MAX }, (_, i) => arc(i));
const Stress = observer(() => {
  const val = Math.max(0, Math.min(STRESS_MAX, num(S.stress)));
  return (
    <div className="panel stress-panel">
      <h2>Stress</h2>
      <div className={`st-dial${val >= 7 ? ' high' : val >= 4 ? ' mid' : ''}`} id="stressRing">
        <button type="button" className="stress-btn stress-down" title="Reduce stress" onClick={() => stepStress(-1)}>
          −
        </button>
        <div className="st-face">
          <svg viewBox="0 0 120 68" aria-hidden="true">
            {ARCS.map((d, i) => (
              <path key={d} d={d} className={i < val ? 'on' : ''} />
            ))}
          </svg>
          <span className="st-num">
            <b id="stressNum">{val}</b>
            <span>/ 10</span>
          </span>
        </div>
        <button type="button" className="stress-btn stress-up" title="Gain stress" onClick={() => stepStress(1)}>
          +
        </button>
      </div>
      <p className="prep-note" id="stressNote">
        {val > 0 ? `Apply −${val} to every d20 roll while stressed.` : 'No stress — rolls are unaffected.'}
      </p>
    </div>
  );
});

// ---------- The purse, and what is attuned ----------
const COINS: [string, string][] = [
  ['pp', 'Platinum'],
  ['gp', 'Gold'],
  ['ep', 'Electrum'],
  ['sp', 'Silver'],
  ['cp', 'Copper'],
];
const Purse = observer(() => (
  <div className="panel ov-purse">
    <h2>Wealth</h2>
    <button type="button" className="pu-go" onClick={() => showTab('inventory')}>
      <span className="pu-total">
        <b>{coinsInGold().toLocaleString()}</b> <span>gp equiv.</span>
      </span>
      <span className="pu-coins">
        {COINS.map(([c, name]) => (
          <span key={c} className={`pu-coin c-${c}${num(S.money[c]) ? '' : ' none'}`} title={name}>
            <i>{c.toUpperCase()}</i>
            <b>{num(S.money[c]).toLocaleString()}</b>
          </span>
        ))}
      </span>
    </button>
  </div>
));
const Attuned = observer(() => {
  const worn = S.equipment.filter(e => e.att && (e.name || '').trim());
  const max = attuneLimit();
  return (
    <div className="panel ov-attuned">
      <h2>
        Attunement
        <small className={worn.length > max ? 'over' : ''}>{`${worn.length}/${max}`}</small>
      </h2>
      <ul>
        {worn.map((e, i) => (
          <li key={i} className={i < max ? '' : 'over'}>
            <i aria-hidden="true" />
            <span>{e.name}</span>
          </li>
        ))}
        {Array.from({ length: Math.max(0, max - worn.length) }, (_, i) => (
          <li key={`free${i}`} className="free">
            <i aria-hidden="true" />
            <span>Empty</span>
          </li>
        ))}
      </ul>
      {worn.length ? null : <p className="prep-note">Mark a magic item with ✦ on the Inventory tab.</p>}
    </div>
  );
});

// ---------- The character in their own words: one line per non-empty personality field ----------
export const Whisper = observer(() => {
  const fields = [
    ['personality', 'Traits'],
    ['ideals', 'Ideals'],
    ['bonds', 'Bonds'],
    ['flaws', 'Flaws'],
    ['goals', 'Goals'],
  ].filter(([k]) => (S[k] || '').trim());
  return (
    <div className="panel ov-whisper" id="ovWhisper" style={fields.length ? undefined : { display: 'none' }}>
      {fields.map(([k, label]) => {
        const v = S[k].trim().split('\n')[0];
        // <bdi>: the player's line keeps its own direction next to the label (English text under a
        // Hebrew label would otherwise get its full stop on the wrong end).
        return (
          <p key={k} className="ov-whisper-line" onClick={() => showTab('character')}>
            <b>{pick(label, `${label}.`)}</b> <bdi>{`${v.slice(0, 140)}${v.length > 140 ? '…' : ''}`}</bdi>
          </p>
        );
      })}
    </div>
  );
});
export const AddState = () => {
  const ref = useRef<HTMLInputElement>(null);
  const add = () => {
    if (ref.current && addConditionByName(ref.current.value)) ref.current.value = '';
  };
  return (
    <div className="fx-addrow" style={{ marginTop: '6px' }}>
      <Field
        type="text"
        id="ovStateIn"
        placeholder="e.g. Raging, Hidden, Blessed"
        style={{ flex: '1', minWidth: '0' }}
        inputRef={ref}
        onKeyDown={e => {
          if (e.key === 'Enter') add();
        }}
      />
      <button className="add-btn" id="ovStateAdd" onClick={add}>
        +
      </button>
    </div>
  );
};

export const OverviewPage = observer(() => {
  // Slots and conditions are on the hero panel; only with it folded or away does the page show them itself.
  const beside = useHeroPanel();
  return (
    <>
      <Identity />
      <Banners />
      <Skills />
      <div className="ov-row">
        {!beside && S.spellAbility ? (
          <div className="panel ov-spellslots-panel" id="ovSpellPanel">
            <h2>Spellcasting</h2>
            <div className="stats-row">
              <div className="stat computed stat-dc">
                <span className="stat-label">Spell Save DC</span>
                <span className="big">{calc('spellDC')}</span>
              </div>
              <div className="stat computed stat-dc">
                <span className="stat-label">Spell Attack</span>
                <span className="big">{calc('spellAtk')}</span>
              </div>
            </div>
            <div className="ov-spellslots-list">
              <SlotTracker />
            </div>
            <span className="ck-conc">
              <ConcentrationLine />
            </span>
          </div>
        ) : null}
        {beside ? null : (
          <div className="panel">
            <h2>States</h2>
            <div className="ck-states-list">
              <StatesList />
            </div>
            <AddState />
          </div>
        )}
        <Stress />
        <Purse />
        <Attuned />
      </div>
      <Whisper />
    </>
  );
});
