import { observer } from 'mobx-react-lite';
import { Fragment, useEffect, useRef, useState } from 'react';
import { CloseX, Modal } from '../../components/common';
import { Field, Pick } from '../../components/fields';
import { SP_ICON, SP_SCHOOL, SPELL_DB, spellMetaDefault } from '../../data/spells';
import {
  arcanumCast,
  arcanumLevels,
  castingClasses,
  defaultLearnClass,
  mainCaster,
  maxSpellLevel,
  slotsFor,
} from '../../rules/casting';
import { classDef, classLevel, className, subclassOf } from '../../rules/classes';
import { ordinalLevel, spellFromIndex, spellTier } from '../../rules/spells';
import { classSpellList, offListNote } from '../../rules/subclassSpells';
import { S } from '../../store/state';
import { ui } from '../../store/ui';
import type { Spell, SpellDef } from '../../types';
import { num, srch } from '../../util';

// ---------- Add spells: the spell library as a picker ----------
// Same shape as the Features tab's library picker: search, filters, tap a row to read it, "+ Add" to put it
// on the sheet (several in a row — the picker stays open), Undo for the last one. Spells are filtered by
// level (the chips) and school, and land in their own level's chapter as the class chosen under "as".

const ALL: SpellDef[] = Object.values(SPELL_DB).sort((a, b) => a.lv - b.lv || a.n.localeCompare(b.n));
const LIMIT = 160;
const LEVEL_CHIPS: [number | 'all', string][] = [
  ['all', 'All'],
  [0, 'Cantrips'],
  ...Array.from({ length: 9 }, (_, i) => [i + 1, ordinalLevel(i + 1)] as [number, string]),
];
/** The highest spell level this sheet has slots for (ordinary or pact) — higher ones are greyed, not hidden. */
function highestSlot() {
  let hi = 0;
  slotsFor().forEach((n, i) => {
    if (n) hi = i + 1;
  });
  S.spellLevels.forEach((l, L) => {
    if (L && num(l.total)) hi = Math.max(hi, L);
  });
  return Math.max(hi, num(S.pact?.total) ? num(S.pact?.lv) : 0);
}
/** The class a pick is learned as ('' = innate, or no casting class): the one chosen under "as", else the
 *  first class that casts now (defaultLearnClass). */
function learnAsClass() {
  const as = ui.spellLearnAs;
  if (as === 'innate') return '';
  return as && castingClasses().some(c => c.classId === as) ? as : defaultLearnClass();
}
/** The "as" picker's value: '' stands for the main caster, whose spells stay untagged. */
function learnAsValue() {
  if (ui.spellLearnAs === 'innate') return 'innate';
  const id = learnAsClass();
  return id === mainCaster() ? '' : id;
}
/** Which levels to grey out, and why. With two or more casting classes each class learns spells only as high
 *  as it would single-classed (a Cleric 5 / Sorcerer 5 has 5th-level slots, but neither learns 5th-level spells);
 *  a Warlock's Mystic Arcanum levels are open too. Otherwise: above the highest slot. */
function ceilingOf(): { hi: number; open: number[]; why: string } {
  const id = learnAsClass();
  if (id && castingClasses().length > 1) {
    const L = classLevel(id);
    return {
      hi: maxSpellLevel(id, L, subclassOf(id)),
      open: arcanumLevels(id, L),
      why: `Above what ${className(id)} ${L} can learn`,
    };
  }
  return { hi: highestSlot(), open: id ? arcanumLevels(id, classLevel(id)) : [], why: 'Above your highest spell slot' };
}
const onSheet = (n: string) => S.spellLevels.some(l => l.spells.some(sp => (sp.name || '').trim() === n));
/** Whose spell a pick becomes: the main caster's stays untagged; innate magic is cast without a slot; a
 *  Warlock's Mystic Arcanum spell once a long rest, without a slot. */
function ownership(lv: number): Partial<Spell> {
  if (ui.spellLearnAs === 'innate')
    return { cls: 'other', free: { n: 1, per: lv ? 'long' : 'will', used: 0, noSlot: true } };
  const id = learnAsClass();
  return { ...(id && classDef(id) && id !== mainCaster() ? { cls: id } : {}), ...arcanumCast(id, lv) };
}
export function openSpellPicker(level: number | 'all' = 'all') {
  ui.spellPicker = { level };
}

export const SpellPicker = observer(() => {
  const at = ui.spellPicker;
  return at ? <SpellPickerModal level={at.level} onClose={() => (ui.spellPicker = null)} /> : null;
});

const SpellPickerModal = observer(({ level, onClose }: { level: number | 'all'; onClose: () => void }) => {
  const [q, setQ] = useState('');
  const [lv, setLv] = useState<number | 'all'>(level);
  const [school, setSchool] = useState('');
  const [peek, setPeek] = useState('');
  const [everything, setEverything] = useState(false);
  const [added, setAdded] = useState<{ name: string; L: number } | null>(null);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => search.current?.focus(), []);
  const ceil = ceilingOf();
  const beyond = (L: number) => L > ceil.hi && !ceil.open.includes(L);
  const qq = q.trim().toLowerCase();
  // The class's own list first; every other spell is one tap away and can always be added.
  const cls = learnAsClass();
  const list = cls ? classSpellList(cls, subclassOf(cls)) : null;
  const own = !!list && !everything;
  const found = ALL.filter(
    e =>
      (lv === 'all' || e.lv === lv) &&
      (!school || e.sc === school) &&
      (!qq || srch(e.n).includes(qq) || srch(SP_SCHOOL[e.sc] || '').includes(qq)),
  );
  const rows = own ? found.filter(e => list.has(e.n)) : found;
  const outside = found.length - rows.length;
  const shown = rows.slice(0, LIMIT);
  const add = (e: SpellDef) => {
    S.spellLevels[e.lv].spells.push({ name: e.n, prep: false, ...spellFromIndex(e.n), ...ownership(e.lv) });
    setAdded({ name: e.n, L: e.lv });
  };
  const undo = () => {
    if (!added) return;
    const list = S.spellLevels[added.L].spells;
    const i = list.map(sp => sp.name).lastIndexOf(added.name);
    if (i >= 0) list.splice(i, 1);
    setAdded(null);
  };
  // A spell the library doesn't have (homebrew, a reflavoured one): a blank row at the chosen level, opened to edit.
  const custom = () => {
    const L = lv === 'all' ? 1 : lv;
    S.spellLevels[L].spells.push({
      name: q.trim(),
      prep: false,
      meta: '',
      desc: '',
      castTag: '',
      conc: false,
      ritual: false,
      dmg: '',
      dmgType: '',
      ...ownership(L),
    });
    onClose();
    ui.spellEdit = { L, i: S.spellLevels[L].spells.length - 1 };
  };
  const classes = castingClasses();
  return (
    <Modal open onClose={onClose} className="modal fp-modal sp-picker" bgId="spellPickerModal">
      <div className="fp-head">
        <h2>Add spells</h2>
        <CloseX onClick={onClose} />
      </div>
      <div className="sp-picker-top">
        <Field
          type="text"
          id="spellSearch"
          className="fp-search"
          placeholder="Search by name or school…"
          autoComplete="off"
          inputRef={search}
          value={q}
          onText={setQ}
          onKeyDown={e => {
            if (e.key === 'Enter' && shown[0]) {
              e.preventDefault();
              add(shown[0]);
            }
          }}
        />
        <label className="add-as">
          <span>as</span>
          <Pick
            value={learnAsValue()}
            onPick={v => {
              ui.spellLearnAs = v;
            }}
          >
            {classes.length ? (
              classes.map(c => (
                <option key={c.classId} value={c.classId === mainCaster() ? '' : c.classId}>
                  {`${className(c.classId)} spell`}
                </option>
              ))
            ) : (
              <option value="">Spell</option>
            )}
            <option value="innate">✦ Innate — no slot (race, feat, item)</option>
          </Pick>
        </label>
      </div>
      {list ? (
        <div className="fp-filters sp-scope" role="group" aria-label="Which spells">
          <button
            type="button"
            className={`fp-chip${own ? ' on' : ''}`}
            aria-pressed={own}
            onClick={() => setEverything(false)}
          >
            {`${className(cls)} spells`}
          </button>
          <button
            type="button"
            className={`fp-chip${own ? '' : ' on'}`}
            aria-pressed={!own}
            onClick={() => setEverything(true)}
          >
            All spells
          </button>
        </div>
      ) : null}
      <div className="fp-filters sp-levels">
        {LEVEL_CHIPS.map(([k, label]) => (
          <button
            key={String(k)}
            type="button"
            className={`fp-chip${lv === k ? ' on' : ''}${typeof k === 'number' && beyond(k) ? ' beyond' : ''}`}
            title={typeof k === 'number' && beyond(k) ? ceil.why : undefined}
            onClick={() => setLv(k)}
          >
            {label}
          </button>
        ))}
        <Pick className="sp-school" value={school} onPick={setSchool} title="School">
          <option value="">Any school</option>
          {Object.entries(SP_SCHOOL).map(([k, n]) => (
            <option key={k} value={k}>
              {n}
            </option>
          ))}
        </Pick>
      </div>
      <div id="spellResults" className="fp-list">
        {shown.length ? (
          shown.map((e, i) => {
            const have = onSheet(e.n);
            const open = peek === e.n;
            const head = i === 0 || shown[i - 1].lv !== e.lv;
            return (
              <Fragment key={e.n}>
                {head ? <div className="grp">{e.lv === 0 ? 'Cantrips' : `${ordinalLevel(e.lv)} Level`}</div> : null}
                <div
                  className={`item fp-row sp-row tier${spellTier(e.lv)}${have ? ' have' : ''}${open ? ' open' : ''}${beyond(e.lv) ? ' beyond' : ''}`}
                  role="button"
                  tabIndex={0}
                  aria-expanded={open}
                  onClick={() => setPeek(open ? '' : e.n)}
                  onKeyDown={ev => {
                    if (ev.target === ev.currentTarget && (ev.key === 'Enter' || ev.key === ' ')) {
                      ev.preventDefault();
                      setPeek(open ? '' : e.n);
                    }
                  }}
                >
                  <div className="fp-row-top">
                    <span className="sp-badge">{SP_ICON[e.sc] || ''}</span>
                    <div className="fp-main">
                      <div className="fp-line">
                        <span className="fp-name">{e.n}</span>
                        {have ? <span className="fp-badge have">✓ On your sheet</span> : null}
                        {!own && list && !list.has(e.n) ? (
                          <span className="fp-badge">{offListNote(e.n, cls, '', list)}</span>
                        ) : null}
                      </div>
                      <div className="fp-line">
                        <span className="fp-src">{SP_SCHOOL[e.sc]}</span>
                        <span className="fp-src">{spellMetaDefault(e.n)}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="fp-add"
                      title={`Add "${e.n}"`}
                      onClick={ev => {
                        ev.stopPropagation();
                        add(e);
                      }}
                    >
                      + Add
                    </button>
                  </div>
                  {open ? <p className="fp-preview fp-text">{spellFromIndex(e.n).desc}</p> : null}
                </div>
              </Fragment>
            );
          })
        ) : (
          <div className="empty">No matches.</div>
        )}
        {own && qq && outside ? (
          <button type="button" className="fp-undo sp-outside" onClick={() => setEverything(true)}>
            {`${outside} more outside the ${className(cls)} list`}
          </button>
        ) : null}
        {rows.length > LIMIT ? (
          <div className="empty">{`${rows.length - LIMIT} more — pick a level or keep typing to narrow the list.`}</div>
        ) : null}
      </div>
      <div className="fp-foot" aria-live="polite">
        <span className={`fp-added${added ? ' ok' : ''}`}>
          {added ? `Added "${added.name}"` : 'Tap a spell to read it — "+ Add" puts it in your spellbook.'}
        </span>
        {added ? (
          <button type="button" className="fp-undo" onClick={undo}>
            Undo
          </button>
        ) : null}
        <button type="button" className="fp-undo" onClick={custom} title="A spell that isn't in the library">
          + Custom spell
        </button>
        <button type="button" className="add-btn" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  );
});
