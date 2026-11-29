import { runInAction } from 'mobx';
import { observer } from 'mobx-react-lite';
import type { ReactNode } from 'react';
import { Children, useEffect, useRef } from 'react';
import { gi, replay } from '../../components/common';
import { Field } from '../../components/fields';
import {
  ABILITIES,
  CLASS_COLOR,
  CLASS_FLAVOR,
  CLASS_ICON,
  CLASS_SKILL_CHOICES,
  CLASSES,
  RACE_IMG,
  RACES,
  raceFlavorChips,
  SKILLS,
} from '../../data/classes-races';
import { ARMORS, WEAPONS } from '../../data/equipment';
import { FEATURE_LIB } from '../../data/libraries';
import { subclassNamesForClass } from '../../rules/buildSub';
import { poolOptions } from '../../rules/grants';
import { createChar } from '../../store/roster';
import { ui } from '../../store/ui';
import {
  WIZ_AB_COLOR,
  WIZ_AB_LORE,
  WIZ_AB_MAX,
  WIZ_AB_MIN,
  WIZ_CLASS_PRIO,
  WIZ_COMMON_RACES,
  WIZ_CONCEPTS,
  WIZ_EQUIPMENT,
  WIZ_PROFS,
  WIZ_RACE_LORE,
  WIZ_STANDARD_ARRAY,
  WIZ_STEP_META,
  WIZ_SUBCLASS_LABEL,
} from './data';
import { wizCarTransform, wizD20Kick, wizD20Spin, wizD20Start, wizReduced, wizTiltInit } from './fx';
import {
  WIZ,
  wizAbMod,
  wizAbSet,
  wizAbSum,
  wizAbTotal,
  wizAssignArray,
  wizCarItems,
  wizChoose,
  wizCollectGrant,
  wizEnter,
  wizFinalize,
  wizFlexCount,
  wizGrantGlyph,
  wizGrantLabel,
  wizGrantLibraryFeatures,
  wizRaceDisplayName,
  wizRaceObj,
  wizRaceSpeed,
  wizRecommendedClassIds,
  wizRoll4d6,
} from './state';
/* ============ shared scene fragments ============ */
export function wizHead(eyebrow: string, title: string, lede?: string) {
  return (
    <div className="wiz-head">
      <div className="wiz-eyebrow">{eyebrow}</div>
      <h1>{title}</h1>
      {lede ? <p className="wiz-lede">{lede}</p> : null}
    </div>
  );
}
export const WIZ_GLARE = <span className="wiz-glare" aria-hidden={true} />;
/* ============ scene renderers ============ */
export function sceneConcept() {
  return (
    <>
      {wizHead(
        'Before the road',
        'How do you meet the world?',
        'Pick one or more instincts. The paths ahead will point out what fits — nothing is locked in.',
      )}
      <div className="wiz-sigil-grid">
        {WIZ_CONCEPTS.map((c, ix) => (
          <button
            key={ix}
            className={`wiz-sigil wiz-tilt ${WIZ.concepts.includes(c.id) ? 'sel' : ''}`}
            style={{
              '--sc': c.c,
            }}
            onClick={() => toggleConcept(c.id)}
            type="button"
          >
            <span className="wiz-sigil-ring" />{' '}
            <span className="wiz-sigil-face">
              <span className="ico">{c.ico}</span>
              <span className="lbl">{c.label}</span>
            </span>
            {WIZ_GLARE}
          </button>
        ))}
      </div>
    </>
  );
}
/* --- 3D coverflow carousel shared by the Bloodline and Calling scenes --- */
// --- 3D coverflow carousel shared by the Bloodline and Calling scenes ---
function turnCarousel(kind: string, d: number) {
  const n = wizCarItems(kind).length;
  WIZ.focus[kind] = Math.max(0, Math.min(n - 1, WIZ.focus[kind] + d));
}
const Carousel = observer(
  ({
    kind,
    cards,
  }: {
    kind: 'race' | 'class';
    cards: (pose: (i: number) => { className: string; style: React.CSSProperties }) => ReactNode;
  }) => {
    const drag = useRef<{ x: number; moved: boolean; id: number } | null>(null);
    const carRef = useRef<HTMLDivElement>(null);
    const wheelAt = useRef(0);
    useEffect(() => {
      const el = carRef.current!;
      const wheel = (e: WheelEvent) => {
        if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; // vertical wheel still scrolls the page
        e.preventDefault();
        const now = performance.now();
        if (now - wheelAt.current < 260) return;
        wheelAt.current = now;
        turnCarousel(kind, e.deltaX > 0 ? 1 : -1);
      };
      el.addEventListener('wheel', wheel, { passive: false });
      return () => el.removeEventListener('wheel', wheel);
    }, [kind]);
    const focus = WIZ.focus[kind];
    const pose = (i: number) => {
      const a = Math.abs(i - focus);
      return {
        className: i === focus ? ' focus' : '',
        style: {
          transform: wizCarTransform(i - focus),
          zIndex: 100 - a,
          opacity: a > 4 ? 0 : Math.max(0.25, 1 - a * 0.16),
          pointerEvents: a > 4 ? ('none' as const) : undefined,
        },
      };
    };
    const tap = (e: React.MouseEvent) => {
      const el = (e.target as Element).closest<HTMLElement>('[data-caridx]');
      if (!el || drag.current?.moved) return; // a swipe, not a tap
      const i = +el.dataset.caridx!;
      if (i !== focus) WIZ.focus[kind] = i;
      else wizChoose(kind, wizCarItems(kind)[i]);
    };
    const end = (e: React.PointerEvent) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
      setTimeout(() => {
        if (drag.current === d) drag.current = null;
      }, 0);
    };
    const id = wizCarItems(kind)[focus];
    return (
      <>
        <div
          className="wiz-carousel"
          data-carousel={kind}
          tabIndex={0}
          aria-label={kind === 'race' ? 'Bloodlines' : 'Paths'}
          ref={carRef}
        >
          <button className="wiz-car-arrow" onClick={() => turnCarousel(kind, -1)} type="button" aria-label="Previous">
            ‹
          </button>
          <div
            className="wiz-car-stage"
            onClick={tap}
            onPointerDown={e => {
              if (e.button) return;
              drag.current = { x: e.clientX, moved: false, id: e.pointerId };
            }}
            onPointerMove={e => {
              const d = drag.current;
              if (!d || d.id !== e.pointerId) return;
              const dx = e.clientX - d.x;
              if (Math.abs(dx) > 10 && !d.moved) {
                d.moved = true;
                // Captured only once it is a swipe, so a plain tap still lands on its card.
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {}
              }
              if (Math.abs(dx) > 56) {
                turnCarousel(kind, dx < 0 ? 1 : -1);
                d.x = e.clientX;
              }
            }}
            onPointerUp={end}
            onPointerCancel={end}
          >
            {cards(pose)}
          </div>
          <button className="wiz-car-arrow" onClick={() => turnCarousel(kind, 1)} type="button" aria-label="Next">
            ›
          </button>
        </div>
        <div className="wiz-car-detail" id="wizCarDetail">
          {kind === 'race' ? wizRaceDetail(id) : wizClassDetail(id)}
        </div>
      </>
    );
  },
);
export function wizRaceDetail(id: string) {
  const r = RACES[id];
  if (!r) return null;
  const chips = raceFlavorChips(id, '').map((c, ix) => (
    <span key={ix} className="wiz-chip">
      {c}
    </span>
  ));
  const sel = WIZ.raceId === id;
  return (
    <>
      <div className="wiz-det-name">
        {r.name}
        {sel ? <span className="wiz-det-sel">✓ chosen</span> : null}
      </div>
      <p className="wiz-det-lore">{WIZ_RACE_LORE[id] || ''}</p>
      <div className="wiz-chiprow">
        {chips}
        {r.subs ? <span className="wiz-chip soft">{`${Object.keys(r.subs).length} subraces`}</span> : null}
      </div>
      <button className={`wiz-choose ${sel ? 'is-sel' : ''}`} onClick={() => wizChoose('race', id)} type="button">
        {sel ? '✓ ' + r.name + ' chosen' : 'Choose ' + r.name}
      </button>
    </>
  );
}
export function wizClassDetail(id: string) {
  const c = CLASSES[id];
  if (!c) return null;
  const rec = wizRecommendedClassIds().has(id);
  const prio = (WIZ_CLASS_PRIO[id] || [])[0];
  const cast =
    c.cast === 'full'
      ? 'Full spellcaster'
      : c.cast === 'half'
        ? 'Half spellcaster'
        : c.cast === 'pact'
          ? 'Pact magic'
          : 'No spellcasting';
  const sel = WIZ.classId === id;
  return (
    <>
      <div
        className="wiz-det-name"
        style={{
          '--c': CLASS_COLOR[id],
        }}
      >
        {gi(CLASS_ICON[id], '', CLASS_COLOR[id])}
        {` ${c.name}`}
        {sel ? <span className="wiz-det-sel">✓ chosen</span> : null}
        {rec ? <span className="wiz-det-rec">★ fits your instincts</span> : null}
      </div>
      <p className="wiz-det-lore">{CLASS_FLAVOR[id] || ''}</p>
      <div className="wiz-chiprow">
        <span className="wiz-chip">{`d${c.hd} hit die`}</span>
        <span className="wiz-chip">{`Saves: ${c.saves.map(s => s.toUpperCase()).join(' & ')}`}</span>
        {prio ? <span className="wiz-chip">{`Primary: ${prio.toUpperCase()}`}</span> : null}
        <span className="wiz-chip soft">{cast}</span>
      </div>
      <button className={`wiz-choose ${sel ? 'is-sel' : ''}`} onClick={() => wizChoose('class', id)} type="button">
        {sel ? '✓ ' + c.name + ' chosen' : 'Walk the path of the ' + c.name}
      </button>
    </>
  );
}
function sceneRace() {
  const race = wizRaceObj();
  const n = race ? wizFlexCount() : 0;
  return (
    <>
      {wizHead(
        'Blood and bone',
        'Choose Your Bloodline',
        'Swipe or drag to turn the gallery. Every people carries the world differently.',
      )}
      <Carousel
        kind="race"
        cards={pose =>
          WIZ_COMMON_RACES.map((id, i) => {
            const r = RACES[id];
            const bonusTxt =
              Object.entries(r.bonus || {})
                .map(([k, v]) => `+${v} ${k.toUpperCase()}`)
                .join(' ') || (r.flex ? '+1/+1 (your choice)' : 'subrace picks');
            const img = `race-art/${RACE_IMG[id] || id}.jpg`;
            return (
              <div
                key={i}
                className={`wiz-car-card ${WIZ.raceId === id ? 'sel' : ''}${pose(i).className}`}
                style={pose(i).style}
                data-caridx={i}
              >
                <div
                  className="wiz-car-art"
                  style={{
                    backgroundImage: `url('${img}')`,
                  }}
                />
                <div className="wiz-car-cap">
                  <span className="nm">{r.name}</span>
                  <span className="sub">{bonusTxt}</span>
                </div>
                <span className="wiz-car-check">✓</span>
                <span className="wiz-car-edge" />
              </div>
            );
          })
        }
      />
      {race && (race.subs || n > 0) ? (
        <div className="wiz-after-car">
          {race.subs ? (
            <>
              <div className="wiz-subhead">Choose a Subrace</div>
              <div className="wiz-pillrow">
                {Object.entries(race.subs).map(([id, s]) => (
                  <button
                    key={id}
                    className={`wiz-pill ${WIZ.subraceId === id ? 'sel' : ''}`}
                    onClick={() => {
                      WIZ.subraceId = id;
                    }}
                    type="button"
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            </>
          ) : null}
          {n > 0 ? (
            <div className="wiz-subhead">{`Choose ${n} Bonus Abilit${n > 1 ? 'ies' : 'y'} (+1 each)`}</div>
          ) : null}
          {Array.from({ length: n }, (_, slot) => (
            <div key={slot} className="wiz-pillrow">
              {ABILITIES.map(([k, label]) => (
                <button
                  key={k}
                  className={`wiz-pill ${WIZ.flexBonus[slot] === k ? 'sel' : ''}`}
                  disabled={WIZ.flexBonus.some((v, i) => v === k && i !== slot)}
                  onClick={() => {
                    WIZ.flexBonus[slot] = WIZ.flexBonus[slot] === k ? '' : k;
                  }}
                  type="button"
                >
                  {label}
                </button>
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}
function sceneClass() {
  const rec = wizRecommendedClassIds();
  return (
    <>
      {wizHead(
        'Your calling',
        'Choose Your Path',
        WIZ.concepts.length
          ? 'Paths marked ★ fit the instincts you chose. The rest are just as open.'
          : 'Every path stands open — walk toward what calls to you.',
      )}
      <Carousel
        kind="class"
        cards={pose =>
          Object.keys(CLASSES).map((id, i) => {
            const c = CLASSES[id];
            const img = `class-art/${id}-portrait.jpg`;
            return (
              <div
                key={i}
                className={`wiz-car-card ${WIZ.classId === id ? 'sel' : ''}${pose(i).className}`}
                style={{
                  ...pose(i).style,
                  '--c': CLASS_COLOR[id],
                }}
                data-caridx={i}
              >
                {rec.has(id) ? <span className="wiz-car-rec">★ Fit</span> : null}
                <div
                  className="wiz-car-art"
                  style={{
                    backgroundImage: `url('${img}')`,
                  }}
                />
                <div className="wiz-car-cap">
                  <span className="nm">{c.name}</span>
                  <span className="sub">{`d${c.hd} · ${c.saves.map(s => s.toUpperCase()).join('/')}`}</span>
                </div>
                <span className="wiz-car-check">✓</span>
                <span className="wiz-car-edge" />
              </div>
            );
          })
        }
      />
    </>
  );
}
const Rune = observer(({ k, label }: { k: string; label: string }) => {
  const ref = useRef<HTMLDivElement>(null);
  const step = (d: number) => {
    wizAbSet(k, WIZ.ab[k] + d);
    wizD20Kick(d);
    replay(ref.current, 'pop');
  };
  const v = WIZ.ab[k],
    total = wizAbTotal(k),
    bonus = total - v,
    mod = wizAbMod(total);
  return (
    <div
      className="wiz-rune-pos"
      style={{
        '--i': ABILITIES.findIndex(a => a[0] === k),
      }}
    >
      <div
        className={`wiz-rune wiz-tilt${WIZ.rolling ? ' rolling' : ''}`}
        ref={ref}
        style={{
          '--ac': WIZ_AB_COLOR[k],
        }}
      >
        <div className="an">{k}</div>
        <div className="an2">{label}</div>
        <Field
          className="wiz-ab-in"
          onFocus={e => e.currentTarget.select()}
          onCommit={x => {
            wizAbSet(k, x);
            wizD20Kick(1);
          }}
          onKeyDown={e => {
            if (e.key === 'Enter') e.currentTarget.blur();
            else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault();
              wizAbSet(k, WIZ.ab[k] + (e.key === 'ArrowUp' ? 1 : -1));
            }
          }}
          inputMode="numeric"
          maxLength={2}
          aria-label={`${label} score`}
          autoComplete="off"
          value={v}
        />
        <div className="bonus">
          {bonus ? (
            <>
              {`+${bonus} racial → `}
              <b>{total}</b>
            </>
          ) : (
            '\xA0'
          )}
        </div>
        <div className="amod">{(mod >= 0 ? '+' : '') + mod}</div>
        <div className="lore">{WIZ_AB_LORE[k]}</div>
        <div className="wiz-rune-steppers">
          <button onClick={() => step(-1)} disabled={v <= WIZ_AB_MIN} type="button" aria-label={`Lower ${label}`}>
            −
          </button>
          <button onClick={() => step(1)} disabled={v >= WIZ_AB_MAX} type="button" aria-label={`Raise ${label}`}>
            +
          </button>
        </div>
        {WIZ_GLARE}
      </div>
    </div>
  );
});
const Abilities = observer(() => {
  const forge = useRef<HTMLDivElement>(null);
  const cls = CLASSES[WIZ.classId];
  return (
    <>
      {wizHead(
        'At the anvil',
        'Temper Body & Mind',
        `No point limit here — set any score from ${WIZ_AB_MIN} to ${WIZ_AB_MAX}. Tap a number to type it, or let the dice decide.${cls ? ` Racial bonuses are added on top.` : ''}`,
      )}
      <div className="wiz-forge-tools">
        <button
          className="wiz-autobtn"
          onClick={() => {
            wizAssignArray(WIZ_STANDARD_ARRAY);
            popRunes(forge.current, true);
            wizD20Kick(2);
          }}
          type="button"
        >
          ⚡ Best for my path
        </button>
        <button
          className={`wiz-autobtn${WIZ.rolling ? ' rolling' : ''}`}
          disabled={WIZ.rolling}
          onClick={() => rollScores(forge.current)}
          type="button"
        >
          🎲 Roll 4d6, drop lowest
        </button>
        <button
          className="wiz-autobtn"
          onClick={() => {
            for (const [k] of ABILITIES) WIZ.ab[k] = 10;
            WIZ.abTouched = true;
            popRunes(forge.current, false);
            wizD20Kick(-1);
          }}
          type="button"
        >
          ◦ All 10s
        </button>
        <span className="wiz-forge-sum" id="wizAbSum" title="Sum of the six base scores">{`Σ ${wizAbSum()}`}</span>
      </div>
      <div className="wiz-forge" ref={forge}>
        <div className="wiz-forge-core">
          <canvas
            ref={el => {
              if (el) wizD20Start(el);
            }}
            id="wizD20"
            width="260"
            height="260"
            aria-hidden={true}
          />
          <div className="wiz-forge-glow" />
        </div>
        <div className="wiz-runes">
          {ABILITIES.map(([k, label]) => (
            <Rune key={k} k={k} label={label} />
          ))}
        </div>
      </div>
    </>
  );
});
function popRunes(root: HTMLElement | null, stagger: boolean) {
  root?.querySelectorAll('.wiz-rune').forEach((el, i) => {
    el.classList.remove('pop');
    void (el as HTMLElement).offsetWidth;
    setTimeout(() => el.classList.add('pop'), stagger ? i * 90 : 0);
  });
}
function rollScores(root: HTMLElement | null) {
  WIZ.rolling = true;
  wizD20Spin(1300);
  setTimeout(() => {
    runInAction(() => {
      wizAssignArray([0, 0, 0, 0, 0, 0].map(wizRoll4d6));
      WIZ.rolling = false;
    });
    popRunes(root, true);
  }, 1300);
}
function toggleConcept(id: string) {
  const i = WIZ.concepts.indexOf(id);
  if (i > -1) WIZ.concepts.splice(i, 1);
  else WIZ.concepts.push(id);
}
function toggleSkill(k: string) {
  const i = WIZ.skills.indexOf(k);
  if (i > -1) WIZ.skills.splice(i, 1);
  else if (WIZ.skills.length < CLASS_SKILL_CHOICES[WIZ.classId].count) WIZ.skills.push(k);
}
function toggleExpertise(k: string) {
  const i = WIZ.expertise.indexOf(k);
  if (i > -1) WIZ.expertise.splice(i, 1);
  else if (WIZ.expertise.length < 2) WIZ.expertise.push(k);
}
export function sceneSkills() {
  const cls = CLASSES[WIZ.classId];
  const spec = CLASS_SKILL_CHOICES[WIZ.classId];
  if (!spec) {
    return wizHead(
      'Training',
      'No Formal Training Needed',
      "This path grants no class skill choices — move on when you're ready.",
    );
  }
  const remaining = spec.count - WIZ.skills.length;
  return (
    <>
      {wizHead(
        "What you've practiced",
        'Choose Your Training',
        `${cls.name}s train in ${spec.count} of the skills below. ${remaining > 0 ? `Pick ${remaining} more.` : 'All set.'}`,
      )}
      <div className="wiz-pips">
        {Array.from(
          {
            length: spec.count,
          },
          (_, i) => (
            <span key={i} className={`wiz-pip ${i < WIZ.skills.length ? 'on' : ''}`} />
          ),
        )}
      </div>
      <div className="wiz-skillgrid">
        {spec.options.map((k, ix) => {
          const sk = SKILLS.find(s => s[0] === k)!;
          const sel = WIZ.skills.includes(k);
          const full = !sel && WIZ.skills.length >= spec.count;
          return (
            <button
              key={ix}
              className={`wiz-skillchip wiz-tilt ${sel ? 'sel' : ''} ${full ? 'off' : ''}`}
              onClick={() => toggleSkill(k)}
              disabled={!!full}
              type="button"
              style={{
                '--ac': WIZ_AB_COLOR[sk[2]],
              }}
            >
              <span className="nm">{sk[1]}</span>
              <span className="ab">{sk[2].toUpperCase()}</span>
              {WIZ_GLARE}
            </button>
          );
        })}
      </div>
    </>
  );
}
export function sceneFeatures() {
  const cls = CLASSES[WIZ.classId];
  const subNames = subclassNamesForClass(WIZ.classId);

  // Entries with a `pool` are pick-one options (fighting styles), not features everyone gets.
  const baseFeats = FEATURE_LIB.filter(
    e =>
      e.g === cls.name &&
      (e.l || 0) <= 1 &&
      !e.pool &&
      !(cls.name === 'Fighter' && e.n === 'Fighting Style') &&
      !(cls.name === 'Rogue' && e.n.startsWith('Expertise')),
  );
  const html: ReactNode[] = [
    <>
      {wizHead(
        'What you carry within',
        'Level 1 Features',
        WIZ_PROFS[WIZ.classId] ? `Proficient with: ${WIZ_PROFS[WIZ.classId]}` : '',
      )}
      <div className="wiz-featgrid">
        {baseFeats.map((f, ix) => (
          <div key={ix} className="wiz-featcard wiz-tilt">
            <div className="nm">{f.n}</div>
            <div className="sub">{f.d}</div>
            {WIZ_GLARE}
          </div>
        ))}
      </div>
    </>,
  ];
  if (WIZ.classId === 'fighter') {
    html.push(
      <>
        <div className="wiz-subhead">Choose a Fighting Style</div>
        <div className="wiz-optgrid">
          {poolOptions('fs-fighter').map((s, ix) => (
            <button
              key={ix}
              className={`wiz-optcard wiz-tilt ${WIZ.fightingStyle === s.n ? 'sel' : ''}`}
              onClick={() => {
                WIZ.fightingStyle = s.n;
              }}
              type="button"
            >
              <span className="nm">{s.n}</span>
              <span className="sub">{s.d}</span>
              {WIZ_GLARE}
            </button>
          ))}
        </div>
      </>,
    );
  }
  if (WIZ.classId === 'rogue') {
    html.push(
      <>
        <div className="wiz-subhead">Expertise — pick 2 trained skills to master</div>
        <div className="wiz-skillgrid">
          {WIZ.skills.map((k, ix) => {
            const sk = SKILLS.find(s => s[0] === k)!,
              sel = WIZ.expertise.includes(k),
              full = !sel && WIZ.expertise.length >= 2;
            return (
              <button
                key={ix}
                className={`wiz-skillchip wiz-tilt ${sel ? 'sel' : ''} ${full ? 'off' : ''}`}
                onClick={() => toggleExpertise(k)}
                disabled={!!full}
                type="button"
                style={{
                  '--ac': WIZ_AB_COLOR[sk[2]],
                }}
              >
                <span className="nm">{sk[1]}</span>
                {WIZ_GLARE}
              </button>
            );
          })}
        </div>
      </>,
    );
  }
  if (subNames.length > 1) {
    html.push(
      <>
        <div className="wiz-subhead">{`Choose Your ${WIZ_SUBCLASS_LABEL[WIZ.classId] || 'Subclass'}`}</div>
        <div className="wiz-optgrid">
          {subNames.map((nm, ix) => {
            const feats = FEATURE_LIB.filter(e => e.g === cls.name + ' — ' + nm && (e.l || 0) <= 1);
            return (
              <button
                key={ix}
                className={`wiz-optcard wiz-tilt wide ${WIZ.subclass === nm ? 'sel' : ''}`}
                onClick={() => {
                  WIZ.subclass = nm;
                }}
                type="button"
              >
                <span className="nm">{nm}</span>
                {feats.map((f, ix) => (
                  <span key={ix} className="sub">
                    <b>{`${f.n}:`}</b>
                    {` ${f.d}`}
                  </span>
                ))}
                {WIZ_GLARE}
              </button>
            );
          })}
        </div>
      </>,
    );
  } else if (subNames.length === 1) {
    const feats = FEATURE_LIB.filter(e => e.g === cls.name + ' — ' + subNames[0] && (e.l || 0) <= 1);
    html.push(
      <>
        <div className="wiz-subhead">{`Your ${WIZ_SUBCLASS_LABEL[WIZ.classId] || 'Subclass'} — ${subNames[0]}`}</div>
        <div className="wiz-featgrid">
          {feats.map((f, ix) => (
            <div key={ix} className="wiz-featcard wiz-tilt">
              <div className="nm">{f.n}</div>
              <div className="sub">{f.d}</div>
              {WIZ_GLARE}
            </div>
          ))}
        </div>
      </>,
    );
  }
  return <>{Children.toArray(html)}</>;
}
export function sceneEquipment() {
  const spec = WIZ_EQUIPMENT[WIZ.classId];
  if (!spec)
    return wizHead('Pack and blade', 'Gear', "Nothing to choose here — you'll fill your pack in on the sheet.");
  const fixedLines = wizGrantLabel(spec.fixed);
  const html: ReactNode[] = [
    wizHead('Pack and blade', 'Choose Your Gear', 'The classic loadout — swap anything later from the Inventory tab.'),
  ];
  if (fixedLines.length)
    html.push(
      <p className="wiz-fixedlist">
        <b>Always in your pack:</b>
        {` ${fixedLines.join(', ')}`}
      </p>,
    );
  (spec.groups || []).forEach((group, gi) => {
    html.push(
      <div className="wiz-eqgroup">
        <div className="wiz-eqgroup-label">{`Choice ${gi + 1}`}</div>
        <div className="wiz-optgrid">
          {group.map((opt, oi) => (
            <button
              key={oi}
              className={`wiz-optcard wiz-tilt gear ${WIZ.equipPicks[gi] === oi ? 'sel' : ''}`}
              onClick={() => {
                WIZ.equipPicks[gi] = oi;
              }}
              type="button"
            >
              <span className="glyph">{wizGrantGlyph(opt.grant)}</span>
              <span className="nm">{opt.label}</span>
              {WIZ_GLARE}
            </button>
          ))}
        </div>
      </div>,
    );
  });
  return <>{Children.toArray(html)}</>;
}
const NameScene = observer(() => {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const cls = CLASSES[WIZ.classId];
  return (
    <>
      {wizHead('The last thread', 'Speak Your Name', "Once spoken, it's yours — carve it into the sheet.")}
      <div
        className="wiz-plate wiz-tilt"
        id="wizPlate"
        style={{
          '--c': CLASS_COLOR[WIZ.classId] || '#c9a227',
        }}
      >
        <div
          className="wiz-plate-art"
          style={{
            backgroundImage: `url('class-art/${WIZ.classId}-portrait.jpg')`,
          }}
        />
        <div className="wiz-plate-body">
          <div className="wiz-plate-name" id="wizPlateName">
            {WIZ.name || <span className="ph">Unnamed</span>}
          </div>
          <div className="wiz-plate-by">{`${wizRaceDisplayName()} · ${cls ? cls.name : ''} 1${WIZ.subclass ? ' · ' + WIZ.subclass : ''}`}</div>
        </div>
        {WIZ_GLARE}
      </div>
      <Field
        className="wiz-name-input"
        id="wizNameInput"
        placeholder="Character name"
        maxLength={40}
        autoComplete="off"
        value={WIZ.name}
        inputRef={ref}
        onText={v => {
          WIZ.name = v;
        }}
      />
    </>
  );
});
export function sceneFinale() {
  const cls = CLASSES[WIZ.classId];
  const abFinal = Object.fromEntries(Object.keys(WIZ.ab).map(k => [k, wizAbTotal(k)]));
  const hpMax = Math.max(1, cls.hd + wizAbMod(abFinal.con));
  const merged = wizCollectGrant();
  const gearLines = [
    ...Object.entries(merged.weapons)
      .map(([k, q]) => {
        const w = WEAPONS[k];
        return w ? (q > 1 ? `${w.n} ×${q}` : w.n) : null;
      })
      .filter(Boolean),
    merged.armor && ARMORS[merged.armor] ? ARMORS[merged.armor].n : null,
    merged.shield ? 'Shield' : null,
    ...Object.entries(merged.items).map(([n, q]) => (q > 1 ? `${n} ×${q}` : n)),
    ...merged.packs,
  ].filter(Boolean);
  const trained = WIZ.skills.map(k => {
    const s = SKILLS.find(x => x[0] === k);
    return s ? s[1] : k;
  });
  return (
    <>
      <div className="wiz-finale-seal">{CLASS_ICON[WIZ.classId] ? gi(CLASS_ICON[WIZ.classId]) : '⚜'}</div>
      <div className="wiz-eyebrow">Destiny sealed</div>
      <div
        className="wiz-herocard wiz-tilt"
        style={{
          '--c': CLASS_COLOR[WIZ.classId] || '#c9a227',
        }}
      >
        <div
          className="wiz-hc-art"
          style={{
            backgroundImage: `url('class-art/${WIZ.classId}-portrait.jpg')`,
          }}
        />
        <div className="wiz-hc-frame" />
        <div className="wiz-hc-body">
          <h1>{WIZ.name}</h1>
          <div className="wiz-hc-by">{`${wizRaceDisplayName()} · ${cls.name} 1${WIZ.subclass ? ' · ' + WIZ.subclass : ''}`}</div>
          <div className="wiz-statline">
            {ABILITIES.map(([k]) => (
              <div
                key={k}
                className="s"
                style={{
                  '--ac': WIZ_AB_COLOR[k],
                }}
              >
                <b>{abFinal[k]}</b>
                <i>{k}</i>
                <em>{(wizAbMod(abFinal[k]) >= 0 ? '+' : '') + wizAbMod(abFinal[k])}</em>
              </div>
            ))}
          </div>
          <div className="wiz-statline vital">
            <div className="s">
              <b>{hpMax}</b>
              <i>HP</i>
            </div>
            <div className="s">
              <b>{`1d${cls.hd}`}</b>
              <i>hit die</i>
            </div>
            <div className="s">
              <b>+2</b>
              <i>prof</i>
            </div>
            <div className="s">
              <b>{wizRaceSpeed()}</b>
              <i>speed</i>
            </div>
          </div>
        </div>
        {WIZ_GLARE}
      </div>
      <p className="wiz-lede">{`Trained: ${trained.join(', ') || '—'}`}</p>
      <p className="wiz-lede">{`Carrying: ${gearLines.join(', ') || '—'}`}</p>
      <div className="wiz-finale-actions">
        <button className="wiz-rail-nav" id="wizFinAdjust" onClick={() => wizGo(7, false)} type="button">
          ↺ Adjust choices
        </button>
        <button className="wiz-rail-nav primary" id="wizFinBegin" onClick={forge} type="button">
          ⚜ Begin the Adventure
        </button>
      </div>
    </>
  );
}

const SCENES: (() => ReactNode)[] = [
  sceneConcept,
  sceneRace,
  sceneClass,
  () => <Abilities />,
  sceneSkills,
  sceneFeatures,
  sceneEquipment,
  () => <NameScene />,
];
export const WizardScene = observer(() => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => wizTiltInit(ref.current!), []);
  return (
    <div
      className={`wiz-scene${WIZ.phase ? ` ${WIZ.phase}` : ''}`}
      id="wizActiveScene"
      data-step={WIZ.finished ? 'finale' : WIZ_STEP_META[WIZ.step].key}
      ref={ref}
    >
      {WIZ.finished ? sceneFinale() : SCENES[WIZ.step]()}
    </div>
  );
});
let veil: HTMLDivElement | null = null;
export const setVeil = (el: HTMLDivElement | null) => {
  veil = el;
};
export const flashVeil = () => replay(veil, 'flash');

/** Moves to a step (or to / from the finale) with the scene transition. */
export function wizGo(step: number, finishing?: boolean) {
  if (WIZ.animating) return;
  WIZ.animating = true;
  const reduced = wizReduced();
  const swap = () => {
    runInAction(() => {
      if (finishing !== undefined) WIZ.finished = finishing;
      WIZ.step = step;
      wizEnter(step);
      WIZ.phase = reduced ? '' : 'pre-in';
    });
    document.getElementById('wizShell')?.scrollTo(0, 0);
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        runInAction(() => {
          WIZ.phase = '';
        }),
      ),
    );
    setTimeout(
      () =>
        runInAction(() => {
          WIZ.animating = false;
        }),
      520,
    );
  };
  if (reduced) {
    setTimeout(swap, 60);
    return;
  }
  WIZ.phase = step < WIZ.step && finishing !== true ? 'out-back' : 'out';
  flashVeil();
  setTimeout(swap, 360);
}
function forge() {
  const data = wizFinalize();
  ui.wizard = false;
  // createChar() bails (storage full) without switching slots — never write into the old hero.
  if (createChar(data)) wizGrantLibraryFeatures();
}
/** Choose the focused card (Enter), or turn the carousel (arrow keys). */
export function carouselKey(key: string): boolean {
  const kind = WIZ.finished ? '' : WIZ.step === 1 ? 'race' : WIZ.step === 2 ? 'class' : '';
  if (!kind) return false;
  if (key === 'ArrowLeft' || key === 'ArrowRight') turnCarousel(kind, key === 'ArrowRight' ? 1 : -1);
  else if (key === 'Enter') wizChoose(kind, wizCarItems(kind)[WIZ.focus[kind]]);
  else return false;
  return true;
}
