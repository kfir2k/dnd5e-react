import { toJS } from 'mobx';
import { observer } from 'mobx-react-lite';
import type { ReactNode } from 'react';
import { Fragment, useRef, useState } from 'react';
import { CLASSIC } from '../../app/look';
import { FeatureFacts, RuleText } from '../../components/badges';
import { EditSwitch, useClickAway } from '../../components/common';
import { uiConfirm } from '../../components/dialogs';
import { FeatChoices } from '../../components/FeatChoices';
import { Area, BindArea, Field, Pick } from '../../components/fields';
import { AB_COLOR } from '../../components/glyphs';
import { rearrange, resize, slideMark, unfold, useChange } from '../../components/opening';
import { RuleNews } from '../../components/RuleNews';
import { openWithout } from '../../components/table';
import { ABILITIES, SKILLS } from '../../data/classes-races';
import { LANGUAGES, PROFICIENCIES } from '../../data/libraries';
import { classLevel, className, extraClasses } from '../../rules/classes';
import { isUsable, kindsOf } from '../../rules/describe';
import {
  choiceFx,
  featHasSide,
  fxAmount,
  usesScaleIsFormula,
  usesScaleLabel,
  usesScaleValue,
  xSkills,
} from '../../rules/effects';
import {
  ADD_TEMPLATES,
  FEAT_GROUP_DEFS,
  FX_STATS,
  featureGroupKind,
  featureSortOrder,
  featureSourceMeta,
  fxChipCls,
  fxChipLabel,
  hasMutagencraft,
  isMutagen,
  libEntryToFeature,
  mutBrewCap,
  mutFormulaCap,
  mutLib,
  srcKindMeta,
} from '../../rules/features';
import { dropCardExtras } from '../../rules/picks';
import { S } from '../../store/state';
import type { FxDraft } from '../../store/ui';
import { ui } from '../../store/ui';
import type { Effect, Feature, FeatureSource, NamedEntry } from '../../types';
import { capLetter, fmt, num, setPath, srch } from '../../util';
import { FeaturePicker } from './FeaturePicker';
import { FeaturesTable } from './FeaturesTable';
import { switchFeature } from './switches';
export function skillPickView(i: number, checked: string[]) {
  return (
    <div className="fx-skillpick" data-fxskills={i}>
      {SKILLS.map(([v, l, ab]) => (
        <span
          key={v}
          className={`skpick ${checked.includes(v) ? 'on' : ''}`}
          onClick={() => toggleDraftSkill(i, v)}
          style={{
            '--ab-color': AB_COLOR[ab],
          }}
        >
          {l}
          <i>{ab}</i>
        </span>
      ))}
    </div>
  );
}
// The on/off switch a switchable feature wears wherever it is shown (Features tab, Combat card).
// A second switch appears when the feature has a drawback: it turns just the side effect off
// while the benefit stays (a Mutant's Strange Metabolism, or a DM ruling).
export function featSwitchView(f: Feature, i: number) {
  if (!f.toggle) return null;
  const on = !!f.on,
    side = featHasSide(f),
    sideOn = !f.sideOff;
  return (
    <div className="feat-switch-row">
      <button
        type="button"
        className={`feat-switch${on ? ' on' : ''}`}
        role="switch"
        aria-checked={on}
        onClick={e => toggleFeature(e, i)}
        title={
          on
            ? 'Switched on — its effects are counted. Tap to switch off.'
            : 'Switched off — its effects are not counted. Tap to switch on.'
        }
      >
        <span className="fs-track">
          <span className="fs-knob" />
        </span>
        <span className="fs-lbl">{on ? 'Active' : 'Inactive'}</span>
      </button>
      {side ? (
        <button
          type="button"
          className={`feat-switch side${sideOn ? ' on' : ''}`}
          role="switch"
          aria-checked={sideOn}
          onClick={e => toggleSideEffect(e, i)}
          title={
            sideOn
              ? 'The side effect applies while this is active. Tap to ignore it.'
              : 'The side effect is being ignored. Tap to apply it again.'
          }
        >
          <span className="fs-track">
            <span className="fs-knob" />
          </span>
          <span className="fs-lbl">{sideOn ? 'Side effect' : 'Side effect ignored'}</span>
        </button>
      ) : null}
    </div>
  );
}
// ---------- Mutagencraft station (Blood Hunter — Order of the Mutant) ----------
// One panel, on Combat and on Features, that runs the whole mutagen loop: the formula book, crafting vials
// after a rest, drinking one (its effects switch on), ending it. A known formula IS a feature in S.features
// (so its effects go through the ordinary fx system); the station only adds two flags to it — brewed (a vial
// was crafted this rest) and on (it was drunk and is active). A rest clears both.
export const MutagenStation = observer(() => {
  if (!hasMutagencraft()) return null;
  const known = S.features
    .map((f, i) => ({
      f,
      i,
    }))
    .filter(x => isMutagen(x.f));
  const crafted = known.filter(x => x.f.brewed || x.f.on).length,
    cap = mutBrewCap(),
    fcap = mutFormulaCap();
  const vials = known.map(({ f, i }) => {
    const state = f.on ? 'active' : f.brewed ? 'ready' : 'idle',
      side = featHasSide(f),
      sideOn = !f.sideOff;
    const stateLbl =
      state === 'active' ? (
        <span className="mut-state">Active</span>
      ) : state === 'ready' ? (
        <span className="mut-state">Ready to drink</span>
      ) : null;
    const btns =
      state === 'idle' ? (
        <button
          type="button"
          className="mut-btn"
          onClick={() => mutagenAction(`craft:${i}`)}
          title="Craft a vial of this mutagen (done when you finish a rest)"
        >
          Craft
        </button>
      ) : state === 'ready' ? (
        <>
          <button
            type="button"
            className="mut-btn go"
            onClick={() => mutagenAction(`drink:${i}`)}
            title="Bonus action — its effects and side effect start now"
          >
            Drink
          </button>
          <button
            type="button"
            className="mut-btn ghost"
            onClick={() => mutagenAction(`discard:${i}`)}
            title="Crafted by mistake — take the vial back"
          >
            Undo
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            className="mut-btn ghost"
            onClick={() => mutagenAction(`end:${i}`)}
            title="End this mutagen — its effects and side effect stop"
          >
            End
          </button>
          {side ? (
            <button
              type="button"
              className={`feat-switch side${sideOn ? ' on' : ''}`}
              role="switch"
              aria-checked={sideOn}
              onClick={e => toggleSideEffect(e, i)}
              title={
                sideOn
                  ? 'The side effect applies while this is active. Tap to ignore it.'
                  : 'The side effect is being ignored. Tap to apply it again.'
              }
            >
              <span className="fs-track">
                <span className="fs-knob" />
              </span>
              <span className="fs-lbl">{sideOn ? 'Side effect' : 'Side effect ignored'}</span>
            </button>
          ) : null}
        </>
      );
    return (
      <div key={i} className={`mut-vial ${state}`}>
        <div className="mut-vial-head">
          <span className="mut-flask" aria-hidden={true}>
            ⚗
          </span>
          <span className="mut-name">{f.title}</span>
          {stateLbl}
        </div>
        <div className="mut-desc">{f.desc}</div>
        <div className="mut-actions">{btns}</div>
      </div>
    );
  });
  const knownNames = new Set(known.map(x => x.f.title)),
    L = classLevel('bloodhunter') || num(S.level) || 1;
  const book = mutLib().map((e, ix) => {
    const on = knownNames.has(e.n),
      need = (e.req && e.req.level) || 0,
      locked = !on && need > L;
    return (
      <button
        key={ix}
        type="button"
        className={`mut-formula${on ? ' on' : ''}${locked ? ' locked' : ''}`}
        onClick={() => toggleFormula(e.n)}
        disabled={!!locked}
        title={e.d}
      >
        <span className="mut-formula-name">{e.n}</span>
        {need ? <span className="mut-req">{`Lv ${need}`}</span> : null}
      </button>
    );
  });
  return (
    <div className="panel mut-panel">
      <h2>
        <span>⚗ Mutagencraft</span>
        <span className={`mut-count${cap && crafted > cap ? ' over' : ''}`}>
          {cap ? `Crafted ${crafted} / ${cap} this rest` : `Crafted ${crafted} this rest`}
        </span>
      </h2>
      <p className="prep-note mut-help">
        Craft your vials when you finish a rest, drink one as a bonus action. Active mutagens end, and unused vials go
        inert, at your next short or long rest.
      </p>
      {vials.length ? (
        <div className="mut-vials">{vials}</div>
      ) : (
        <p className="prep-note mut-empty">No formulas yet — open the formula book below and pick the ones you know.</p>
      )}
      <button
        type="button"
        className="mut-book-btn"
        onClick={() => {
          ui.mutBookOpen = !ui.mutBookOpen;
        }}
        aria-expanded={ui.mutBookOpen}
      >
        <span>{fcap ? `Formula book — ${known.length} / ${fcap} known` : `Formula book — ${known.length} known`}</span>
        <span className="mut-chev">{ui.mutBookOpen ? '▾' : '▸'}</span>
      </button>
      {ui.mutBookOpen ? (
        <div className="mut-book">
          <p
            className="prep-note"
            style={{
              margin: '0 0 8px',
            }}
          >
            Tap a formula to learn it; tap a known one to forget it.
          </p>
          <div className="mut-formulas">{book}</div>
        </div>
      ) : null}
    </div>
  );
});
function mutagenAction(cmd: string) {
  const [act, i] = cmd.split(':');
  const f = S.features[+i];
  if (!f) return;
  if (act === 'craft') {
    f.brewed = true;
    f.on = false;
  } else if (act === 'drink') {
    f.brewed = true;
    f.on = true;
  } else if (act === 'end') {
    f.on = false; // drunk and spent: the vial still counts
    f.sideOff = false;
  } else if (act === 'discard') {
    f.brewed = false;
    f.on = false;
  }
}
async function toggleFormula(name: string) {
  const idx = S.features.findIndex(f => f.title === name && isMutagen(f));
  if (idx >= 0) {
    const ok = await uiConfirm(`Forget "${name}"? It is removed from your formulas.`, { ok: 'Forget', danger: true });
    if (ok) S.features.splice(idx, 1);
    return;
  }
  const ent = mutLib().find(e => e.n === name);
  if (!ent) return;
  const feat = libEntryToFeature(ent, {
    kind: 'subclass',
    classId: 'bloodhunter',
    className: ent.g,
    subclassName: 'Order of the Mutant',
  });
  // A blank placeholder row (a fresh sheet has one) is reused rather than left behind.
  const blank = S.features.findIndex(f => !(f.title || '').trim() && !(f.desc || '').trim() && !(f.fx || []).length);
  if (blank >= 0) S.features[blank] = feat;
  else S.features.push(feat);
}

// ----- Switches -----
// One path for every switch (spending a use, a mode or beast-form picker first) — see switches.ts.
export function toggleFeature(e: React.MouseEvent, i: number) {
  e.stopPropagation();
  switchFeature(i);
}
export function toggleSideEffect(e: React.MouseEvent, i: number) {
  e.stopPropagation();
  const f = S.features[i];
  f.sideOff = !f.sideOff;
}
function toggleSwitchable(i: number) {
  const f = S.features[i];
  f.toggle = !f.toggle;
  if (f.toggle && f.on == null) f.on = false;
}

// ----- Card editing -----
function toggleCombatFlag(f: Feature) {
  f.combat = !f.combat;
  if (f.usesMax == null) f.usesMax = 0;
  if (!f.usesPer) f.usesPer = 'short';
  if (f.usesUsed == null) f.usesUsed = 0;
}
function setUsesMax(f: Feature, v: string) {
  f.usesMax = num(v);
  f.usesUsed = Math.min(num(f.usesUsed), f.usesMax);
}
// Tie max uses to a live stat instead of a fixed number that goes stale on level-up.
function setUsesScale(f: Feature, scale: string, bonus: number) {
  f.usesScale = scale;
  f.usesScaleBonus = bonus;
  const sv = usesScaleValue(scale, bonus, f);
  if (sv == null) return;
  f.usesMax = sv;
  f.usesUsed = Math.min(num(f.usesUsed), sv);
}
function deleteFeature(i: number) {
  const name = S.features[i]?.title.trim() || 'this feature';
  uiConfirm(`Delete "${name}"? This can't be undone.`, { title: 'Delete?', ok: 'Delete', danger: true }).then(ok => {
    if (!ok) return;
    const card = S.features[i];
    dropCardExtras(card);
    const at = S.features.indexOf(card);
    S.features.splice(at, 1);
    ui.fxDraft = {}; // drafts are keyed by position
    ui.featOpen = openWithout(ui.featOpen, at);
  });
}
function toggleSection(k: string) {
  if (!ui.featCollapsed.delete(k)) ui.featCollapsed.add(k);
}

// ----- Effect drafts -----
function startEffect(i: number, t: string) {
  ui.fxDraft[i] = t
    ? { t, stat: 'ac', n: t === 'statnote' ? '' : 1, skills: [], grant: 'prof', ab: 'str', text: '', kind: 'dprof' }
    : { _pickerOpen: true };
}
function toggleDraftSkill(i: number, k: string) {
  const d = ui.fxDraft[i];
  const cur = d.skills || [];
  d.skills = cur.includes(k) ? cur.filter(x => x !== k) : SKILLS.map(s => s[0]).filter(x => x === k || cur.includes(x));
}
// ✎ remembers the index, so "Save changes" replaces the effect in place; ⧉ doesn't, so saving adds a new one.
export function editEffect(i: number, j: number, inPlace: boolean) {
  const x = toJS(S.features[i].fx[j]);
  ui.fxDraft[i] = {
    ...x,
    skills: xSkills(x).slice(),
    grant: x.grant || 'prof',
    kind: x.kind === 'prof' ? 'dprof' : x.kind || 'dprof',
    text: x.cond || x.text || '',
    ...(inPlace ? { _editIdx: j } : {}),
  };
}
export function commitEffect(i: number) {
  const d = ui.fxDraft[i];
  if (!d?.t) return;
  const f = S.features[i];
  // Keep amounts as typed: pure numbers become numbers, formulas stay strings for fxAmount()
  const rawN = (v: unknown) => {
    const s = String(v ?? '').trim();
    return /^[+-]?\d+$/.test(s) ? +s : s;
  };
  // Editing in place starts from the saved effect, so what this form has no control for — a side
  // effect flag, a level table, disadvantage on a save, damage dice — survives the edit.
  const orig = d._editIdx != null ? f.fx[d._editIdx] : null;
  const x: Effect = orig && orig.t === d.t ? { ...toJS(orig) } : { t: d.t };
  if (d.t === 'stat') {
    x.stat = d.stat;
    // A level-table bonus (a mutagen's +3/+4/+5) keeps its table unless a new amount was typed.
    const typed = String(d.n ?? '').trim();
    if (x.lv && !typed) delete x.n;
    else {
      delete x.lv;
      x.n = rawN(d.n) || 0;
    }
  } else if (d.t === 'skill' || d.t === 'note') {
    const sk = xSkills(d as Effect);
    if (!sk.length) return;
    x.skills = sk.slice();
    if (d.t === 'skill') x.grant = d.grant;
    else {
      x.kind = (d.kind === 'prof' ? 'dprof' : d.kind) || 'dprof';
      x.cond = d.text || '';
      if (d.kind === 'flat') x.n = rawN(d.n) || 0;
    }
  } else if (d.t === 'save') x.ab = d.ab;
  else if (d.t === 'savenote') {
    x.ab = d.ab;
    x.cond = d.text || '';
  } else if (d.t === 'statformula') {
    x.label = d.text || 'Custom Stat';
    x.n = rawN(d.n) || 0;
  } else if (d.t === 'statnote') {
    x.stat = d.stat;
    x.cond = d.text || '';
    const s = String(d.n ?? '').trim();
    if (s) x.n = rawN(s);
  }
  if (d._editIdx != null && f.fx[d._editIdx]) f.fx[d._editIdx] = x;
  else f.fx.push(x);
  ui.fxDraft[i] = {};
}

// ----- Searchable libraries -----
// A focused search box with its results underneath; a tap adds the entry. Shared by class features, race
// traits, background traits, languages and proficiencies.
interface LibraryProps<T> {
  id: string;
  panelId: string;
  placeholder: string;
  style?: React.CSSProperties;
  entries: (q: string) => T[];
  group: (e: T) => string;
  render: (e: T) => ReactNode;
  onPick: (e: T) => void;
  empty: string;
  /** Offered when the typed text isn't an entry (homebrew / regional names). */
  custom?: (typed: string) => T | null;
  itemAttr?: (e: T) => Record<string, string>;
}
function Library<T>({
  id,
  panelId,
  placeholder,
  style,
  entries,
  group,
  render,
  onPick,
  empty,
  custom,
  itemAttr,
}: LibraryProps<T>) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useClickAway(box, open, () => setOpen(false));
  return (
    <div ref={box} style={{ display: 'contents' }}>
      <LibraryInner
        {...{ id, panelId, placeholder, style, entries, group, render, empty, custom, itemAttr, open, q }}
        setOpen={setOpen}
        setQ={setQ}
        onPick={e => {
          onPick(e);
          setQ('');
          setOpen(false);
        }}
      />
    </div>
  );
}
type InnerProps<T> = LibraryProps<T> & {
  open: boolean;
  q: string;
  setOpen: (v: boolean) => void;
  setQ: (v: string) => void;
};
const LibraryInner = observer(<T,>(p: InnerProps<T>) => {
  const groups = new Map<string, T[]>();
  if (p.open) {
    for (const e of p.entries(p.q.trim().toLowerCase())) {
      const g = p.group(e);
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g)!.push(e);
    }
    const extra = p.q.trim() && p.custom ? p.custom(p.q.trim()) : null;
    if (extra) groups.set('Custom', [extra]);
  }
  const first = [...groups.values()][0]?.[0];
  return (
    <>
      <Field
        type="text"
        id={p.id}
        style={p.style}
        placeholder={p.placeholder}
        autoComplete="off"
        value={p.q}
        onFocus={() => p.setOpen(true)}
        onText={v => {
          p.setQ(v);
          p.setOpen(true);
        }}
        onKeyDown={e => {
          if (e.key === 'Enter' && p.custom && first) {
            e.preventDefault();
            p.onPick(first);
          }
        }}
      />
      <div id={p.panelId} className={`lib-results${p.open ? ' open' : ''}`}>
        {!p.open ? null : groups.size ? (
          [...groups].map(([g, list]) => (
            <Fragment key={g}>
              <div className="grp">{g}</div>
              {list.map((e, i) => (
                <div key={i} className="item" {...(p.itemAttr?.(e) || {})} onClick={() => p.onPick(e)}>
                  {p.render(e)}
                </div>
              ))}
            </Fragment>
          ))
        ) : (
          <div className="empty">{p.empty}</div>
        )}
      </div>
    </>
  );
}) as <T>(p: InnerProps<T>) => ReactNode;

function addBlank(source: FeatureSource) {
  const i = S.features.push({ ...ADD_TEMPLATES.features(), source }) - 1;
  ui.featOpen.add(i);
  requestAnimationFrame(() => {
    const last = document.querySelector<HTMLInputElement>(`#featureList [data-featidx="${i}"] input.feature-title`);
    unfold(last?.closest<HTMLElement>('.feature-card') ?? null);
    last?.focus();
  });
}
type View = 'source' | 'level' | 'table';
/** The old design has no table: a sheet left on it shows its cards by source there. */
const featView = (): View =>
  S.featuresView === 'level' ? 'level' : S.featuresView === 'table' && !CLASSIC ? 'table' : 'source';
const VIEWS = { source: featuresBySource, level: featuresByLevel, table: featuresTable };
const FeatureList = observer(() => (
  <>
    {VIEWS[featView()]() || (
      <div className="fv-empty">
        {S.features.length ? 'No features match your filter.' : 'No features yet — add one with + Feature above.'}
      </div>
    )}
  </>
));
const known = (list: string[], name: string) => list.some(x => x.toLowerCase() === name.toLowerCase());
const pickList = (lib: NamedEntry[], have: () => string[]) => (q: string) =>
  lib.filter(e => !known(have(), e.n) && (!q || e.n.toLowerCase().includes(q)));
const customEntry =
  (lib: NamedEntry[], have: () => string[]) =>
  (typed: string): NamedEntry | null =>
    known(have(), typed) ||
    known(
      lib.map(e => e.n),
      typed,
    )
      ? null
      : { n: typed, g: 'Custom' };
const addTo = (list: string[], name: string) => {
  if (name && !known(list, name)) list.push(name);
};
const Chips = observer(({ list, empty }: { list: string[]; empty: string }) =>
  list.length ? (
    <>
      {list.map((l, i) => (
        <span key={i} className="fx-chip">
          {l}
          <button
            onClick={() => {
              list.splice(i, 1);
            }}
            title="Remove"
          >
            ✕
          </button>
        </span>
      ))}
    </>
  ) : (
    <p className="prep-note" style={{ margin: '0' }}>
      {empty}
    </p>
  ),
);
const fxChips = (f: Feature) =>
  [...(f.fx || []), ...choiceFx(f)].map((x, ix) => (
    <span key={ix} className={`fx-chip ro${fxChipCls(f, x)}`}>
      {fxChipLabel(x)}
    </span>
  ));
export function featureCardLockedView(f: Feature, i: number) {
  const src = featureSourceMeta(f);
  const chips = fxChips(f);
  // The level badge is only shown grouped "By Source" — in "By Level" view the timeline node
  // above the card already says the level, so repeating it on every card would be noise.
  const lvlBadge =
    S.featuresView !== 'level' && f.levelAt != null && f.levelAt !== '' ? (
      <span className="feat-lvl-badge">{`Lv ${f.levelAt}`}</span>
    ) : null;
  // Its edge says what it asks for: a part of the turn, something to spend, or nothing at all.
  const asks = CLASSIC ? '' : ` is-${isUsable(f) ? kindsOf(f)[0] || 'free' : 'on'}`;
  // Under "Class Features" the name of the only class says nothing.
  const byline =
    !CLASSIC && S.featuresView !== 'level' && !extraClasses().length && src.byline === className(S.classId)
      ? ''
      : src.byline;
  return (
    <div
      className={`feature-card locked${asks}${f.toggle ? (f.on ? ' tg-on' : ' tg-off') : ''}`}
      data-featidx={i}
      style={{
        '--src': src.color,
      }}
    >
      <div className="feature-cap">{capLetter(f.title)}</div>
      <div className="feature-body">
        <div
          className="cf-row"
          style={{
            alignItems: 'flex-start',
          }}
        >
          <div>
            {byline ? <span className="feature-byline">{byline}</span> : null}{' '}
            <span className="cf-name">{f.title || 'Feature'}</span>
          </div>
          <div className="feat-cf-tags">
            {lvlBadge}
            {f.combat ? <span className="cf-tag">⚔</span> : null}
          </div>
        </div>
        <FeatureFacts f={f} />
        <RuleNews f={f} />
        {f.desc ? <RuleText text={f.desc} /> : null}
        <FeatChoices f={f} />
        {featSwitchView(f, i)}
        {chips.length ? <div className="fx-chip-row">{chips}</div> : null}
      </div>
    </div>
  );
}
export function featureCardEditView(f: Feature, i: number) {
  const chips = (f.fx || []).map((x, j) => (
    <span key={j} className={`fx-chip${fxChipCls(f, x)}`} title={x.text || x.cond || ''}>
      {fxChipLabel(x)}
      <button className="edit" onClick={() => editEffect(i, j, true)} title="Edit this effect in place">
        ✎
      </button>
      <button
        className="copy"
        onClick={() => editEffect(i, j, false)}
        title="Duplicate as a separate new effect (e.g. to also cover another skill)"
      >
        ⧉
      </button>
      <button
        onClick={() => {
          S.features[i].fx.splice(j, 1);
        }}
        title="Remove effect"
      >
        ✕
      </button>
    </span>
  ));
  const picked = choiceFx(f).map((x, j) => (
    <span key={`p${j}`} className={`fx-chip ro${fxChipCls(f, x)}`}>
      {fxChipLabel(x)}
    </span>
  ));
  const d: FxDraft = ui.fxDraft[i] || {};
  const draftSkills = xSkills(d as Effect);
  const editing = d._editIdx != null;
  const addLabel = editing ? 'Save changes' : 'Add';
  const cancelBtn = editing ? (
    <button
      className="cancel-btn"
      onClick={() => {
        ui.fxDraft[i] = {};
      }}
    >
      Cancel
    </button>
  ) : null;
  const editHint = editing ? (
    <div className="fx-edit-hint">{`Editing this effect — "${addLabel}" updates it in place. "Cancel" leaves it unchanged.`}</div>
  ) : null;
  let stage: ReactNode = null;
  if (d.t === 'stat')
    stage = (
      <>
        <Pick
          onPick={v => {
            if (d.t === 'stat' || d.t === 'statnote') d.stat = v;
            else d.ab = v;
          }}
          value={d.stat}
        >
          {Object.entries(FX_STATS).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Pick>{' '}
        <Field
          type="text"
          style={{
            width: '9.375rem',
          }}
          onText={v => {
            d.n = v;
          }}
          placeholder="2 / PROF / LVL / DEX+1"
          title="A number, or an auto-calc formula: PROF, LVL, STR, DEX, CON, INT, WIS, CHA (ability modifiers) — e.g. PROF, LVL, 2*LVL, DEX+1. Updates itself on level-up."
          value={d.n ?? 1}
        />{' '}
        <span className="fx-amt-hint">{`= ${fmt(fxAmount(d.n ?? 1))}`}</span>{' '}
        <button className="add-btn" onClick={() => commitEffect(i)}>
          {addLabel}
        </button>
        {cancelBtn}{' '}
        <span
          className="prep-note"
          style={{
            flexBasis: '100%',
            margin: '0',
          }}
        >
          Formulas work here too: PROF, LVL, STR…CHA (e.g. LVL for "+1 per level", 2*LVL, DEX+1) — recalculates
          automatically as you level up.
        </span>
      </>
    );
  else if (d.t === 'skill')
    stage = (
      <>
        {skillPickView(i, draftSkills)}{' '}
        <Pick
          onPick={v => {
            d.grant = v;
          }}
          value={d.grant === 'exp' ? 'exp' : 'prof'}
        >
          <option value="prof">Proficiency</option>
          <option value="exp">Expertise</option>
        </Pick>{' '}
        <button className="add-btn" onClick={() => commitEffect(i)}>
          {addLabel}
        </button>
        {cancelBtn}
      </>
    );
  else if (d.t === 'save')
    stage = (
      <>
        <Pick
          onPick={v => {
            if (d.t === 'stat' || d.t === 'statnote') d.stat = v;
            else d.ab = v;
          }}
          value={d.ab}
        >
          {ABILITIES.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Pick>{' '}
        <button className="add-btn" onClick={() => commitEffect(i)}>
          {addLabel}
        </button>
        {cancelBtn}
      </>
    );
  else if (d.t === 'savenote')
    stage = (
      <>
        <Pick
          onPick={v => {
            if (d.t === 'stat' || d.t === 'statnote') d.stat = v;
            else d.ab = v;
          }}
          value={d.ab}
        >
          {ABILITIES.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Pick>{' '}
        <Field
          type="text"
          style={{
            minWidth: '11.25rem',
            flex: '1',
          }}
          placeholder="When? e.g. while raging"
          onText={v => {
            d.text = v;
          }}
          value={d.text || d.cond || ''}
        />{' '}
        <button className="add-btn" onClick={() => commitEffect(i)}>
          {addLabel}
        </button>
        {cancelBtn}{' '}
        <span
          className="prep-note"
          style={{
            flexBasis: '100%',
            margin: '0',
          }}
        >
          {
            "Shows as a ★ badge on that save's tile (Skills tab & Overview) — a reminder only; roll with advantage yourself when the condition applies."
          }
        </span>
      </>
    );
  else if (d.t === 'statformula')
    stage = (
      <>
        <Field
          type="text"
          style={{
            minWidth: '10.625rem',
            flex: '1',
          }}
          placeholder="Label, e.g. Maneuver DC"
          onText={v => {
            d.text = v;
          }}
          value={d.text || d.label || ''}
        />{' '}
        <Field
          type="text"
          style={{
            width: '9.375rem',
          }}
          onText={v => {
            d.n = v;
          }}
          placeholder="8+PROF+STR"
          title="Any formula: PROF, LVL, STR, DEX, CON, INT, WIS, CHA, numbers, + - * / ( ) — e.g. 8+PROF+STR, 4+LVL, 2*PROF"
          value={d.n ?? ''}
        />{' '}
        <span className="fx-amt-hint">{`= ${fmt(fxAmount(d.n ?? ''))}`}</span>{' '}
        <button className="add-btn" onClick={() => commitEffect(i)}>
          {addLabel}
        </button>
        {cancelBtn}{' '}
        <span
          className="prep-note"
          style={{
            flexBasis: '100%',
            margin: '0',
          }}
        >
          Shows as its own tile in Combat's Custom Stats panel (behind the handle on the left edge) — any formula, not
          just a save DC: a maneuver/Ki/rune DC (8+PROF+STR), a resource pool size (4+LVL), anything.
        </span>
      </>
    );
  else if (d.t === 'note')
    stage = (
      <>
        {skillPickView(i, draftSkills)}{' '}
        <Pick
          onPick={v => {
            d.kind = v;
          }}
          value={d.kind === 'adv' || d.kind === 'flat' ? d.kind : 'dprof'}
        >
          <option value="dprof">Proficiency boost (grants it, or doubles it if already proficient)</option>
          <option value="adv">Advantage</option>
          <option value="flat">Flat bonus +N</option>
        </Pick>{' '}
        {d.kind === 'flat' ? (
          <Field
            type="text"
            style={{
              width: '5.625rem',
            }}
            onText={v => {
              d.n = v;
            }}
            placeholder="10 / PROF"
            title="A number or a formula (PROF, LVL, STR…, e.g. 2*PROF)"
            value={d.n ?? 10}
          />
        ) : null}{' '}
        <Field
          type="text"
          style={{
            minWidth: '11.25rem',
            flex: '1',
          }}
          placeholder="When? e.g. in favored terrain"
          onText={v => {
            d.text = v;
          }}
          value={d.text || d.cond || ''}
        />{' '}
        <button className="add-btn" onClick={() => commitEffect(i)}>
          {addLabel}
        </button>
        {cancelBtn}
      </>
    );
  else if (d.t === 'statnote')
    stage = (
      <>
        <Pick
          onPick={v => {
            if (d.t === 'stat' || d.t === 'statnote') d.stat = v;
            else d.ab = v;
          }}
          value={d.stat}
        >
          {Object.entries(FX_STATS).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Pick>{' '}
        <Field
          type="text"
          style={{
            width: '11.875rem',
          }}
          onText={v => {
            d.n = v;
          }}
          placeholder="Optional bonus: 2 / PROF / DEX+1"
          title="Optional bonus shown on the badge — a number or a formula (PROF, DEX+1…). Not added to the stat: it's a reminder, the situational math stays yours."
          value={d.n ?? ''}
        />{' '}
        <Field
          type="text"
          style={{
            minWidth: '11.25rem',
            flex: '1',
          }}
          placeholder="When? e.g. while raging"
          onText={v => {
            d.text = v;
          }}
          value={d.text || d.cond || ''}
        />{' '}
        <button className="add-btn" onClick={() => commitEffect(i)}>
          {addLabel}
        </button>
        {cancelBtn}{' '}
        <span
          className="prep-note"
          style={{
            flexBasis: '100%',
            margin: '0',
          }}
        >
          Shows as a ★ badge on the Overview — the bonus is a reminder only, not added to the stat. Formulas: PROF, LVL,
          STR…CHA (e.g. DEX+1, 2*PROF).
        </span>
      </>
    );
  if (stage)
    stage = (
      <>
        {editHint}
        {stage}
      </>
    );
  const src = featureSourceMeta(f);
  const curKind = featureGroupKind(f);
  const km = srcKindMeta(curKind);
  // Which bucket/byline this feature files under is editable right here instead of being locked
  // to whatever the library grant set — a hand-typed "Combat Superiority" can be told it's a
  // Subclass feature (and named "Battle Master") so it lands in the right "By Source" section.
  const srcRow = (
    <div className="feature-srcrow">
      <Pick
        onPick={v => {
          f.source = {
            ...(f.source || {}),
            kind: v,
          };
        }}
        title="Which category this feature is filed under"
        value={curKind}
      >
        {FEAT_GROUP_DEFS.map((g, ix) => (
          <option key={ix} value={g.key}>
            {srcKindMeta(g.key).label}
          </option>
        ))}
      </Pick>
      {km.field ? (
        <Field
          type="text"
          className="feature-srcname"
          onText={v => {
            f.source = {
              ...(f.source || {
                kind: curKind,
              }),
              [km.field as string]: v,
            };
          }}
          data-srcname={i}
          placeholder={km.ph}
          value={(f.source || ({} as FeatureSource))[km.field] || ''}
        />
      ) : null}
    </div>
  );
  // The level input lives on every card regardless of view — editing it here is what moves a
  // card between timeline nodes in "By Level" (blank = "Along the Way"), and it's just as valid
  // to correct in "By Source" view without switching over first.
  const lvlIn = (
    <Field
      type="number"
      className="feat-lvl-in"
      min="1"
      max="20"
      onCommit={v => {
        f.levelAt = v === '' ? null : num(v);
      }}
      placeholder="Lv"
      title="Level gained — leave blank if it isn't tied to a level (homebrew, DM boon, race/background at creation, etc.)"
      value={f.levelAt ?? ''}
    />
  );
  return (
    <div
      className="feature-card"
      data-featidx={i}
      style={{
        '--src': src.color,
      }}
    >
      <div className="feature-cap">{capLetter(f.title)}</div>
      <div className="feature-body">
        <div className="feature-head">
          <Field
            type="text"
            className="feature-title"
            onText={v => setPath(S, `features.${i}.title`, v)}
            data-li={`features.${i}.title`}
            placeholder="Feature name (e.g. Natural Explorer)"
            value={f.title}
          />
          <button className="del-btn" onClick={() => deleteFeature(i)}>
            ✕
          </button>
        </div>
        <div className="feature-meta">
          {srcRow}
          <span className="feature-meta-spacer" />
          <div className="feature-flags">
            {lvlIn}
            <button
              className={`combat-flag ${f.combat ? 'on' : ''}`}
              onClick={() => toggleCombatFlag(f)}
              title={f.combat ? 'Shown in Combat tab — tap to remove' : 'Tap to show in Combat tab'}
            >
              ⚔
            </button>
            <button
              className={`combat-flag tg-flag ${f.toggle ? 'on' : ''}`}
              onClick={() => toggleSwitchable(i)}
              title={
                f.toggle
                  ? 'Has an on/off switch — its effects only count while switched on. Tap to remove the switch.'
                  : 'Tap to give this feature an on/off switch, so its effects only count while it is active'
              }
            >
              On/Off
            </button>
            <button
              className={`combat-flag cs-flag ${f.csShow ? 'on' : ''}`}
              onClick={() => {
                f.csShow = !f.csShow;
              }}
              title={
                f.csShow
                  ? 'Shown in the Custom Stats panel — tap to remove'
                  : 'Tap to also show this feature’s text in the Custom Stats panel'
              }
            >
              Stats
            </button>
          </div>
        </div>
        <Area
          className="desc-ta"
          onText={v => setPath(S, `features.${i}.desc`, v)}
          data-li={`features.${i}.desc`}
          placeholder="What it does..."
          value={f.desc}
        />{' '}
        <RuleNews f={f} editing />
        {featSwitchView(f, i)}
        {f.combat ? (
          <div
            className="fx-addrow"
            style={{
              margin: '4px 0 0',
            }}
          >
            <span
              className="prep-note"
              style={{
                margin: '0',
              }}
            >
              Uses
            </span>
            {f.usesScale ? (
              <span
                className="prof-uses-val"
                title={`Auto-set from ${usesScaleLabel(f.usesScale)}${num(f.usesScaleBonus) ? ` + ${num(f.usesScaleBonus)}` : ''} (min 1) — updates when the stat changes`}
              >{`= ${num(f.usesMax)}`}</span>
            ) : (
              <Field
                type="number"
                min="0"
                style={{
                  width: '3.125rem',
                }}
                onText={v => setUsesMax(f, v)}
                title="0 = not tracked (passive/at-will)"
                value={num(f.usesMax)}
              />
            )}
            <Pick
              onPick={v => {
                f.usesPer = v;
              }}
              value={f.usesPer === 'long' ? 'long' : 'short'}
            >
              <option value="short">per short rest</option>
              <option value="long">per long rest</option>
            </Pick>
            <Pick
              className="uses-scale-sel"
              onPick={v => setUsesScale(f, v, num(f.usesScaleBonus))}
              title="Tie max uses to a stat instead of typing a fixed number"
              value={f.usesScale || ''}
            >
              <option value="">Fixed number</option>
              <option value="prof">= Proficiency</option>
              <option value="level">= Character level</option>
              {ABILITIES.map(([k, l]) => (
                <option key={k} value={k}>{`= ${l} mod`}</option>
              ))}
              {usesScaleIsFormula(f.usesScale) ? (
                <option value={f.usesScale}>{`= ${String(f.usesScale).toUpperCase()}`}</option>
              ) : null}
            </Pick>
            {f.usesScale && !usesScaleIsFormula(f.usesScale) ? (
              <Pick
                onPick={v => setUsesScale(f, f.usesScale || '', num(v))}
                title="Flat amount added on top, if any — e.g. Divine Sense is 1 + CHA mod"
                value={num(f.usesScaleBonus)}
              >
                {[0, 1, 2, 3].map((n, ix) => (
                  <option key={ix} value={n}>
                    {n ? '+' + n : '+0'}
                  </option>
                ))}
              </Pick>
            ) : null}
          </div>
        ) : null}
        <FeatChoices f={f} />
        {chips.length || picked.length ? (
          <div
            style={{
              marginTop: '6px',
            }}
          >
            {chips}
            {picked}
          </div>
        ) : null}
        {d.t || d._pickerOpen ? (
          <div
            className="fx-addrow"
            style={{
              marginTop: '6px',
            }}
          >
            <Pick
              onPick={v => startEffect(i, v)}
              style={{
                flex: '1 1 10rem',
                minWidth: '0',
                maxWidth: '100%',
              }}
              value={d.t || ''}
            >
              <option value="">+ add effect…</option>
              <option value="stat">Stat bonus (AC, speed, HP…)</option>
              <option value="skill">Skill proficiency / expertise</option>
              <option value="save">Saving throw proficiency</option>
              <option value="savenote">★ Save reminder (advantage, conditional)</option>
              <option value="statformula">Custom stat formula (any formula)</option>
              <option value="note">★ Skill reminder (conditional)</option>
              <option value="statnote">★ Stat reminder (shown on Overview)</option>
            </Pick>
            {stage}
          </div>
        ) : (
          <button
            className="fx-open-btn"
            style={{
              marginTop: '6px',
            }}
            onClick={() => {
              ui.fxDraft[i] = {
                _pickerOpen: true,
              };
            }}
          >
            + Effect
          </button>
        )}
      </div>
    </div>
  );
}
const FeatureCard = observer(({ f, i }: { f: Feature; i: number }) => {
  // Its effect editor, when one opens on this card.
  const d = ui.fxDraft[i];
  useChange(!!(d?.t || d?._pickerOpen), now => {
    const rows = document.querySelectorAll<HTMLElement>(`#featureList [data-featidx="${i}"] .fx-addrow`);
    // Closing, the card is back to its own height: it shrinks from what it was when tapped.
    unfold(
      (now
        ? [...rows].at(-1)
        : document.querySelector<HTMLElement>(`#featureList .feature-card[data-featidx="${i}"]`)) ?? null,
      now,
    );
  });
  return S.featuresLocked ? featureCardLockedView(f, i) : featureCardEditView(f, i);
});
interface Row {
  f: Feature;
  i: number;
}
/** How many of the cards can be used and how many are always on. With only one sort there is nothing to choose between. */
function featKinds() {
  const use = S.features.filter(isUsable).length;
  const on = S.features.length - use;
  return !CLASSIC && S.features.length > 5 && use && on ? { use, on } : null;
}
/** The sort of card asked for, while there is a choice of them on the page. */
const featKind = () => (ui.featKind && featKinds() ? ui.featKind : '');
/** Passes the page's filters: the sort of card, and the box (name or text, in either language). They only count while they
 *  are on the page. */
function featShown(f: Feature) {
  const kind = featKind();
  if (kind && isUsable(f) !== (kind === 'use')) return false;
  const q = S.features.length > 5 ? ui.featQ.trim().toLowerCase() : '';
  return !q || srch(f.title).includes(q) || srch(f.desc).includes(q);
}
// "By Source" — a labeled, collapsible section per FEAT_GROUP_DEFS bucket. Empty buckets (e.g.
// no feats taken yet) are skipped entirely rather than shown empty.
function featuresBySource(): ReactNode {
  const groups = FEAT_GROUP_DEFS.map(def => ({
    def,
    items: [] as Row[],
  }));
  S.features.forEach((f, i) => {
    if (!featShown(f)) return;
    const k = featureGroupKind(f);
    groups
      .find(g => g.def.key === k)!
      .items.push({
        f,
        i,
      });
  });
  const live = groups.filter(g => g.items.length);
  if (!live.length) return null;
  return live.map(g => {
    const collapsed = !ui.featQ && !featKind() && ui.featCollapsed.has(g.def.key); // a filter shows what it finds
    const cardsView = g.items.map(({ f, i }) => <FeatureCard key={i} f={f} i={i} />);
    return (
      <div
        key={g.def.key}
        className={`fv-group ${collapsed ? 'collapsed' : ''}`}
        style={{
          '--src': featureSourceMeta(g.items[0].f).color,
        }}
      >
        <div
          className="fv-group-head"
          onClick={e => {
            const settle = resize(e.currentTarget.nextElementSibling as HTMLElement);
            toggleSection(g.def.key);
            requestAnimationFrame(settle);
          }}
        >
          <span className="fv-group-ic">{g.def.icon}</span>
          <span className="fv-group-name">{g.def.label(g.items.map(x => x.f))}</span>
          <span className="fv-group-count">{g.items.length}</span>
          <span className="fv-group-rule" />
          <span className="fv-group-chev">▾</span>
        </div>
        <div className="fv-group-clip">
          <div
            className="fv-group-cards"
            style={{
              '--cols': Math.min(g.items.length, 4),
            }}
          >
            {cardsView}
          </div>
        </div>
      </div>
    );
  });
}
// "By Level" — one timeline node per level a feature was gained at (race/background bundle into
// Level 1 unless hand-edited), sorted ascending, plus a trailing "Along the Way" node for anything
// with no level set at all (custom entries, by default, until the player gives them one).
function featuresByLevel(): ReactNode {
  const buckets = new Map<number, Row[]>();
  const away: Row[] = [];
  S.features.forEach((f, i) => {
    if (!featShown(f)) return;
    const lv = f.levelAt;
    if (lv == null || lv === '') {
      away.push({
        f,
        i,
      });
      return;
    }
    const n = num(lv);
    if (!buckets.has(n)) buckets.set(n, []);
    buckets.get(n)!.push({
      f,
      i,
    });
  });
  if (!buckets.size && !away.length) return null;
  const sortWithin = (items: Row[]) => items.slice().sort((a, b) => featureSortOrder(a.f) - featureSortOrder(b.f));
  const node = (badgeInner: ReactNode, badgeCls: string, heading: string, items: Row[]) => (
    <div key={heading} className="fv-tl-node">
      <div className="fv-tl-spine">
        <div className={`fv-tl-badge ${badgeCls || ''}`}>{badgeInner}</div>
      </div>
      <div className="fv-tl-body">
        <div className="fv-tl-heading">
          <h3>{heading}</h3>
        </div>
        <div
          className="fv-tl-cards"
          style={{
            '--cols': Math.min(items.length, 4),
          }}
        >
          {sortWithin(items).map(({ f, i }) => (
            <FeatureCard key={i} f={f} i={i} />
          ))}
        </div>
      </div>
    </div>
  );
  const levels = [...buckets.keys()].sort((a, b) => a - b);
  const html = levels.map(n => node(n, '', `Level ${n}`, buckets.get(n)!));
  if (away.length) html.push(node('✎', 'fv-tl-badge-away', 'Along the Way', away));
  return html;
}

/** What a line of the table unrolls: the rest of the card, its rule in full; while editing, its editor. */
function featureDetail(f: Feature, i: number) {
  if (!S.featuresLocked) return <FeatureCard f={f} i={i} />;
  const chips = fxChips(f);
  return (
    <>
      <RuleNews f={f} />
      {f.desc ? <div className="locked-desc">{f.desc}</div> : null}
      <FeatChoices f={f} />
      {featHasSide(f) ? featSwitchView(f, i) : null}
      {chips.length ? <div className="fx-chip-row">{chips}</div> : null}
    </>
  );
}
// "Table": one dense line each, sorted by whichever column is tapped.
function featuresTable(): ReactNode {
  const rows = S.features.map((it, i) => ({ it, i })).filter(({ it }) => featShown(it));
  return rows.length ? <FeaturesTable rows={rows} detail={featureDetail} /> : null;
}

/** Another way to order the features: the same cards travel to their new places. */
function arrange(button: HTMLElement, view: View) {
  if (featView() === view) return;
  const settle = rearrange(document.getElementById('featureList'));
  slideMark(button.parentElement?.querySelector<HTMLElement>('.on'), button);
  S.featuresView = view;
  requestAnimationFrame(settle);
}

/** What I can use, or what is simply true: the first question asked of this page. */
const KindSwitch = observer(() => {
  const n = featKinds();
  if (!n) return null;
  const key = (id: '' | 'use' | 'on', label: string, count: number) => (
    <button
      type="button"
      className={featKind() === id ? 'on' : ''}
      aria-pressed={featKind() === id}
      onClick={() => {
        ui.featKind = id;
      }}
    >
      <span>{label}</span>
      <i>{count}</i>
    </button>
  );
  return (
    <div className="fv-toggle fv-kinds" id="featKinds" role="group" aria-label="Show only">
      {key('', 'All', S.features.length)}
      {key('use', 'To use', n.use)}
      {key('on', 'Always on', n.on)}
    </div>
  );
});

export const FeaturesPage = observer(() => {
  const locked = !!S.featuresLocked;
  return (
    <>
      <div className="mut-station">
        <MutagenStation />
      </div>
      <div className="panel">
        <h2>
          {'Features & Traits'}
          <EditSwitch
            locked={locked}
            id="featuresLockBtn"
            title={locked ? 'Locked — tap to unlock editing' : 'Unlocked — tap to lock into a compact view'}
            onClick={() => {
              S.featuresLocked = !S.featuresLocked;
            }}
          />
        </h2>
        {/* One toolbar row: the view switch, and (unlocked) "+ Feature" and "+ Custom feature" at the far end.
            A custom card can be filed as a feat (or anything else) from its own "filed under" picker. */}
        <div className="fv-bar">
          <div className="fv-toggle" id="featuresViewToggle">
            <button
              type="button"
              className={featView() === 'source' ? 'on' : ''}
              onClick={e => arrange(e.currentTarget, 'source')}
            >
              By Source
            </button>
            <button
              type="button"
              className={featView() === 'level' ? 'on' : ''}
              onClick={e => arrange(e.currentTarget, 'level')}
            >
              By Level
            </button>
            {CLASSIC ? null : (
              <button
                type="button"
                className={featView() === 'table' ? 'on' : ''}
                onClick={e => arrange(e.currentTarget, 'table')}
              >
                <span className="fv-as-table">Table</span>
              </button>
            )}
          </div>
          <KindSwitch />
          {S.features.length > 5 && !CLASSIC ? (
            <Field
              type="text"
              id="featFind"
              className="fv-find"
              dir="auto"
              placeholder="Filter your features…"
              autoComplete="off"
              value={ui.featQ}
              onText={v => {
                ui.featQ = v;
              }}
            />
          ) : null}
          <div className="fx-addrow" id="featuresEditBar" style={locked ? { display: 'none' } : undefined}>
            <FeaturePicker />
            <button
              type="button"
              className="add-btn fp-open"
              id="addFeatureBtn"
              title="A feature, feat or trait that isn't in the library — homebrew, DM-granted, or your own wording"
              onClick={() => addBlank({ kind: 'custom' })}
            >
              + Custom feature
            </button>
          </div>
        </div>
        <div id="featureList">
          <FeatureList />
        </div>
      </div>
      <div className="grid g2">
        <div className="panel">
          <h2>Other Proficiencies</h2>
          <div
            className="fx-addrow"
            style={{
              margin: '0 0 10px',
              position: 'relative',
            }}
          >
            <Library
              id="profSearch"
              panelId="profResults"
              style={{ flex: '1 1 auto' }}
              placeholder="+ Search armor, weapon & tool proficiencies…"
              entries={pickList(PROFICIENCIES, () => S.otherProfs)}
              custom={customEntry(PROFICIENCIES, () => S.otherProfs)}
              group={e => e.g}
              render={e =>
                e.g === 'Custom' ? (
                  `+ Add "${e.n}"`
                ) : (
                  <>
                    {e.n}
                    <small>{e.d || ''}</small>
                  </>
                )
              }
              itemAttr={e => ({ 'data-profpick': e.n })}
              onPick={e => addTo(S.otherProfs, e.n)}
              empty="No matches"
            />
          </div>
          <div id="profChips">
            <Chips list={S.otherProfs} empty="No proficiencies picked yet — search above to add one." />
          </div>
          <BindArea
            path="profLang"
            placeholder="Anything else — homebrew tools, specific weapon models, notes…"
            style={{
              marginTop: '10px',
            }}
          />
        </div>
        <div className="panel">
          <h2>Languages</h2>
          <div
            className="fx-addrow"
            style={{
              margin: '0 0 10px',
              position: 'relative',
            }}
          >
            <Library
              id="langSearch"
              panelId="langResults"
              style={{ flex: '1 1 auto' }}
              placeholder="+ Search or type a language…"
              entries={pickList(LANGUAGES, () => S.languages)}
              custom={customEntry(LANGUAGES, () => S.languages)}
              group={e => e.g}
              render={e => (e.g === 'Custom' ? `+ Add "${e.n}"` : e.n)}
              itemAttr={e => ({ 'data-langpick': e.n })}
              onPick={e => addTo(S.languages, e.n)}
              empty="No matches"
            />
          </div>
          <div id="langChips">
            <Chips list={S.languages} empty="No languages picked yet — search above to add one." />
          </div>
        </div>
      </div>
    </>
  );
});
