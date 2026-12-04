import { observer } from 'mobx-react-lite';
import { Fragment, useEffect, useRef, useState } from 'react';
import { CloseX, Modal } from '../../components/common';
import { dialogOpen, uiConfirm } from '../../components/dialogs';
import { Field } from '../../components/fields';
import { BACKGROUND_LIB } from '../../data/backgrounds';
import { CLASSES } from '../../data/classes-races';
import { FEATURE_LIB, RACE_LIB } from '../../data/libraries';
import { fxDescribe } from '../../rules/effects';
import {
  backgroundEntryIsMine,
  backgroundEntryToFeature,
  classIdFromGroupName,
  libEntryToFeature,
  raceEntryIsMine,
  raceEntryToFeature,
} from '../../rules/features';
import { S } from '../../store/state';
import { ui } from '../../store/ui';
import type { Feature, FeatureSource, LibEntry } from '../../types';
import { num, srch } from '../../util';

// ---------- Adding a feature from the libraries ----------
// A small "+ Feature" button opens one search over everything a sheet can take from the books — class and
// subclass features, feats, race traits, background traits. Results are ranked (a name that starts with what
// you typed first, then names that contain it, then entries that only mention it in their text), each row
// says where it comes from, whether it's already on the sheet or unlocks later, and a tap anywhere on a row
// adds it. "Details" opens its full text and exactly what it does without adding it.

type Kind = 'class' | 'subclass' | 'feat' | 'race' | 'background';
interface PickEntry {
  e: LibEntry;
  kind: Kind;
  order: number;
}
const KINDS: [Kind | 'all', string][] = [
  ['all', 'All'],
  ['class', 'Class'],
  ['subclass', 'Subclass'],
  ['feat', 'Feats'],
  ['race', 'Race'],
  ['background', 'Background'],
];
const ALL: PickEntry[] = [
  ...FEATURE_LIB.map(e => ({
    e,
    kind: (e.g === 'Feats' ? 'feat' : e.g.includes(' — ') ? 'subclass' : 'class') as Kind,
  })),
  ...RACE_LIB.map(e => ({ e, kind: 'race' as Kind })),
  ...BACKGROUND_LIB.map(e => ({ e, kind: 'background' as Kind })),
].map((x, order) => ({ ...x, order }));
const LIMIT = 120;

/** Your own class/subclass group (whatever the level), so later features can show as "unlocks at …". */
function ownGroup(e: LibEntry) {
  const c = CLASSES[S.classId];
  return !!c && (e.g === c.name || (!!S.subclass && e.g === `${c.name} — ${S.subclass}`));
}
function isMine(p: PickEntry) {
  if (p.kind === 'feat') return true;
  if (p.kind === 'race') return raceEntryIsMine(p.e);
  if (p.kind === 'background') return backgroundEntryIsMine(p.e);
  return ownGroup(p.e);
}
function lockedAt(p: PickEntry) {
  return (p.kind === 'class' || p.kind === 'subclass') && ownGroup(p.e) && num(p.e.l) > num(S.level) ? num(p.e.l) : 0;
}
function onSheet(e: LibEntry) {
  return (S.features || []).some(f => f.title === e.n);
}
/** 0 name starts with it · 1 a word of the name does · 2 the name or source has it · 3 only the text. -1 = no match. */
function score(p: PickEntry, q: string) {
  if (!q) return 0;
  const n = srch(p.e.n);
  if (n.startsWith(q)) return 0;
  if (n.includes(` ${q}`)) return 1;
  if (n.includes(q) || srch(p.e.g).includes(q)) return 2;
  return srch(p.e.d || '').includes(q) ? 3 : -1;
}
export function addFromLibrary(p: { e: LibEntry; kind: Kind }) {
  const ent = p.e;
  if (p.kind === 'race') {
    S.features.push(raceEntryToFeature(ent, { kind: 'race', raceName: ent.g }));
    return;
  }
  if (p.kind === 'background') {
    S.features.push(backgroundEntryToFeature(ent, { kind: 'background', backgroundName: ent.g }));
    return;
  }
  // Library entries already know if they're combat-relevant and how many uses per rest, so a feature like
  // Action Surge shows up on Combat at once. "Cleric — Life Domain" groups are subclass features.
  const isSub = p.kind === 'subclass';
  const source: FeatureSource =
    p.kind === 'feat'
      ? { kind: 'feat' }
      : {
          kind: isSub ? 'subclass' : 'class',
          classId: classIdFromGroupName(ent.g),
          className: ent.g,
          ...(isSub ? { subclassName: ent.g.split(' — ')[1] } : {}),
        };
  S.features.push(libEntryToFeature(ent, source));
}
/** The small tags on a row: what kind of thing it is. */
function badges(e: LibEntry): string[] {
  const out: string[] = [];
  if (e.combat) out.push('⚔ Combat');
  if (e.toggle) out.push('◉ Switch');
  if (e.usesLv || e.usesMax || e.usesScale) out.push(`Uses per ${e.usesPer === 'long' ? 'long' : 'short'} rest`);
  if (e.costFrom) out.push(`Costs ${e.costFrom}`);
  if (e.pool && e.pickCap) out.push(`Choose ${e.poolLabel || 'options'}`);
  return out;
}

export const FeaturePicker = observer(() => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="add-btn fp-open" id="featureAddBtn" onClick={() => setOpen(true)}>
        + Feature
      </button>
      {open ? <FeaturePickerModal onClose={() => setOpen(false)} /> : null}
    </>
  );
});

const FeaturePickerModal = observer(({ onClose }: { onClose: () => void }) => {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<Kind | 'all'>('all');
  const [sel, setSel] = useState(-1);
  const [peek, setPeek] = useState(-1);
  const [added, setAdded] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const qq = q.trim().toLowerCase();
  useEffect(() => search.current?.focus(), []);

  const rows = ALL.filter(p => (kind === 'all' || p.kind === kind) && (!ui.libScopeMine || isMine(p)))
    .map(p => ({ ...p, s: score(p, qq) }))
    .filter(p => p.s >= 0)
    .sort((a, b) => a.s - b.s || Number(isMine(b)) - Number(isMine(a)) || a.order - b.order);
  const shown = rows.slice(0, LIMIT);
  // Keep the highlighted row in view while moving with the arrow keys.
  useEffect(() => {
    list.current?.querySelector('.item.sel')?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  const heading = (i: number) => {
    const p = shown[i];
    if (qq) {
      const prev = shown[i - 1];
      if (i === 0 && p.s < 3) return 'Matching names';
      if (p.s === 3 && (!prev || prev.s < 3)) return 'Mentioned in the description';
      return null;
    }
    return i === 0 || shown[i - 1].e.g !== p.e.g ? p.e.g : null;
  };
  // A tap anywhere on a row adds it. One already on the sheet asks first, so a stray double tap doesn't
  // leave two copies (some feats can be taken twice, so it isn't refused outright).
  const add = async (p: PickEntry | undefined) => {
    if (!p) return;
    if (
      onSheet(p.e) &&
      !(await uiConfirm(`"${p.e.n}" is already on your sheet. Add another copy?`, { ok: 'Add again' }))
    )
      return;
    addFromLibrary(p);
    setAdded(p.e.n);
  };
  const close = () => {
    if (!dialogOpen()) onClose();
  };
  return (
    <Modal open onClose={close} className="modal fp-modal" bgId="featurePickerModal">
      <div className="fp-head">
        <h2>Add a feature</h2>
        <CloseX onClick={close} />
      </div>
      <Field
        type="text"
        id="libSearch"
        className="fp-search"
        placeholder="Search class features, feats, race and background traits…"
        autoComplete="off"
        inputRef={search}
        value={q}
        onText={v => {
          setQ(v);
          setSel(-1);
        }}
        onKeyDown={e => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const d = e.key === 'ArrowDown' ? 1 : -1;
            setSel(Math.max(0, Math.min(shown.length - 1, sel + d)));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            add(shown[Math.max(sel, 0)]);
          }
        }}
      />
      <div className="fp-filters">
        {KINDS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            className={`fp-chip${kind === k ? ' on' : ''}`}
            onClick={() => {
              setKind(k);
              setSel(-1);
            }}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          className={`lib-scope${ui.libScopeMine ? ' on' : ''}`}
          id="libScope"
          title="Only what your class, subclass, heritage and background give you (plus feats)"
          onClick={() => {
            ui.libScopeMine = !ui.libScopeMine;
            setSel(-1);
          }}
        >
          {ui.libScopeMine ? '⌾ Mine only' : '◎ Whole library'}
        </button>
      </div>
      <div id="libResults" className="fp-list" ref={list}>
        {shown.length ? (
          shown.map((p, i) => {
            const h = heading(i);
            const locked = lockedAt(p);
            const have = onSheet(p.e);
            const open = peek === p.order;
            return (
              <Fragment key={p.order}>
                {h ? <div className="grp">{h}</div> : null}
                <div
                  className={`item fp-row${sel === i ? ' sel' : ''}${locked ? ' locked' : ''}${have ? ' have' : ''}`}
                  role="button"
                  tabIndex={0}
                  title={`Add "${p.e.n}"`}
                  onClick={() => add(p)}
                  onKeyDown={e => {
                    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      add(p);
                    }
                  }}
                >
                  <div className="fp-row-top">
                    <span className="fp-plus" aria-hidden="true">
                      +
                    </span>
                    <span className="fp-name">{p.e.n}</span>
                    <span className="fp-src">{p.e.g}</span>
                    {num(p.e.l) > 0 && p.kind !== 'feat' ? <span className="fp-src">{`Level ${p.e.l}`}</span> : null}
                    <button
                      type="button"
                      className={`fp-more${open ? ' on' : ''}`}
                      aria-expanded={open}
                      onClick={e => {
                        e.stopPropagation();
                        setPeek(open ? -1 : p.order);
                      }}
                    >
                      {open ? 'Less ▴' : 'Details ▾'}
                    </button>
                  </div>
                  <div className="fp-badges">
                    {have ? <span className="fp-badge have">✓ On your sheet</span> : null}
                    {locked ? <span className="fp-badge locked">{`🔒 Unlocks at level ${locked}`}</span> : null}
                    {badges(p.e).map(b => (
                      <span key={b} className="fp-badge">
                        {b}
                      </span>
                    ))}
                  </div>
                  {open ? <FeaturePreview e={p.e} /> : <small className="fp-desc">{p.e.d || ''}</small>}
                </div>
              </Fragment>
            );
          })
        ) : (
          <div className="empty">
            {ui.libScopeMine
              ? 'No matches in your own features — switch to "Whole library" to search every book.'
              : 'No matches.'}
          </div>
        )}
        {rows.length > LIMIT ? (
          <div className="empty">{`${rows.length - LIMIT} more — keep typing to narrow the list.`}</div>
        ) : null}
      </div>
      <div className="fp-foot" aria-live="polite">
        <span className={`fp-added${added ? ' ok' : ''}`}>
          {added ? `Added "${added}"` : 'Tap a feature to add it to your sheet.'}
        </span>
        <button type="button" className="add-btn" onClick={close}>
          Done
        </button>
      </div>
    </Modal>
  );
});
/** The full text, and what it does in plain sentences (the same ones Combat's Active list uses). */
const FeaturePreview = ({ e }: { e: LibEntry }) => {
  const lines = fxDescribe({ title: e.n, desc: e.d, fx: e.fx || [], state: e.state } as Feature);
  return (
    <div className="fp-preview">
      <p className="fp-text">{e.d || ''}</p>
      {lines.length ? (
        <ul className="fp-fx">
          {lines.map((l, j) => (
            <li key={j} className={l.side ? 'side' : ''}>
              {l.side ? <b>Drawback:</b> : null}
              {l.side ? ' ' : null}
              <span>{l.text}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {e.modes?.length ? (
        <p className="fp-modes">
          <b>Choose one each time:</b> <span>{e.modes.map(m => m.n).join(', ')}</span>
        </p>
      ) : null}
    </div>
  );
};
