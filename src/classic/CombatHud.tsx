import { observer } from 'mobx-react-lite';
import { useRef } from 'react';
import { BindInput, Field } from '../components/fields';
import { applyHpDelta, HpBar, HudFormula, HudMod } from '../features/combat/CombatHud';
import { fxResists } from '../rules/effects';
import { calc } from '../rules/hud';
import { num } from '../util';
import { TopStates } from './states';

// The old design's vitals strip: hit points, armour class, initiative and the rest, at the top of Combat and Overview.
export const CombatHud = observer(() => {
  const customRef = useRef<HTMLInputElement>(null);
  // The preset ±1/5/10 buttons cover the common cases; this is the escape hatch — type the number a
  // hit or heal actually did, apply it either direction, done.
  // half = resisted damage (rounded down), offered while a feature gives a resistance (Rage).
  const applyCustom = (sign: number, half = false) => {
    const el = customRef.current;
    const amt = Math.abs(num(el?.value));
    if (!el || !amt) return;
    applyHpDelta(sign * (half ? Math.floor(amt / 2) : amt));
    el.value = '';
  };
  const resisting = fxResists().length > 0;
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
              {resisting ? (
                <button
                  className="hp-btn dmg half"
                  onClick={() => applyCustom(-1, true)}
                  title="Apply half as damage — you resist this type"
                >
                  ½
                </button>
              ) : null}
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
