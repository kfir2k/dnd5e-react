import { observer } from 'mobx-react-lite';
import { Fragment, useRef } from 'react';
import { useHeroPanel } from '../../app/layout';
import { CLASSIC } from '../../app/look';
import { gi } from '../../components/common';
import { BindInput, Field, Pick } from '../../components/fields';
import { AB_ICON } from '../../components/glyphs';
import { SubclassField } from '../../components/suggest';
import { ABILITIES, asiLevels, CLASS_COLOR, CLASSES, SKILLS, XP_THRESHOLDS } from '../../data/classes-races';
import { attuneLimit, coinsInGold, STRESS_MAX } from '../../rules/build';
import { isMulticlass, primaryLevel } from '../../rules/classes';
import { amod, asiBonus, effSkill, fxAbility, racialBonus, score, tempAbilityDelta } from '../../rules/effects';
import { calc } from '../../rules/hud';
import { skillTotal } from '../../rules/tempMods';
import { showTab } from '../../store/roster';
import { S } from '../../store/state';
import { fmt, num } from '../../util';
import { HudFormula } from '../combat/CombatHud';
import { ConcentrationLine, StatesList } from '../combat/extras';
import {
  addConditionByName,
  clearTempAbility,
  SaveTiles,
  skillInlineFxView,
  stepTempAbility,
} from '../skills/SkillsPage';
import { SlotTracker } from '../spells/SpellsPage';

// ---------- Overview identity strip: who this is, level-up outlook, XP, inspiration ----------
// The name and crest are in the header right above, so they are not repeated here.
// Level-up outlook (next ASI/feat, next proficiency bump) is level-based, not XP-based, so it
// still means something for tables that level by milestone and never touch the XP field below.
const Identity = observer(() => {
  const accent = CLASS_COLOR[S.classId] || '#c9a227';
  const lvl = Math.max(1, Math.min(20, num(S.level) || 1));
  // ASIs follow class level: on a multiclass sheet, the first class's ("Next ASI/Feat at Fighter 8").
  const multi = isMulticlass();
  const nextAsi = asiLevels(S.classId).find(L => L > (multi ? primaryLevel() : lvl));
  const nextBump = [5, 9, 13, 17].find(L => L > lvl);
  const outlook: string[] = [];
  if (nextAsi)
    outlook.push(
      multi ? `Next ASI/Feat at ${CLASSES[S.classId]?.name} ${nextAsi}` : `Next ASI/Feat at level ${nextAsi}`,
    );
  if (nextBump) outlook.push(`Proficiency +${2 + Math.floor((nextBump - 1) / 4)} at level ${nextBump}`);

  return (
    <div className="panel ov-identity" id="ovIdentity" style={{ '--accent': accent, '--accent-dim': `${accent}30` }}>
      <div className="ov-id-main">
        <div className="ov-id-line">
          <label className="ov-fld">
            <span>Class &amp; Level</span>
            <BindInput path="classLevel" type="text" className="ov-id-field" placeholder="—" />
          </label>
          <label className="ov-fld">
            <span>Subclass</span>
            <SubclassField id="subclassOv" className="ov-id-field" placeholder="—" />
          </label>
          <label className="ov-fld">
            <span>Race</span>
            <BindInput path="race" type="text" className="ov-id-field" placeholder="—" />
          </label>
          <label className="ov-fld">
            <span>Background</span>
            <BindInput path="background" type="text" className="ov-id-field" placeholder="—" />
          </label>
          <label className="ov-fld">
            <span>Alignment</span>
            <BindInput path="alignment" type="text" className="ov-id-field" placeholder="—" />
          </label>
          <label className="ov-fld">
            <span>Proficiency Bonus</span>
            <BindInput path="profBonus" type="number" className="ov-id-field" />
          </label>
          <label className="ov-fld">
            <span>Darkvision</span>
            <BindInput path="vision" type="text" className="ov-id-field" placeholder="—" />
            <HudFormula k="vision" />
          </label>
          <div className="ov-fld ov-xp" id="ovXp">
            <span>Experience</span>
            <XpTracker lvl={lvl} />
          </div>
        </div>
        <p className="ov-id-outlook" id="ovOutlook" style={outlook.length ? undefined : { display: 'none' }}>
          {outlook.join(' · ')}
        </p>
      </div>
    </div>
  );
});
// The input always sits here for tables that track XP; the bar only shows once there's a real number in it,
// so milestone-leveling tables never see it.
const XpTracker = observer(({ lvl }: { lvl: number }) => {
  const xp = num(S.xp);
  const next = XP_THRESHOLDS[lvl + 1];
  const prev = XP_THRESHOLDS[lvl] || 0;
  return (
    <>
      <Field
        type="text"
        className="ov-xp-in"
        onText={v => {
          S.xp = v;
        }}
        placeholder="—"
        aria-label="Experience"
        value={S.xp}
      />
      {xp > 0 && lvl < 20 && next != null ? (
        <>
          <div className="ov-xp-bar">
            <div
              className="ov-xp-fill"
              style={{ width: `${Math.max(0, Math.min(100, ((xp - prev) / Math.max(1, next - prev)) * 100))}%` }}
            />
          </div>
          <span className="ov-xp-note">{`${(next - xp).toLocaleString()} to level ${lvl + 1}`}</span>
        </>
      ) : null}
    </>
  );
});
// ---------- Overview trained-skill chips: proficient/expertise, plus pinned favorites ----------
// Computes its own bonus text (rather than the data-skillbonus multi-target trick) since chips
// are (re)created inside recalc() itself — a data-skillbonus span born after recalc()'s skill
// loop already ran would sit at its "+0" placeholder until the next keystroke elsewhere.
// Every chip — trained or pinned — can be hidden from this card (✕). Trained skills go into
// ovHidden (the actual proficiency on the Skills tab is untouched, just suppressed here);
// pinned favorites are simply un-pinned. Both come back through the one "+ Show a skill…"
// picker, so there's a single place to manage what this card is allowed to clutter itself with.
/** Which ability a skill goes by: its glyph, not only its colour. */
const abSeal = (ab: string) => (CLASSIC ? null : <span className="ov-skab">{gi(AB_ICON[ab])}</span>);
export const SkillChips = observer(() => {
  const withBonus = ([k, label, ab]: [string, string, string]) => ({
    k,
    label,
    ab,
    eff: effSkill(k),
    b: skillTotal(k),
  });
  const trained = SKILLS.map(withBonus).filter(r => r.eff > 0 && !S.ovHidden.includes(r.k));
  const hiddenTrained = SKILLS.map(withBonus).filter(r => r.eff > 0 && S.ovHidden.includes(r.k));
  // A favorite that later becomes proficient just shows through the "trained" row above instead
  // of a second copy — favSkills itself is left untouched so it re-appears here if un-trained.
  const pinned = SKILLS.filter(([k]) => S.favSkills.includes(k))
    .map(withBonus)
    .filter(r => r.eff === 0);
  // Feature effects read straight off the chip's own line ("+3 or +6 if ★ Natural Explorer")
  // via skillInlineFxView — plain text, always visible, nothing to tap open. That's the whole
  // point of this card: everything relevant to the skill in one glance.
  // Each row's background carries a faint fade in its own ability's color — the exact same
  // STR/DEX/CON/INT/WIS/CHA accents the Skills tab colors its ability groups with — so a skill's
  // governing ability reads at a glance here too, without needing a legend.
  const chipHtml = (r: ReturnType<typeof withBonus>) => {
    const fx = skillInlineFxView(r.k, r.ab);
    return (
      <div key={r.k} className={`ov-skrow ab-${r.ab}`}>
        <button className="ov-skchip" onClick={() => showTab('skills')}>
          {abSeal(r.ab)}
          <span className="ov-skname">{r.label}</span>
          <span className="ov-skbonus">{fmt(r.b)}</span>
          <span className="ov-skdots">{r.eff === 2 ? '●●' : '●'}</span>
        </button>
        {fx ? <span className="ov-skfx">{fx}</span> : null}
        <button className="ov-skhide" onClick={() => hideSkill(r.k)} title="Hide from Overview">
          ✕
        </button>
      </div>
    );
  };
  const pinHtml = (r: ReturnType<typeof withBonus>) => {
    const fx = skillInlineFxView(r.k, r.ab);
    return (
      <div key={r.k} className={`ov-skrow fav ab-${r.ab}`}>
        <span className="ov-skchip fav">
          {abSeal(r.ab)}
          <span className="ov-skpin" title="Pinned — not currently trained">
            ◈
          </span>
          <span className="ov-skname">{r.label}</span>
          <span className="ov-skbonus">{fmt(r.b)}</span>
        </span>
        {fx ? <span className="ov-skfx">{fx}</span> : null}
        <button className="ov-skhide" onClick={() => unpinSkill(r.k)} title="Unpin from Overview">
          ✕
        </button>
      </div>
    );
  };
  const rows =
    trained.length + pinned.length ? (
      <>
        {trained.map(chipHtml)}
        {pinned.map(pinHtml)}
      </>
    ) : null;
  const pickable = SKILLS.filter(([k]) => !S.favSkills.includes(k) && effSkill(k) === 0);
  const addOptions = (
    <>
      {hiddenTrained.map((r, ix) => (
        <option key={ix} value={`h:${r.k}`}>{`${r.label} (trained, hidden)`}</option>
      ))}
      {pickable.map(([k, label]) => (
        <option key={k} value={`p:${k}`}>
          {label}
        </option>
      ))}
    </>
  );
  return (
    <>
      {rows || (
        <p className="prep-note" style={{ margin: '0 0 6px' }}>
          No skills shown — pick proficiencies on the Skills tab, or add one below.
        </p>
      )}
      {hiddenTrained.length + pickable.length ? (
        <Pick className="add-btn" onPick={addSkillChip}>
          <option value="">+ Show a skill…</option>
          {addOptions}
        </Pick>
      ) : null}
    </>
  );
});
function hideSkill(k: string) {
  if (!S.ovHidden.includes(k)) S.ovHidden.push(k);
}
function unpinSkill(k: string) {
  S.favSkills = S.favSkills.filter(x => x !== k);
}
function addSkillChip(v: string) {
  if (!v) return;
  const [kind, key] = v.split(':');
  if (kind === 'h') S.ovHidden = S.ovHidden.filter(k => k !== key);
  else S.favSkills.push(key);
}
export const Wealth = observer(() => {
  const attuned = S.equipment.filter(e => e.att && (e.name || '').trim());
  return (
    <>
      <div className="ov-wealth-total">
        {coinsInGold().toLocaleString()}
        <span>{' gp equiv.'}</span>
      </div>
      <div className="ov-wealth-coins">
        {['cp', 'sp', 'ep', 'gp', 'pp'].map((c, ix) => (
          <span key={ix}>{`${num(S.money[c])} ${c.toUpperCase()}`}</span>
        ))}
      </div>
      <div className="ov-attune-head">
        {'✦ Attunement '}
        <b className={attuned.length > attuneLimit() ? 'ov-attune-over' : ''}>{`${attuned.length}/${attuneLimit()}`}</b>
      </div>
      {attuned.length ? (
        <ul className="ov-attune-list">
          {attuned.map((e, ix) => (
            <li key={ix}>{e.name}</li>
          ))}
        </ul>
      ) : (
        <p
          className="prep-note"
          style={{
            margin: '0',
          }}
        >
          Nothing attuned — flag a Magic item with ✦ on the Inventory tab.
        </p>
      )}
    </>
  );
});
// ---------- Overview character whisper: one line per non-empty personality field ----------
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
            <b>{`${label}.`}</b> <bdi>{`${v.slice(0, 140)}${v.length > 140 ? '…' : ''}`}</bdi>
          </p>
        );
      })}
    </div>
  );
});

export const AbilityCard = observer(({ k, label }: { k: string; label: string }) => {
  const rb = racialBonus(k);
  const ab = asiBonus(k);
  const tp = tempAbilityDelta(k);
  const fb = fxAbility(k);
  const tot = score(k);
  const tone = (n: number) => ({ color: n < 0 ? 'var(--red)' : 'var(--green)' });
  const parts: [string, string, number][] = [];
  if (rb) parts.push([`+${rb}`, 'race', 0]);
  if (ab) parts.push([`+${ab}`, 'ASI', 0]);
  if (tp) parts.push([fmt(tp), 'temp', tp]);
  if (fb) parts.push([fmt(fb), 'active', fb]);
  return (
    <div className={`ability ab-${k}${tp < 0 ? ' temp-down' : ''}${tp > 0 ? ' temp-up' : ''}`}>
      <div className="ability-icon">{gi(AB_ICON[k])}</div>
      <div className="ability-name">{label}</div>
      <div className="mod">{fmt(amod(k))}</div>
      {CLASSIC ? null : <span className="ab-score-l">Score</span>}
      <BindInput path={`abilities.${k}`} type="number" />
      <div className="ab-race">
        {/* One text node per label, tail included, so the Hebrew overlay sees whole phrases. */}
        {parts.map(([v, label, n], i) => (
          <Fragment key={label}>
            <b style={n ? tone(n) : undefined}>{v}</b>
            {` ${label}${i < parts.length - 1 ? ', ' : ` → ${tot}`}`}
          </Fragment>
        ))}
        {tot - Math.max(0, fb) > 20 ? (
          <>
            {' '}
            <span style={{ color: 'var(--red)' }}>over 20!</span>
          </>
        ) : null}
      </div>
      <div className="ab-temp-row" title="Temporary adjustment — poison, ability drain, a buff spell…">
        <button
          type="button"
          className="ab-temp-btn"
          onClick={() => stepTempAbility(k, -1)}
          title="Apply −1 (e.g. ability damage)"
        >
          −
        </button>
        <button type="button" className="ab-temp-val" onClick={() => clearTempAbility(k)} title="Tap to clear">
          {tp ? fmt(tp) : '±0'}
        </button>
        <button
          type="button"
          className="ab-temp-btn"
          onClick={() => stepTempAbility(k, 1)}
          title="Apply +1 (e.g. a temporary buff)"
        >
          +
        </button>
      </div>
    </div>
  );
});
// Stress is tracked, not wired into every number the way a feature effect would be: the sheet tells you the
// penalty, you apply it yourself when you roll.
export function stepStress(d: number) {
  S.stress = Math.max(0, Math.min(STRESS_MAX, num(S.stress) + d));
}
const StressPanel = observer(() => {
  const val = Math.max(0, Math.min(STRESS_MAX, num(S.stress)));
  const pct = Math.round((val / STRESS_MAX) * 100);
  return (
    <div className="panel stress-panel">
      <h2>Stress</h2>
      <div className="stress-widget">
        <button className="stress-btn stress-down" title="Reduce stress" onClick={() => stepStress(-1)}>
          −
        </button>
        <div className={`stress-read${pct >= 40 && pct < 70 ? ' mid' : ''}${pct >= 70 ? ' high' : ''}`} id="stressRing">
          <span className="stress-val">
            <span className="stress-num" id="stressNum">
              {val}
            </span>
            <span className="stress-max">/ 10</span>
          </span>
          <span className="stress-track" aria-hidden="true">
            {Array.from({ length: STRESS_MAX }, (_, i) => (
              <i key={i} className={i < val ? 'on' : ''} />
            ))}
          </span>
        </div>
        <button className="stress-btn stress-up" title="Gain stress" onClick={() => stepStress(1)}>
          +
        </button>
      </div>
      <p className="prep-note stress-note" id="stressNote">
        {val > 0 ? `Apply −${val} to every d20 roll while stressed.` : 'No stress — rolls are unaffected.'}
      </p>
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
  const casts = !beside && !!S.spellAbility;
  return (
    <>
      <Identity />
      <div className="panel ov-abilities">
        <h2>Ability Scores</h2>
        <div className="abilities" id="abilityCards">
          {ABILITIES.map(([k, label]) => (
            <AbilityCard key={k} k={k} label={label} />
          ))}
        </div>
        <h3 className="ov-sub">Saving Throws</h3>
        <p className="ov-hint">Add this to a d20 when you resist something. Tap one to change its proficiency.</p>
        <div className="save-list-mini" id="ovSaves">
          <SaveTiles />
        </div>
      </div>
      <div className={`ov-tiles${casts ? ' casts' : ''}`}>
        <div className="panel ov-skills-panel">
          <h2>Trained Skills</h2>
          <div id="ovSkillChips">
            <SkillChips />
          </div>
        </div>
        {casts ? (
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
        <StressPanel />
        <div className="panel ov-wealth-panel">
          <h2>{'Wealth & Attunement'}</h2>
          <div id="ovWealth">
            <Wealth />
          </div>
        </div>
      </div>
      <Whisper />
    </>
  );
});
