import { observable } from 'mobx';
import { observer } from 'mobx-react-lite';
import { createPortal } from 'react-dom';
import { gi, useEscape } from '../../components/common';
import { Field, Pick } from '../../components/fields';
import { FeatField, suggestOpen } from '../../components/suggest';
import { asiLevels, CLASS_COLOR, CLASS_ICON, CLASSES, SUBCLASS_TYPE_LABEL } from '../../data/classes-races';
import { RACE_LIB } from '../../data/libraries';
import { spellSlug } from '../../data/spells';
import {
  applyBuild,
  asiEntry,
  editAsi,
  levelUpHitDieAvg,
  levelUpNewLevel,
  levelUpNextAsiNote,
  raceDisplayName,
  subclassLevel,
} from '../../rules/build';
import { subclassNamesForClass } from '../../rules/buildSub';
import { amod, raceInfo } from '../../rules/effects';
import { raceEntryIsMine } from '../../rules/features';
import {
  GRANT_SEP,
  grantedPlan,
  grantLibEntry,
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
import { showTab } from '../../store/roster';
import { S } from '../../store/state';
import { ui } from '../../store/ui';
import type { ClassDef, LibEntry } from '../../types';
import { fmt, num } from '../../util';
import { abilityOptions } from '../build/BuildPage';
export function levelUpHpLineView() {
  const c = CLASSES[S.classId];
  if (!c) return null;
  const hd = c.hd,
    avg = levelUpHitDieAvg(hd),
    conMod = amod('con');
  const roll = LVLUP.hpMode === 'roll' ? Math.max(1, Math.min(hd, num(LVLUP.hpRoll) || avg)) : avg;
  const gain = Math.max(1, roll + conMod);
  return (
    <>
      {`d${hd} ${roll} ${fmt(conMod)} CON = `}
      <b>{`+${gain} HP`}</b>
      {`   (max HP ${num(S.hpMax)} → ${num(S.hpMax) + gain})`}
    </>
  );
}
// The ASI/Feat choice, as two big tappable cards instead of a cramped native <select> — this is
// the actual decision the whole popup exists for, so it gets the most prominent, easiest-to-tap
// real estate. Still reads/writes straight through asiEntry/asiLinkedFeat/syncAsiFeat, exactly
// like the Build tab's own renderAsiCard — a Feat picked here is the same live-linked Features-tab
// entry, just wrapped in different markup.
export function levelUpAsiCardsView(newLevel: number) {
  const at = {
      L: newLevel,
    },
    e = asiEntry(at);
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
  const added = !!S.features.find(f => (f.source || {}).grantKey === key);
  const isCD = /\(Channel Divinity\)$/.test(ent.n);
  // Cards get laid out 2-up to cut down on scrolling; a pool picker's chip grid needs the full
  // width to stay readable, so its card spans both columns instead of getting squeezed to half.
  return (
    <div key={key} className={`lvlup-feat${ent.pickCap ? ' lvlup-feat-wide' : ''}`}>
      <div className="lvlup-feat-row">
        <div className="lvlup-feat-body">
          <b>{ent.n}</b>
          {isCD ? <span className="lvlup-cd-tag">⚡ New Channel Divinity option</span> : null}{' '}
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
export function levelUpGainView(newLevel: number, plan: any[], raceFeats: LibEntry[]) {
  const cards = plan.map(p => levelUpFeatCardView(p, newLevel));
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
      <h4>{`What You Gain at Level ${newLevel}`}</h4>
      {plan.length ? (
        <div className="lvlup-featgrp">{cards}</div>
      ) : (
        <p
          className="prep-note"
          style={{
            margin: '4px 0 10px',
          }}
        >
          No named class or subclass feature this level — HP only.
        </p>
      )}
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
const LevelUpBody = observer(() => {
  const c = CLASSES[S.classId];
  if (!c)
    return (
      <p
        className="prep-note"
        style={{
          margin: '0',
        }}
      >
        Choose a class on the Build tab first — Level Up needs to know your hit die and features.
      </p>
    );
  if (num(S.level) >= 20)
    return (
      <p
        className="prep-note"
        style={{
          margin: '0',
        }}
      >
        Already at level 20 — nowhere further to go.
      </p>
    );
  const newLevel = levelUpNewLevel();
  const hd = c.hd,
    avg = levelUpHitDieAvg(hd);
  const isAsiLevel = asiLevels(S.classId).includes(newLevel);
  const needSubclass = subclassLevel(S.classId) === newLevel && !S.subclass;
  // A pool umbrella (Eldritch Invocations, Combat Superiority, ...) only unlocks once (its own
  // `l`), but its pick cap keeps growing at later levels (e.g. Invocations at 5/7/9/12/15/18) —
  // resurface its card (picker included) at each of those growth levels too, not just the level
  // it first appeared, or the extra picks it allows would never get a place to be made.
  const plan = grantedPlan(newLevel).filter(p => {
    const capGrowth = p.ent.pickCap && p.ent.pickCap[newLevel] != null;
    if (p.lib === 'feature') return num(p.ent.l) === newLevel || capGrowth;
    if (p.lib === 'race') return num(p.ent.l ?? 1) === newLevel || capGrowth;
    return false;
  });
  const ri = raceInfo();
  const raceFeats = ri ? RACE_LIB.filter(e => raceEntryIsMine(e) && num(e.l || 1) <= num(S.level)) : [];
  const raceSlug = ri ? spellSlug(ri.r.name) : '';
  const accent = CLASS_COLOR[S.classId] || '#c9a227';
  return (
    <>
      <div className="lvlup-head">
        <div className="lvlup-crest">
          <span className="lvlup-crest-glow" />
          <span className="lvlup-crest-ring" />
          {CLASS_ICON[S.classId] ? gi(CLASS_ICON[S.classId], 'lvlup-crest-icon', accent) : null}
        </div>
        <div className="lvlup-h1">Level Up</div>
        <div className="lvlup-title">
          {`${c.name} `}
          <span className="lvlup-arrow">{`${num(S.level)} → ${newLevel}`}</span>
        </div>
        <div className="lvlup-links">
          <a
            className="sd-link"
            href={`https://dnd5e.wikidot.com/${spellSlug(c.name)}`}
            target="_blank"
            rel="noopener"
          >{`${c.name} ↗`}</a>
          {ri ? (
            <a
              className="sd-link"
              href={`https://dnd5e.wikidot.com/${raceSlug}`}
              target="_blank"
              rel="noopener"
            >{`${ri.r.name} ↗`}</a>
          ) : null}
        </div>
      </div>
      <div className="lvlup-sec">
        <h4>Hit Points</h4>
        <div className="lvlup-pills">
          <button
            type="button"
            className={`lvlup-pill ${LVLUP.hpMode === 'avg' ? 'on' : ''}`}
            onClick={() => setHpMode('avg')}
          >{`Take average (${avg})`}</button>
          <button
            type="button"
            className={`lvlup-pill ${LVLUP.hpMode === 'roll' ? 'on' : ''}`}
            onClick={() => setHpMode('roll')}
          >
            I rolled it
          </button>
        </div>
        {LVLUP.hpMode === 'roll' ? (
          <label
            className="fld"
            style={{
              marginTop: '8px',
              maxWidth: '160px',
            }}
          >
            <span>{`d${hd} roll`}</span>
            <Field
              type="number"
              id="lvlupRoll"
              min="1"
              max={hd}
              onText={v => {
                LVLUP.hpRoll = Math.max(1, Math.min(hd, num(v)));
              }}
              value={num(LVLUP.hpRoll) || avg}
            />
          </label>
        ) : null}
        <p className="lvlup-hpline" id="lvlupHpLine">
          {levelUpHpLineView()}
        </p>
      </div>
      <div className="lvlup-sec lvlup-sec-asi">
        {isAsiLevel ? (
          <>
            <h4>Choose your reward</h4>
            <div id="lvlupAsiRow">{levelUpAsiCardsView(newLevel)}</div>
          </>
        ) : (
          <p
            className="prep-note"
            style={{
              margin: '0',
            }}
          >{`No Ability Score Improvement or Feat at level ${newLevel} — HP only this time.${levelUpNextAsiNote(newLevel)}`}</p>
        )}
      </div>
      {needSubclass ? <div className="lvlup-sec lvlup-sec-subclass">{levelUpSubclassPickView(c)}</div> : null}
      <div className="lvlup-sec lvlup-sec-heritage">{levelUpGainView(newLevel, plan, raceFeats)}</div>
    </>
  );
});

// ---------- Level Up ----------
// A one-screen walkthrough for the moment "gain a level" actually happens. It reuses the Build tab's own ASI
// machinery, so a feat picked here is the same live-linked Features entry. Only the level number and HP total are
// held back until "Level Up" is pressed; everything above it just previews.
const LVLUP = observable({ hpMode: 'avg', hpRoll: null as number | null });
export function openLevelUp() {
  LVLUP.hpMode = 'avg';
  LVLUP.hpRoll = null;
  ui.levelUp = true;
}
const close = () => {
  ui.levelUp = false;
};
function setHpMode(mode: string) {
  LVLUP.hpMode = mode;
  if (mode === 'roll' && LVLUP.hpRoll == null) LVLUP.hpRoll = levelUpHitDieAvg(CLASSES[S.classId]?.hd || 8);
}
function pickSubclass(n: string) {
  S.subclass = n;
  S.subclassClassId = S.classId;
  applyBuild();
}
function addGranted(key: string) {
  const ent = grantLibEntry(key);
  if (!ent) return;
  const plan = grantedPlan(levelUpNewLevel()).find(p => p.key === key);
  quickAddFeature(
    ent,
    plan ? plan.source : { kind: 'class', classId: S.classId, className: CLASSES[S.classId]?.name },
    key,
    plan?.lib,
  );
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
function apply() {
  const c = CLASSES[S.classId];
  if (!c || num(S.level) >= 20) return;
  const avg = levelUpHitDieAvg(c.hd);
  const roll = LVLUP.hpMode === 'roll' ? Math.max(1, Math.min(c.hd, num(LVLUP.hpRoll) || avg)) : avg;
  const gain = Math.max(1, roll + amod('con'));
  S.level = levelUpNewLevel();
  S.hpMax = num(S.hpMax) + gain;
  S.hpCurrent = num(S.hpCurrent) + gain;
  close();
  applyBuild();
  showTab('overview');
}
const LevelUpDialog = observer(() => {
  useEscape(true, () => {
    if (!suggestOpen()) close();
  });
  const canApply = !!CLASSES[S.classId] && num(S.level) < 20;
  return (
    <div className="ui-dlg-bg lvlup-bg open" onClick={e => e.target === e.currentTarget && close()}>
      <div
        className="ui-dlg lvlup-modal"
        role="dialog"
        aria-modal="true"
        style={{ '--lvlc': CLASS_COLOR[S.classId] || '#c9a227' }}
      >
        <span className="lvlup-sparkle s1">✦</span>
        <span className="lvlup-sparkle s2">✧</span>
        <span className="lvlup-sparkle s3">✦</span>
        <span className="lvlup-sparkle s4">✧</span>
        <button type="button" className="tw-close" title="Close" onClick={close}>
          ✕
        </button>
        <div className="lvlup-body" id="lvlupBody">
          <LevelUpBody />
        </div>
        <p className="prep-note lvlup-note">
          ASI/Feat picks above save as you make them, same as the Build tab. Level and HP only apply when you press the
          button below.
        </p>
        <div className="ui-dlg-btns">
          <button
            type="button"
            className="ui-dlg-ok"
            id="lvlupApply"
            style={canApply ? undefined : { display: 'none' }}
            onClick={apply}
          >
            {canApply ? `Level Up to ${levelUpNewLevel()} →` : 'Level Up →'}
          </button>
        </div>
      </div>
    </div>
  );
});
export const LevelUp = observer(() => (ui.levelUp ? createPortal(<LevelUpDialog />, document.body) : null));
