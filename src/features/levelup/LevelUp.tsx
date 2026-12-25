import { observer } from 'mobx-react-lite';
import { Fragment, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { KindBadges } from '../../components/badges';
import { gi, replay, useEscape } from '../../components/common';
import { dialogOpen, uiConfirm } from '../../components/dialogs';
import { FeatChoices } from '../../components/FeatChoices';
import { Field, Pick } from '../../components/fields';
import { FeatField, openSuggest, suggestOpen } from '../../components/suggest';
import { ABILITIES, CLASS_COLOR, CLASS_ICON, CLASSES, MC_PROFS, SUBCLASS_TYPE_LABEL } from '../../data/classes-races';
import { RACE_LIB } from '../../data/libraries';
import { SP_SCHOOL, SPELL_DB } from '../../data/spells';
import {
  abbr3,
  applyBuild,
  asiEntry,
  asiLinkedFeat,
  classArtSrc,
  editAsi,
  levelUpHitDieAvg,
  levelUpNewLevel,
  raceDisplayName,
} from '../../rules/build';
import { subclassNamesForClass } from '../../rules/buildSub';
import {
  charClasses,
  classDef,
  classIdByName,
  classLine,
  className,
  extraEntry,
  isMulticlass,
  multiclassUnmet,
  prereqText,
} from '../../rules/classes';
import { rowLimits } from '../../rules/describe';
import { overMaxNote, raceInfo, score } from '../../rules/effects';
import { raceEntryIsMine } from '../../rules/features';
import {
  GRANT_SEP,
  grantedPlan,
  grantLibEntry,
  optionalPlan,
  poolCapAt,
  poolChosenCount,
  poolKeyFor,
  poolOptionEligible,
  poolOptionLockReason,
  poolOptions,
  poolSourceFor,
  poolUmbrella,
  quickAddFeature,
  quickRemoveFeature,
} from '../../rules/grants';
import { characterImproves, improvements, newSubclassSpells, twiceNotes } from '../../rules/improves';
import { classSpellList } from '../../rules/subclassSpells';
import { ROSTER } from '../../store/roster';
import { S } from '../../store/state';
import { ui } from '../../store/ui';
import type { ClassDef, LibEntry, SpellDef } from '../../types';
import { fmt, mod, num } from '../../util';
import { abilityOptions } from '../build/BuildPage';
import { wizHexRgb, wizReduced, wizTiltInit } from '../wizard/fx';
import {
  ASC,
  arcanaInfo,
  ascCancel,
  ascCanUndo,
  ascCheckRecovery,
  ascClassLevel,
  ascCls,
  ascDiscard,
  ascDone,
  ascHeadLine,
  ascResume,
  ascSeal,
  ascSub,
  ascUndo,
  ascUndoDismiss,
  asiUp,
  asksNow,
  canAscend,
  conModAfter,
  forgetSpell,
  giftPlan,
  hpFromCon,
  hpGain,
  hpRollValue,
  hpSources,
  learnSpell,
  maxHpNow,
  openLevelUp,
  readout,
  STAGE_META,
  setAscClass,
  spellsLearned,
  stillOpen,
} from './ascension';
export function levelUpHpLineView() {
  const c = classDef(ascCls());
  if (!c) return null;
  const hd = c.hd,
    conMod = conModAfter();
  const roll = hpRollValue();
  const gain = hpGain();
  const older = hpFromCon();
  const features = hpSources();
  const more = features.reduce((n, x) => n + x.n, 0);
  const die = `d${hd} ${roll} ${fmt(conMod)} CON`;
  return (
    <>
      {/* Each piece on its own, so a translated name can't pull the sum around it out of order. */}
      {features.length ? <bdi>{die}</bdi> : `${die} = `}
      {features.map(x => (
        <Fragment key={x.name}>
          {' '}
          <bdi className="asc-hpf">
            <span>{fmt(x.n)}</span> <span>{x.name}</span>
          </bdi>
        </Fragment>
      ))}
      {features.length ? ' = ' : null}
      <b>{`+${gain + more} HP`}</b>
      {older ? <span className="asc-con">{` ${fmt(older)} HP: your new CON on the levels before`}</span> : null}
      {`   (max HP ${maxHpNow()} → ${maxHpNow() + gain + older + more})`}
    </>
  );
}
// The ASI/Feat choice, as two big tappable cards instead of a cramped native <select> — this is
// the actual decision the whole popup exists for, so it gets the most prominent, easiest-to-tap
// real estate. Still reads/writes straight through asiEntry/asiLinkedFeat/syncAsiFeat, exactly
// like the Build tab's own renderAsiCard — a Feat picked here is the same live-linked Features-tab
// entry, just wrapped in different markup.
// newLevel = the class level the ASI comes with; cls = whose (multiclass: '4' and 'wizard:4' are different picks).
export function levelUpAsiCardsView(newLevel: number, cls: string = S.classId) {
  const at = {
      L: newLevel,
      cls,
    },
    e = asiEntry(at),
    feat = asiLinkedFeat(at);
  return (
    <>
      <div className="lvlup-choice-cards">
        <button
          type="button"
          className={`lvlup-choice-card ${e.choice === 'asi' ? 'on' : ''}`}
          onClick={() => {
            editAsi(at).choice = 'asi';
          }}
        >
          <span className="lvlup-choice-ic">⚔</span>
          <span className="lvlup-choice-lbl">Ability Score Improvement</span>
          <span className="lvlup-choice-sub">+2 to one, or +1/+1 to two</span>
        </button>
        <button
          type="button"
          className={`lvlup-choice-card ${e.choice === 'feat' ? 'on' : ''}`}
          onClick={() => {
            editAsi(at).choice = 'feat';
          }}
        >
          <span className="lvlup-choice-ic">✨</span>
          <span className="lvlup-choice-lbl">Feat</span>
          <span className="lvlup-choice-sub">A special talent instead</span>
        </button>
      </div>
      {e.choice === 'asi' ? (
        <div className="lvlup-ab-pair">
          <Pick
            className="asi-ab-sel"
            onPick={v => {
              editAsi(at).a = v;
            }}
            value={e.a}
          >
            {abilityOptions}
          </Pick>
          <span className="lvlup-plus">+</span>
          <Pick
            className="asi-ab-sel"
            onPick={v => {
              editAsi(at).b = v;
            }}
            value={e.b}
          >
            {abilityOptions}
          </Pick>
        </div>
      ) : null}
      {e.choice === 'feat' ? <FeatField at={at} /> : null}
      {e.choice === 'feat' && feat?.desc ? <p className="prep-note asc-featd">{feat.desc}</p> : null}
    </>
  );
}
// Subclass-choice step — shown only when this level is the class's actual pick-a-subclass level
// (subclassLevel(), app.js) and nothing's picked yet. Cleric/Sorcerer/Warlock pick at level 1
// (character creation, not a level-up event) so this naturally never fires for them here.
export function levelUpSubclassPickView(c: ClassDef) {
  const names = subclassNamesForClass(S.classId);
  const typeLabel = SUBCLASS_TYPE_LABEL[S.classId] || 'Subclass';
  if (!names.length)
    return (
      <>
        <h4>{`Choose Your ${typeLabel}`}</h4>
        <p
          className="prep-note"
          style={{
            margin: '0',
          }}
        >{`Nothing in the library for ${c.name} yet — type your ${typeLabel} on the Build tab instead.`}</p>
      </>
    );
  return (
    <>
      <h4>{`Choose Your ${typeLabel}`}</h4>
      <div className="lvlup-subclass-grid">
        {names.map((n, ix) => (
          <button key={ix} type="button" className="lvlup-subclass-card" onClick={() => pickSubclass(n)}>
            {n}
          </button>
        ))}
      </div>
      <p
        className="prep-note"
        style={{
          margin: '8px 2px 0',
        }}
      >
        Tap one to see what it grants below — you can change it later on the Build tab.
      </p>
    </>
  );
}
// A single gained feature: name, description, a Channel Divinity badge when it's one of those
// (name ends "(Channel Divinity)" — the convention every domain in FEATURE_LIB already follows),
// a one-tap Add/Added button wired to the same grantKey the auto-grant system uses (so an add
// made here is recognized instead of duplicated if S.autoGrant is later switched on), and — for
// an umbrella feature like Combat Superiority — the pool picker beneath it.
export function levelUpFeatCardView(p: any, newLevel: number) {
  const ent = p.ent,
    key = p.key;
  const card = S.features.find(f => (f.source || {}).grantKey === key);
  const added = !!card;
  const isCD = /\(Channel Divinity\)$/.test(ent.n);
  // Cards get laid out 2-up to cut down on scrolling; a pool picker's chip grid needs the full
  // width to stay readable, so its card spans both columns instead of getting squeezed to half.
  return (
    <div key={key} className={`lvlup-feat${ent.pickCap ? ' lvlup-feat-wide' : ''}`}>
      <div className="lvlup-feat-row">
        <div className="lvlup-feat-body">
          <b>{ent.n}</b>
          {isCD ? <span className="lvlup-cd-tag">⚡ New Channel Divinity option</span> : null}
          {ent.optional ? <span className="lvlup-cd-tag">Optional</span> : null}
          <span className="kb-row">
            <KindBadges f={ent} />
            {rowLimits(ent).map(t => (
              <span key={t} className="kb-fact">
                {t}
              </span>
            ))}
          </span>
          <small>{ent.d || ''}</small>
        </div>
        <button
          type="button"
          className={`lvlup-addbtn ${added ? 'added' : ''}`}
          onClick={() => addGranted(key)}
          disabled={!!added}
        >
          {added ? '✓ Added' : '＋ Add'}
        </button>
      </div>
      {card ? <FeatChoices f={card} /> : null}
      {ent.pickCap ? levelUpPoolPickerView(ent, newLevel) : null}
    </div>
  );
}
// "Choose N from a pool" — Battle Master maneuvers today (see the `pool`/`pickCap` tags on
// Combat Superiority and its 16 maneuvers in data/libraries.ts); any future subclass tagged the
// same way gets this picker for free. Advisory only, per this app's existing "annotate, don't
// block" philosophy (see subclassLevel's comment) — the count is a live readout of what's already
// on the Features tab, not an enforced/persisted limit, so tapping past it is allowed.
export function levelUpPoolPickerView(ent: LibEntry, newLevel: number) {
  const cap = poolCapAt(ent, newLevel);
  if (!cap) return null;
  const opts = poolOptions(ent.pool!),
    chosen = poolChosenCount(ent.pool!),
    label = ent.poolLabel || 'Options';
  const src = poolSourceFor(ent);
  const chips = opts.map((o, ix) => {
    const key = poolKeyFor(src, o.n);
    const on = !!S.features.find(f => (f.source || {}).grantKey === key);
    const eligible = poolOptionEligible(o);
    const title = eligible ? o.d || '' : `${o.d || ''} — ${poolOptionLockReason(o)}`;
    return (
      <button
        key={ix}
        type="button"
        className={`lvlup-pool-chip ${on ? 'on' : ''} ${eligible ? '' : 'locked'}`}
        onClick={() => togglePoolPick(key, on)}
        title={title}
      >
        {o.n}
      </button>
    );
  });
  const swapNote =
    ent.n === 'Eldritch Invocations' ? (
      <div className="lvlup-pool-note">
        You can swap one known invocation for a different one each time you gain a warlock level — untap it above, then
        tap a new one.
      </div>
    ) : null;
  return (
    <div className="lvlup-pool">
      <div className="lvlup-pool-count">
        {`${label} known: `}
        <b>{`${chosen} of ${cap}`}</b>
        {' chosen'}
      </div>
      <div className="lvlup-pool-chips">{chips}</div>
      {swapNote}
    </div>
  );
}
// "New this level" class/subclass cards, plus a full Heritage section for race/subrace traits —
// both rendered as the same addable card (levelUpFeatCardView), so a racial trait is exactly as
// tappable as a class feature instead of being read-only reminder text. Heritage traits aren't
// "new" at this level (most were already active), so they get their own section rather than being
// folded into "What You Gain" — but they're no longer hidden behind a collapsed toggle either.
// classLevel / heading: the levelling class's new level (pool caps follow it) and "at Level N" or, on a
// multiclass sheet, "as a Wizard 3".
export function levelUpGainView(
  newLevel: number,
  plan: any[],
  raceFeats: LibEntry[],
  classLevel: number = newLevel,
  heading = `What You Gain at Level ${newLevel}`,
  cls = S.classId,
  sub = S.subclass,
) {
  const arcana = ASC.stages.includes('arcana');
  const better = [...improvements(cls, sub, classLevel - 1, classLevel), ...characterImproves(newLevel - 1, newLevel)];
  const spells = newSubclassSpells(cls, sub, classLevel);
  const twice = twiceNotes(
    cls,
    plan.map(p => p.ent.n),
  );
  const cards = plan.map(p => levelUpFeatCardView(p, classLevel));
  const ri = raceInfo();
  const raceCards = ri
    ? raceFeats.map(e =>
        levelUpFeatCardView(
          {
            key: ['race', ri.r.name, e.n].join(GRANT_SEP),
            ent: e,
          },
          newLevel,
        ),
      )
    : null;
  return (
    <>
      <h4>{heading}</h4>
      {plan.length ? (
        <div className="lvlup-featgrp">{cards}</div>
      ) : (
        <p
          className="prep-note"
          style={{
            margin: '4px 0 10px',
          }}
        >
          {better.length || spells.length || arcana
            ? 'No new class or subclass feature this level.'
            : 'No named class or subclass feature this level — HP only.'}
        </p>
      )}
      {twice.map(t => (
        <p key={t} className="prep-note asc-twice">
          {t}
        </p>
      ))}
      {better.length ? (
        <>
          <h4 className="asc-better-h">What Improves</h4>
          <div className="asc-better">
            {better.map((x, i) => (
              <div key={`${x.title}${i}`} className="asc-up">
                <b>{x.title}</b>
                {x.now ? (
                  <span className="asc-up-v">
                    {x.label ? <span className="asc-up-l">{x.label}</span> : null}
                    <span>{x.was}</span>
                    <i aria-hidden="true">→</i>
                    <em>{x.now}</em>
                  </span>
                ) : null}
                {x.text ? <small>{x.text}</small> : null}
              </div>
            ))}
          </div>
        </>
      ) : null}
      {spells.length ? (
        <>
          <h4 className="asc-better-h">Spells from Your Subclass</h4>
          <div className="lvlup-pool-chips">
            {spells.map(n => (
              <span key={n} className="lvlup-pool-chip on">
                {n}
              </span>
            ))}
          </div>
          <p className="prep-note asc-twice">
            {S.autoGrant
              ? 'Added to your Spells tab when you ascend. They never count against your limit.'
              : 'The Spells tab offers them once you ascend. They never count against your limit.'}
          </p>
        </>
      ) : null}
      <h4 className="lvlup-heritage-h">{`${raceDisplayName() || 'Heritage'} Traits`}</h4>
      {raceFeats.length ? (
        <div className="lvlup-featgrp">{raceCards}</div>
      ) : (
        <p
          className="prep-note"
          style={{
            margin: '4px 0',
          }}
        >
          No traits found for your race/subrace.
        </p>
      )}
    </>
  );
}
function setHpMode(mode: string) {
  ASC.hpMode = mode;
  if (mode === 'roll' && ASC.hpRoll == null) ASC.hpRoll = levelUpHitDieAvg(classDef(ascCls())?.hd || 8);
}
// The subclass of the class gaining the level: the first class's own fields, another class's row, or —
// for a class joined in this Level Up, which has no row until the Seal — held in ASC.sub till then.
function pickSubclass(n: string) {
  const cls = ascCls();
  if (cls === S.classId) {
    S.subclass = n;
    S.subclassClassId = S.classId;
    applyBuild();
  } else {
    const row = extraEntry(cls);
    if (row) {
      row.subclass = n;
      applyBuild();
    } else ASC.sub = n;
  }
  flashVeil();
}
function addGranted(key: string) {
  const ent = grantLibEntry(key);
  if (!ent) return;
  const cls = ascCls();
  const plan = [
    ...grantedPlan(levelUpNewLevel(), cls, ASC.sub),
    ...optionalPlan(cls, ascClassLevel(cls), ascSub()),
  ].find(p => p.key === key);
  quickAddFeature(ent, plan ? plan.source : { kind: 'class', classId: cls, className: className(cls) }, key, plan?.lib);
}
function togglePoolPick(key: string, on: boolean) {
  if (on) {
    quickRemoveFeature(key);
    return;
  }
  const ent = grantLibEntry(key);
  if (!ent) return;
  const umbrella = ent.pool ? poolUmbrella(ent.pool) : null;
  quickAddFeature(
    ent,
    umbrella
      ? poolSourceFor(umbrella)
      : {
          kind: 'subclass',
          classId: S.classId,
          className: `${CLASSES[S.classId]?.name} — ${S.subclass}`,
          subclassName: S.subclass,
        },
    key,
    RACE_LIB.includes(ent) ? 'race' : undefined,
  );
}

// ---------- Ascension: the staged Level Up ----------
// Full-screen, in the wizard's visual language (class art, tint, embers, the same scene transitions and
// bottom rail). Stages: Vitality → Power (ASI levels) → Path (subclass level) → Arcana (casters) → Gifts,
// then the Seal and a Ledger of what changed. State and the snapshot/undo logic live in ascension.ts.
let veilEl: HTMLDivElement | null = null;
function flashVeil() {
  replay(veilEl, 'flash');
}
function go(i: number) {
  if (ASC.animating || i === ASC.stage || i < 0 || i >= ASC.stages.length) return;
  if (wizReduced()) {
    ASC.stage = i;
    return;
  }
  const back = i < ASC.stage;
  ASC.animating = true;
  ASC.phase = back ? 'out-back' : 'out';
  setTimeout(() => {
    ASC.stage = i;
    ASC.phase = 'pre-in';
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        ASC.phase = '';
        setTimeout(() => {
          ASC.animating = false;
        }, 420);
      }),
    );
  }, 300);
}
function seal() {
  if (ASC.animating) return;
  ascSeal();
  flashVeil();
}
function rollDie(hd: number) {
  if (ASC.rolling) return;
  const final = 1 + Math.floor(Math.random() * hd);
  const land = () => {
    ASC.face = null;
    ASC.hpMode = 'roll';
    ASC.hpRoll = final;
    ASC.rolling = false;
    if (final === hd) flashVeil();
  };
  if (wizReduced()) {
    land();
    return;
  }
  ASC.rolling = true;
  const t0 = performance.now();
  const iv = setInterval(() => {
    if (performance.now() - t0 > 900) {
      clearInterval(iv);
      land();
      return;
    }
    ASC.face = 1 + Math.floor(Math.random() * hd);
  }, 70);
}

/** Drifting sparks in the class colour, behind the scene. */
function Embers() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || wizReduced()) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const [r, g, b] = wizHexRgb(CLASS_COLOR[S.classId] || '#c9a227');
    let W = 0,
      H = 0,
      raf = 0;
    const resize = () => {
      W = cv.width = innerWidth;
      H = cv.height = innerHeight;
    };
    resize();
    addEventListener('resize', resize);
    let parts: { x: number; y: number; vy: number; vx: number; r: number; a: number; life: number; tw: number }[] = [];
    const tick = () => {
      if (Math.random() < 0.5 && parts.length < 80) {
        const d = 0.3 + Math.random() * 0.7;
        parts.push({
          x: Math.random() * W,
          y: H + 10,
          vy: (0.25 + Math.random() * 0.5) * (0.4 + d),
          vx: (Math.random() - 0.5) * 0.3,
          r: (0.8 + Math.random() * 2) * (0.5 + d),
          a: (0.15 + Math.random() * 0.35) * (0.4 + d * 0.6),
          life: 0,
          tw: Math.random() * 6.28,
        });
      }
      ctx.clearRect(0, 0, W, H);
      for (const p of parts) {
        p.y -= p.vy;
        p.x += p.vx + Math.sin(p.y * 0.01 + p.tw) * 0.2;
        p.life++;
        const fade = Math.max(0, 1 - p.life / 600) * Math.min(1, p.life / 40);
        ctx.beginPath();
        ctx.fillStyle = `rgba(${Math.round(200 + r * 0.2)},${Math.round(170 + g * 0.3)},${Math.round(110 + b * 0.4)},${(p.a * fade).toFixed(3)})`;
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      parts = parts.filter(p => p.y > -20 && p.life < 620);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('resize', resize);
    };
  }, []);
  return <canvas ref={ref} className="asc-embers" />;
}

function Head({ eyebrow, title, lede }: { eyebrow: string; title: string; lede?: string }) {
  return (
    <div className="wiz-head">
      <div className="wiz-eyebrow">{eyebrow}</div>
      <h1>{title}</h1>
      {lede ? <p className="wiz-lede">{lede}</p> : null}
    </div>
  );
}

// Which class gains this level: any class the character has, or a new one (multiclassing). The class's
// prerequisites — and those of every class already taken — are shown, never enforced.
const ClassPick = observer(() => {
  const cur = ascCls();
  const have = charClasses();
  const joining = !have.some(c => c.classId === cur);
  const unmet = joining ? multiclassUnmet(cur, score) : [];
  const brings = joining ? MC_PROFS[cur] : null;
  const pickNew = () =>
    openSuggest({
      label: 'Multiclass into…',
      items: Object.keys(CLASSES)
        .filter(id => !have.some(c => c.classId === id))
        .map(id => ({
          n: CLASSES[id].name,
          d: [multiclassUnmet(id, score).length ? '⚠' : '', prereqText(id)].filter(Boolean).join(' '),
        })),
      value: '',
      onCommit: v => {
        const id = classIdByName(v);
        if (id) setAscClass(id);
      },
    });
  return (
    <div className="asc-clspick">
      <div className="asc-clspick-lbl">Gaining a level in</div>
      <div className="lvlup-pills asc-pills">
        {have.map(c => (
          <button
            key={c.classId}
            type="button"
            className={`asc-cls-pill ${cur === c.classId ? 'on' : ''}`}
            onClick={() => setAscClass(c.classId)}
          >{`${className(c.classId)} ${c.level} → ${c.level + 1}`}</button>
        ))}
        {joining ? (
          <button type="button" className="asc-cls-pill on" onClick={pickNew}>{`${className(cur)} 1`}</button>
        ) : null}
        <button type="button" className="asc-cls-pill" onClick={pickNew}>
          ＋ New class…
        </button>
      </div>
      {unmet.length ? (
        <p className="prep-note asc-clspick-warn">{`⚠ Multiclassing usually needs ${unmet.join(' · ')}`}</p>
      ) : null}
      {brings ? (
        <p className="prep-note asc-clspick-note">
          {[
            brings.profs.length ? `Brings: ${brings.profs.join(', ')}` : 'Brings no new proficiencies',
            brings.choice ? `+ ${brings.choice}` : '',
            brings.skill ? `+ ${brings.skill} skill (pick it on the Skills tab)` : '',
          ]
            .filter(Boolean)
            .join(' ')}
        </p>
      ) : null}
    </div>
  );
});

const VitalityScene = observer(({ hd }: { hd: number }) => {
  const avg = levelUpHitDieAvg(hd);
  const shown = ASC.face ?? (ASC.hpMode === 'roll' ? hpRollValue() : null);
  const max = !ASC.rolling && ASC.hpMode === 'roll' && shown === hd;
  return (
    <>
      <Head eyebrow="Vitality" title="Your Vitality Grows" lede={`Roll your d${hd} — or take the steady average.`} />
      <ClassPick />
      <button
        type="button"
        id="ascDie"
        className={`asc-die${ASC.rolling ? ' rolling' : ''}${max ? ' max' : ''}`}
        onClick={() => rollDie(hd)}
        disabled={ASC.rolling}
        aria-label={`Roll d${hd}`}
      >
        <span className="asc-die-shape" />
        <span className="asc-die-face">{shown == null ? `d${hd}` : String(shown)}</span>
      </button>
      <div className="asc-die-hint">{ASC.rolling ? '…' : 'Tap the die to roll'}</div>
      <div className="lvlup-pills asc-pills">
        <button
          type="button"
          className={`lvlup-pill ${ASC.hpMode === 'avg' ? 'on' : ''}`}
          onClick={() => setHpMode('avg')}
        >{`Take average (${avg})`}</button>
        <button
          type="button"
          className={`lvlup-pill ${ASC.hpMode === 'roll' ? 'on' : ''}`}
          onClick={() => setHpMode('roll')}
        >
          I rolled it
        </button>
      </div>
      {ASC.hpMode === 'roll' ? (
        <label className="fld asc-roll-fld">
          <span>{`d${hd} roll`}</span>
          <Field
            type="number"
            id="lvlupRoll"
            min="1"
            max={hd}
            onText={v => {
              ASC.hpRoll = Math.max(1, Math.min(hd, num(v)));
            }}
            value={num(ASC.hpRoll) || avg}
          />
        </label>
      ) : null}
      <p className="lvlup-hpline asc-hpline" id="lvlupHpLine">
        {levelUpHpLineView()}
      </p>
    </>
  );
});

const AbilityStrip = observer(() => {
  const before = ASC.before?.ab || {};
  return (
    <div className="asc-abstrip">
      {ABILITIES.map(([k]) => {
        const v = score(k) + asiUp(k),
          d = v - (before[k] ?? v);
        return (
          <div key={k} className={`asc-ab${d ? ' up' : ''}`}>
            <span className="asc-ab-k">{abbr3(k)}</span>
            <span className="asc-ab-v">{String(v)}</span>
            <span className="asc-ab-d">{d ? fmt(d) : fmt(mod(v))}</span>
          </div>
        );
      })}
    </div>
  );
});
const PowerScene = observer(() => (
  <>
    <Head eyebrow="Power" title="Choose Your Reward" lede="Sharpen what you are, or learn something new." />
    <div className="asc-panel lvlup-sec-asi">{levelUpAsiCardsView(ascClassLevel(), ascCls())}</div>
    <AbilityStrip />
    {overMaxNote(asiUp).map(t => (
      <p key={t} className="prep-note">
        {t}
      </p>
    ))}
  </>
));

const PathScene = observer(({ c }: { c: ClassDef }) => {
  const cls = ascCls();
  const names = subclassNamesForClass(cls);
  const typeLabel = SUBCLASS_TYPE_LABEL[cls] || 'Subclass';
  const chosen = ascSub();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) wizTiltInit(ref.current);
  }, []);
  return (
    <>
      <Head
        eyebrow="Path"
        title={`Choose Your ${typeLabel}`}
        lede="The road forks. Its gifts follow you from here on."
      />
      {names.length ? (
        <div className="asc-paths" ref={ref}>
          {names.map(n => (
            <button
              key={n}
              type="button"
              className={`asc-path wiz-tilt${chosen === n ? ' on' : ''}`}
              onClick={() => pickSubclass(n)}
            >
              <span className="wiz-glare" />
              <span className="asc-path-n">{n}</span>
              {chosen === n ? <span className="asc-path-chosen">✓ Chosen</span> : null}
            </button>
          ))}
        </div>
      ) : (
        <p className="prep-note">{`Nothing in the library for ${c.name} yet — type your ${typeLabel} on the Build tab instead.`}</p>
      )}
    </>
  );
});

const ORD = ['Cantrips', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];
const SPELLS_SORTED = Object.values(SPELL_DB).sort((a, b) => a.lv - b.lv || a.n.localeCompare(b.n));
const ArcanaScene = observer(() => {
  const a = arcanaInfo();
  const learned = spellsLearned();
  const list = classSpellList(a.cls, ascSub());
  const pick = () => {
    const open = SPELLS_SORTED.filter(s => s.lv <= a.maxLv || a.arcanum.includes(s.lv));
    const row = (s: SpellDef) => ({ n: s.n, d: `${ORD[s.lv]} · ${SP_SCHOOL[s.sc] || ''}` });
    const wide = list
      ? open.map(s => (list.has(s.n) ? row(s) : { n: s.n, d: `${row(s).d} · Not on the ${className(a.cls)} list` }))
      : null;
    openSuggest({
      label: 'Learn a Spell',
      items: (list ? open.filter(s => list.has(s.n)) : open).map(row),
      ...(wide ? { wide: { label: 'Show every spell', items: wide } } : {}),
      value: '',
      onCommit: v => learnSpell(v, a.maxLv),
    });
  };
  const count = (label: string, x: { have: number; now: number; was?: number }) => (
    <div className="asc-count">
      <span className="asc-count-l">{label}</span>
      <b className={x.have >= x.now ? 'met' : ''}>{`${x.have} of ${x.now}`}</b>
      {x.have > x.now ? <span className="asc-count-new">{`${x.have - x.now} over`}</span> : null}
      {x.was != null && x.now > x.was ? <span className="asc-count-new">{`+${x.now - x.was} new`}</span> : null}
    </div>
  );
  return (
    <>
      <Head
        eyebrow="Arcana"
        title="The Weave Answers"
        lede="New power for your spellcasting. Counts are a guide — nothing is enforced."
      />
      <div className="asc-panel">
        <div className="asc-slots">
          {a.slotsNow.map((n: number, i: number) =>
            n ? (
              <div key={i} className="asc-slot-col">
                <span className="asc-slot-lv">{ORD[i + 1]}</span>
                <span className="asc-slot-pips">
                  {Array.from({ length: n }, (_, k) => (
                    <i key={k} className={k >= (a.slotsWas[i] || 0) ? 'new' : ''} />
                  ))}
                </span>
              </div>
            ) : null,
          )}
        </div>
        <div className="asc-counts">
          {a.cantrips ? count('Cantrips known', a.cantrips) : null}
          {a.known ? count('Spells known', a.known) : null}
          {a.prep ? count('Spells prepared', a.prep) : null}
          {a.book ? <div className="asc-count asc-count-note">{`Add ${a.book} spells to your spellbook`}</div> : null}
          {a.opens ? (
            <div className="asc-count asc-count-note">{`${ORD[a.opens]}-level spells are now open to you`}</div>
          ) : null}
          {a.ceilingNote ? <div className="asc-count asc-count-note">{a.ceilingNote}</div> : null}
        </div>
        <button type="button" className="lvlup-addbtn asc-learn" id="ascLearn" onClick={pick}>
          ＋ Learn a spell
        </button>
        {learned.length ? (
          <div className="lvlup-pool-chips asc-learned">
            {learned.map(([L, i, n]) => (
              <button
                key={`${L}-${i}`}
                type="button"
                className="lvlup-pool-chip on"
                onClick={() => forgetSpell(L, i)}
                title="Remove"
              >
                {`${n} ✕`}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </>
  );
});

// What this level still asks, before the Seal: a reminder, not a lock.
const StillOpen = observer(() => {
  const open = stillOpen();
  if (!open.length) return null;
  return (
    <div className="asc-open" role="note">
      <b>Still to choose</b>
      {open.map(t => (
        <span key={t}>{t}</span>
      ))}
      <small>You can ascend now and choose later on the sheet.</small>
    </div>
  );
});

const GiftsScene = observer(() => {
  const L = ASC.newLevel;
  const cls = ascCls(),
    CL = ascClassLevel(cls);
  const plan = giftPlan();
  const ri = raceInfo();
  const raceFeats = ri ? RACE_LIB.filter(e => raceEntryIsMine(e) && num(e.l || 1) <= num(S.level)) : [];
  const heading = isMulticlass() || cls !== S.classId ? `What You Gain as ${className(cls)} ${CL}` : undefined;
  return (
    <>
      <Head eyebrow="Gifts" title="What the Level Brings" lede="Tap a gift to add it to your Features." />
      <div className="asc-panel asc-gifts lvlup-sec-heritage">
        {levelUpGainView(L, plan, raceFeats, CL, heading, cls, ascSub())}
      </div>
      <StillOpen />
    </>
  );
});

const LedgerScene = observer(() => {
  // Answering the last question of a card must not make it vanish under the finger: the list is the one shown first.
  const [asks] = useState(asksNow);
  const b = ASC.before;
  if (!b) return null;
  const a = readout();
  const rows: [string, string, string][] = [];
  const add = (label: string, x: any, y: any, f: (v: any) => string = String) => {
    if (x !== y) rows.push([label, x == null ? '—' : f(x), y == null ? '—' : f(y)]);
  };
  add('Level', b.level, a.level);
  add('Proficiency Bonus', b.prof, a.prof, fmt);
  add('Max HP', b.hpMax, a.hpMax);
  add('Armor Class', b.ac, a.ac);
  add('Spell Save DC', b.dc, a.dc);
  add('Spell Attack', b.atk, a.atk, fmt);
  for (const [k, n] of ABILITIES) add(n, b.ab[k], a.ab[k]);
  for (const [k, n] of ABILITIES) add(`${n} save`, b.sv[k], a.sv[k], fmt);
  a.slots.forEach((n, i) => add(`${ORD[i + 1]}-level slots`, b.slots[i] || 0, n));
  const had = new Set(b.feats);
  const newFeats = a.feats.filter(t => !had.has(t));
  const newSpells = spellsLearned().map(x => x[2]);
  const c = CLASSES[S.classId];
  return (
    <>
      <div className="lvlup-crest asc-crest">
        <span className="lvlup-crest-glow" />
        <span className="lvlup-crest-ring" />
        {CLASS_ICON[S.classId] ? gi(CLASS_ICON[S.classId], 'lvlup-crest-icon', CLASS_COLOR[S.classId]) : null}
      </div>
      <Head eyebrow="Ascended" title={isMulticlass() ? classLine() : `${c?.name || ''} ${a.level}`.trim()} />
      <div className="asc-panel asc-ledger" id="ascLedger">
        <table>
          <tbody>
            {rows.map(([l, x, y]) => (
              <tr key={l}>
                <th>{l}</th>
                <td className="was">{x}</td>
                <td className="arrow">→</td>
                <td className="now">{y}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {newFeats.length ? (
          <div className="asc-ledger-list">
            <h4>New features</h4>
            <div className="lvlup-pool-chips">
              {newFeats.map(t => (
                <span key={t} className="lvlup-pool-chip on">
                  {t}
                </span>
              ))}
            </div>
          </div>
        ) : null}
        {newSpells.length ? (
          <div className="asc-ledger-list">
            <h4>New spells</h4>
            <div className="lvlup-pool-chips">
              {newSpells.map((t, i) => (
                <span key={`${t}-${i}`} className="lvlup-pool-chip on">
                  {t}
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </div>
      {asks.length ? (
        <div className="asc-panel asc-asks">
          <h4>Still to choose</h4>
          {asks.map((f, i) => (
            <div key={`${f.title}${i}`} className="asc-ask">
              <b>{f.title}</b>
              <FeatChoices f={f} />
            </div>
          ))}
        </div>
      ) : null}
      <div className="asc-final-btns">
        <button type="button" className="wiz-rail-nav" id="ascUndo" onClick={ascUndo}>
          ↶ Undo level-up
        </button>
        <button type="button" className="wiz-rail-nav primary" id="ascDone" onClick={ascDone}>
          Done ›
        </button>
      </div>
    </>
  );
});

const Rail = observer(() => {
  const last = ASC.stages.length - 1;
  return (
    <div className="wiz-rail-fixed asc-rail">
      <button
        type="button"
        className="wiz-rail-nav"
        id="ascBack"
        disabled={ASC.stage === 0}
        onClick={() => go(ASC.stage - 1)}
      >
        ‹ Back
      </button>
      <div className="wiz-rail-track">
        <div className="wiz-rail-fill" style={{ width: `${last ? (ASC.stage / last) * 100 : 100}%` }} />
        {ASC.stages.map((k, i) => (
          <div
            key={k}
            className={`wiz-rail-node ${i < ASC.stage ? 'done' : ''} ${i === ASC.stage ? 'current' : ''}`}
            onClick={() => go(i)}
          >
            {i < ASC.stage ? '✓' : STAGE_META[k].icon}
            <span className="rn-lbl">{STAGE_META[k].label}</span>
          </div>
        ))}
      </div>
      {ASC.stage === last ? (
        <button type="button" className="wiz-rail-nav primary" id="lvlupApply" onClick={seal}>
          {`⚜ Ascend to Level ${ASC.newLevel}`}
        </button>
      ) : (
        <button type="button" className="wiz-rail-nav primary" id="ascNext" onClick={() => go(ASC.stage + 1)}>
          Continue ›
        </button>
      )}
    </div>
  );
});

const Scene = observer(() => {
  const c = CLASSES[S.classId];
  if (!c)
    return (
      <Head
        eyebrow="Level Up"
        title="Not yet"
        lede="Choose a class on the Build tab first — Level Up needs to know your hit die and features."
      />
    );
  if (ASC.sealed) return <LedgerScene />;
  if (num(S.level) >= 20)
    return <Head eyebrow="Level Up" title="Level 20" lede="Already at level 20 — nowhere further to go." />;
  switch (ASC.stages[ASC.stage]) {
    case 'vitality':
      return <VitalityScene hd={(classDef(ASC.cls) || c).hd} />;
    case 'power':
      return <PowerScene />;
    case 'path':
      return <PathScene c={classDef(ASC.cls) || c} />;
    case 'arcana':
      return <ArcanaScene />;
    default:
      return <GiftsScene />;
  }
});

function abandon() {
  if (ASC.sealed) {
    ascDone();
    return;
  }
  if (!canAscend()) {
    ascCancel();
    return;
  }
  uiConfirm('Everything you picked since opening Level Up goes back as it was.', {
    title: 'Abandon this level-up?',
    ok: 'Abandon',
    cancel: 'Keep going',
    danger: true,
  }).then(ok => {
    if (ok) ascCancel();
  });
}

const AscensionShell = observer(() => {
  useEscape(true, () => {
    // A picker or dialog on top takes its own Escape; it is still in the DOM while this runs.
    if (!suggestOpen() && !dialogOpen() && !document.querySelector('.ui-dlg-bg')) abandon();
  });
  const c = CLASSES[S.classId];
  const accent = CLASS_COLOR[S.classId] || '#c9a227';
  const meta = ASC.stages[ASC.stage];
  const tag = ASC.sealed ? 'Ascended' : meta ? STAGE_META[meta].label : 'Level Up';
  const scRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scRef.current) wizTiltInit(scRef.current);
  }, []);
  return (
    <div
      className={`asc-shell open${ASC.sealed ? ' sealed' : ''}`}
      id="ascShell"
      role="dialog"
      aria-modal="true"
      style={{ '--lvlc': accent, '--wiz-tint': accent }}
    >
      <div className="wiz-backdrop">
        {c ? <div className="wiz-bd-layer on" style={{ backgroundImage: `url('${classArtSrc(S.classId)}')` }} /> : null}
      </div>
      <Embers />
      <div className="wiz-tint-layer" />
      <div className="wiz-vignette" />
      <div
        className="wiz-veil"
        ref={el => {
          veilEl = el;
        }}
      />
      <div className="wiz-topbar">
        <div className="wiz-tag">
          <span>{c ? ascHeadLine() : 'Level Up'}</span>
          {' · '}
          <b>{tag}</b>
        </div>
        {ASC.sealed ? null : (
          <button type="button" className="wiz-exit" id="ascExit" onClick={abandon}>
            ✕ Abandon
          </button>
        )}
      </div>
      <div className="wiz-scenewrap" ref={scRef}>
        <div key={ASC.sealed ? 'ledger' : ASC.stage} className={`wiz-scene asc-scene ${ASC.phase}`}>
          <Scene />
        </div>
      </div>
      {!ASC.sealed && canAscend() ? <Rail /> : null}
    </div>
  );
});

/** After "Done": a few seconds to take it all back. */
const UndoBar = observer(() => {
  const [, tick] = useState(0);
  const live = ASC.undoUntil > Date.now() && ASC.undoId === ROSTER.active && ascCanUndo();
  useEffect(() => {
    if (!ASC.undoUntil) return;
    const h = setTimeout(
      () => {
        ascUndoDismiss();
        tick(n => n + 1);
      },
      Math.max(0, ASC.undoUntil - Date.now()),
    );
    return () => clearTimeout(h);
  }, [ASC.undoUntil]);
  if (!live) return null;
  return createPortal(
    <div className="asc-undo-bar" id="ascUndoBar">
      <span>{`Level ${num(S.level)} sealed.`}</span>
      <button type="button" onClick={ascUndo}>
        Undo
      </button>
      <button type="button" className="asc-undo-x" title="Close" onClick={ascUndoDismiss}>
        ✕
      </button>
    </div>,
    document.body,
  );
});

/** Offered once after a reload that interrupted a level-up. */
const Recover = observer(() =>
  ASC.recover && !ui.levelUp
    ? createPortal(
        <div className="ui-dlg-bg open">
          <div className="ui-dlg" role="dialog" aria-modal="true">
            <h3>Unfinished level-up</h3>
            <p>
              Level Up was still open when the page closed. Carry on where you left off, or put the sheet back as it
              was?
            </p>
            <div className="ui-dlg-btns">
              <button type="button" className="ui-dlg-cancel" onClick={ascDiscard}>
                Put it back
              </button>
              <button type="button" className="ui-dlg-ok" onClick={ascResume}>
                Resume
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )
    : null,
);

export const LevelUp = observer(() => {
  useEffect(() => {
    ascCheckRecovery();
  }, []);
  return (
    <>
      {ui.levelUp ? createPortal(<AscensionShell />, document.body) : null}
      <UndoBar />
      <Recover />
    </>
  );
});
export { openLevelUp };
