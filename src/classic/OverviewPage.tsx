import { observer } from 'mobx-react-lite';
import { Fragment } from 'react';
import { gi } from '../components/common';
import { BindInput, Field, Pick } from '../components/fields';
import { AB_ICON } from '../components/glyphs';
import { SubclassField } from '../components/suggest';
import { ABILITIES, asiLevels, CLASS_COLOR, CLASS_ICON, CLASSES, XP_THRESHOLDS } from '../data/classes-races';
import { ConcentrationLine, StatesList } from '../features/combat/extras';
import { AddState, stepStress, Whisper } from '../features/overview/OverviewPage';
import { addSkillChip, hideSkill, type ShownSkill, shownSkills, unpinSkill } from '../features/overview/shown';
import { clearTempAbility, SaveTiles, skillInlineFxView, stepTempAbility } from '../features/skills/SkillsPage';
import { SlotTracker } from '../features/spells/SpellsPage';
import { attuneLimit, coinsInGold, STRESS_MAX } from '../rules/build';
import { isMulticlass, primaryLevel } from '../rules/classes';
import { amod, asiBonus, fxAbility, racialBonus, score, tempAbilityDelta } from '../rules/effects';
import { calc } from '../rules/hud';
import { showTab } from '../store/roster';
import { S } from '../store/state';
import { fmt, num } from '../util';
import { CombatHud } from './CombatHud';

// ---------- Overview identity banner: crest, level-up outlook, XP ----------
// Level-up outlook (next ASI/feat, next proficiency bump) is level-based, not XP-based, so it
// still means something for tables that level by milestone and never touch the XP field below.
const Identity = observer(() => {
  const accent = CLASS_COLOR[S.classId] || '#c9a227';
  const icon = CLASS_ICON[S.classId];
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
      <div className="ov-id-icon" id="ovIdIcon">
        {icon ? gi(icon) : ((S.name || '').trim()[0] || '?').toUpperCase()}
      </div>
      <div className="ov-id-main">
        <BindInput path="name" type="text" className="ov-id-name" placeholder="Character Name" autoComplete="off" />
        <div className="ov-id-line">
          <SubclassField id="subclassOv" className="ov-id-field" placeholder="Subclass" size={12} />
          <span className="ov-id-dot">·</span>
          <BindInput path="classLevel" type="text" className="ov-id-field" placeholder={'Class & Level'} size={12} />
          <span className="ov-id-dot">·</span>
          <BindInput path="race" type="text" className="ov-id-field" placeholder="Race" size={10} />
          <span className="ov-id-dot">·</span>
          <BindInput path="background" type="text" className="ov-id-field" placeholder="Background" size={10} />
          <span className="ov-id-dot">·</span>
          <BindInput path="alignment" type="text" className="ov-id-field" placeholder="Alignment" size={10} />
        </div>
        <p className="ov-id-outlook" id="ovOutlook" style={outlook.length ? undefined : { display: 'none' }}>
          {outlook.join(' · ')}
        </p>
      </div>
      <div className="ov-id-side">
        <button
          className={`insp-btn big${S.inspiration ? ' on' : ''}`}
          id="inspBtn"
          onClick={() => {
            S.inspiration = !S.inspiration;
          }}
        >
          {S.inspiration ? '★ Inspired' : 'Inspiration'}
        </button>
        <div className="ov-xp" id="ovXp">
          <XpTracker lvl={lvl} />
        </div>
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
        placeholder="XP — tap to track"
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
// ---------- trained-skill chips: proficient/expertise, plus pinned favorites ----------
// Every chip can be hidden from this card (✕); hidden and pinned ones come back through "+ Show a skill…" (shown.ts).
const SkillChips = observer(() => {
  const { trained, hidden, pinned, pickable } = shownSkills();
  // Feature effects read straight off the chip's own line ("+3 or +6 if ★ Natural Explorer")
  // via skillInlineFxView — plain text, always visible, nothing to tap open. That's the whole
  // point of this card: everything relevant to the skill in one glance.
  // Each row's background carries a faint fade in its own ability's color — the exact same
  // STR/DEX/CON/INT/WIS/CHA accents the Skills tab colors its ability groups with — so a skill's
  // governing ability reads at a glance here too, without needing a legend.
  const chipHtml = (r: ShownSkill) => {
    const fx = skillInlineFxView(r.k, r.ab);
    return (
      <div key={r.k} className={`ov-skrow ab-${r.ab}`}>
        <button className="ov-skchip" onClick={() => showTab('skills')}>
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
  const pinHtml = (r: ShownSkill) => {
    const fx = skillInlineFxView(r.k, r.ab);
    return (
      <div key={r.k} className={`ov-skrow fav ab-${r.ab}`}>
        <span className="ov-skchip fav">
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
  const addOptions = (
    <>
      {hidden.map((r, ix) => (
        <option key={ix} value={`h:${r.k}`}>{`${r.label} (trained, hidden)`}</option>
      ))}
      {pickable.map(({ k, label }) => (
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
      {hidden.length + pickable.length ? (
        <Pick className="add-btn" onPick={addSkillChip}>
          <option value="">+ Show a skill…</option>
          {addOptions}
        </Pick>
      ) : null}
    </>
  );
});
const Wealth = observer(() => {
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
const AbilityCard = observer(({ k, label }: { k: string; label: string }) => {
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
        <div
          className={`stress-ring${pct >= 40 && pct < 70 ? ' mid' : ''}${pct >= 70 ? ' high' : ''}`}
          id="stressRing"
          style={{ '--pct': pct }}
        >
          <div className="stress-ring-inner">
            <span className="stress-num" id="stressNum">
              {val}
            </span>
            <span className="stress-max">/ 10</span>
          </div>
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
export const OverviewPage = observer(() => (
  <>
    <Identity />
    <CombatHud />
    <div className="grid g2 ov-main-grid">
      <div className="ov-col">
        <div className="panel">
          <h2>Ability Scores</h2>
          <div className="abilities" id="abilityCards">
            {ABILITIES.map(([k, label]) => (
              <AbilityCard key={k} k={k} label={label} />
            ))}
          </div>
        </div>
        <div className="panel">
          <h2>Saving Throws</h2>
          <div className="save-list-mini" id="ovSaves">
            <SaveTiles />
          </div>
        </div>
        <StressPanel />
      </div>
      <div className="ov-col">
        <div className="panel ov-skills-panel">
          <h2>Trained Skills</h2>
          <div id="ovSkillChips">
            <SkillChips />
          </div>
        </div>
        <div
          className="panel ov-spellslots-panel"
          id="ovSpellPanel"
          style={S.spellAbility ? undefined : { display: 'none' }}
        >
          <h2>🔮 Spellcasting</h2>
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
          <div className="ov-spellslots-list">
            <SlotTracker />
          </div>
          <span className="ck-conc">
            <ConcentrationLine />
          </span>
        </div>
        <div className="panel">
          <h2>{'Wealth & Attunement'}</h2>
          <div id="ovWealth">
            <Wealth />
          </div>
        </div>
        <div className="panel">
          <h2>States</h2>
          <div className="ck-states-list">
            <StatesList />
          </div>
          <AddState />
        </div>
      </div>
    </div>
    <Whisper />
  </>
));
