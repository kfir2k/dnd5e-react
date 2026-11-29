import { observer } from 'mobx-react-lite';
import type { ReactNode } from 'react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { intersperse, replay } from '../../components/common';
import { Field, Pick } from '../../components/fields';
import { FeatField, SubclassField } from '../../components/suggest';
import {
  ABILITIES,
  asiLevels,
  CLASS_COLOR,
  CLASS_FLAVOR,
  CLASS_SCENES,
  CLASSES,
  classPowerBars,
  RACE_IMG,
  RACE_LOOKS,
  RACES,
} from '../../data/classes-races';
import { I18N } from '../../i18n/i18n';
import type { AsiRef, BuildField } from '../../rules/build';
import {
  abbr3,
  applyBuild,
  asiDone,
  asiEntry,
  asiLinkedFeat,
  asiSummary,
  BUILD_FIELDS,
  bcRulesLabel,
  bovHas,
  bovReset,
  bovSet,
  buildField,
  CLASS_ORDER,
  classArtSrc,
  editAsi,
  LOOK_OPTS,
  liveRaceChips,
  RACE_ORDER_BUILD,
  raceArtSrc,
  raceDisplayName,
  stepClass,
  stepRace,
  subclassLevel,
} from '../../rules/build';
import { subclassNamesForClass } from '../../rules/buildSub';
import { flexCount, raceInfo, racialBonus } from '../../rules/effects';
import { S } from '../../store/state';
import { ui } from '../../store/ui';
import { genId, num, srch } from '../../util';

/** Two stacked images: a new picture goes on the hidden one, then they swap. */
function Crossfade({ src, a, b }: { src: string; a: string; b: string }) {
  const [st, setSt] = useState({ a: src, b: '', front: 'a', src });
  if (src && src !== st.src) {
    // Nothing painted yet: the first picture needs no fade.
    if (!st.src) setSt({ a: src, b: '', front: 'a', src });
    else if (st.front === 'a') setSt({ ...st, b: src, front: 'b', src });
    else setSt({ ...st, a: src, front: 'a', src });
  }
  return (
    <>
      <img className={`bLayer ${a}${st.front === 'a' ? ' visible' : ''}`} id={a} alt="" src={st.a || undefined} />
      <img className={`bLayer ${b}${st.front === 'b' ? ' visible' : ''}`} id={b} alt="" src={st.b || undefined} />
    </>
  );
}
/** A burst of the class colour when the class (not just its picture) changes. */
const ClassFlash = observer(() => {
  const ref = useRef<HTMLDivElement>(null);
  const prev = useRef(S.classId);
  const id = S.classId;
  useEffect(() => {
    if (prev.current && id && prev.current !== id) replay(ref.current, 'pulse');
    prev.current = id;
  }, [id]);
  return <div className="bFlash" id="bFlash" ref={ref} style={{ '--c': CLASS_COLOR[id] || '#c9a227' }} />;
});
/** The swatches on a Build banner: one small picture per option, the current one ringed. */
const LookPicker = observer(({ kind }: { kind: 'cls' | 'race' }) => {
  const id = kind === 'cls' ? S.classId : S.raceId;
  const has = kind === 'cls' ? CLASS_SCENES.includes(id) : RACE_LOOKS.includes(RACE_IMG[id]);
  const cur = S.art?.[kind] || '';
  return (
    <div className="bLook" id={kind === 'cls' ? 'bClassLook' : 'bRaceLook'} data-look={kind} hidden={!has}>
      {has
        ? LOOK_OPTS[kind].map(([v, t]) => (
            <button
              key={v}
              type="button"
              className={`bLookBtn ${kind === 'race' ? 'bLookRace' : ''} ${v === cur ? 'on' : ''}`}
              onClick={() => {
                S.art = { ...S.art, [kind]: v };
              }}
              title={t}
              aria-label={t}
              aria-pressed={v === cur}
              style={{ backgroundImage: `url('${kind === 'cls' ? classArtSrc(id, v) : raceArtSrc(id, v)}')` }}
            />
          ))
        : null}
    </div>
  );
});
function setLevel(v: number) {
  S.level = Math.max(1, Math.min(20, v));
  applyBuild();
}
function openPicker(id: 'classPicker' | 'racePicker', open: boolean) {
  ui[id] = open;
  if (id === 'racePicker' && !open) ui.raceFilter = '';
  if (open)
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
}
const ClassRail = observer(() => (
  <>
    {CLASS_ORDER.map(id => (
      <div
        key={id}
        className={`bRailItem${id === S.classId ? ' active' : ''}`}
        style={{ '--c': CLASS_COLOR[id] }}
        onClick={() => {
          if (id !== S.classId) {
            S.classId = id;
            applyBuild();
          }
          openPicker('classPicker', false);
        }}
      >
        <div className="bThumb" style={{ backgroundImage: `url(class-art/${id}-portrait.jpg)` }} />
        <span className="bLabel">{CLASSES[id].name}</span>
      </div>
    ))}
  </>
));
// 46 heritages are too many for one scroll row: grouped (RACES already carries the grouping), and a group label
// with nothing left under it after filtering is hidden too.
const RaceRail = observer(() => {
  const q = ui.raceFilter.trim().toLowerCase();
  const hit = (id: string) => !q || srch(RACES[id].name).includes(q);
  return (
    <>
      {RACE_ORDER_BUILD.map((id, i) => {
        const grp = RACES[id].group;
        const first = i === 0 || RACES[RACE_ORDER_BUILD[i - 1]].group !== grp;
        return (
          <Fragment key={id}>
            {first ? (
              <span className="bRailGroupLabel" hidden={!RACE_ORDER_BUILD.some(x => RACES[x].group === grp && hit(x))}>
                {grp}
              </span>
            ) : null}
            <div
              className={`bRailItem${id === S.raceId ? ' active' : ''}`}
              hidden={!hit(id)}
              onClick={() => {
                if (id !== S.raceId) {
                  S.raceId = id;
                  S.subraceId = '';
                  S.flexBonus = ['', ''];
                  applyBuild();
                }
                openPicker('racePicker', false);
              }}
            >
              <div className="bThumb bThumbSm" style={{ backgroundImage: `url(race-art/${RACE_IMG[id]}.jpg)` }} />
              <span className="bLabel bLabelSm">{RACES[id].name}</span>
            </div>
          </Fragment>
        );
      })}
    </>
  );
});
function pickSubrace(id: string) {
  S.subraceId = id;
  S.flexBonus = ['', ''];
  applyBuild();
}
function pickFlex(i: number, k: string) {
  S.flexBonus[i] = k;
  applyBuild();
}
const HeritagePicks = observer(() => {
  const r = RACES[S.raceId];
  // Hidden while the ability bonuses are set by hand in Customize — the pills would still light up but change
  // nothing, since racialBonus() reads the override instead.
  const n = bovHas('raceBonus') ? 0 : flexCount();
  const motm = r && r.motm;
  const ri = raceInfo();
  // can't pick an ability with a fixed racial bonus, or the same ability twice
  const fixed = (k: string) =>
    motm || !ri ? false : ((ri.r.bonus && ri.r.bonus[k]) || 0) + ((ri.sub && ri.sub.bonus && ri.sub.bonus[k]) || 0) > 0;
  return (
    <>
      <div className="fld" id="subraceFld" style={r?.subs ? undefined : { display: 'none' }}>
        <span>Subrace</span>
        <div className="bPillRow" id="subracePills">
          {r?.subs
            ? Object.entries(r.subs).map(([id, s]) => (
                <button
                  key={id}
                  type="button"
                  className={`bPill ${id === S.subraceId ? 'active' : ''}`}
                  onClick={() => pickSubrace(id)}
                >
                  {s.name}
                </button>
              ))
            : null}
        </div>
      </div>
      <div className="fld flex-fld" id="flexFld" style={n > 0 ? undefined : { display: 'none' }}>
        <span id="flexLbl">
          {motm
            ? 'Flexible Bonus — +2 to one ability, +1 to another'
            : 'Flexible Bonus — +1 to two different abilities'}
        </span>
        <div className="bPillRow" id="flexPills">
          {Array.from(
            {
              length: n,
            },
            (_, i) => {
              const label = motm ? (i === 0 ? '+2 to' : '+1 to') : '+1 (choice ' + (i + 1) + ')';
              return (
                <div key={i} className="bFlexGroup">
                  <span className="bFlexGroupLbl">{label}</span>
                  {ABILITIES.filter(([k]) => !fixed(k) && S.flexBonus[1 - i] !== k).map(([k, l]) => (
                    <button
                      key={k}
                      type="button"
                      className={`bPill ${S.flexBonus[i] === k ? 'active' : ''}`}
                      onClick={() => pickFlex(i, k)}
                      title={l}
                    >
                      {abbr3(k)}
                    </button>
                  ))}
                </div>
              );
            },
          )}
        </div>
      </div>
    </>
  );
});
// The build summary line. Each derived value reads from the sheet (so an override shows *your* number) and is
// marked ✎ when you've taken it over.
const BuildNote = observer(() => {
  const mark = (key: string) => (bovHas(key) ? '✎' : '');
  const val = (key: string) => {
    const f = buildField(key)!;
    return f.show(f.get());
  };
  const c = CLASSES[S.classId],
    notes: ReactNode[] = [];
  // The sentence is assembled here from fixed English words, so each goes through I18N.t (the
  // identity in English; the Hebrew overlay can't match a line built from this many parts).
  const T = I18N.t;
  // Every piece sits in its own <bdi> (no visible change in English): in Hebrew the line mixes
  // Hebrew words with English names and "30 ft."-style values, and one long text node of that
  // comes out scrambled; isolated pieces each keep their own order inside a right-to-left line.
  const B = (s: string, i: number = 0) => <bdi key={i}>{s}</bdi>;
  if (c) {
    const bits = [
      `${T('proficiency')} ${val('profBonus')}${mark('profBonus')}`,
      `${T('hit dice')} ${val('hdTotal')}${mark('hdTotal')}`,
      `${val('saves')}${mark('saves')}`,
    ];
    // Mentioned for a non-casting class too once you've set slots or an ability yourself.
    if (c.cast || bovHas('slots') || bovHas('spellAbility'))
      bits.push(
        `${T(c.name === 'Warlock' ? 'pact magic slots set' : 'spell slots set')} (${T(val('spellAbility'))}${mark('spellAbility')})${mark('slots')}`,
      );
    notes.push(
      <>
        {B((val('classLevel') || c.name + ' ' + S.level) + mark('classLevel'))}
        {': '}
        {intersperse(bits.map(B), ', ')}
      </>,
    );
  }
  const ri = raceInfo();
  if (ri) {
    const bs = ABILITIES.filter(([k]) => racialBonus(k) > 0).map(([k]) => `+${racialBonus(k)} ${abbr3(k)}`);
    const dv = val('vision');
    const parts = [`${T(val('speed'))}${mark('speed')}${ri.r.move ? ' (' + ri.r.move + ')' : ''}`];
    if (dv && dv !== 'None') parts.push(`${T('darkvision')} ${T(dv)}${mark('vision')}`);
    notes.push(
      <>
        {B((val('race') || raceDisplayName()) + mark('race'))}
        {': '}
        {intersperse(parts.map(B), ', ')}
        {bs.length ? (
          <>
            {', '}
            {intersperse(bs.map(B), ' ')}
          </>
        ) : null}
        {flexCount() > 0 && S.flexBonus.filter(Boolean).length < flexCount() ? (
          <>
            {' — '}
            {B(T('pick your bonus abilities above!'))}
          </>
        ) : null}
      </>,
    );
  }

  return (
    <>
      {notes.length
        ? intersperse(notes, '  ·  ')
        : 'Choose a class and level to auto-set proficiency, hit dice, saving throws and spell slots. Choose a race for speed and ability bonuses.'}
    </>
  );
});

// ---------- Build ▸ Customize ----------
// One row per BUILD_FIELDS entry: the live value as an editor, the rules value beside it as a greyed reference,
// and ↺ to hand the field back to the class/race defaults.
function setOverride(k: string, v: unknown) {
  bovSet(k, v);
  applyBuild();
}
function toggleSaveOverride(k: string, ab: string) {
  const cur: string[] = buildField(k)!.get();
  setOverride(k, cur.includes(ab) ? cur.filter(x => x !== ab) : [...cur, ab]);
}
function toggleAbilityOverride(k: string, ab: string) {
  setOverride(k, buildField(k)!.get() === ab ? '' : ab);
}
function setSlotOverride(k: string, i: number, v: string) {
  const next = buildField(k)!.get();
  next[i] = Math.max(0, Math.min(9, num(v)));
  setOverride(k, next);
}
function setBonusOverride(k: string, ab: string, v: string) {
  const next = buildField(k)!.get();
  next[ab] = Math.max(-5, Math.min(10, num(v)));
  setOverride(k, next);
}
function resetOverride(k: string) {
  bovReset(k);
  applyBuild();
}
function setAutoGrant(on: boolean) {
  S.autoGrant = on;
  // Turning it off doesn't rip anything out — granted cards just stop being managed.
  if (!on) for (const f of S.features) if (f.source) delete f.source.grantKey;
  applyBuild();
}
function bcEditor(f: BuildField) {
  const v = f.get(),
    k = f.key;
  if (f.type === 'abset') {
    const on = Array.isArray(v) ? v : [];
    return (
      <div className="bPillRow">
        {ABILITIES.map(([a, label]) => (
          <button
            key={a}
            type="button"
            className={`bPill ${on.includes(a) ? 'active' : ''}`}
            onClick={() => toggleSaveOverride(k, a)}
            title={label}
          >
            {abbr3(a)}
          </button>
        ))}
      </div>
    );
  }
  if (f.type === 'ability') {
    return (
      <div className="bPillRow">
        {ABILITIES.map(([a, label]) => (
          <button
            key={a}
            type="button"
            className={`bPill ${v === a ? 'active' : ''}`}
            onClick={() => toggleAbilityOverride(k, a)}
            title={label}
          >
            {abbr3(a)}
          </button>
        ))}
      </div>
    );
  }
  if (f.type === 'slots') {
    const on = Array.isArray(v) ? v : [];
    return (
      <div className="bcSlots">
        {Array.from(
          {
            length: 9,
          },
          (_, i) => (
            <label key={i} className="bcSlot">
              <span>{`L${i + 1}`}</span>
              <Field type="number" min="0" max="9" onCommit={v => setSlotOverride(k, i, v)} value={num(on[i])} />
            </label>
          ),
        )}
      </div>
    );
  }
  if (f.type === 'abmap') {
    const m = v || {};
    return (
      <div className="bcSlots">
        {ABILITIES.map(([a, label]) => (
          <label key={a} className="bcSlot" title={label}>
            <span>{abbr3(a)}</span>
            <Field type="number" min="-5" max="10" onCommit={v => setBonusOverride(k, a, v)} value={num(m[a])} />
          </label>
        ))}
      </div>
    );
  }
  const type = f.type === 'num' ? 'number' : 'text';
  return <Field className="bcIn" type={type} onCommit={v => setOverride(k, v)} value={v} />;
}
const Customize = observer(() => {
  if (!S.buildCustomOpen) return null;
  const rows = BUILD_FIELDS.filter(f => f.avail());
  if (!rows.length)
    return (
      <p className="prep-note" style={{ margin: '0' }}>
        Pick a class or heritage above and its defaults show up here, ready to be overridden.
      </p>
    );
  return (
    <>
      {rows.map(f => {
        const on = bovHas(f.key);
        return (
          <div key={f.key} className={`bcRow ${on ? 'on' : ''}`}>
            <div className="bcTop">
              <span className="bcLbl">{f.label}</span>
              {on ? <span className="bcTag">custom</span> : null}
              <span className="bcRules" title="What the class/heritage rules give you">
                {bcRulesLabel(f)}
              </span>
              {on ? (
                <button
                  type="button"
                  className="bcReset"
                  onClick={() => resetOverride(f.key)}
                  title="Drop your version and follow the rules value again"
                >
                  ↺
                </button>
              ) : null}
            </div>
            {bcEditor(f)}
            {f.hint ? <div className="bcHint">{f.hint}</div> : null}
          </div>
        );
      })}
      <label className="bcAuto">
        <input
          type="checkbox"
          id="bcAutoGrant"
          checked={!!S.autoGrant}
          onChange={e => setAutoGrant(e.currentTarget.checked)}
        />
        <span>
          <b>Auto-add features</b>
          {
            " — grant the class, subclass, heritage and background features you qualify for, on the Features tab. They stay fully editable; the ones you've edited are kept even if you change your mind later."
          }
        </span>
      </label>
    </>
  );
});

// ---------- ASI / Feat cards ----------
// One card per choice: a level slot (ref {L}) or a bonus pick (ref {id}). A feat picked here is mirrored 1:1 into
// a real S.features entry, which is the single source of truth from then on.
export const abilityOptions = (
  <>
    <option value="">— pick —</option>
    {ABILITIES.map(([k, l]) => (
      <option key={k} value={k}>
        {l}
      </option>
    ))}
  </>
);
const AsiCard = observer(({ at, head, trail }: { at: AsiRef; head: ReactNode; trail?: ReactNode }) => {
  const e = asiEntry(at);
  const done = asiDone(at);
  const seg = (val: string, label: string) => (
    <button
      type="button"
      className={`asi-seg-btn ${e.choice === val ? 'on' : ''}`}
      onClick={() => {
        const x = editAsi(at);
        x.choice = x.choice === val ? '' : val;
      }}
      aria-pressed={e.choice === val}
    >
      {label}
    </button>
  );
  return (
    <div className={`asi-card ${done ? 'done' : 'pending'}`}>
      <div className="asi-card-top">
        {head}
        {trail}
      </div>
      <div className="asi-card-sum">{`${done ? '✓ ' : ''}${asiSummary(at)}`}</div>
      <div className="asi-seg" role="group" aria-label="Ability increase or feat">
        {seg('asi', '⚔ Ability +2')}
        {seg('feat', '✨ Feat')}
      </div>
      {e.choice === 'asi' ? (
        <>
          <div className="asi-card-abs">
            <Pick
              className="asi-ab-sel"
              onPick={v => {
                editAsi(at).a = v;
              }}
              aria-label="First +1"
              value={e.a}
            >
              {abilityOptions}
            </Pick>
            <span className="asi-plus">+</span>
            <Pick
              className="asi-ab-sel"
              onPick={v => {
                editAsi(at).b = v;
              }}
              aria-label="Second +1"
              value={e.b}
            >
              {abilityOptions}
            </Pick>
          </div>
          <div className="asi-card-hint">Same ability twice = +2 to it</div>
        </>
      ) : null}
      {e.choice === 'feat' ? <FeatField at={at} /> : null}
    </div>
  );
});
function addBonusPick() {
  S.asiExtra.push({ id: genId('x'), choice: '', a: '', b: '', feat: '', label: '' });
  requestAnimationFrame(() => {
    const labels = document.querySelectorAll<HTMLInputElement>('#asiList .asi-bonus-label');
    labels[labels.length - 1]?.focus();
  });
}
function removeBonusPick(id: string) {
  // The feat this pick created stays on the Features tab, just unlinked.
  const linked = asiLinkedFeat({ id });
  if (linked) delete linked.source!.asiExtraId;
  S.asiExtra = S.asiExtra.filter(x => x.id !== id);
}
const AsiPanel = observer(() => {
  const all = asiLevels(S.classId);
  const lvls = all.filter(L => L <= num(S.level));
  if (!S.classId && !S.asiExtra.length) return null;
  const refs: AsiRef[] = [...lvls.map(L => ({ L })), ...S.asiExtra.map(e => ({ id: e.id }))];
  const open = refs.filter(r => !asiDone(r)).length;
  const next = all.filter(L => L > num(S.level));
  return (
    <div className="panel" id="asiPanel">
      <h2>
        <span>
          {'Level-Up Choices '}
          <small className="asi-h-sub">{'ASI & Feats'}</small>
        </span>
        <span className="asi-pending" id="asiPending" hidden={!open}>
          {open ? `${open} to choose` : ''}
        </span>
      </h2>
      <p className="asi-intro">
        {
          'At each of these levels, raise your ability scores by 2 in total (+2 to one, or +1 to two) or take a feat instead. The bonuses are added to your scores automatically. '
        }
        <span className="asi-next" id="asiNext">
          {S.classId
            ? (next.length ? `Next at level ${next.join(' · ')}` : 'No more ASI levels ahead') +
              (lvls.length ? '' : ' — none earned yet.')
            : ''}
        </span>
      </p>
      <div id="asiList">
        <div className="asi-grid">
          {lvls.map(L => (
            <AsiCard key={L} at={{ L }} head={<span className="asi-lv-badge">{`Level ${L}`}</span>} />
          ))}
          {S.asiExtra.map(e => (
            <AsiCard
              key={e.id}
              at={{ id: e.id }}
              head={
                <Field
                  type="text"
                  className="asi-bonus-label"
                  onText={v => {
                    e.label = v;
                  }}
                  placeholder="Bonus pick — e.g. DM boon"
                  aria-label="Bonus pick name"
                  value={e.label || ''}
                />
              }
              trail={
                <button
                  type="button"
                  className="del-btn"
                  onClick={() => removeBonusPick(e.id!)}
                  title="Remove this bonus pick"
                >
                  ✕
                </button>
              }
            />
          ))}
          <button type="button" className="asi-add-card" id="asiBonusAdd" onClick={addBonusPick}>
            <b>+ Bonus pick</b>
            <small>A DM boon, epic boon or other extra ASI/feat</small>
          </button>
        </div>
      </div>
    </div>
  );
});
export const BuildPage = observer(() => {
  const c = CLASSES[S.classId];
  const ri = raceInfo();
  const accent = CLASS_COLOR[S.classId] || '#c9a227';
  const lvl = Math.max(1, Math.min(20, num(S.level) || 1));
  const tier = Math.min(5, Math.ceil(lvl / 4));
  const bars = c ? classPowerBars(S.classId) : null;
  const need = c ? subclassLevel(S.classId) : 0;
  const subPlaceholder = c
    ? subclassNamesForClass(S.classId).length
      ? `Tap to choose — ${c.name} picks at level ${need}`
      : 'Tap to type your own'
    : 'Pick a class first';
  return (
    <>
      <div className="panel build-panel" id="buildPanel" style={{ '--accent': accent, '--accent-dim': `${accent}30` }}>
        <div className="bCards">
          <section className={`bCard${c ? '' : ' empty'}`} id="bHero">
            <div className="bArt">
              <Crossfade src={c ? classArtSrc(S.classId) : ''} a="bBgA" b="bBgB" />
              <div className="bScrim" />
              <ClassFlash />
              <LookPicker kind="cls" />
              <div className="bArrows">
                <button
                  className="bArrow"
                  id="classPrevBtn"
                  onClick={() => stepClass(-1)}
                  type="button"
                  aria-label="Previous class"
                >
                  ‹
                </button>
                <button
                  className="bArrow"
                  id="classNextBtn"
                  onClick={() => stepClass(1)}
                  type="button"
                  aria-label="Next class"
                >
                  ›
                </button>
              </div>
              <div className="bArtCap">
                <div className="bEyebrow" id="bEyebrow">
                  {c ? `Level ${num(S.level) || 1}` : 'Choose your class'}
                </div>
                <h2 className="bName" id="bName">
                  {c ? c.name + (S.subclass ? ' — ' + S.subclass : '') : '—'}
                </h2>
              </div>
            </div>
            <div className="bBody">
              <div className="bMeta">
                <div className="bLevelStars" id="bLevelStars">
                  {c ? `Lv ${lvl} ${'★'.repeat(tier)}${'☆'.repeat(5 - tier)}` : ''}
                </div>
                <div className="bStatBars" id="bStatBars">
                  {bars?.map(b => (
                    <div key={b.label} className="bStatBar">
                      <span className="bStatBarLbl">{b.label}</span>
                      <span className="bStatBarTrack">
                        <span className="bStatBarFill" style={{ width: `${b.pct}%` }} />
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <p className="bFlavor" id="bFlavor">
                {c ? CLASS_FLAVOR[S.classId] || '' : 'Pick a class from the roster to see how they fight.'}
              </p>
              <div className="bFields">
                <label className="fld bFld bFldLvl" htmlFor="levelIn">
                  <span>Level</span>{' '}
                  <span className="bStepper">
                    <button
                      type="button"
                      className="bStep"
                      onClick={() => setLevel(num(S.level) - 1)}
                      aria-label="Level down"
                    >
                      −
                    </button>
                    <Field
                      type="number"
                      id="levelIn"
                      min="1"
                      max="20"
                      value={S.level || 1}
                      onCommit={v => setLevel(num(v) || 1)}
                    />
                    <button
                      type="button"
                      className="bStep"
                      onClick={() => setLevel(num(S.level) + 1)}
                      aria-label="Level up"
                    >
                      +
                    </button>
                  </span>
                </label>
                <label className="fld bFld sug-wrap">
                  <span>
                    {c && S.subclass && num(S.level) < need ? `Subclass (normally level ${need})` : 'Subclass'}
                  </span>
                  <SubclassField id="subclassIn" placeholder={subPlaceholder} />
                </label>
              </div>
              <button
                type="button"
                className="bChangeBtn"
                aria-controls="classPicker"
                aria-expanded={ui.classPicker}
                onClick={() => openPicker('classPicker', !ui.classPicker)}
              >
                {'⇄ '}
                <span>{c ? 'Change class' : 'Choose a class'}</span>
              </button>
            </div>
          </section>
          <div className="bPicker bPickerClass" id="classPicker" hidden={!ui.classPicker}>
            <div className="bPickerHead">
              <span>Choose a class</span>
              <button
                type="button"
                className="bPickerClose"
                onClick={() => openPicker('classPicker', false)}
                aria-label="Close class list"
              >
                ✕
              </button>
            </div>
            <div className="bRail" id="classRail">
              <ClassRail />
            </div>
          </div>
          <section className={`bCard bCardRace${ri ? '' : ' empty'}`} id="bHeroMini">
            <div className="bArt">
              <Crossfade src={ri ? raceArtSrc(S.raceId) : ''} a="bMbgA" b="bMbgB" />
              <div className="bMiniPortraitWrap">
                <Crossfade src={ri ? raceArtSrc(S.raceId) : ''} a="bMportA" b="bMportB" />
              </div>
              <div className="bScrim" />
              <LookPicker kind="race" />
              <div className="bArrows">
                <button
                  className="bArrow"
                  id="racePrevBtn"
                  onClick={() => stepRace(-1)}
                  type="button"
                  aria-label="Previous heritage"
                >
                  ‹
                </button>
                <button
                  className="bArrow"
                  id="raceNextBtn"
                  onClick={() => stepRace(1)}
                  type="button"
                  aria-label="Next heritage"
                >
                  ›
                </button>
              </div>
              <div className="bArtCap">
                <div className="bEyebrow">Heritage</div>
                <h2 className="bName" id="bRaceName">
                  {ri ? (ri.sub && ri.sub.name) || ri.r.name : '—'}
                </h2>
              </div>
            </div>
            <div className="bBody">
              <div className="bChipRow" id="bRaceChips">
                {ri
                  ? liveRaceChips().map(t => (
                      <span key={t} className="bChip">
                        {t}
                      </span>
                    ))
                  : null}
              </div>
              <HeritagePicks />
              <button
                type="button"
                className="bChangeBtn"
                aria-controls="racePicker"
                aria-expanded={ui.racePicker}
                onClick={() => openPicker('racePicker', !ui.racePicker)}
              >
                {'⇄ '}
                <span>{ri ? 'Change heritage' : 'Choose a heritage'}</span>
              </button>
            </div>
          </section>
          <div className="bPicker bPickerRace" id="racePicker" hidden={!ui.racePicker}>
            <div className="bPickerHead">
              <span>Choose a heritage</span>
              <Field
                type="text"
                className="bPickerFilter"
                id="racePickFilter"
                placeholder="Filter heritages…"
                autoComplete="off"
                value={ui.raceFilter}
                onText={v => {
                  ui.raceFilter = v;
                }}
              />
              <button
                type="button"
                className="bPickerClose"
                onClick={() => openPicker('racePicker', false)}
                aria-label="Close heritage list"
              >
                ✕
              </button>
            </div>
            <div className="bRail" id="raceRail">
              <RaceRail />
            </div>
          </div>
        </div>
        <p className="prep-note" id="buildNote">
          <BuildNote />
        </p>
        <div className="bCustom">
          <button
            type="button"
            className={`bCustomBtn${S.buildCustomOpen ? ' on' : ''}`}
            id="buildCustomBtn"
            title="Override any of the values your class and heritage set — they stop being overwritten once you do"
            onClick={() => {
              S.buildCustomOpen = !S.buildCustomOpen;
            }}
          >
            {S.buildCustomOpen ? '✕ Done customizing' : '✎ Customize defaults'}
          </button>
          <div className="bCustomBody" id="buildCustomBody" style={S.buildCustomOpen ? undefined : { display: 'none' }}>
            <Customize />
          </div>
        </div>
      </div>
      <AsiPanel />
    </>
  );
});
