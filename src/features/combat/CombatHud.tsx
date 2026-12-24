import { observer } from 'mobx-react-lite';
import { screenFlash } from '../../components/ambience';
import { intersperse } from '../../components/common';
import { fxStat } from '../../rules/effects';
import { formHeal, formTakeDamage, inForm } from '../../rules/forms';
import { hudBase, hudLive, hudReminders } from '../../rules/hud';
import { S } from '../../store/state';
import { fmt, num } from '../../util';
import { afterDamage } from './encounter';
// Hit points and the numbers around them. They are shown in the hero panel, on every tab (app/Header.tsx).

/** What a number is made of, what is changing it right now, and what might. */
export const HudFormula = observer(({ k }: { k: string }) => {
  const rems = hudReminders(k);
  const live = hudLive(k);
  return (
    <span className="ckv-formula">
      {hudBase(k)}
      {live ? <b className="ckv-live">{live}</b> : null}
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
export const HudMod = observer(({ k }: { k: string }) => {
  const amts = hudReminders(k)
    .map(c => c.amt)
    .filter(a => a != null);
  return <span className="ckv-mod">{amts.length ? amts.map(a => fmt(a as number)).join('/') : ''}</span>;
});

export const maxHp = () => Math.max(0, num(S.hpMax) + fxStat('hpmax'));
export const HpBar = observer(() => {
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
  const formHp = () => (inForm() ? num(S.shape!.hp) : 0);
  const before = num(S.hpCurrent) + num(S.hpTemp) + formHp();
  if (d < 0) {
    // damage soaks temp HP first (5e rule)
    let dmg = -d;
    const soak = Math.min(num(S.hpTemp), dmg);
    S.hpTemp = num(S.hpTemp) - soak;
    dmg -= soak;
    // In a beast form, the form's hit points take it next; what's left at 0 carries over (Wild Shape).
    if (inForm()) dmg = formTakeDamage(dmg);
    S.hpCurrent = Math.max(0, num(S.hpCurrent) - dmg);
    // Concentration is tested against the whole hit, temp HP or not.
    afterDamage(-d);
  } else if (inForm()) formHeal(d);
  else S.hpCurrent = Math.min(num(S.hpMax) + fxStat('hpmax'), num(S.hpCurrent) + d);
  const after = num(S.hpCurrent) + num(S.hpTemp) + formHp();
  if (after < before) screenFlash('hit', before - after);
  else if (after > before) screenFlash('heal', after - before);
}

/** Three successes, three failures: tap a dot to mark it. */
export const DeathDots = observer(() => (
  <>
    {(
      [
        ['Successes', S.deathS, 's'],
        ['Failures', S.deathF, 'f'],
      ] as const
    ).map(([label, arr, cls]) => (
      <div key={cls} className="ds-row">
        <span>{label}</span>
        <div>
          {arr.map((on, i) => (
            <button
              key={i}
              type="button"
              className={`ds-dot ${cls} ${on ? 'on' : ''}`}
              aria-pressed={on}
              aria-label={`${label} ${i + 1}`}
              onClick={() => {
                arr[i] = !arr[i];
              }}
            />
          ))}
        </div>
      </div>
    ))}
  </>
));
