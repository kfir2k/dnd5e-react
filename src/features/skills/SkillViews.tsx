import { observer } from 'mobx-react-lite';
import { type ReactNode, useRef, useState } from 'react';
import { gi } from '../../components/common';
import { AB_ICON } from '../../components/glyphs';
import { useUnfold } from '../../components/opening';
import { ABILITIES, SKILLS } from '../../data/classes-races';
import { allFx, amod, effSkill, fxSkillGrant, skillProf, xSkills } from '../../rules/effects';
import { skillTotal } from '../../rules/tempMods';
import { S } from '../../store/state';
import { fmt, num } from '../../util';
import { marks, ownWhys, sharedNumber, type Why, wholeAbility, whys } from './skillFacts';

// ---------- The skills in the new design: a list, tiles, or the wheel (SkillWheel.tsx) ----------
// One language in all three: a skill is its medallion, struck in its ability's colour once the hero is trained in it (a
// ring around it: expertise), its number, and its name. A tag says what changes the roll. A tap shows the rest.

export const abilityName = (ab: string) => ABILITIES.find(a => a[0] === ab)![1];
export const LEVELS = ['Not proficient', 'Proficient', 'Expertise'];

export const Medal = ({ k }: { k: string }) => (
  <span className="sk-medal" aria-hidden="true">
    {gi(`sk-${k}.svg`)}
  </span>
);
const Tag = ({ w }: { w: Why }) => <b className={`sk-tag ${w.tone}${w.live ? ' live' : ''}`}>{w.tag}</b>;
export const Tags = observer(({ k }: { k: string }) => {
  const list = marks(whys(k));
  return list.length ? (
    <span className="sk-tags">
      {list.map((w, i) => (
        <Tag key={i} w={w} />
      ))}
    </span>
  ) : null;
});
/** Colour is never alone: what the medallion shows, in a word. */
export const Trained = observer(({ k }: { k: string }) =>
  effSkill(k) ? <span className="sk-said">{LEVELS[effSkill(k)]}</span> : null,
);

/** Everything about one skill: where its number comes from, its proficiency, and what changes the roll and when. */
export const SkillDetail = observer(({ k }: { k: string }) => {
  const [, label, ab] = SKILLS.find(s => s[0] === k)!;
  const has = effSkill(k);
  const given = fxSkillGrant(k);
  const prof = skillProf(k, ab);
  const from =
    given > num(S.skills[k])
      ? allFx()
          .filter(x => x.t === 'skill' && xSkills(x).includes(k))
          .map(x => x.src)
          .join(', ')
      : '';
  const list = whys(k);
  return (
    <>
      <div className="skd-head">
        <Medal k={k} />
        <h3>{label}</h3>
        <b className="skd-tot">{fmt(skillTotal(k))}</b>
        <p className="skd-sum">
          <span>
            <span>{abilityName(ab)}</span> <b>{fmt(amod(ab))}</b>
          </span>
          {prof ? (
            <span>
              <span>Proficiency</span> <b>{fmt(prof)}</b>
            </span>
          ) : null}
        </p>
      </div>
      <div className="skd-prof" role="group" aria-label="Proficiency">
        {LEVELS.map((l, n) => (
          <button
            key={l}
            type="button"
            className={has === n ? 'on' : ''}
            aria-pressed={has === n}
            disabled={n < given}
            onClick={() => {
              S.skills[k] = n;
            }}
          >
            {l}
          </button>
        ))}
      </div>
      {from ? <p className="skd-from">{`✦ ${from}`}</p> : null}
      {list.length ? (
        <ul className="skd-why">
          {list.map((w, i) => (
            <li key={i}>
              <Tag w={w} />
              <span>
                <b>{w.src}</b>
                {w.when ? <span>{w.when}</span> : w.counted ? <span>Already in the number</span> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
});
/** The same, unrolled in the page under what was tapped. `at` is '' when nothing here is. */
const Unrolled = observer(({ at }: { at: string }) => {
  const [box, here] = useUnfold<HTMLDivElement>(!!at);
  // Still drawn while it folds, when none is chosen any more.
  const last = useRef('');
  if (at) last.current = at;
  const k = last.current;
  const ab = SKILLS.find(s => s[0] === k)?.[2] || '';
  return (
    <div ref={box} className={`sk-detail sk-ab-${ab}`} hidden={!here || !k}>
      {here && k ? <SkillDetail key={k} k={k} /> : null}
    </div>
  );
});

const of = (ab: string) => SKILLS.filter(s => s[2] === ab).map(s => s[0]);
const nameOf = (k: string) => SKILLS.find(s => s[0] === k)![1];
interface Pick {
  at: string;
  tap: (k: string) => void;
}
function usePick(): Pick {
  const [at, setAt] = useState('');
  return { at, tap: k => setAt(was => (was === k ? '' : k)) };
}
const AbilityHead = observer(({ ab, children }: { ab: string; children?: ReactNode }) => (
  <h3 className="sk-ab">
    <span className="sk-ab-ic">{gi(AB_ICON[ab])}</span>
    <span className="sk-ab-nm">{abilityName(ab)}</span>
    <b>{fmt(amod(ab))}</b>
    {children}
  </h3>
));

// ----- The list: a pillar to an ability, and what changes a roll by its name -----
const Line = observer(({ k, whole, shared, pick }: { k: string; whole: Why[]; shared: string; pick: Pick }) => {
  const own = ownWhys(k, whole);
  const open = pick.at === k;
  return (
    <>
      <button
        type="button"
        className={`sk-line p${effSkill(k)}${open ? ' open' : ''}`}
        data-skill={k}
        aria-expanded={open}
        onClick={() => pick.tap(k)}
      >
        <Medal k={k} />
        <span className="sk-nm">{nameOf(k)}</span>
        <Trained k={k} />
        <span className="sk-num">{fmt(skillTotal(k))}</span>
        {own.map((w, i) => (
          <span key={i} className={`sk-own${w.src === shared ? ' bare' : ''}`}>
            {w.src === shared ? <span>★</span> : <span>{w.src}</span>}
            <Tag w={w} />
          </span>
        ))}
      </button>
      <Unrolled at={open ? k : ''} />
    </>
  );
});
/** Strength has one skill, so it shares a pillar with Dexterity. */
const ROWS = [['str', 'dex'], ['int'], ['wis'], ['cha']];
export const SkillList = observer(() => {
  const pick = usePick();
  const shared = sharedNumber();
  return (
    <div className="sk-view sk-pillars">
      {ROWS.map(row => (
        <div key={row[0]} className="sk-pillar">
          {row.map(ab => {
            const whole = wholeAbility(ab);
            return (
              <section key={ab} className={`sk-ab-${ab}`}>
                <AbilityHead ab={ab}>
                  {whole.map((w, i) => (
                    <span key={i} className="sk-own">
                      <span>{w.src}</span>
                      <Tag w={w} />
                    </span>
                  ))}
                </AbilityHead>
                {of(ab).map(k => (
                  <Line key={k} k={k} whole={whole} shared={shared} pick={pick} />
                ))}
              </section>
            );
          })}
        </div>
      ))}
    </div>
  );
});

// ----- The tiles: a mosaic with no holes. An ability and its skills are six places (Charisma's own is two wide) -----
const Tile = observer(({ k, pick }: { k: string; pick: Pick }) => (
  <button
    type="button"
    className={`sk-tile sk-ab-${SKILLS.find(s => s[0] === k)![2]} p${effSkill(k)}${pick.at === k ? ' open' : ''}`}
    data-skill={k}
    aria-expanded={pick.at === k}
    onClick={() => pick.tap(k)}
  >
    <span className="sk-art" aria-hidden="true">
      {gi(`sk-${k}.svg`)}
    </span>
    <span className="sk-num">{fmt(skillTotal(k))}</span>
    <span className="sk-nm">{nameOf(k)}</span>
    <Trained k={k} />
    <Tags k={k} />
  </button>
));
export const SkillTiles = observer(() => {
  const pick = usePick();
  return (
    <div className="sk-view sk-mosaic">
      {ROWS.map(row => (
        <div key={row[0]} className="sk-band">
          {row.map(ab => [
            <div key={ab} className={`sk-place sk-ab-${ab}`}>
              <AbilityHead ab={ab} />
            </div>,
            ...of(ab).map(k => <Tile key={k} k={k} pick={pick} />),
          ])}
          <Unrolled at={row.some(ab => of(ab).includes(pick.at)) ? pick.at : ''} />
        </div>
      ))}
    </div>
  );
});
