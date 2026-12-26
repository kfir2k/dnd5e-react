import { observable } from 'mobx';
import { observer } from 'mobx-react-lite';
import type { ReactNode } from 'react';
import { Children, Fragment, useRef, useState } from 'react';
import { CLASSIC, pick } from '../../app/look';
import { CloseX, gi, intersperse, Modal } from '../../components/common';
import { Field, Pick } from '../../components/fields';
import { AB_COLOR, AB_ICON } from '../../components/glyphs';
import { slideMark, useUnfold } from '../../components/opening';
import {
  ABILITIES,
  CLASS_COLOR,
  CLASS_ICON,
  CLASS_SKILL_CHOICES,
  CLASSES,
  MC_PROFS,
  SKILLS,
} from '../../data/classes-races';
import { ARMORS } from '../../data/equipment';
import { RACE_LIB, RACE_SKILL_CHOICES } from '../../data/libraries';
import { bovClaim } from '../../rules/build';
import { className, extraClasses, extraEntry } from '../../rules/classes';
import { STATE_CHECK_FX, STATE_PRESETS, statePresetFor } from '../../rules/conditions';
import {
  allFx,
  fxLive,
  fxNotes,
  fxSaveBonuses,
  fxSaveNotes,
  fxSkillGrant,
  fxVal,
  noteBadge,
  raceInfo,
  tempAbilityDelta,
  xSkills,
} from '../../rules/effects';
import { heritageHas } from '../../rules/grants';
import { calc } from '../../rules/hud';
import {
  saveTotal,
  skillTotal,
  TM_KINDS,
  TM_PRESETS,
  tmAll,
  tmFlat,
  tmFor,
  tmList,
  tmTargetLabel,
  tmTone,
  tmValText,
} from '../../rules/tempMods';
import { S } from '../../store/state';
import { ui } from '../../store/ui';
import type { SkillChoice, TempMod } from '../../types';
import { fmt, genId } from '../../util';
import { SkillList, SkillTiles } from './SkillViews';
import { SkillWheel } from './SkillWheel';
import { sharedNumber } from './skillFacts';
// Saving throws as six ability tiles — same elemental icon + color language as the ability
// cards, so a save reads as "that ability, defending". The whole tile is the tap target.
// Rendered into both the Skills tab's full list and Overview's compact mirror — same tiles, same
// data-save/data-savebonus wiring, two homes (see combatHudView for the same pattern on Combat).
// Terse ★ advantage-on-save reminder for a save tile — same tap-to-reveal pattern as
// skillBadgesView below, but for {t:'savenote'} effects (e.g. Rage: advantage on STR saves
// while raging). There's no "already counted" math to show (advantage isn't a number), so the
// badge is just the source + condition, unlike skill notes' noteBadge().
export function saveBadgesView(k: string) {
  const bonus = fxSaveBonuses(k).map((x, ix) => (
    <span key={`b${ix}`} className="sk-fx perm">
      {`✦ ${x.src}`}
      <b>{fmt(fxVal(x))}</b>
      <span className="sk-tip">Always active — already counted in the bonus</span>
    </span>
  ));
  const notes = fxSaveNotes(k).map((n, ix) => {
    const tip = n.cond ? (
      <span key="tip" className="sk-tip">
        {n.cond}
      </span>
    ) : null;
    const active = fxLive(n),
      dis = n.kind === 'dis';
    return (
      <span
        key={ix}
        className={`sk-fx${active ? ' active' : ''}${dis ? ' dis' : ''}`}
        title={active ? 'This condition is active right now' : ''}
      >
        {`★ ${n.src}`}
        <b>{dis ? 'dis' : 'adv'}</b>
        {tip}
      </span>
    );
  });
  return [...bonus, ...notes];
}
export const SaveTiles = observer(() => (
  <>
    {ABILITIES.map(([k, label]) => {
      const srcs = allFx()
        .filter(x => x.t === 'save' && x.ab === k)
        .map(x => x.src);
      const granted = srcs.length > 0 && !S.saveProf[k];
      const cls = S.saveProf[k] ? 'on' : granted ? 'grant' : '';
      const tag = S.saveProf[k] ? 'proficient' : granted ? `✦ ${srcs.join(', ')}` : '\u00a0';
      const badges = saveBadgesView(k);
      const tmL = tmFor('save', k);
      const tmOwn = tmL.filter(m => m.to === 'save:' + k);
      const tmF = tmFlat(tmL);
      const tone = tmF < 0 ? ' tm-down' : tmF > 0 ? ' tm-up' : '';
      return (
        <button
          key={k}
          className={`save-tile ${cls}${tone}`}
          onClick={e => toggleSave(e, k)}
          style={{ '--ab-color': AB_COLOR[k], '--ab-glow': `${AB_COLOR[k]}40` }}
          title={
            granted ? `Proficiency granted by: ${srcs.join(', ')} — already counted` : 'Tap to toggle save proficiency'
          }
        >
          <span className="save-icon">{gi(AB_ICON[k])}</span>
          <span className="save-name">{label}</span>
          <span className="save-bonus">{fmt(saveTotal(k))}</span>
          <span className="save-tag">{tag}</span>
          {badges.length ? <span className="save-fx-row">{badges}</span> : null}
          {tmOwn.length ? <span className="save-tm-row">{tmOwn.map(tmBadgeView)}</span> : null}
        </button>
      );
    })}
  </>
));
const SharedNote = observer(() => {
  const src = CLASSIC ? '' : sharedNumber();
  return src ? (
    <span className="sk-shared">
      <b>{`★ ${src}`}</b> <span>the number after a ★ counts it in</span>
    </span>
  ) : null;
});
const EverySaveLine = observer(() => {
  const list = tmAll().filter(m => m.to === 'saves' || m.to === 'all');
  return list.length ? (
    <>
      <span className="tm-line-lbl">Every save</span>
      {list.map(tmBadgeView)}
    </>
  ) : null;
});
const EveryCheckLine = observer(() => {
  const list = tmAll().filter(m => m.to === 'checks' || m.to === 'all');
  return list.length ? (
    <>
      <span className="tm-line-lbl">Every ability check</span>
      {list.map(tmBadgeView)}
    </>
  ) : null;
});
function toggleSave(e: React.MouseEvent, k: string) {
  // A ★ advantage badge lives inside the tile (the whole tile is otherwise the tap target for
  // proficiency) — tapping the badge opens its tooltip instead of toggling proficiency.
  if ((e.target as Element).closest('.sk-fx')) return;
  S.saveProf[k] = !S.saveProf[k];
  // Toggling a save by hand takes the field over from the class default (↺ in Build ▸ Customize hands it back).
  bovClaim('saves');
}
export function cycleSkill(k: string) {
  S.skills[k] = (S.skills[k] + 1) % 3;
}
// Terse feature badges for a skill — permanent grants (✦, green) and situational reminders
// (★, gold, tap to unfold the "when" condition). Shared by the Skills tab's own rows and
// Overview's Trained Skills chips, so a reminder is never visible in one place and silently
// missing from the other.
export function skillBadgesView(k: string, ab: string) {
  const man = S.skills[k],
    g = fxSkillGrant(k);
  const badges: ReactNode[] = [];
  if (g > man) {
    const srcs = allFx()
      .filter(x => x.t === 'skill' && xSkills(x).includes(k))
      .map(x => x.src)
      .join(', ');
    badges.push(
      <span className="sk-fx perm">
        {`✦ ${srcs}`}
        <span className="sk-tip">Always active — already counted in the bonus</span>
      </span>,
    );
  }
  if (k === 'stealth') {
    const a = ARMORS[(S.equip || {}).armor] || ARMORS.none;
    if (a.sd)
      badges.push(
        <span className="sk-fx warn">
          ⚠ Disadvantage<span className="sk-tip">{`${a.n.split(' (')[0]} imposes disadvantage on Stealth`}</span>
        </span>,
      );
  }
  fxNotes(k).forEach(n => {
    const b = noteBadge(k, ab, n);
    if (b == null) return; // effect makes no difference here (e.g. already at expertise) — nothing to show
    const active = fxLive(n);
    const tip = n.cond ? (
      <span key="tip" className="sk-tip">
        {n.cond}
      </span>
    ) : null;
    badges.push(
      <span
        key={`${n.src}${n.cond}`}
        className={`sk-fx${active ? ' active' : ''}${n.kind === 'dis' ? ' dis' : ''}`}
        title={active ? 'This condition is active right now' : ''}
      >
        {`★ ${n.src}`}
        <b>{b}</b>
        {tip}
      </span>,
    );
  });
  return Children.toArray(badges);
}
// Overview's effect summary — same underlying data as skillBadgesView above, but written as
// plain always-visible text on the skill's own line ("+3 or +6 if ★ Natural Explorer (in
// favored terrain)") instead of tap-to-open pills. The Skills tab keeps the pill/tooltip version;
// this one is for the Trained Skills card, where the point is reading everything at a glance,
// with nothing needing a tap to reveal.
export function skillInlineFxView(k: string, ab: string) {
  const man = S.skills[k],
    g = fxSkillGrant(k);
  const parts: ReactNode[] = [];
  if (g > man) {
    const srcs = allFx()
      .filter(x => x.t === 'skill' && xSkills(x).includes(k))
      .map(x => x.src)
      .join(', ');
    parts.push(<span className="ov-fx-in perm">{`✦ ${srcs}`}</span>);
  }
  if (k === 'stealth') {
    const a = ARMORS[(S.equip || {}).armor] || ARMORS.none;
    if (a.sd)
      parts.push(
        <span className="ov-fx-in warn">
          {'⚠ Disadvantage '}
          <i>{`(${a.n.split(' (')[0]})`}</i>
        </span>,
      );
  }
  fxNotes(k).forEach(n => {
    const b = noteBadge(k, ab, n);
    if (b == null) return;
    const cond = n.cond ? (
      <>
        {' '}
        <i>{`(${n.cond})`}</i>
      </>
    ) : null;
    parts.push(
      <span className="ov-fx-in note">
        {'or '}
        <b>{b}</b>
        {` if ${n.src}`}
        {cond}
      </span>,
    );
  });
  return parts.length
    ? intersperse(
        parts,
        <>
          <span className="ov-fx-sep">;</span>{' '}
        </>,
      )
    : null;
}
// One "choose N skills" section inside the Proficiencies drawer — shared shape for the class's own
// budget and any race trait that grants "N skills of your choice" (RACE_SKILL_CHOICES). `picks` is
// the live array this section reads/mutates; `src` tags each chip so the shared click handler in
// renderClassSkillPicker() knows which picks array and budget it belongs to.
export function skillChoiceSectionView(label: string, count: number, options: string[], picks: string[], src: any) {
  const pips = Array.from(
    {
      length: count,
    },
    (_, i) => <span key={i} className={`prof-pip ${i < picks.length ? 'filled' : ''}`} />,
  );
  const chips = options.map((k, ix) => {
    const sk = SKILLS.find(s => s[0] === k)!;
    const sel = picks.includes(k);
    const full = !sel && picks.length >= count;
    return (
      <button
        key={ix}
        className={`wiz-skillchip ${sel ? 'sel' : ''} ${full ? 'off' : ''}`}
        onClick={() => toggleSkillPick(src, count, k)}
        disabled={!!full}
        type="button"
      >
        <span className="nm">{sk[1]}</span>
        <span className="ab">{sk[2].toUpperCase()}</span>
      </button>
    );
  });
  return (
    <div className="prof-section">
      <div className="prof-section-head">
        <b>{label}</b>
        <i>{`${picks.length}/${count} chosen`}</i>
      </div>
      <div className="prof-pips">{pips}</div>
      <div className="wiz-skillgrid">{chips}</div>
    </div>
  );
}
// Every "choose N skills" budget open to the current build: the class's own (CLASS_SKILL_CHOICES)
// plus any race/subrace trait that grants one (RACE_SKILL_CHOICES) — Half-Elf's Skill Versatility,
// Variant Human's Skill Versatility, Changeling Instincts, Kenku Training, Hunter's Lore, etc.
// Revisitable any time (not just once in the character-creation wizard) from a modal opened off a
// small trigger chip in the "Skills" panel header, instead of sitting permanently on screen — same
// .modal-bg/.modal idiom as the spell detail modal (openSpellModal/spellModalView), content fully
// rebuilt into #clsModalPanel on every call so it's never stale, open or not.
// Hidden entirely once no source applies (custom/blank class + a heritage with no such trait).
interface Budget {
  src: string;
  label: string;
  spec: SkillChoice;
  picks: string[];
}
function skillBudgets(): Budget[] {
  const out: Budget[] = [];
  const spec = CLASS_SKILL_CHOICES[S.classId];
  if (spec)
    out.push({
      src: 'class',
      label: CLASSES[S.classId]?.name || 'Class',
      spec,
      picks: S.classSkillPicks,
    });
  // A later class that brings a skill (Bard: any; Ranger, Rogue: from their list) — its own small budget.
  for (const e of extraClasses()) {
    const n = MC_PROFS[e.classId]?.skill;
    if (!n) continue;
    const options = e.classId === 'bard' ? SKILLS.map(s => s[0]) : CLASS_SKILL_CHOICES[e.classId]?.options || [];
    out.push({
      src: `mc:${e.classId}`,
      label: className(e.classId),
      spec: { count: n, options },
      picks: (e.skills || []).filter(k => options.includes(k)),
    });
  }
  const ri = raceInfo();
  if (ri)
    for (const e of RACE_LIB) {
      const rspec = RACE_SKILL_CHOICES[e.n];
      if (!rspec || e.g !== ri.r.name || !heritageHas(e.n, ri.sub)) continue;
      // One of several traits to pick from (Half-Elf Versatility): only if it is the one on the sheet.
      if (e.pool && !S.raceSkillPicks[e.n]?.length && !S.features.some(f => f.title === e.n)) continue;
      out.push({
        src: 'race:' + e.n,
        label: e.n,
        spec: rspec,
        picks: (S.raceSkillPicks[e.n] || []).filter(k => rspec.options.includes(k)),
      });
    }
  return out;
}
function toggleSkillPick(src: string, count: number, k: string) {
  const b = skillBudgets().find(x => x.src === src);
  if (!b) return;
  let picks = b.picks;
  if (picks.includes(k)) {
    picks = picks.filter(x => x !== k);
    if (S.skills[k] === 1) S.skills[k] = 0; // only clear a dot this pick was solely responsible for
  } else {
    if (picks.length >= count) return;
    picks = [...picks, k];
    if (S.skills[k] < 1) S.skills[k] = 1;
  }
  if (src === 'class') S.classSkillPicks = picks;
  else if (src.startsWith('mc:')) {
    const row = extraEntry(src.slice(3));
    if (row) row.skills = picks;
  } else S.raceSkillPicks[src.slice(5)] = picks;
}
const closeProficiencyModal = () => {
  ui.profModal = false;
};
export const ProficiencyButton = observer(() => {
  const budgets = skillBudgets();
  if (!budgets.length) return null;
  const picked = budgets.reduce((n, b) => n + b.picks.length, 0);
  const total = budgets.reduce((n, b) => n + b.spec.count, 0);
  return (
    <button
      className="cls-train-trigger"
      id="classTrainBtn"
      type="button"
      style={{ '--c': CLASS_COLOR[S.classId] || '#c9a227' }}
      onClick={() => {
        ui.profModal = true;
      }}
    >
      <span className="ctt-icon">{gi(CLASS_ICON[S.classId])}</span>
      <span className="ctt-text">
        <b>Proficiencies</b>
        <i>{`${picked}/${total} chosen`}</i>
      </span>
      <span className="ctt-chev">›</span>
    </button>
  );
});
export const ProficiencyModal = observer(() => {
  const budgets = skillBudgets();
  const hasClass = budgets.some(b => b.src === 'class');
  const hasRace = budgets.some(b => b.src !== 'class');
  const sub =
    hasClass && hasRace
      ? 'Skills granted by your class and your heritage.'
      : hasClass
        ? 'Skills granted by your class.'
        : 'Skills granted by your heritage.';
  return (
    <Modal
      open={ui.profModal && budgets.length > 0}
      onClose={closeProficiencyModal}
      className="modal prof-modal"
      bgId="clsModalBg"
      style={{ '--c': CLASS_COLOR[S.classId] || '#c9a227' }}
    >
      <CloseX onClick={closeProficiencyModal} />
      <span className="prof-modal-watermark">{gi(CLASS_ICON[S.classId])}</span>
      <div className="prof-modal-head">
        <div className="prof-modal-title">Choose Proficiencies</div>
        <div className="prof-modal-sub">{sub}</div>
      </div>
      <div className="prof-modal-body">
        {budgets.map(b => (
          <Fragment key={b.src}>
            {skillChoiceSectionView(b.label, b.spec.count, b.spec.options, b.picks, b.src)}
          </Fragment>
        ))}
      </div>
    </Modal>
  );
});
export const SkillGroups = observer(() => {
  // Grouped by ability score (STR, DEX, CON, INT, WIS, CHA) — matches the paper sheet's layout
  // and reads cleaner than one long A-Z list. The ability is shown once per group header instead
  // of repeated on every row, which also frees up room.
  return ABILITIES.filter(([abKey]) => SKILLS.some(([, , ab]) => ab === abKey)).map(([abKey, abLabel]) => {
    const rows = SKILLS.filter(([, , ab]) => ab === abKey).map(([k, label]) => {
      const man = S.skills[k],
        g = fxSkillGrant(k);
      // dot shows your manual choice; if a feature grants more, it fills green instead
      let dotCls = man === 1 ? 'on' : man === 2 ? 'exp' : '';
      let dotTitle = 'Tap: proficiency → expertise → none';
      if (g > man) {
        dotCls = 'grant' + (g === 2 ? ' expg' : '');
        dotTitle = 'Granted by a feature — tap to set manually';
      }
      // terse feature badges, on their own second line under the row. Hovering rises a small
      // animated tooltip with just the "when" condition (e.g. "in favored terrain") — kept short.
      const badges = skillBadgesView(k, abKey);
      const tmL = tmFor('skill', abKey, k),
        tmF = tmFlat(tmL);
      const tmOwn = tmL.filter(m => m.to === 'skill:' + k).map(tmBadgeView);
      const tmTone2 = tmF < 0 ? ' tm-down' : tmF > 0 ? ' tm-up' : '';
      const classTag = (S.classSkillPicks || []).includes(k) ? (
        <span
          className="sk-classtag"
          style={{
            '--c': CLASS_COLOR[S.classId] || '#c9a227',
          }}
          title={`${CLASSES[S.classId] ? CLASSES[S.classId].name : 'Class'} pick`}
        >
          {gi(CLASS_ICON[S.classId])}
        </span>
      ) : null;
      const raceTraitPick = Object.keys(S.raceSkillPicks || {}).find(name =>
        (S.raceSkillPicks[name] || []).includes(k),
      );
      const raceTag = raceTraitPick ? (
        <span className="sk-classtag sk-racetag" title={`${raceTraitPick} pick`}>
          ◈
        </span>
      ) : null;
      return (
        <div key={k} className="skill-item" style={{ '--n': Math.max(0, Math.min(15, skillTotal(k))) }}>
          <div className="skill-row">
            <button className={`dot ${dotCls}`} onClick={() => cycleSkill(k)} title={dotTitle} />
            <span className={`bonus${tmTone2}`}>{fmt(skillTotal(k))}</span>
            <span className="sk-name">{label}</span>
            {classTag}
            {raceTag}
          </div>
          {badges.length || tmOwn.length ? (
            <div className="skill-fx-row">
              {badges}
              {tmOwn}
            </div>
          ) : null}
        </div>
      );
    });
    const grp = tmAll()
      .filter(m => m.to === 'chk:' + abKey)
      .map(tmBadgeView);
    return (
      <div key={abKey} className={`skill-group ab-${abKey}`}>
        <div className="skill-group-head">
          <span className="sgh-icon">{gi(AB_ICON[abKey])}</span>
          <span className="sgh-name">{abLabel}</span>
          {grp.length ? <span className="sgh-tm">{grp}</span> : null}
        </div>
        {rows}
      </div>
    );
  });
});
// Compact badge for a row / tile / group header (title carries the full source + "when").
export function tmBadgeView(m: TempMod, ix: number) {
  const tip = [m.src || '', m.when || ''].filter(Boolean).join(' — ');
  return (
    <span key={ix} className={`sk-tm ${tmTone(m)}${m.when ? ' when' : ''}`} title={tip}>
      <b>{tmValText(m)}</b>
      <span className="sk-tm-src">{m.src || ''}</span>
    </span>
  );
}
function tempModChips() {
  const chips: ReactNode[] = [];
  tmList().forEach(m => {
    const on = m.on !== false;
    chips.push(
      <div key={m.id} className={`tm-chip ${tmTone(m)}${on ? '' : ' off'}`}>
        <button
          type="button"
          className="tm-sw"
          onClick={() => {
            m.on = m.on === false;
          }}
          aria-pressed={on}
          title={on ? 'Active — tap to switch off' : 'Off — tap to switch on'}
        />
        <span className="tm-val">{tmValText(m)}</span>
        <span className="tm-body">
          <span className="tm-to">{tmTargetLabel(m.to)}</span>
          {m.name ? <span className="tm-name">{m.name}</span> : null}
          {m.when ? <span className="tm-when">{m.when}</span> : null}
          {m.ends ? (
            <span className="tm-ends">{m.ends === 'short' ? 'Ends on any rest' : 'Ends on a long rest'}</span>
          ) : null}
        </span>
        <button type="button" className="tm-x" onClick={() => removeTempMod(m.id!)} title="Remove" aria-label="Remove">
          ✕
        </button>
      </div>,
    );
  });
  (S.states || [])
    .filter(s => STATE_CHECK_FX[s.key])
    .forEach(s => {
      const fx = STATE_CHECK_FX[s.key];
      chips.push(
        <div key={s.id} className="tm-chip cond down">
          <span className="tm-val">{tmValText(fx[0])}</span>
          <span className="tm-body">
            {fx.map((e, ix) => (
              <Fragment key={ix}>
                <span className="tm-to">
                  {fx.length > 1 ? (
                    <>
                      <b>{tmValText(e)}</b>{' '}
                    </>
                  ) : null}
                  {tmTargetLabel(e.to)}
                </span>
                {e.when ? <span className="tm-when">{e.when}</span> : null}
              </Fragment>
            ))}
            <span className="tm-name">{s.name || s.key}</span>
            <span className="tm-ends">Condition</span>
          </span>
          <button
            type="button"
            className="tm-x"
            onClick={() => toggleCondition(s.key, false)}
            title="End this condition (also on Combat)"
            aria-label="End this condition"
          >
            ✕
          </button>
        </div>,
      );
    });
  ABILITIES.filter(([k]) => tempAbilityDelta(k)).forEach(([k, label]) => {
    const d = tempAbilityDelta(k);
    chips.push(
      <div
        key={k}
        className={`tm-chip ${d < 0 ? 'down' : 'up'}`}
        style={{
          '--ab-color': AB_COLOR[k],
        }}
      >
        <span className="tm-val">{fmt(d).replace('-', '−')}</span>
        <span className="tm-body">
          <span className="tm-to">{label}</span>
          <span className="tm-name">Ability score</span>
        </span>
        <button
          type="button"
          className="tm-x"
          onClick={() => {
            S.tempAbility[k] = 0;
          }}
          title="Clear"
          aria-label="Clear"
        >
          ✕
        </button>
      </div>,
    );
  });
  return chips;
}
export function tmTargetOptions() {
  const opt = (v: any, l: any) => (
      <option key={v} value={v}>
        {l}
      </option>
    ),
    sep = (l: any) => <option key={l} disabled={true}>{`— ${l} —`}</option>;
  return (
    <>
      {opt('checks', 'All ability checks')}
      {opt('saves', 'All saving throws')}
      {opt('all', 'All checks & saves')}
      {sep('Ability checks')}
      {ABILITIES.map(([k, l]) => opt('chk:' + k, l + ' checks'))}
      {sep('Saving throws')}
      {ABILITIES.map(([k, l]) => opt('save:' + k, l + ' saves'))}
      {sep('Skills')}
      {SKILLS.map(([k, l]) => opt('skill:' + k, l))}
    </>
  );
}
const TmCompose = observer(() => {
  const [d] = useState(() => observable({ name: '', to: 'checks', amt: '2', ends: '' }));
  const [err, setErr] = useState(false);
  const amtRef = useRef<HTMLInputElement>(null);
  const active = new Set(S.states.map(s => s.key));
  const create = () => {
    const m: TempMod = { id: genId('tm'), name: d.name.trim(), to: d.to, ends: d.ends, on: true, kind: ui.tmKind };
    if (ui.tmKind === 'pen' || ui.tmKind === 'bon') {
      const raw = d.amt.trim().replace(/^[+−-]/, '');
      const sign = ui.tmKind === 'pen' ? '-' : '+';
      if (/^\d*d\d+$/i.test(raw)) {
        m.kind = 'dice';
        m.dice = sign + raw.toLowerCase();
      } else if (/^\d+$/.test(raw) && +raw > 0) {
        m.kind = 'num';
        m.n = (ui.tmKind === 'pen' ? -1 : 1) * +raw;
      } else {
        setErr(true);
        amtRef.current?.focus();
        return;
      }
    }
    S.tempMods.push(m);
    d.name = '';
  };
  const onEnter = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    create();
  };
  return (
    <>
      <div className="tm-sec">
        <div className="tm-sec-h">Quick add</div>
        <div className="tm-picks">
          {TM_PRESETS.map((p, i) => (
            <button
              key={i}
              type="button"
              className={`tm-pick ${tmTone(p)}`}
              onClick={() => addTempPreset(i)}
              title={tmTargetLabel(p.to)}
            >
              <b>{tmValText(p)}</b>
              <span>{p.name}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="tm-sec">
        <div className="tm-sec-h">
          {'Conditions '}
          <span className="tm-sec-note">the same switches as on Combat</span>
        </div>
        <div className="tm-picks">
          {Object.keys(STATE_CHECK_FX).map((key, ix) => {
            const p = statePresetFor(key),
              on = active.has(key);
            return (
              <button
                key={ix}
                type="button"
                className={`tm-pick cond${on ? ' on' : ''}`}
                onClick={() => toggleCondition(key, true)}
                aria-pressed={on}
                title={p ? p.blurb : ''}
              >
                <span>{p ? p.name : key}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="tm-sec">
        <div className="tm-sec-h">Custom effect</div>
        <div className="tm-form">
          <label className="tm-fld tm-fld-name">
            <span>Name</span>
            <Field
              type="text"
              id="tmName"
              placeholder="e.g. Cursed amulet"
              autoComplete="off"
              value={d.name}
              onText={v => {
                d.name = v;
              }}
              onKeyDown={onEnter}
            />
          </label>
          <label className="tm-fld">
            <span>Applies to</span>
            <Pick
              id="tmTo"
              value={d.to}
              onPick={v => {
                d.to = v;
              }}
            >
              {tmTargetOptions()}
            </Pick>
          </label>
          <div className="tm-fld tm-fld-kind">
            <span>Effect</span>
            <div className="tm-seg">
              {TM_KINDS.map(([v, l]) => (
                <button
                  key={v}
                  type="button"
                  className={`tm-seg-btn ${v}${ui.tmKind === v ? ' on' : ''}`}
                  onClick={() => {
                    ui.tmKind = v;
                  }}
                  aria-pressed={ui.tmKind === v}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
          <label className="tm-fld tm-fld-amt" hidden={!(ui.tmKind === 'pen' || ui.tmKind === 'bon')}>
            <span>Amount</span>
            <Field
              type="text"
              id="tmAmt"
              inputMode="text"
              placeholder="2 or 1d4"
              autoComplete="off"
              value={d.amt}
              inputRef={amtRef}
              onText={v => {
                d.amt = v;
                setErr(false);
              }}
              onKeyDown={onEnter}
            />
          </label>
          <label className="tm-fld">
            <span>Ends</span>
            <Pick
              id="tmEnds"
              value={d.ends}
              onPick={v => {
                d.ends = v;
              }}
            >
              <option value="">When I remove it</option>
              <option value="short">On any rest</option>
              <option value="long">On a long rest</option>
            </Pick>
          </label>
          <button type="button" className="tm-create" id="tmCreate" onClick={create}>
            Add effect
          </button>
        </div>
        <p className="tm-err" id="tmErr" hidden={!err}>
          Type a number (2) or a die (1d4).
        </p>
      </div>
      <div className="tm-sec">
        <div className="tm-sec-h">
          {'Ability scores '}
          <span className="tm-sec-note">drain, curses, a potion — the same values as on Overview</span>
        </div>
        <div className="tm-abs">
          {ABILITIES.map(([k, l]) => (
            <div
              key={k}
              className="tm-ab"
              style={{
                '--ab-color': AB_COLOR[k],
              }}
            >
              <span className="tm-ab-l">
                {gi(AB_ICON[k])}
                <span>{l}</span>
              </span>
              <span className="tm-ab-step">
                <button type="button" onClick={() => stepTempAbility(k, -1)} aria-label="−1">
                  −
                </button>
                <b>{tempAbilityDelta(k) ? fmt(tempAbilityDelta(k)) : '±0'}</b>
                <button type="button" onClick={() => stepTempAbility(k, 1)} aria-label="+1">
                  +
                </button>
              </span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
});
export function stepTempAbility(k: string, d: number) {
  S.tempAbility[k] = Math.max(-10, Math.min(10, tempAbilityDelta(k) + d));
}
export function clearTempAbility(k: string) {
  if (tempAbilityDelta(k)) S.tempAbility[k] = 0;
}
function removeTempMod(id: string) {
  S.tempMods = tmList().filter(x => x.id !== id);
}
function addTempPreset(i: number) {
  S.tempMods.push({ id: genId('tm'), ends: '', on: true, ...TM_PRESETS[i] });
}
/** Conditions are one list: switched here, on Combat or on Overview, it is the same condition. */
export function toggleCondition(key: string, canAdd: boolean) {
  const idx = S.states.findIndex(s => s.key === key);
  if (idx >= 0) S.states.splice(idx, 1);
  else if (canAdd) S.states.push({ id: genId('st'), name: statePresetFor(key)?.name || key, key, dur: null });
}
/** A state typed by hand: picks up its preset (icon, blurb, effects) when the name matches one. */
export function addConditionByName(raw: string) {
  const v = raw.trim();
  if (!v) return false;
  const preset = STATE_PRESETS.find(p => p.name.toLowerCase() === v.toLowerCase());
  S.states.push({ id: genId('st'), name: v, key: preset ? preset.key : '', dur: null });
  return true;
}
const TempModsPanel = observer(() => {
  const chips = tempModChips();
  const [box, here] = useUnfold<HTMLDivElement>(ui.tmCompose);
  return (
    <div className={`panel tm-panel${chips.length || ui.tmCompose ? '' : pick(' tm-idle', '')}`} id="tmPanel">
      <h2>
        {'Temporary Effects '}
        <span className="tm-count" id="tmCount" hidden={!chips.length}>
          {chips.length ? String(chips.length) : ''}
        </span>
        <button
          type="button"
          className={`tm-add-btn${ui.tmCompose ? ' open' : ''}`}
          id="tmAddBtn"
          aria-expanded={ui.tmCompose}
          aria-controls="tmCompose"
          onClick={() => {
            ui.tmCompose = !ui.tmCompose;
          }}
        >
          <span className="tm-add-ic">+</span> <span>Add effect</span>
        </button>
      </h2>
      <div className="tm-active" id="tmActive">
        {chips.length ? chips : <p className="tm-empty">Nothing temporary right now — every roll is clean.</p>}
      </div>
      <div ref={box} className="tm-compose" id="tmCompose" hidden={!here}>
        {here ? <TmCompose /> : null}
      </div>
    </div>
  );
});

/** What the marks on the list mean: at hand, not in the way. */
const SkillLegend = observer(() => {
  const [open, setOpen] = useState(false);
  const [box, here] = useUnfold<HTMLDivElement>(open);
  const now = (
    <div className="sk-legend">
      <span className="sk-lg">Tap a skill: what changes it, and its proficiency</span>
      <span className="sk-lg">
        <i className="lg-dot on" />
        <span>Coloured: proficient. With a ring: expertise</span>
      </span>
      <span className="sk-lg">
        <b className="sk-tag up live">adv</b>
        <span>Counts right now</span>
      </span>
      <span className="sk-lg">
        <b className="sk-tag up">adv</b>
        <span>Situational — apply it yourself</span>
      </span>
    </div>
  );
  const marks = (
    <div className="sk-legend">
      <span className="sk-lg">
        <i className="lg-dot on" />
        <span>Tap a circle: proficient → expertise → none</span>
      </span>
      <span className="sk-lg">
        <i className="lg-dot grant" />
        <span>Granted by a feature</span>
      </span>
      <span className="sk-lg">
        <b className="lg-star">★</b>
        <span>Situational — apply it yourself</span>
      </span>
      <span className="sk-lg">
        <b className="lg-tm">±</b>
        <span>Temporary effect — already in the number</span>
      </span>
    </div>
  );
  if (CLASSIC) return marks;
  return (
    <div className="sk-how">
      <button
        type="button"
        className={`atk-legend-btn${open ? ' open' : ''}`}
        id="skLegendBtn"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        ⓘ How to read this
      </button>
      <div ref={box} hidden={!here}>
        {here ? now : null}
      </div>
    </div>
  );
});

const VIEWS = { list: SkillList, tiles: SkillTiles, icons: SkillWheel };
const skillsView = () => S.skillsView || 'list';
/** The new view gathers itself from the middle outwards: only as the answer to a tap on the switch. */
function gather() {
  const view = document.querySelector('#page-skills .sk-view');
  if (!view || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const from = view.getBoundingClientRect();
  const [x, y] = [from.left + from.width / 2, from.top + from.height / 2];
  view.querySelectorAll('.sk-line, .sk-tile, .sk-place, .skw-node, .skw-sign, .sk-pillar h3').forEach((el, i) => {
    const r = el.getBoundingClientRect();
    const far = el.matches('.skw-node, .skw-sign') ? 0.7 : 0.12;
    const [dx, dy] = [(x - r.left - r.width / 2) * far, (y - r.top - r.height / 2) * far];
    el.animate([{ translate: `${dx}px ${dy}px`, scale: 0.8, opacity: 0 }, {}], {
      duration: 420,
      delay: i * 11,
      easing: 'cubic-bezier(.2,.75,.25,1)',
      fill: 'backwards',
    });
  });
}
const ViewSwitch = observer(() => (
  <div className="fv-toggle" id="skillsViewToggle" role="group" aria-label="Show as">
    {(
      [
        ['list', 'List'],
        ['tiles', 'Tiles'],
        ['icons', 'Icons'],
      ] as const
    ).map(([id, label]) => (
      <button
        key={id}
        type="button"
        className={skillsView() === id ? 'on' : ''}
        aria-pressed={skillsView() === id}
        onClick={e => {
          slideMark(e.currentTarget.parentElement?.querySelector<HTMLElement>('.on'), e.currentTarget);
          if (skillsView() === id) return;
          S.skillsView = id;
          requestAnimationFrame(gather);
        }}
      >
        {label}
      </button>
    ))}
  </div>
));
const SkillsPanel = observer(() => {
  const View = VIEWS[skillsView()] || SkillList;
  return (
    <div className="panel sk-panel">
      <h2>
        <span>Skills</span>
        <ViewSwitch />
        <ProficiencyButton />
      </h2>
      <div className="sk-top">
        <SkillLegend />
        <div className="tm-line" id="skillTmLine">
          <EveryCheckLine />
          <SharedNote />
        </div>
      </div>
      <View />
    </div>
  );
});

export const SkillsPage = observer(() => (
  <>
    <TempModsPanel />
    <div className="panel">
      <h2>Saving Throws</h2>
      <div className="tm-line" id="saveTmLine">
        <EverySaveLine />
      </div>
      <div id="saveList">
        <SaveTiles />
      </div>
      <div className="sense-row">
        <span className="sense-chips-line">
          <span className="sense-chip" title="10 + your Perception bonus (±5 for advantage/disadvantage)">
            {pick(null, '👁')}
            <span>Passive Perception</span>
            <b>{calc('passive')}</b>
          </span>
          <span className="sense-chip" title="10 + your Investigation bonus (±5 for advantage/disadvantage)">
            {pick(null, '🔍')}
            <span>Passive Investigation</span>
            <b>{calc('passiveInv')}</b>
          </span>
          <span className="sense-chip" title="10 + your Insight bonus (±5 for advantage/disadvantage)">
            {pick(null, '💭')}
            <span>Passive Insight</span>
            <b>{calc('passiveIns')}</b>
          </span>
          <span className="sense-chip">
            {pick(null, '📖')}
            <span>Proficiency</span>
            <b>{calc('prof')}</b>
          </span>
        </span>
      </div>
    </div>
    {CLASSIC ? (
      <div className="panel">
        <h2>
          Skills
          <ProficiencyButton />
        </h2>
        <SkillLegend />
        <div className="tm-line" id="skillTmLine">
          <EveryCheckLine />
          <SharedNote />
        </div>
        <div id="skillList">
          <SkillGroups />
        </div>
      </div>
    ) : (
      <SkillsPanel />
    )}
    <ProficiencyModal />
  </>
));
