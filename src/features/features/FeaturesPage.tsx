import { toJS } from 'mobx';
import { observer } from 'mobx-react-lite';
import type { ReactNode } from 'react';
import { Fragment, useRef, useState } from 'react';
import { useClickAway } from '../../components/common';
import { uiConfirm } from '../../components/dialogs';
import { Area, BindArea, Field, Pick } from '../../components/fields';
import { AB_COLOR } from '../../components/glyphs';
import { BACKGROUND_LIB } from '../../data/backgrounds';
import { ABILITIES, SKILLS } from '../../data/classes-races';
import { FEATURE_LIB, LANGUAGES, PROFICIENCIES, RACE_LIB } from '../../data/libraries';
import {
  featHasSide,
  fxAmount,
  usesScaleIsFormula,
  usesScaleLabel,
  usesScaleValue,
  xSkills,
} from '../../rules/effects';
import {
  ADD_TEMPLATES,
  backgroundEntryIsMine,
  backgroundEntryToFeature,
  classIdFromGroupName,
  FEAT_GROUP_DEFS,
  FX_STATS,
  featureGroupKind,
  featureSortOrder,
  featureSourceMeta,
  fxChipCls,
  fxChipLabel,
  hasMutagencraft,
  isMutagen,
  libEntryIsMine,
  libEntryToFeature,
  mutBrewCap,
  mutFormulaCap,
  mutLib,
  raceEntryIsMine,
  raceEntryToFeature,
  srcKindMeta,
} from '../../rules/features';
import { S } from '../../store/state';
import type { FxDraft } from '../../store/ui';
import { ui } from '../../store/ui';
import type { Effect, Feature, FeatureSource, LibEntry, NamedEntry } from '../../types';
import { capLetter, fmt, num, setPath, srch } from '../../util';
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
    L = num(S.level) || 1;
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
  const sv = usesScaleValue(scale, bonus);
  if (sv == null) return;
  f.usesMax = sv;
  f.usesUsed = Math.min(num(f.usesUsed), sv);
}
function deleteFeature(i: number) {
  const name = S.features[i]?.title.trim() || 'this feature';
  uiConfirm(`Delete "${name}"? This can't be undone.`, { title: 'Delete?', ok: 'Delete', danger: true }).then(ok => {
    if (!ok) return;
    S.features.splice(i, 1);
    ui.fxDraft = {}; // drafts are keyed by position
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

const libMatches = (e: LibEntry, q: string) =>
  !q || srch(e.n).includes(q) || srch(e.g).includes(q) || srch(e.d || '').includes(q);
const scoped = (lib: LibEntry[], mine: (e: LibEntry) => boolean) => (q: string) => {
  const order = [...new Set(lib.map(e => e.g))];
  return lib
    .filter(e => (!ui.libScopeMine || mine(e)) && libMatches(e, q))
    .sort((a, b) => order.indexOf(a.g) - order.indexOf(b.g));
};
const entryRow = (e: LibEntry, level: boolean) => (
  <>
    {`${e.combat ? '⚔ ' : ''}${level && e.l ? `${e.l} · ` : ''}${e.n}`}
    <small>{e.d || ''}</small>
  </>
);
const scopeHint = (what: string) =>
  `No matches${ui.libScopeMine ? ` — "Mine only" is on, tap it to search ${what}` : ''}`;

// "Smart" add: library entries already know if they're combat-relevant and how many uses per rest, so a
// feature like Action Surge shows up on the Combat tab immediately. "Cleric — Life Domain" groups are
// subclass features and get their own source kind.
function addLibFeature(ent: LibEntry) {
  const isSub = ent.g.includes(' — ');
  const source: FeatureSource =
    ent.g === 'Feats'
      ? { kind: 'feat' }
      : {
          kind: isSub ? 'subclass' : 'class',
          classId: classIdFromGroupName(ent.g),
          className: ent.g,
          ...(isSub ? { subclassName: ent.g.split(' — ')[1] } : {}),
        };
  S.features.push(libEntryToFeature(ent, source));
}
function addBlank(source: FeatureSource) {
  S.features.push({ ...ADD_TEMPLATES.features(), source });
  requestAnimationFrame(() => {
    const els = document.querySelectorAll<HTMLInputElement>('#featureList input.feature-title');
    els[els.length - 1]?.focus();
  });
}
const FeatureList = observer(() => (
  <>
    {(S.featuresView === 'level' ? featuresByLevel() : featuresBySource()) || (
      <div className="fv-empty">No features yet — search above or add one below.</div>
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
export function featureCardLockedView(f: Feature, i: number) {
  const src = featureSourceMeta(f);
  const chips = (f.fx || []).map((x, ix) => (
    <span key={ix} className={`fx-chip ro${fxChipCls(f, x)}`}>
      {fxChipLabel(x)}
    </span>
  ));
  // The level badge is only shown grouped "By Source" — in "By Level" view the timeline node
  // above the card already says the level, so repeating it on every card would be noise.
  const lvlBadge =
    S.featuresView !== 'level' && f.levelAt != null && f.levelAt !== '' ? (
      <span className="feat-lvl-badge">{`Lv ${f.levelAt}`}</span>
    ) : null;
  return (
    <div
      className={`feature-card locked${f.toggle ? (f.on ? ' tg-on' : ' tg-off') : ''}`}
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
            {src.byline ? <span className="feature-byline">{src.byline}</span> : null}{' '}
            <span className="cf-name">{f.title || 'Feature'}</span>
          </div>
          <div className="feat-cf-tags">
            {lvlBadge}
            {f.combat ? <span className="cf-tag">⚔</span> : null}
          </div>
        </div>
        {f.desc ? <div className="locked-desc">{f.desc}</div> : null}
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
            width: '150px',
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
            minWidth: '180px',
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
            minWidth: '170px',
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
            width: '150px',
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
              width: '90px',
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
            minWidth: '180px',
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
            width: '190px',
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
            minWidth: '180px',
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
                  width: '50px',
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
        {chips.length ? (
          <div
            style={{
              marginTop: '6px',
            }}
          >
            {chips}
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
                flex: '1 1 160px',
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
const FeatureCard = observer(({ f, i }: { f: Feature; i: number }) =>
  S.featuresLocked ? featureCardLockedView(f, i) : featureCardEditView(f, i),
);
interface Row {
  f: Feature;
  i: number;
}
// "By Source" — a labeled, collapsible section per FEAT_GROUP_DEFS bucket. Empty buckets (e.g.
// no feats taken yet) are skipped entirely rather than shown empty.
function featuresBySource(): ReactNode {
  const groups = FEAT_GROUP_DEFS.map(def => ({
    def,
    items: [] as Row[],
  }));
  S.features.forEach((f, i) => {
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
    const collapsed = ui.featCollapsed.has(g.def.key);
    const cardsView = g.items.map(({ f, i }) => <FeatureCard key={i} f={f} i={i} />);
    return (
      <div
        key={g.def.key}
        className={`fv-group ${collapsed ? 'collapsed' : ''}`}
        style={{
          '--src': featureSourceMeta(g.items[0].f).color,
        }}
      >
        <div className="fv-group-head" onClick={() => toggleSection(g.def.key)}>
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
          <button
            className={`lock-toggle${locked ? ' locked' : ''}`}
            id="featuresLockBtn"
            title={locked ? 'Locked — tap to unlock editing' : 'Unlocked — tap to lock into a compact view'}
            onClick={() => {
              S.featuresLocked = !S.featuresLocked;
            }}
          >
            {locked ? '🔒' : '🔓'}
          </button>
        </h2>
        <div
          className="fx-addrow"
          id="featuresEditBar"
          style={{ margin: '0 0 12px', display: locked ? 'none' : undefined }}
        >
          <div
            style={{
              position: 'relative',
              flex: '0 0 300px',
            }}
          >
            <Library
              id="libSearch"
              panelId="libResults"
              style={{ width: '100%' }}
              placeholder="+ Search class features & feats…"
              entries={scoped(FEATURE_LIB, libEntryIsMine)}
              group={e => e.g}
              render={e => entryRow(e, true)}
              onPick={addLibFeature}
              empty={scopeHint('the whole library')}
            />
          </div>
          <div
            style={{
              position: 'relative',
              flex: '0 0 260px',
            }}
          >
            <Library
              id="raceSearch"
              panelId="raceResults"
              style={{ width: '100%' }}
              placeholder="+ Search race traits…"
              entries={scoped(RACE_LIB, raceEntryIsMine)}
              group={e => e.g}
              render={e => entryRow(e, false)}
              onPick={e => {
                S.features.push(raceEntryToFeature(e, { kind: 'race', raceName: e.g }));
              }}
              empty={scopeHint('every heritage')}
            />
          </div>
          <div
            style={{
              position: 'relative',
              flex: '0 0 240px',
            }}
          >
            <Library
              id="backgroundSearch"
              panelId="backgroundResults"
              style={{ width: '100%' }}
              placeholder="+ Search background traits…"
              entries={scoped(BACKGROUND_LIB, backgroundEntryIsMine)}
              group={e => e.g}
              render={e => entryRow(e, false)}
              onPick={e => {
                S.features.push(backgroundEntryToFeature(e, { kind: 'background', backgroundName: e.g }));
              }}
              empty={scopeHint('every background')}
            />
          </div>
          <button
            type="button"
            className={`lib-scope${ui.libScopeMine ? ' on' : ''}`}
            id="libScope"
            title="Narrow all three searches to what your class, subclass, heritage and background actually give you"
            onClick={() => {
              ui.libScopeMine = !ui.libScopeMine;
            }}
          >
            {ui.libScopeMine ? '⌾ Mine only' : '◎ Whole library'}
          </button>
          <span
            className="prep-note"
            style={{
              margin: '0',
            }}
          >
            effects come pre-attached
          </span>
        </div>
        <div className="fv-toggle" id="featuresViewToggle">
          <button
            type="button"
            className={S.featuresView !== 'level' ? 'on' : ''}
            onClick={() => {
              S.featuresView = 'source';
            }}
          >
            By Source
          </button>
          <button
            type="button"
            className={S.featuresView === 'level' ? 'on' : ''}
            onClick={() => {
              S.featuresView = 'level';
            }}
          >
            By Level
          </button>
        </div>
        <div id="featureList">
          <FeatureList />
        </div>
        <div
          className="fx-addrow"
          style={{
            marginTop: '0',
          }}
        >
          <button
            className="add-btn"
            id="addFeatureBtn"
            style={locked ? { display: 'none' } : undefined}
            onClick={() => addBlank({ kind: 'custom' })}
          >
            + Add feature
          </button>
          <button
            className="add-btn"
            id="addFeatBtn"
            style={locked ? { display: 'none' } : undefined}
            onClick={() => addBlank({ kind: 'feat', custom: true })}
            title="For a DM-granted feat, or any feat not in the search above"
          >
            + Add custom feat
          </button>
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
