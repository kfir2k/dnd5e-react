import { observer } from 'mobx-react-lite';
import { useRef } from 'react';
import { screenFlash } from '../../components/ambience';
import { intersperse } from '../../components/common';
import { BindInput, Field } from '../../components/fields';
import { fxStat } from '../../rules/effects';
import { calc, hudBase, hudReminders } from '../../rules/hud';
import { S } from '../../store/state';
import { fmt, num } from '../../util';
import { TopStates } from './extras';
// ---------- Page templates ----------
// The combat HUD strip — HP/AC/Init up top, Speed/Prof/Passive/Vision underneath, concentration
// + top-state chips woven in — is rendered on both Combat (where it lives sticky at the top of a
// fight) and Overview (the title page's vitals strip). Same markup, same data-bind/data-calc
// bindings, two homes: this is markup reuse, not a second implementation to keep in sync by hand.
export const CombatHud = observer(() => {
  const customRef = useRef<HTMLInputElement>(null);
  // The preset ±1/5/10 buttons cover the common cases; this is the escape hatch — type the number a
  // hit or heal actually did, apply it either direction, done.
  const applyCustom = (sign: number) => {
    const el = customRef.current;
    const amt = Math.abs(num(el?.value));
    if (!el || !amt) return;
    applyHpDelta(sign * amt);
    el.value = '';
  };
  return (
    <div className="combat-hud">
      <div className="chud-primary">
        <div className="chud-hp">
          <div className="chud-hpline">
            <span className="hp-btns chud-btns">
              <button className="hp-btn dmg" onClick={() => applyHpDelta(-10)}>
                −10
              </button>
              <button className="hp-btn dmg" onClick={() => applyHpDelta(-5)}>
                −5
              </button>
              <button className="hp-btn dmg" onClick={() => applyHpDelta(-1)}>
                −1
              </button>
            </span>
            <span className="chud-nums">
              <BindInput path="hpCurrent" type="number" className="chud-in" title="Current HP" />
              <span className="chud-slash">/</span>
              <BindInput path="hpMax" type="number" className="chud-in" title="Hit point maximum" />
            </span>
            <span className="hp-btns chud-btns">
              <button className="hp-btn heal" onClick={() => applyHpDelta(1)}>
                +1
              </button>
              <button className="hp-btn heal" onClick={() => applyHpDelta(5)}>
                +5
              </button>
              <button className="hp-btn heal" onClick={() => applyHpDelta(10)}>
                +10
              </button>
            </span>
            <span className="chud-temp" title="Temporary HP — soaked before real HP">
              <span className="chud-templbl">temp</span>
              <BindInput path="hpTemp" type="number" className="chud-in chud-tempin" />
            </span>
            <span className="chud-custom" title="Type any amount, then apply it as damage or healing">
              <button className="hp-btn dmg" onClick={() => applyCustom(-1)} title="Apply as damage">
                −
              </button>
              <Field type="number" min="0" className="chud-in chud-customin" placeholder="0" inputRef={customRef} />
              <button className="hp-btn heal" onClick={() => applyCustom(1)} title="Apply as healing">
                +
              </button>
            </span>
          </div>
          <HpBar />
          <HudFormula k="hpmax" />
        </div>
        <span className="ck-topstates">
          <TopStates />
        </span>
      </div>
      <div className="chud-senses">
        <div className="ckv ckv-primary">
          <span className="ckv-l">Armor Class</span>
          <span className="ckv-valrow">
            <BindInput path="ac" type="number" />
            <HudMod k="ac" />
          </span>
          <HudFormula k="ac" />
        </div>
        <div className="ckv ckv-primary computed">
          <span className="ckv-l">Initiative</span>
          <span className="ckv-valrow">
            <span className="ckv-big">{calc('initiative')}</span>
            <HudMod k="init" />
          </span>
          <HudFormula k="init" />
        </div>
        <div className="ckv ckv-sec">
          <span className="ckv-l">Speed</span>
          <span className="ckv-valrow">
            <BindInput path="speed" type="text" className="ckv-wide" />
            <HudMod k="speed" />
          </span>
          <HudFormula k="speed" />
        </div>
        <div className="ckv ckv-sec">
          <span className="ckv-l">Proficiency Bonus</span>
          <BindInput path="profBonus" type="number" />
          <HudFormula k="prof" />
        </div>
        <div className="ckv ckv-sec computed">
          <span className="ckv-l">Passive Perception</span>
          <span className="ckv-valrow">
            <span className="ckv-big">{calc('passive')}</span>
            <HudMod k="passive" />
          </span>
          <HudFormula k="passive" />
        </div>
        <div className="ckv ckv-sec">
          <span className="ckv-l">Darkvision</span>
          <span className="ckv-valrow">
            <BindInput path="vision" type="text" className="ckv-wide" />
            <HudMod k="vision" />
          </span>
          <HudFormula k="vision" />
        </div>
      </div>
    </div>
  );
});

const HudFormula = observer(({ k }: { k: string }) => {
  const rems = hudReminders(k);
  return (
    <span className="ckv-formula">
      {hudBase(k)}
      {rems.length ? (
        <span className="ckv-cond">
          {intersperse(
            rems.map((c, i) => (
              <span key={i} className={c.warn ? 'ckv-cond-warn' : ''}>
                {c.label}
              </span>
            )),
            <br />,
          )}
        </span>
      ) : null}
    </span>
  );
});
const HudMod = observer(({ k }: { k: string }) => {
  const amts = hudReminders(k)
    .map(c => c.amt)
    .filter(a => a != null);
  return <span className="ckv-mod">{amts.length ? amts.map(a => fmt(a as number)).join('/') : ''}</span>;
});

export const maxHp = () => Math.max(0, num(S.hpMax) + fxStat('hpmax'));
const HpBar = observer(() => {
  const max = maxHp();
  const cur = Math.max(0, num(S.hpCurrent));
  const temp = Math.max(0, num(S.hpTemp));
  // Temp HP rides the same bar as a blue segment stacked after current HP. The bar's scale widens to fit
  // whenever temp is active, so the segment stays visible even at full HP.
  const scale = Math.max(max, cur) + temp;
  const curPct = scale ? (cur / scale) * 100 : 0;
  const tmpPct = scale ? Math.min(100 - curPct, (temp / scale) * 100) : 0;
  const hp = max ? cur / max : 1;
  const cls = `hp-bar chud-bar${num(S.hpTemp) > 0 ? ' has-temp' : ''}${hp <= 0.5 && hp > 0.25 ? ' low' : ''}${hp <= 0.25 ? ' critical' : ''}`;
  return (
    <div className={cls}>
      <div className="hp-fill" style={{ width: `${curPct}%` }} />
      <span className="hp-temp-fill" style={{ insetInlineStart: `${curPct}%`, width: `${tmpPct}%` }} />
    </div>
  );
});
export function applyHpDelta(d: number) {
  const before = num(S.hpCurrent) + num(S.hpTemp);
  if (d < 0) {
    // damage soaks temp HP first (5e rule)
    let dmg = -d;
    const soak = Math.min(num(S.hpTemp), dmg);
    S.hpTemp = num(S.hpTemp) - soak;
    dmg -= soak;
    S.hpCurrent = Math.max(0, num(S.hpCurrent) - dmg);
  } else S.hpCurrent = Math.min(num(S.hpMax) + fxStat('hpmax'), num(S.hpCurrent) + d);
  const after = num(S.hpCurrent) + num(S.hpTemp);
  if (after < before) screenFlash('hit');
  else if (after > before) screenFlash('heal');
}
