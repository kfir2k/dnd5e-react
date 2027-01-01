import { toJS } from 'mobx';
import { observer } from 'mobx-react-lite';
import type { ReactNode } from 'react';
import { Children, useLayoutEffect, useRef, useState } from 'react';
import { CLASSIC, pick } from '../../app/look';
import { KindBadge } from '../../components/badges';
import { CloseX, EditSwitch, gi, Modal } from '../../components/common';
import { uiConfirm } from '../../components/dialogs';
import { Area, Field, Pick } from '../../components/fields';
import { dmgIconView, resolveIconView } from '../../components/glyphs';
import { spellDetailView } from '../../components/spellDetail';
import { ABILITIES, SPELLCASTING } from '../../data/classes-races';
import { SPELL_DB, spellRulesCallout, splitMeta } from '../../data/spells';
import { applyBuild, bovClaim, bovHas, bovReset } from '../../rules/build';
import {
  castingClasses,
  castingHave,
  castingInfo,
  freeLabel,
  mainCaster,
  preparedWhy,
  sheetMaxSpellLevel,
  slotsWhyLines,
  spellAbilityOf,
  spellClassOf,
  spellIsClass,
  spellMathWhy,
  spellMod,
  spellTooHigh,
} from '../../rules/casting';
import { classCastAbility, classDef, classLevel, className, extraEntry, subclassOf } from '../../rules/classes';
import { spellDCAtk } from '../../rules/cockpit';
import type { Kind } from '../../rules/describe';
import { amod } from '../../rules/effects';
import {
  ordinalLevel,
  SPELL_DMG_ICON,
  SPELL_DMG_TYPES,
  spellDmgNow,
  spellFromIndex,
  spellTier,
  toRoman,
} from '../../rules/spells';
import { addSubclassSpells, offListNote, subclassSpellsAsk, subclassSpellsMissing } from '../../rules/subclassSpells';
import { S } from '../../store/state';
import { eqToast, ui } from '../../store/ui';
import type { FreeCast, Spell } from '../../types';
import { fmt, num, setPath } from '../../util';
import { asDeck, Deck, SpellsViewSwitch } from './Deck';
import { openSpellPicker } from './SpellPicker';

// ---------- Whose spell, and how it is cast ----------
// On a sheet with more than one casting class each spell belongs to one of them (Spell.cls, untagged =
// the main caster) and is cast with that class's ability. Racial, feat and item magic ("innate") may be
// cast without a slot, n times a rest (Spell.free) — with the ability its trait names (Spell.ab).
const multiCaster = () => castingClasses().length > 1;
/** The class the Spells tab is showing ('' = all) — only while it is still one of the sheet's choices. */
function classFilter() {
  const f = ui.spellClassFilter;
  if (!f || !multiCaster()) return '';
  return f === 'innate' || castingClasses().some(c => c.classId === f) ? f : '';
}
function spellInFilter(sp: Spell, f: string) {
  return f === 'innate' ? !spellClassOf(sp) : spellIsClass(sp, f);
}
/** All · Cleric · Sorcerer · Innate — show one class's spells at a time (two or more casting classes). */
const ClassFilterChips = observer(() => {
  if (!multiCaster()) return null;
  const f = classFilter();
  const innate = S.spellLevels.some(l => l.spells.some(sp => (sp.name || '').trim() && !spellClassOf(sp)));
  const chips: [string, string][] = [
    ['', 'All'],
    ...castingClasses().map(c => [c.classId, className(c.classId)] as [string, string]),
    ...(innate ? [['innate', 'Innate'] as [string, string]] : []),
  ];
  return (
    <div className="spell-classfilter" role="group" aria-label="Show the spells of">
      {chips.map(([k, label]) => (
        <button
          key={k || 'all'}
          type="button"
          className={`fp-chip${f === k ? ' on' : ''}`}
          aria-pressed={f === k}
          onClick={() => {
            ui.spellClassFilter = k;
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
});
const AB_SHORT: Record<string, string> = { str: 'STR', dex: 'DEX', con: 'CON', int: 'INT', wis: 'WIS', cha: 'CHA' };
/** The little "Wizard" / "Innate" / "1/LR" badges on a spell, where they say something. `withHigh` adds the
 *  too-high warning among them (the read window); the card shows it on a line of its own. */
function spellBadgesView(sp: Spell, L: number, withHigh = false) {
  const out: ReactNode[] = [];
  const id = spellClassOf(sp);
  if (sp.cls && !classDef(sp.cls)) out.push(<span className="sp-own">Innate</span>);
  else if (multiCaster() && id) out.push(<span className="sp-own">{className(id)}</span>);
  if (sp.free) out.push(<span className="sp-own sp-free">{freeLabel(sp.free)}</span>);
  if (sp.always) out.push(<span className="sp-own sp-always">{alwaysWord(sp)}</span>);
  // The read window has its own Ritual pill, beside Concentration.
  if (sp.ritual && !withHigh) out.push(<span className="sp-own sp-ritual">Ritual</span>);
  if (withHigh) out.push(spellHighView(sp, L));
  if ((sp.name || '').trim()) {
    const off = id && !sp.always && !sp.free ? offListNote(sp.name || '', id, subclassOf(id)) : '';
    if (off) out.push(<span className="sp-own">{off}</span>);
  }
  return out.some(Boolean) ? Children.toArray(out) : null;
}
/** A warning when a spell is of a higher level than its class can learn (a 4th-level spell on a
 *  Cleric 5 / Sorcerer 5) — shown, never enforced. */
function spellHighView(sp: Spell, L: number) {
  const high = spellTooHigh(sp, L);
  return high ? (
    <span className="sp-own sp-high" title="Multiclassing: each class learns spells only up to its own level's limit">
      {`⚠ Too high for ${className(high)} ${classLevel(high)}`}
    </span>
  ) : null;
}

// Read-only pills built from the spell's own castTag/conc/ritual — owned, editable state (see
// the tag-picker in spellRowEdit below), not a live DB lookup, so a homebrew spell with no DB
// entry can carry pills too.
export function spellTagsView(sp: Spell) {
  const out: ReactNode[] = [];
  if (sp.castTag === 'action') out.push(<KindBadge kind="action" />);
  else if (sp.castTag === 'bonus') out.push(<KindBadge kind="bonus" />);
  else if (sp.castTag === 'reaction') out.push(<KindBadge kind="reaction" />);
  if (sp.conc) out.push(<span className="sp-pill pill-conc">Concentration</span>);
  if (sp.ritual) out.push(<span className="sp-pill pill-ritual">Ritual</span>);
  return out.length ? <>{Children.toArray(out)}</> : null;
}
// Compact grid tile for locked/reading mode. Only what a player needs to decide "do I cast this"
// stays always-visible (name, action type, range/duration, damage/heal, one-line effect) — packed
// into a multi-column grid (see .tome-grid) instead of one full-width row per spell, so many more
// spells are scannable without scrolling. Tapping the card (wireSpellModal, delegated on
// #spellLevels) opens the exact same depth of detail spellRowLocked used to reveal inline —
// stats/pills/resolve/damage/description/SRD facts — now in a modal so the grid itself never
// reflows under the reader.
function spellCardView(sp: Spell, L: number, i: number) {
  const [, rg, du] = splitMeta(sp.meta);
  const dot = L === 0 ? null : <PrepDot sp={sp} />;
  // Spelled out, not abbreviated to a bare letter — a player scanning mid-combat shouldn't have
  // to decode a badge (or hover a tooltip that doesn't exist on a tablet) to know Action from
  // Reaction. Same .sp-pill/.pill-* the modal already uses, so the color coding matches too.
  const actPill = ['action', 'bonus', 'reaction'].includes(sp.castTag) ? <KindBadge kind={sp.castTag as Kind} /> : null;
  const meta = [rg, du].filter(Boolean).join(' · ');
  const badges = spellBadgesView(sp, L);
  const effect = sp.dmg ? (
    <div className={`sc-effect${sp.dmgType === 'heal' ? ' heal' : ''}`}>
      {dmgIconView(sp)}
      {spellDmgNow(sp)}
    </div>
  ) : null;
  return (
    <div
      key={i}
      className={`spell-card${S.spellsLocked ? '' : ' editable'}`}
      onClick={() => {
        // Locked: read it. Unlocked: edit it — in a window, so the grid stays as short as when reading.
        if (S.spellsLocked) ui.spellModal = { L, i };
        else ui.spellEdit = { L, i };
      }}
      title={S.spellsLocked ? undefined : 'Tap to edit'}
    >
      <div className="sc-head">
        {dot}
        <span className="sc-name">{sp.name || 'Unnamed spell'}</span>
        {S.spellsLocked || CLASSIC ? null : (
          <button
            type="button"
            className="sc-del"
            title="Remove this spell"
            aria-label="Remove this spell"
            onClick={e => {
              e.stopPropagation();
              removeSpell(sp, L);
            }}
          >
            ✕
          </button>
        )}
      </div>
      {badges ? <div className="sc-badges">{badges}</div> : null}
      {spellTooHigh(sp, L) ? <div className="sc-warn">{spellHighView(sp, L)}</div> : null}
      {actPill || meta ? (
        <div className="sc-meta">
          {actPill}
          {meta ? <span>{meta}</span> : null}
        </div>
      ) : null}
      {effect}
      {sp.desc ? <p className="sc-desc">{sp.desc}</p> : null}
    </div>
  );
}
// The full-detail modal for a Tome Grid card — reuses spellRowLocked's own building blocks
// (spellTagsView, spellDetailView, spellRulesCallout) so opening a card shows literally the same
// depth of information the old inline-expand used to, just staged in an overlay instead.
export function spellModalView(sp: Spell, L: number) {
  const pills = spellTagsView(sp);
  const detail = spellDetailView(sp.name, L);
  const db = SPELL_DB[(sp.name || '').trim().toLowerCase()];
  const [t, rg, du] = splitMeta(sp.meta);
  const comp = db ? db.cp.split('').join(', ') : '';
  const resolve = spellRulesCallout(sp.desc).resolve;
  const dot = L === 0 ? null : <PrepDot sp={sp} />;
  return (
    <>
      <button className="close-x" onClick={closeSpellModal} type="button">
        ✕
      </button>{' '}
      <span className="spell-modal-numeral">{L === 0 ? '✦' : toRoman(L)}</span>
      <div className="spell-modal-head">
        {dot}
        <div className="spell-modal-name">{sp.name || 'Unnamed spell'}</div>
      </div>
      <div className="spell-modal-level">{L === 0 ? 'Cantrip' : ordinalLevel(L) + ' Level'}</div>
      {spellBadgesView(sp, L, true) ? <div className="spell-modal-own">{spellBadgesView(sp, L, true)}</div> : null}
      <div className="spell-modal-body">
        <div className="spell-stats">
          <div className="ss-cell">
            <b>Cast</b>
            <span>{t || '—'}</span>
          </div>
          <div className="ss-cell">
            <b>Range</b>
            <span>{rg || '—'}</span>
          </div>
          <div className="ss-cell">
            <b>Duration</b>
            <span>{du || '—'}</span>
          </div>
          <div className="ss-cell">
            <b>Comp.</b>
            <span>{comp || '—'}</span>
          </div>
        </div>
        {pills ? <div className="spell-pills">{pills}</div> : null}
        {resolve ? (
          <div className="spell-resolve">
            {resolveIconView('save')}
            {resolve.label}
          </div>
        ) : null}
        {sp.dmg ? (
          <div className={`spell-damage${sp.dmgType === 'heal' ? ' heal' : ''}`}>
            {dmgIconView(sp)}
            {spellDmgNow(sp)}
          </div>
        ) : null}
        {sp.desc ? <p className="spell-desc-ro">{sp.desc}</p> : null}
        {detail}
      </div>
    </>
  );
}
// Editing-mode row — same stat-strip skeleton as the locked row above (three of its four cells
// just become inputs instead of text), so unlocking never reflows the layout, only what's inside
// the cells. Cast/Range/Duration stay one underlying `meta` string (see splitMeta) so unlocking
// never risks losing anything a player typed in there before this existed. Pills become a
// tag-picker (click to set/clear Action/Bonus/Reaction, toggle Concentration/Ritual) and the
// damage line becomes a plain text field + a damage-type icon picker (see SPELL_DMG_TYPES) — both
// auto-filled once when the spell is picked, then fully owned by the player, same as everything
// else on this row.
const SpellRow = observer(({ sp, L, i }: { sp: Spell; L: number; i: number }) => {
  const [openInfo, setOpenInfo] = useState(false);
  const detail = spellDetailView(sp.name, L);
  const db = SPELL_DB[(sp.name || '').trim().toLowerCase()];
  const comp = db ? db.cp.split('').join(', ') : '';
  // Picked the wrong level, or a spell got reflavored to a different one? Move it in place
  // instead of deleting the row and retyping the name in the right level's section.
  const lvlSelect = (
    <Pick className="spell-lvlsel" onPick={v => moveSpell(L, i, +v)} title="Move to a different level" value={L}>
      {Array.from(
        {
          length: 10,
        },
        (_, k) => (
          <option key={k} value={k}>
            {ordinalLevel(k)}
          </option>
        ),
      )}
    </Pick>
  );
  const tagBtn = (val: string, label: string, cls: string) => (
    <button
      className={`tagbtn ${cls}${sp.castTag === val ? ' on' : ''}`}
      onClick={() => {
        sp.castTag = sp.castTag === val ? '' : val;
      }}
    >
      {label}
    </button>
  );
  return (
    <div className={`spell-entry${openInfo ? ' open' : ''}`}>
      <div className="spell-row">
        {L === 0 ? null : <PrepDot sp={sp} />}
        <Field
          type="text"
          onText={v => setPath(S, `spellLevels.${L}.spells.${i}.name`, v)}
          data-li={`spellLevels.${L}.spells.${i}.name`}
          onCommit={() => refillSpell(sp)}
          placeholder="Spell name…"
          value={sp.name}
        />
        {detail ? (
          <button className="spell-info-btn" onClick={() => setOpenInfo(!openInfo)} title="More info">
            ℹ
          </button>
        ) : null}
        {lvlSelect}
        <button className="del-btn" title="Remove this spell" onClick={() => removeSpell(sp, L)}>
          ✕
        </button>
      </div>
      <div className="spell-stats">
        <MetaCells sp={sp} />
        <div className="ss-cell">
          <b>Comp.</b>
          <span>{comp || '—'}</span>
        </div>
      </div>
      <div className="tag-picker">
        {tagBtn('action', 'Action', 'pill-action')}
        {tagBtn('bonus', 'Bonus', 'pill-bonus')}
        {tagBtn('reaction', 'Reaction', 'pill-react')}
        <button
          className={`tagbtn pill-conc${sp.conc ? ' on' : ''}`}
          onClick={() => {
            sp.conc = !sp.conc;
          }}
        >
          Concentration
        </button>
        <button
          className={`tagbtn pill-ritual${sp.ritual ? ' on' : ''}`}
          onClick={() => {
            sp.ritual = !sp.ritual;
          }}
        >
          Ritual
        </button>
        <button
          className={`tagbtn${sp.always ? ' on' : ''}`}
          title="Always ready, and not counted among the spells you prepare or know"
          onClick={() => {
            if (sp.always) delete sp.always;
            else sp.always = 'own';
          }}
        >
          {alwaysWord(sp)}
        </button>
      </div>
      <div className="dmg-type-picker">
        {SPELL_DMG_TYPES.map(([k, l, c]) => (
          <button
            key={k}
            type="button"
            className={`dmg-type-btn${sp.dmgType === k ? ' on' : ''}`}
            onClick={() => {
              sp.dmgType = sp.dmgType === k ? '' : k;
            }}
            title={`${l}${sp.dmgType === k ? ' — tap again to clear' : ''}`}
            style={{
              '--dmg-c': c,
            }}
          >
            {gi(SPELL_DMG_ICON[k])}
          </button>
        ))}
      </div>
      <SpellOwnEdit sp={sp} L={L} />
      <div className="dmg-edit">
        <Field
          type="text"
          className="dmg-input"
          onText={v => {
            sp.dmg = v;
          }}
          placeholder="Damage/healing dice, e.g. 8d6 (optional)"
          value={sp.dmg}
        />
      </div>
      <Area
        className="spell-desc"
        onText={v => setPath(S, `spellLevels.${L}.spells.${i}.desc`, v)}
        data-li={`spellLevels.${L}.spells.${i}.desc`}
        placeholder="What does this spell do?"
        value={sp.desc}
      />{' '}
      {detail ? <div className="spell-detail">{detail}</div> : null}
    </div>
  );
});
// Edit mode: whose spell it is (shown once more than one class casts, or it already belongs to someone
// else) and "Cast without a slot" — uses per rest, the level it is cast at, its ability, and whether a
// slot can be spent on it too (Fey Touched: yes; a Tiefling's Hellish Rebuke: no).
const SpellOwnEdit = observer(({ sp, L }: { sp: Spell; L: number }) => {
  const classes = castingClasses();
  const showOwner = classes.length > 1 || (!!sp.cls && sp.cls !== mainCaster());
  const free = sp.free;
  if (!showOwner && L === 0 && !free) return null;
  const setFree = (on: boolean) => {
    if (on) sp.free = { n: 1, per: 'long', used: 0, noSlot: !classDef(sp.cls || '') && !!sp.cls };
    else delete sp.free;
  };
  return (
    <div className="spell-own-edit">
      {showOwner ? (
        <label className="spell-own-fld">
          <span>Spell of</span>
          <Pick
            value={sp.cls && !classDef(sp.cls) ? 'other' : sp.cls || ''}
            onPick={v => {
              if (!v) delete sp.cls;
              else sp.cls = v;
            }}
          >
            <option value="">{className(mainCaster()) || 'Main caster'}</option>
            {classes
              .filter(c => c.classId !== mainCaster())
              .map(c => (
                <option key={c.classId} value={c.classId}>
                  {className(c.classId)}
                </option>
              ))}
            <option value="other">Race, feat or item</option>
          </Pick>
        </label>
      ) : null}
      {L > 0 || free ? (
        <button type="button" className={`tagbtn pill-free${free ? ' on' : ''}`} onClick={() => setFree(!free)}>
          ✦ Cast without a slot
        </button>
      ) : null}
      {free ? (
        <div className="spell-free-edit">
          <label className="spell-own-fld">
            <span>Uses</span>
            <Field
              type="number"
              min="1"
              max="9"
              value={num(free.n) || 1}
              onCommit={v => {
                free.n = Math.max(1, Math.min(9, num(v) || 1));
                free.used = Math.min(num(free.used), free.n);
              }}
              disabled={free.per === 'will'}
            />
          </label>
          <label className="spell-own-fld">
            <span>Back on</span>
            <Pick
              value={free.per}
              onPick={v => {
                free.per = v as FreeCast['per'];
              }}
            >
              <option value="long">a long rest</option>
              <option value="short">a short rest</option>
              <option value="will">— at will</option>
            </Pick>
          </label>
          {L > 0 ? (
            <label className="spell-own-fld">
              <span>Cast at</span>
              <Pick
                value={String(free.lv || L)}
                onPick={v => {
                  if (+v === L) delete free.lv;
                  else free.lv = +v;
                }}
              >
                {Array.from({ length: 10 - L }, (_, k) => L + k).map(k => (
                  <option key={k} value={String(k)}>{`${ordinalLevel(k)} level`}</option>
                ))}
              </Pick>
            </label>
          ) : null}
          <label className="spell-own-fld">
            <span>Ability</span>
            <Pick
              value={sp.ab || ''}
              onPick={v => {
                if (v) sp.ab = v;
                else delete sp.ab;
              }}
            >
              <option value="">{`Class's (${AB_SHORT[spellAbilityOf({ ...sp, ab: undefined })] || '—'})`}</option>
              {ABILITIES.filter(([k]) => ['int', 'wis', 'cha'].includes(k)).map(([k, n]) => (
                <option key={k} value={k}>
                  {n}
                </option>
              ))}
            </Pick>
          </label>
          {L > 0 ? (
            <label className="spell-own-check">
              <input
                type="checkbox"
                checked={!!free.noSlot}
                onChange={e => {
                  free.noSlot = e.target.checked;
                }}
              />
              <span>Only this way — no slot can be spent on it</span>
            </label>
          ) : null}
        </div>
      ) : null}
    </div>
  );
});
// The three cast/range/duration cells are a view over the single `meta` string, so editing any of the three
// rejoins all three. While they are being edited they keep their own text: an empty first cell would
// otherwise make the others slide over mid-keystroke.
const MetaCells = observer(({ sp }: { sp: Spell }) => {
  const own = useRef(sp.meta);
  const parts = useRef(splitMeta(sp.meta));
  if (own.current !== sp.meta) {
    own.current = sp.meta;
    parts.current = splitMeta(sp.meta);
  }
  const edit = (k: number, v: string) => {
    parts.current[k] = v;
    own.current = parts.current
      .map(x => x.trim())
      .filter(Boolean)
      .join(' · ');
    sp.meta = own.current;
  };
  const [t, rg, du] = parts.current;
  return (
    <>
      <div className="ss-cell">
        <b>Cast</b>
        <Field type="text" onText={v => edit(0, v)} placeholder="1 Action" value={t} />
      </div>
      <div className="ss-cell">
        <b>Range</b>
        <Field type="text" onText={v => edit(1, v)} placeholder="60 ft" value={rg} />
      </div>
      <div className="ss-cell">
        <b>Duration</b>
        <Field type="text" onText={v => edit(2, v)} placeholder="Instantaneous" value={du} />
      </div>
    </>
  );
});
const SpellLevels = observer(() => {
  const locked = S.spellsLocked;
  const anyContent = S.spellLevels.some(lv => lv.total > 0 || lv.spells.length > 0) || num(S.pact?.total) > 0;
  // While editing, levels up to the highest one with slots stay visible even when empty (to add to them);
  // higher, empty ones are left out — their slots can still be set in Build ▸ Customize.
  let hi = 1;
  S.spellLevels.forEach((lv, L) => {
    if (lv.total > 0) hi = Math.max(hi, L);
  });
  if (S.pact && num(S.pact.total)) hi = Math.max(hi, num(S.pact.lv));
  // Multiclass: slots of a level above every class's spells are only for casting lower spells higher.
  const ceil = multiCaster() ? sheetMaxSpellLevel() : 0;
  const filter = classFilter();
  return (
    <>
      {locked && !anyContent ? (
        <p
          className="spell-empty"
          style={{
            padding: '16px 14px',
          }}
        >
          Your spellbook is empty — unlock to add spells and set slot totals.
        </p>
      ) : (
        [
          <PactLevel key="pact" />,
          ...S.spellLevels.map((lv, L) => {
            const empty = lv.total === 0 && lv.spells.length === 0;
            if (empty && (locked || L > hi)) return null;
            const pips =
              L === 0 ? null : (
                <>
                  <span className="slot-total">
                    {'Slots '}
                    {locked ? (
                      <b>{lv.total}</b>
                    ) : (
                      <Field type="number" min="0" max="9" onCommit={v => setSlotTotal(L, v)} value={lv.total} />
                    )}
                  </span>
                  <div className="pips">
                    {Array.from(
                      {
                        length: lv.total,
                      },
                      (_, i) => (
                        <button key={i} className={`pip ${i < lv.used ? 'used' : ''}`} onClick={() => tapPip(lv, i)} />
                      ),
                    )}
                  </div>
                </>
              );
            const cards = lv.spells
              .map((sp, i) => (filter && !spellInFilter(sp, filter) ? null : spellCardView(sp, L, i)))
              .filter(Boolean);
            const upcast = ceil > 0 && L > ceil && lv.total > 0;
            return (
              <div key={L} className={`spell-level tier${spellTier(L)}`} id={`spell-ch-${L}`}>
                <span className="spell-numeral">{L === 0 ? '✦' : toRoman(L)}</span>
                <div className="spell-level-head">
                  <h3>{L === 0 ? 'Cantrips' : 'Level ' + L}</h3>
                  {pips}
                  {/* Not on an upcast-only level: no class of yours learns spells that high, so every spell the
                      picker would open on is out of reach ("+ Add spells" up top still adds feat or item magic). */}
                  {locked || upcast ? null : (
                    <button
                      type="button"
                      className="add-btn spell-level-add"
                      onClick={() => openSpellPicker(L)}
                      title={`Add ${L === 0 ? 'cantrips' : `${ordinalLevel(L)}-level spells`} from the library`}
                    >{`+ Add ${L === 0 ? 'cantrip' : 'spell'}`}</button>
                  )}
                </div>
                {upcast ? (
                  <p className="spell-empty spell-upcast">
                    {`Upcast only: no class of yours learns ${ordinalLevel(L)}-level spells yet. Spend these slots on a lower-level spell to cast it at ${ordinalLevel(L)} level.`}
                  </p>
                ) : null}
                {cards.length ? <div className="tome-grid">{cards}</div> : null}
              </div>
            );
          }),
        ]
      )}
    </>
  );
});
// Compact slot tracker mirrored onto the Combat tab — a caster needs to spend slots mid-fight far
// more often than they need to edit the spellbook, so this reads the same S.spellLevels data as
// the Spells tab instead of asking the player to tab away and back for every slot spent. Hidden
// entirely for non-casters and re-rendered by renderSpellLevels() so both stay in sync no matter
// which tab the click happened on.
export const SlotTracker = observer(() => {
  const levels = S.spellLevels
    .map((lv, L) => ({
      lv,
      L,
    }))
    .filter(x => x.L > 0 && x.lv.total > 0);
  const pact = S.pact && num(S.pact.total) > 0 ? S.pact : null;
  return (
    <>
      {pact ? (
        <div className={`cslot-row cslot-pact tier${spellTier(pact.lv)}`}>
          <span className="cslot-lvl" title="Pact Magic — back on a short rest">{`✦${toRoman(pact.lv)}`}</span>
          <div className="pips cslot-pips">
            {Array.from({ length: pact.total }, (_, i) => (
              <button
                key={i}
                className={`pip pact ${i < pact.used ? 'used' : ''}`}
                onClick={() => tapPip(pact, i)}
                title={`Pact slot (${ordinalLevel(pact.lv)} level)`}
              />
            ))}
          </div>
        </div>
      ) : null}
      {levels.length || pact ? (
        levels.map(({ lv, L }, ix) => (
          <div key={ix} className={`cslot-row tier${spellTier(L)}`}>
            <span className="cslot-lvl">{toRoman(L)}</span>
            <div className="pips cslot-pips">
              {Array.from(
                {
                  length: lv.total,
                },
                (_, i) => (
                  <button
                    key={i}
                    className={`pip ${i < lv.used ? 'used' : ''}`}
                    onClick={() => tapPip(lv, i)}
                    title={`Level ${L} slot`}
                  />
                ),
              )}
            </div>
          </div>
        ))
      ) : (
        <p
          className="prep-note"
          style={{
            margin: '0',
          }}
        >
          No slot totals set yet — set them on the Spells tab.
        </p>
      )}
    </>
  );
});

// The Warlock's Pact Magic slots: their own row above the spell levels, all of one level, back on a
// short rest. Their number and level come from the Warlock level (Build ▸ Customize can take them over).
const PactLevel = observer(() => {
  const p = S.pact;
  if (!p || !num(p.total)) return null;
  return (
    <div className={`spell-level spell-pact tier${spellTier(p.lv)}`} id="spell-ch-pact">
      <span className="spell-numeral">✦</span>
      <div className="spell-level-head">
        <h3>{`Pact Slots · ${ordinalLevel(p.lv)} level`}</h3>
        <div className="pips">
          {Array.from({ length: num(p.total) }, (_, i) => (
            <button key={i} className={`pip pact ${i < p.used ? 'used' : ''}`} onClick={() => tapPip(p, i)} />
          ))}
        </div>
      </div>
      <p className="spell-empty">
        Back on a short rest. Cast any spell you know of this level or lower with one — Warlock or not.
      </p>
    </div>
  );
});
// One tap, one slot: a lit one is spent, a hollow one comes back, whichever of them was hit.
function tapPip(lv: { total: number; used: number }, i: number) {
  lv.used = i < lv.used ? pick(lv.used - 1, i) : pick(lv.used + 1, i + 1);
}
function setSlotTotal(L: number, v: string) {
  const lv = S.spellLevels[L];
  lv.total = Math.max(0, Math.min(9, num(v)));
  lv.used = Math.min(lv.used, lv.total);
  // Typing your own slot total takes the table over from the class's progression, so leveling up won't
  // quietly overwrite it.
  bovClaim('slots');
}
/** Asks first, and can be undone after: from the card, and from the spell's own window. */
function removeSpell(sp: Spell, L: number) {
  const name = (sp.name || '').trim();
  uiConfirm(`${name || 'Unnamed spell'} will be taken off your spell list.`, {
    title: 'Remove this spell?',
    ok: 'Remove',
    danger: true,
  }).then(ok => {
    const { spells } = S.spellLevels[L];
    const i = spells.indexOf(sp);
    if (!ok || i < 0) return;
    const was = toJS(sp);
    ui.spellEdit = null;
    spells.splice(i, 1);
    eqToast(`Removed ${name || 'Unnamed spell'}`, () => {
      S.spellLevels[L].spells.splice(i, 0, was);
    });
  });
}
function moveSpell(L: number, i: number, to: number) {
  if (to === L) return;
  const [sp] = S.spellLevels[L].spells.splice(i, 1);
  S.spellLevels[to].spells.push(sp);
  // The edit window follows the spell to its new level.
  if (ui.spellEdit && ui.spellEdit.L === L && ui.spellEdit.i === i)
    ui.spellEdit = { L: to, i: S.spellLevels[to].spells.length - 1 };
}
/** A recognised name re-syncs the row with that spell's defaults. */
function refillSpell(sp: Spell) {
  if (!SPELL_DB[(sp.name || '').trim().toLowerCase()]) return;
  Object.assign(sp, spellFromIndex(sp.name));
}

export { spellFromIndex };

/** The prepared mark; a spell the subclass keeps prepared has nothing to switch. */
function PrepDot({ sp }: { sp: Spell }) {
  if (sp.always)
    return <span className="dot on always" role="img" aria-label={alwaysWord(sp)} title={alwaysWord(sp)} />;
  return (
    <button
      className={`dot ${sp.prep ? 'on' : ''}`}
      onClick={e => {
        e.stopPropagation();
        sp.prep = !sp.prep;
      }}
      title="Prepared"
    />
  );
}
/** Always prepared for a class that prepares, always known for one that doesn't. */
function alwaysWord(sp: Spell) {
  const id = spellClassOf(sp);
  return id && SPELLCASTING[id]?.known ? 'Always known' : 'Always prepared';
}
const closeSpellModal = () => {
  ui.spellModal = null;
};
/** Unlocked Spells tab: one spell's full editor, in a window. */
export const SpellEditModal = observer(() => {
  const at = ui.spellEdit;
  const sp = at ? S.spellLevels[at.L]?.spells[at.i] : null;
  const close = () => {
    ui.spellEdit = null;
  };
  return (
    <Modal
      open={!!sp}
      onClose={close}
      className={`modal spell-edit-modal tier${at ? spellTier(at.L) : 0}`}
      bgId="spellEditModal"
    >
      {at && sp ? (
        <>
          <div className="fp-head">
            <h2>{(sp.name || '').trim() || 'New spell'}</h2>
            <CloseX onClick={close} />
          </div>
          <SpellRow sp={sp} L={at.L} i={at.i} />
          <div className="fp-foot">
            <span className="fp-added">Changes are saved as you type.</span>
            <button type="button" className="add-btn" onClick={close}>
              Done
            </button>
          </div>
        </>
      ) : null}
    </Modal>
  );
});
export const SpellModal = observer(() => {
  const at = ui.spellModal;
  const sp = at ? S.spellLevels[at.L]?.spells[at.i] : null;
  return (
    <Modal
      open={!!sp}
      onClose={closeSpellModal}
      className={`modal spell-modal tier${at ? spellTier(at.L) : 0}`}
      bgId="spellModalBg"
    >
      {at && sp ? spellModalView(sp, at.L) : null}
    </Modal>
  );
});
function jumpToLevel(L: number) {
  document.getElementById(`spell-ch-${L}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
const JUMPS = ['✦', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];
/** Bookmark tabs: a level with nothing in it is greyed, and hidden outright while locked. */
const JumpChips = observer(() => (
  <>
    {JUMPS.map((label, L) => {
      const lv = S.spellLevels[L];
      const has = lv.total > 0 || lv.spells.length > 0;
      // What is left at this level, so the row of levels doubles as the slot tracker's summary.
      const pact = L > 0 && S.pact && num(S.pact.lv) === L ? S.pact : null;
      const total = L > 0 ? lv.total + num(pact?.total) : 0;
      const left = total - lv.used - num(pact?.used);
      return (
        <button
          key={L}
          className={`jump-chip tier${spellTier(L)}${has ? '' : ' empty'}`}
          style={S.spellsLocked && !has ? { display: 'none' } : undefined}
          onClick={() => jumpToLevel(L)}
          title={L === 0 ? 'Cantrips' : `${ordinalLevel(L)} Level`}
        >
          {label}
          {L || CLASSIC ? null : <span className="jump-name">Cantrips</span>}
          {total && !CLASSIC ? (
            <span className="jump-left" aria-hidden="true">
              <span className="jump-bar">
                {Array.from({ length: total }, (_, i) => (
                  <i key={i} className={i < left ? 'on' : undefined} />
                ))}
              </span>
              <b>{`${left}/${total}`}</b>
            </span>
          ) : null}
        </button>
      );
    })}
  </>
));
function setSpellMod(key: string, k: 'dc' | 'atk', v: string) {
  const n = Math.max(-10, Math.min(10, num(v)));
  if (!S.spellMods) S.spellMods = {};
  const cur = S.spellMods[key] || {};
  if (!S.spellMods[key]) S.spellMods[key] = {};
  if (n) S.spellMods[key][k] = n;
  else delete S.spellMods[key][k];
  if (!cur.dc && !cur.atk && !Object.keys(S.spellMods[key]).length) delete S.spellMods[key];
}
// The main caster's ability is the sheet's own spellcasting ability (a Build ▸ Customize field: picking
// one here takes it over, ↺ gives it back); another class's lives in its row's overrides.
function setCasterAbility(classId: string, main: boolean, v: string) {
  if (main) {
    S.spellAbility = v;
    bovClaim('spellAbility');
    return;
  }
  const row = extraEntry(classId);
  if (!row) return;
  if (!row.ov) row.ov = {};
  row.ov.ab = v;
}
function resetCasterAbility(classId: string, main: boolean) {
  if (main) {
    bovReset('spellAbility');
    applyBuild();
    return;
  }
  const row = extraEntry(classId);
  if (row?.ov) delete row.ov.ab;
}
/** "Known 5/4 (1 over)": more than the class table gives is said, never stopped. */
const tally = (label: string, have: number, max: number) =>
  `${label} ${have}/${max}${have > max ? ` (${have - max} over)` : ''}`;

// One line per casting class — ability, save DC, attack, and what the class knows or prepares at its level
// (shown, never enforced). Unlocked, each line's ability and its DC / attack bonuses can be changed.
const CasterRows = observer(() => {
  // The sums behind the numbers are asked for, not read every time (the old design shows them always).
  const [sums, setSums] = useState(CLASSIC);
  const edit = !S.spellsLocked;
  const classes = castingClasses();
  const rows = classes.length
    ? classes.map(c => ({ ...c, main: c.classId === mainCaster(), key: c.classId }))
    : [{ classId: '', level: 0, subclass: '', primary: true, main: true, key: 'other' }];
  const multi = classes.length > 1;
  const why = slotsWhyLines();
  return (
    <div className="caster-rows">
      {rows.map(c => {
        const info = c.classId ? castingInfo(c.classId, c.level, c.subclass) : null;
        const have = c.classId ? castingHave(c.classId) : null;
        const ab = c.main ? S.spellAbility : classCastAbility(c.classId, c.subclass);
        const { dc, atk } = spellDCAtk(ab || null, c.key);
        const mod = spellMod(c.key);
        const taken = c.main ? bovHas('spellAbility') : !!extraEntry(c.classId)?.ov?.ab;
        const counts =
          info && have
            ? [
                info.cantrips ? tally('Cantrips', have.cantrips, info.cantrips) : '',
                info.known ? tally('Known', have.leveled, info.known) : '',
                info.prep ? tally('Prepared', have.prepared, info.prep) : '',
              ].filter(Boolean)
            : [];
        // A Paladin or Ranger 1 has no Spellcasting yet: no DC, no counts, just when it starts.
        const notYet = !!info && !info.casts;
        // Multiclass: how high each class's own spells go (its slots may go higher — those only upcast).
        const ceiling = multi && info?.casts ? `Spells up to ${ordinalLevel(info.maxLv)} level` : '';
        const arcanum =
          multi && info?.arcanum.length
            ? `Mystic Arcanum: ${info.arcanum.map(ordinalLevel).join(', ')} (1/LR each, no slot)`
            : '';
        return (
          <div key={c.key} className={`caster-row${edit ? ' edit' : ''}`}>
            <span className="caster-name">{c.classId ? `${className(c.classId)} ${c.level}` : 'Spellcasting'}</span>
            <span className="caster-ab">
              {edit ? (
                <>
                  <Pick
                    className="caster-ab-pick"
                    value={ab || ''}
                    onPick={v => setCasterAbility(c.classId, c.main, v)}
                    title="The ability this class casts with"
                  >
                    <option value="">— none —</option>
                    {ABILITIES.map(([k, n]) => (
                      <option key={k} value={k}>
                        {n}
                      </option>
                    ))}
                  </Pick>
                  {taken ? (
                    <button
                      type="button"
                      className="mc-reset"
                      title="Back to the class's own ability"
                      onClick={() => resetCasterAbility(c.classId, c.main)}
                    >
                      ↺
                    </button>
                  ) : null}
                </>
              ) : (
                <b>{ABILITIES.find(([k]) => k === ab)?.[1] || '—'}</b>
              )}
              {ab ? <span className="sc-abilitymod">{fmt(amod(ab))}</span> : null}
            </span>
            {notYet ? null : (
              <>
                <span className="caster-stat">
                  <b>DC</b>
                  {dc ?? '—'}
                </span>
                <span className="caster-stat">
                  <b>Atk</b>
                  {atk != null ? fmt(atk) : '—'}
                </span>
              </>
            )}
            {notYet ? null : edit ? (
              <span className="caster-mods">
                <label title="A flat bonus to this class's spell save DC (an item, a DM's boon)">
                  <span>DC ±</span>
                  <Field type="number" min="-10" max="10" value={mod.dc} onCommit={v => setSpellMod(c.key, 'dc', v)} />
                </label>
                <label title="A flat bonus to this class's spell attacks">
                  <span>Atk ±</span>
                  <Field
                    type="number"
                    min="-10"
                    max="10"
                    value={mod.atk}
                    onCommit={v => setSpellMod(c.key, 'atk', v)}
                  />
                </label>
              </span>
            ) : mod.dc || mod.atk ? (
              <span className="caster-modnote">
                {[mod.dc ? `DC ${fmt(mod.dc)}` : '', mod.atk ? `Atk ${fmt(mod.atk)}` : ''].filter(Boolean).join(' · ')}
              </span>
            ) : null}
            {notYet && info ? (
              <span className="caster-counts">{`Spellcasting from ${info.name} ${info.startsAt}`}</span>
            ) : counts.length ? (
              <span className="caster-counts">{counts.join(' · ')}</span>
            ) : null}
            {ceiling ? <span className="caster-ceiling">{ceiling}</span> : null}
            {arcanum ? <span className="caster-ceiling">{arcanum}</span> : null}
            {CLASSIC || c !== rows[rows.length - 1] ? null : (
              <button
                type="button"
                className="kb-more caster-sums"
                id="casterSums"
                aria-expanded={sums}
                onClick={() => setSums(!sums)}
              >
                {sums ? 'Hide the sums' : 'Where these numbers come from'}
              </button>
            )}
            {notYet || !sums ? null : (
              <div className="caster-why">
                {[
                  ...spellMathWhy(ab, c.key, num(S.profBonus)),
                  c.classId ? preparedWhy(c.classId, c.level, c.subclass) : '',
                ]
                  .filter(Boolean)
                  .map(w => (
                    <span key={w}>{w}</span>
                  ))}
              </div>
            )}
          </div>
        );
      })}
      {why.length && sums ? (
        <div className="caster-why caster-slots-why">
          {why.length === 1 ? why[0] : why.map(w => <span key={w}>{w}</span>)}
        </div>
      ) : null}
    </div>
  );
});
/** The header pins to the top while the book scrolls, but only its toolbar stays in view: the casting rows above
 *  it slide away under the tab strip (a multiclass sheet's rows would otherwise fill most of a phone screen and
 *  cover the levels' own "+ Add" buttons). --ledger-tuck = how far it slides; --ledger-stuck = what stays,
 *  which a level jumped to leaves room for (scroll-margin), so its heading isn't hidden either. */
function useLedgerTuck() {
  const head = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = head.current;
    if (!el) return;
    const root = document.documentElement.style;
    const measure = () => {
      const rows = el.querySelector<HTMLElement>('.caster-rows');
      const tuck = rows ? rows.offsetHeight : 0;
      root.setProperty('--ledger-tuck', `${tuck}px`);
      root.setProperty('--ledger-stuck', `${Math.max(0, el.offsetHeight - tuck)}px`);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.removeProperty('--ledger-tuck');
      root.removeProperty('--ledger-stuck');
    };
  }, []);
  return head;
}
/** A domain, oath or circle whose spells aren't on the sheet yet: offered, never forced. */
const SubclassOffer = observer(() => {
  const ask = subclassSpellsAsk();
  const missing = subclassSpellsMissing();
  if (!missing.length && !ask) return null;
  return (
    <div className="sub-offer">
      {ask ? (
        <span>
          <b>{ask[0]}</b> <span>has a choice to make on the Features tab before it can give its spells.</span>
        </span>
      ) : (
        <>
          <span>
            <b>{missing[0].g.split(' — ')[1]}</b>{' '}
            <span>
              {missing[0].kind === 'known'
                ? 'gives you spells you always know:'
                : 'gives you spells that are always prepared:'}
            </span>{' '}
            {missing.map((d, i) => (
              <span key={d.name}>
                {i ? ', ' : ''}
                <span>{d.name}</span>
              </span>
            ))}
          </span>
          <button type="button" className="add-btn" id="subOfferAdd" onClick={() => addSubclassSpells()}>
            Add them
          </button>
        </>
      )}
    </div>
  );
});
/** "Prepared 7/9" for each class that prepares its spells. */
const preparedCounts = () =>
  castingClasses().flatMap(c => {
    const max = castingInfo(c.classId, c.level, c.subclass)?.prep;
    const line = max ? tally('Prepared', castingHave(c.classId).prepared, max) : '';
    return line ? [line] : [];
  });
export const SpellsPage = observer(() => {
  const deck = !CLASSIC && asDeck();
  const head = useLedgerTuck();
  return (
    <div className={`grimoire${deck ? ' deck' : ''}`}>
      <div className="ledger-head" ref={head}>
        <CasterRows />
        <div className="toolbar-row">
          <EditSwitch
            locked={S.spellsLocked}
            id="spellsLockBtn"
            title={
              S.spellsLocked ? 'Locked — tap to unlock editing' : 'Unlocked — tap to lock into a compact reading view'
            }
            onClick={() => {
              S.spellsLocked = !S.spellsLocked;
            }}
          />
          {CLASSIC ? null : <SpellsViewSwitch />}
          <div className="spell-jumprow">
            <JumpChips />
          </div>
          <ClassFilterChips />
          {S.spellsLocked || CLASSIC ? null : (
            <button
              type="button"
              className="add-btn"
              id="spellAddBtn"
              title="Search the library by name, level or school — or add your own."
              onClick={() => openSpellPicker()}
            >
              + Add spells
            </button>
          )}
        </div>
        {S.spellsLocked || !CLASSIC ? null : (
          <div className="add-spells-row">
            <button type="button" className="add-btn" id="spellAddBtn" onClick={() => openSpellPicker()}>
              + Add spells
            </button>
            <span className="prep-note">Search the library by name, level or school — or add your own.</span>
          </div>
        )}
      </div>
      <p className={pick('prep-note grim-hint', 'prep-note')} style={pick(undefined, { margin: '8px 4px 0' })}>
        {deck
          ? 'Tap a card to turn it over and cast it · Hold a card to drag it · Edit to add spells'
          : S.spellsLocked
            ? pick(
                'Tap a spell to read its full text · ◆ = slots remaining · Edit to add spells or change abilities and bonuses',
                'Tap a spell to read its full text · ◆ = slots remaining · 🔓 to add spells or change abilities and bonuses',
              )
            : pick(
                'Tap a spell to edit it · ◆ = slots remaining · Done when you are finished',
                'Tap a spell to edit it · ◆ = slots remaining · 🔒 when you are done',
              )}
      </p>
      <SubclassOffer />
      <div id="spellLevels">
        {deck ? (
          <Deck shows={sp => !classFilter() || spellInFilter(sp, classFilter())} counts={preparedCounts()} />
        ) : (
          <SpellLevels />
        )}
      </div>
    </div>
  );
});
