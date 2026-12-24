import { observer } from 'mobx-react-lite';
import { gi } from '../components/common';
import { BindInput, Field } from '../components/fields';
import { SubclassField } from '../components/suggest';
import { ABILITIES, asiLevels, CLASS_COLOR, CLASS_ICON, CLASSES, XP_THRESHOLDS } from '../data/classes-races';
import { ConcentrationLine, StatesList } from '../features/combat/extras';
import { AbilityCard, AddState, SkillChips, stepStress, Wealth, Whisper } from '../features/overview/OverviewPage';
import { SaveTiles } from '../features/skills/SkillsPage';
import { SlotTracker } from '../features/spells/SpellsPage';
import { STRESS_MAX } from '../rules/build';
import { isMulticlass, primaryLevel } from '../rules/classes';
import { calc } from '../rules/hud';
import { S } from '../store/state';
import { num } from '../util';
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
