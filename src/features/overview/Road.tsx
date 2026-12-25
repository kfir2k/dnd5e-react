import { observer } from 'mobx-react-lite';
import { gi } from '../../components/common';
import { BindInput, Field } from '../../components/fields';
import { SubclassField } from '../../components/suggest';
import { asiLevels, CLASS_ICON, CLASSES, SUBCLASS_TYPE_LABEL, XP_THRESHOLDS } from '../../data/classes-races';
import { isMulticlass, primaryLevel } from '../../rules/classes';
import { heroLevel, roadMark, roadStep } from '../../rules/road';
import { ordinalLevel } from '../../rules/spells';
import { S } from '../../store/state';
import { ui } from '../../store/ui';
import { num } from '../../util';
import { HudFormula } from '../combat/CombatHud';

// ---------- Who this is, and the road from level 1 to 20 ----------
// The name is on the hero panel; it is not repeated here. The road is by level, not by experience, so it also means
// something at a table that never counts experience.

/** Level-up outlook. ASIs follow class level: on a multiclass sheet, the first class's ("Next ASI/Feat at Fighter 8"). */
function outlook() {
  const lvl = heroLevel();
  const multi = isMulticlass();
  const asi = asiLevels(S.classId).find(L => L > (multi ? primaryLevel() : lvl));
  const bump = [5, 9, 13, 17].find(L => L > lvl);
  const out: string[] = [];
  if (asi) out.push(multi ? `Next ASI/Feat at ${CLASSES[S.classId]?.name} ${asi}` : `Next ASI/Feat at level ${asi}`);
  if (bump) out.push(`Proficiency +${2 + Math.floor((bump - 1) / 4)} at level ${bump}`);
  return out.join(' · ');
}
/** How far to the next level the experience written down goes, 0 to 1. */
function xpShare() {
  const lvl = heroLevel();
  const [from, to] = [XP_THRESHOLDS[lvl] || 0, XP_THRESHOLDS[lvl + 1]];
  return num(S.xp) > 0 && to ? Math.max(0, Math.min(1, (num(S.xp) - from) / (to - from))) : 0;
}
const LEVELS = Array.from({ length: 20 }, (_, i) => i + 1);

const Step = observer(({ L }: { L: number }) => {
  const lvl = heroLevel();
  const st = roadStep(L);
  const some = st.gains.length || st.grows.length || st.spells || st.asi || st.prof || st.sub;
  return (
    <div className="rd-step" id="ovStep">
      <b className="rd-at">{`Level ${L}`}</b>
      <div className="rd-gifts" aria-live="polite">
        {st.sub ? <span className="rd-gift big">{SUBCLASS_TYPE_LABEL[S.classId] || 'Subclass'}</span> : null}
        {st.asi ? <span className="rd-gift big">{st.took || 'Ability Score or Feat'}</span> : null}
        {st.spells ? <span className="rd-gift spell">{`${ordinalLevel(st.spells)}-level spells`}</span> : null}
        {st.gains.map(n => (
          <span key={n} className="rd-gift">
            {n}
          </span>
        ))}
        {st.prof ? <span className="rd-gift">{`Proficiency +${st.prof}`}</span> : null}
        {st.grows.map(n => (
          <span key={n} className="rd-gift up" title="Gets better">
            <i aria-hidden="true">↑</i>
            <span>{n}</span>
          </span>
        ))}
        {some ? null : <span className="rd-none">{L > lvl ? 'More hit points' : 'Hit points'}</span>}
      </div>
    </div>
  );
});
const Road = observer(() => {
  const lvl = heroLevel();
  const at = ui.ovLevel || Math.min(20, lvl + 1);
  const go = (L: number, e: React.KeyboardEvent) => {
    const to = Math.max(1, Math.min(20, L));
    e.preventDefault();
    ui.ovLevel = to;
    e.currentTarget.querySelector<HTMLElement>(`[data-lv="${to}"]`)?.focus();
  };
  const next = outlook();
  return (
    <div className="rd" style={{ '--gone': (lvl - 1 + xpShare()) / 19 }}>
      <div
        className="rd-track"
        role="radiogroup"
        aria-label="Levels 1 to 20"
        onKeyDown={e => {
          const fwd = document.documentElement.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
          if (e.key === fwd) go(at + 1, e);
          else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') go(at - 1, e);
        }}
      >
        {LEVELS.map(L => {
          const m = roadMark(L);
          const kind = L === lvl ? ' here' : m.asi || m.sub ? ' gem' : m.prof ? ' ring' : '';
          return (
            <button
              key={L}
              type="button"
              role="radio"
              aria-checked={at === L}
              aria-label={`Level ${L}`}
              tabIndex={at === L ? 0 : -1}
              data-lv={L}
              className={`rd-stop${kind}${L <= lvl ? ' done' : ''}`}
              onClick={() => {
                ui.ovLevel = L;
              }}
            >
              <i>{L === lvl ? L : null}</i>
            </button>
          );
        })}
      </div>
      <Step L={at} />
      {next ? (
        <p className="rd-next" id="ovOutlook">
          {next}
        </p>
      ) : null}
    </div>
  );
});

export const Identity = observer(() => {
  const icon = CLASS_ICON[S.classId];
  const lvl = heroLevel();
  const toNext = XP_THRESHOLDS[lvl + 1] - num(S.xp);
  return (
    <div className="panel ov-identity" id="ovIdentity">
      <div className="ov-who">
        <div className="ov-crest" aria-hidden="true">
          {icon ? gi(icon) : ((S.name || '').trim()[0] || '?').toUpperCase()}
        </div>
        <div className="ov-title">
          <BindInput
            path="classLevel"
            type="text"
            className="ov-id-field"
            placeholder="Class & Level"
            aria-label="Class & Level"
          />
          <SubclassField id="subclassOv" className="ov-id-field" placeholder="Choose a Subclass" />
        </div>
        <div className="ov-facts">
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
          <label className="ov-fld">
            <span>Experience</span>
            <Field
              type="text"
              className="ov-xp-in"
              onText={v => {
                S.xp = v;
              }}
              placeholder="—"
              value={S.xp}
            />
            {num(S.xp) > 0 && lvl < 20 ? (
              <span className="ov-xp-note">
                {toNext > 0 ? `${toNext.toLocaleString()} to level ${lvl + 1}` : `Enough for level ${lvl + 1}`}
              </span>
            ) : null}
          </label>
        </div>
      </div>
      <Road />
    </div>
  );
});
