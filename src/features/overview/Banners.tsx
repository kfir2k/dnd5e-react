import { observer } from 'mobx-react-lite';
import { useRef } from 'react';
import { CloseX, gi } from '../../components/common';
import { BindInput } from '../../components/fields';
import { AB_ICON } from '../../components/glyphs';
import { useUnfold } from '../../components/opening';
import { ABILITIES, SKILLS } from '../../data/classes-races';
import { bovClaim } from '../../rules/build';
import { allFx, amod, asiBonus, effSkill, fxAbility, racialBonus, score, tempAbilityDelta } from '../../rules/effects';
import { saveTotal, skillTotal, tmFor } from '../../rules/tempMods';
import { showTab } from '../../store/roster';
import { S } from '../../store/state';
import { ui } from '../../store/ui';
import { fmt } from '../../util';
import { clearTempAbility, saveBadgesView, stepTempAbility, tmBadgeView } from '../skills/SkillsPage';

// ---------- The six banners ----------
// Everything the hero is hangs from six abilities, so each is one thing here: a banner in its colour with its sign, its
// modifier, its score, and the save on a shield at its foot (filled = proficient). Tapping one unrolls all it does below.

const SHIELD = 'M3 5 C14 7 21 5 28 1 C35 5 42 7 53 5 C55 32 47 48 28 59 C9 48 1 32 3 5 Z';
const Shield = () => (
  <svg viewBox="0 0 56 60" aria-hidden="true">
    <path d={SHIELD} />
  </svg>
);
/** Who gives proficiency in this save, when the player hasn't set it. */
const saveFrom = (k: string) =>
  allFx()
    .filter(x => x.t === 'save' && x.ab === k)
    .map(x => x.src);
const saveTone = (k: string) => (S.saveProf[k] || saveFrom(k).length ? ' lit' : '');

const Banner = observer(({ k, label }: { k: string; label: string }) => {
  const open = ui.ovAb === k;
  const lit = saveTone(k);
  const now = tempAbilityDelta(k) + fxAbility(k);
  const noted = saveBadgesView(k).length > 0 || tmFor('save', k).length > 0;
  return (
    <button
      type="button"
      className={`bn ab-${k}${open ? ' open' : ''}`}
      aria-expanded={open}
      aria-controls="ovAbility"
      aria-label={`${label} ${fmt(amod(k))}, score ${score(k)}, saving throw ${fmt(saveTotal(k))}${lit ? ', proficient' : ''}`}
      onClick={() => {
        ui.ovAb = open ? '' : k;
      }}
    >
      <span className="bn-cloth">
        <span className="ov-seal">{gi(AB_ICON[k])}</span>
        <span className="bn-name">{label}</span>
        <span className="bn-mod">{fmt(amod(k))}</span>
        <span className="bn-score">
          <span>Score</span> <b>{score(k)}</b>
          {now ? <i className={now < 0 ? 'down' : 'up'}>{fmt(now)}</i> : null}
        </span>
        <span className="bn-save-l">Save</span>
        <span className={`bn-save${lit}`}>
          <Shield />
          <b>{fmt(saveTotal(k))}</b>
          {noted ? <i>★</i> : null}
        </span>
      </span>
    </button>
  );
});

/** What an ability is for, in the words of the table. */
const ABOUT: Record<string, string> = {
  str: 'How hard you hit, lift, climb and push.',
  dex: 'How quick and quiet you are. It sets your initiative, and usually helps your Armor Class.',
  con: 'How much you can take. It adds hit points at every level, and keeps your concentration when you are hurt.',
  int: 'What you know, remember and can work out.',
  wis: 'What you notice, and how steady your mind is.',
  cha: 'How strongly you come across, to people and to powers.',
};
const Sum = observer(({ k }: { k: string }) => {
  const add: [string, number][] = [
    ['Race', racialBonus(k)],
    ['Level ups', asiBonus(k)],
    ['Temporary', tempAbilityDelta(k)],
    ['Active', fxAbility(k)],
  ];
  const tot = score(k);
  return (
    <div className="ab-sum">
      <label className="ab-cell">
        <span>Base</span>
        <BindInput path={`abilities.${k}`} type="number" />
      </label>
      {add
        .filter(([, n]) => n)
        .map(([name, n]) => (
          <span key={name} className={`ab-cell${n < 0 ? ' down' : ''}`}>
            <span>{name}</span>
            <b>{fmt(n)}</b>
          </span>
        ))}
      <span className="ab-cell tot">
        <span>Score</span>
        <b>{tot}</b>
      </span>
      {tot - Math.max(0, fxAbility(k)) > 20 ? <span className="ab-over">over 20!</span> : null}
    </div>
  );
});
const Tray = observer(({ k }: { k: string }) => {
  const label = ABILITIES.find(a => a[0] === k)?.[1] || '';
  const from = S.saveProf[k] ? [] : saveFrom(k);
  const lit = saveTone(k);
  const tp = tempAbilityDelta(k);
  const skills = SKILLS.filter(s => s[2] === k);
  const notes = [...saveBadgesView(k), ...tmFor('save', k).map(tmBadgeView)];
  return (
    <>
      <div className="ab-head">
        <span className="ov-seal">{gi(AB_ICON[k])}</span>
        <div>
          <h2>{label}</h2>
          <p>{ABOUT[k]}</p>
        </div>
        <CloseX
          onClick={() => {
            ui.ovAb = '';
          }}
        />
      </div>
      <div className="ab-parts">
        <section>
          <h3>Score</h3>
          <Sum k={k} />
          <div className="ab-temp" title="Temporary adjustment — poison, ability drain, a buff spell…">
            <span>Change it for now</span>
            <button type="button" className="ab-temp-btn" onClick={() => stepTempAbility(k, -1)} aria-label="One less">
              −
            </button>
            <button type="button" className="ab-temp-val" onClick={() => clearTempAbility(k)} title="Tap to clear">
              {tp ? fmt(tp) : '±0'}
            </button>
            <button type="button" className="ab-temp-btn" onClick={() => stepTempAbility(k, 1)} aria-label="One more">
              +
            </button>
          </div>
        </section>
        <section>
          <h3>Saving throw</h3>
          <div className="ab-save">
            <span className={`bn-save${lit}`}>
              <Shield />
              <b>{fmt(saveTotal(k))}</b>
            </span>
            <button
              type="button"
              className="ab-prof"
              aria-pressed={!!S.saveProf[k]}
              onClick={() => {
                S.saveProf[k] = !S.saveProf[k];
                bovClaim('saves');
              }}
            >
              <i aria-hidden="true" />
              Proficient
            </button>
          </div>
          {from.length ? <p className="ab-from">{`✦ ${from.join(', ')}`}</p> : null}
          {notes.length ? <div className="ab-notes">{notes}</div> : null}
        </section>
        {skills.length ? (
          <section>
            <h3>Skills</h3>
            <div className="ab-skills">
              {skills.map(([s, name]) => (
                <button key={s} type="button" className={effSkill(s) ? 'on' : ''} onClick={() => showTab('skills')}>
                  <b>{fmt(skillTotal(s))}</b>
                  <span>{name}</span>
                  <Pips n={effSkill(s)} />
                </button>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </>
  );
});
/** One mark for proficient, two for expertise. */
export const Pips = ({ n }: { n: number }) =>
  n ? (
    <span className="ov-pips" role="img" aria-label={n > 1 ? 'expertise' : 'proficient'}>
      {n > 1 ? <i /> : null}
      <i />
    </span>
  ) : null;

export const Banners = observer(() => {
  const [ref, here] = useUnfold<HTMLDivElement>(!!ui.ovAb);
  // Still drawn while it folds, when none is chosen any more.
  const last = useRef('');
  if (ui.ovAb) last.current = ui.ovAb;
  const k = last.current;
  const row = ABILITIES.findIndex(a => a[0] === k) < 3 ? ' r1' : '';
  return (
    <div className="ov-banners" id="abilityCards">
      {ABILITIES.map(([id, label]) => (
        <Banner key={id} k={id} label={label} />
      ))}
      <div id="ovAbility" ref={ref} className={`panel ab-tray ab-${k}${row}`} hidden={!here || !k}>
        {here && k ? <Tray key={k} k={k} /> : null}
      </div>
    </div>
  );
});
