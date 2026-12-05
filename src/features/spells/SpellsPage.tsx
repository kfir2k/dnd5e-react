import { observer } from 'mobx-react-lite';
import type { ReactNode } from 'react';
import { Children, Fragment, useRef, useState } from 'react';
import { gi, Modal, useClickAway } from '../../components/common';
import { Area, BindInput, BindSelect, Field, Pick } from '../../components/fields';
import { dmgIconView, resolveIconView } from '../../components/glyphs';
import { spellDetailView } from '../../components/spellDetail';
import {
  SP_ICON,
  SP_SCHOOL,
  SPELL_DB,
  spellDescDefault,
  spellMetaDefault,
  spellRulesCallout,
  spellTagsDefault,
  splitMeta,
} from '../../data/spells';
import { bovClaim } from '../../rules/build';
import { calc } from '../../rules/hud';
import {
  ordinalLevel,
  SPELL_DMG_ICON,
  SPELL_DMG_TYPES,
  spellDmgTypeFromLabel,
  spellTier,
  toRoman,
} from '../../rules/spells';
import { S } from '../../store/state';
import { ui } from '../../store/ui';
import type { Spell, SpellDef, SpellLevel } from '../../types';
import { num, setPath, srch } from '../../util';
// Read-only pills built from the spell's own castTag/conc/ritual — owned, editable state (see
// the tag-picker in spellRowEdit below), not a live DB lookup, so a homebrew spell with no DB
// entry can carry pills too.
export function spellTagsView(sp: Spell) {
  const out: ReactNode[] = [];
  if (sp.castTag === 'action') out.push(<span className="sp-pill pill-action">Action</span>);
  else if (sp.castTag === 'bonus') out.push(<span className="sp-pill pill-bonus">Bonus Action</span>);
  else if (sp.castTag === 'reaction') out.push(<span className="sp-pill pill-react">Reaction</span>);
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
  const dot =
    L === 0 ? null : (
      <button className={`dot ${sp.prep ? 'on' : ''}`} onClick={e => togglePrep(e, sp)} title="Prepared" />
    );
  // Spelled out, not abbreviated to a bare letter — a player scanning mid-combat shouldn't have
  // to decode a badge (or hover a tooltip that doesn't exist on a tablet) to know Action from
  // Reaction. Same .sp-pill/.pill-* the modal already uses, so the color coding matches too.
  const actWord = ({ action: 'Action', bonus: 'Bonus Action', reaction: 'Reaction' } as Record<string, string>)[
    sp.castTag
  ];
  const actPill = actWord ? (
    <span className={`sp-pill pill-${sp.castTag === 'reaction' ? 'react' : sp.castTag}`}>{actWord}</span>
  ) : null;
  const meta = [rg, du].filter(Boolean).join(' · ');
  const effect = sp.dmg ? (
    <div className={`sc-effect${sp.dmgType === 'heal' ? ' heal' : ''}`}>
      {dmgIconView(sp)}
      {sp.dmg}
    </div>
  ) : null;
  return (
    <div
      key={i}
      className="spell-card"
      onClick={() => {
        ui.spellModal = {
          L,
          i,
        };
      }}
    >
      <div className="sc-head">
        {dot}
        <span className="sc-name">{sp.name || 'Unnamed spell'}</span>
      </div>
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
  const dot =
    L === 0 ? null : (
      <button className={`dot ${sp.prep ? 'on' : ''}`} onClick={e => togglePrep(e, sp)} title="Prepared" />
    );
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
            {sp.dmg}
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
        {L === 0 ? null : (
          <button className={`dot ${sp.prep ? 'on' : ''}`} onClick={e => togglePrep(e, sp)} title="Prepared" />
        )}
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
        <button
          className="del-btn"
          onClick={() => {
            S.spellLevels[L].spells.splice(i, 1);
          }}
        >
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
  const anyContent = S.spellLevels.some(lv => lv.total > 0 || lv.spells.length > 0);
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
        S.spellLevels.map((lv, L) => {
          // Reading mode skips a level entirely once it has neither slots nor spells — a 1st-level
          // wizard doesn't need to scroll past eight empty "Level 9" chapters to read their own spells.
          // Editing mode still shows every level, since that's where slots get set up ahead of time.
          if (locked && lv.total === 0 && lv.spells.length === 0) return null;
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
          const rowsView = lv.spells.map((sp, i) => {
            return locked ? spellCardView(sp, L, i) : <SpellRow key={i} sp={sp} L={L} i={i} />;
          });
          // Locked mode packs its cards into the responsive grid; edit mode keeps its own full-width
          // stacked rows (there's no room to spare a text-input-heavy row in a narrow grid column).
          const rows = locked ? (
            rowsView.length ? (
              <div className="tome-grid">{rowsView}</div>
            ) : null
          ) : rowsView.length ? (
            rowsView
          ) : null;
          return (
            <div key={L} className={`spell-level tier${spellTier(L)}`} id={`spell-ch-${L}`}>
              <span className="spell-numeral">{L === 0 ? '✦' : toRoman(L)}</span>
              <div className="spell-level-head">
                <h3>{L === 0 ? 'Cantrips' : 'Level ' + L}</h3>
                {pips}
              </div>
              {rows ||
                (locked ? null : (
                  <p className="spell-empty">{`No ${L === 0 ? 'cantrips' : 'level ' + L + ' spells'} yet.`}</p>
                ))}
              {locked ? null : (
                <button
                  className="add-btn"
                  onClick={() => addSpell(L)}
                >{`+ Add ${L === 0 ? 'cantrip' : 'spell'}`}</button>
              )}
            </div>
          );
        })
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
  return (
    <>
      {levels.length ? (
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

function tapPip(lv: SpellLevel, i: number) {
  lv.used = i < lv.used ? i : i + 1;
}
function setSlotTotal(L: number, v: string) {
  const lv = S.spellLevels[L];
  lv.total = Math.max(0, Math.min(9, num(v)));
  lv.used = Math.min(lv.used, lv.total);
  // Typing your own slot total takes the table over from the class's progression, so leveling up won't
  // quietly overwrite it.
  bovClaim('slots');
}
function moveSpell(L: number, i: number, to: number) {
  if (to === L) return;
  const [sp] = S.spellLevels[L].spells.splice(i, 1);
  S.spellLevels[to].spells.push(sp);
}
function addSpell(L: number) {
  S.spellLevels[L].spells.push({
    name: '',
    prep: false,
    meta: '',
    desc: '',
    castTag: '',
    conc: false,
    ritual: false,
    dmg: '',
    dmgType: '',
  });
  requestAnimationFrame(() => {
    const rows = document.querySelectorAll<HTMLInputElement>(`#spell-ch-${L} .spell-row input`);
    rows[rows.length - 1]?.focus();
  });
}
/** A recognised name re-syncs the row with that spell's defaults. */
function refillSpell(sp: Spell) {
  if (!SPELL_DB[(sp.name || '').trim().toLowerCase()]) return;
  Object.assign(sp, spellFromIndex(sp.name));
}
export function spellFromIndex(name: string) {
  const desc = spellDescDefault(name);
  const d = spellRulesCallout(desc).damage;
  return {
    meta: spellMetaDefault(name),
    desc,
    ...spellTagsDefault(name),
    dmg: d ? d.label : '',
    dmgType: d ? (d.heal ? 'heal' : spellDmgTypeFromLabel(d.label)) : '',
  };
}
function togglePrep(e: React.MouseEvent, sp: Spell) {
  e.stopPropagation();
  sp.prep = !sp.prep;
}
const closeSpellModal = () => {
  ui.spellModal = null;
};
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
      return (
        <button
          key={L}
          className={`jump-chip tier${spellTier(L)}${has ? '' : ' empty'}`}
          style={S.spellsLocked && !has ? { display: 'none' } : undefined}
          onClick={() => jumpToLevel(L)}
          title={L === 0 ? 'Cantrips' : `${ordinalLevel(L)} Level`}
        >
          {label}
        </button>
      );
    })}
  </>
));
const SPELLS_BY_LEVEL = Object.values(SPELL_DB).sort((a, b) => a.lv - b.lv || a.n.localeCompare(b.n));
/** Searchable spell index: a pick lands in its correct level bucket. */
const SpellSearch = observer(() => {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useClickAway(box, open, () => setOpen(false));
  const ql = q.trim().toLowerCase();
  const items = open
    ? SPELLS_BY_LEVEL.filter(e => !ql || srch(e.n).includes(ql) || srch(SP_SCHOOL[e.sc]).includes(ql))
    : [];
  const pick = (e: SpellDef) => {
    S.spellLevels[e.lv].spells.push({ name: e.n, prep: false, ...spellFromIndex(e.n) });
    setQ('');
    setOpen(false);
  };
  return (
    <div style={{ position: 'relative' }} ref={box}>
      <Field
        type="text"
        id="spellSearch"
        placeholder="Search your spellbook…"
        autoComplete="off"
        value={q}
        onFocus={() => setOpen(true)}
        onText={v => {
          setQ(v);
          setOpen(true);
        }}
      />
      <div id="spellResults" className={`lib-results${open ? ' open' : ''}`}>
        {!open ? null : items.length ? (
          items.map((e, i) => (
            <Fragment key={e.n}>
              {i === 0 || items[i - 1].lv !== e.lv ? (
                <div className="grp">{e.lv === 0 ? 'Cantrips' : `${ordinalLevel(e.lv)} Level`}</div>
              ) : null}
              <div className={`item tier${spellTier(e.lv)}`} onClick={() => pick(e)}>
                <span className="sp-badge">{SP_ICON[e.sc] || ''}</span>
                {` ${e.n}`}
                <small>{`${SP_SCHOOL[e.sc]}${e.t.endsWith('r') ? ' · ritual' : ''}`}</small>
              </div>
            </Fragment>
          ))
        ) : (
          <div className="empty">No matches</div>
        )}
      </div>
    </div>
  );
});

export const SpellsPage = observer(() => (
  <>
    <div className="grimoire">
      <div className="ledger-head">
        <div className="stat-row">
          <div className="stat-cell">
            <div className="sc-label">Spellcasting Class</div>
            <BindInput path="spellClass" type="text" className="sc-input" placeholder="—" />
          </div>
          <div className="stat-cell">
            <div className="sc-label">Ability Modifier</div>
            <div className="sc-ability-row">
              <BindSelect path="spellAbility" className="sc-input">
                <option value="">— none —</option>
                <option value="int">Intelligence</option>
                <option value="wis">Wisdom</option>
                <option value="cha">Charisma</option>
              </BindSelect>
              <span className="sc-abilitymod">{calc('spellAbilityMod')}</span>
            </div>
            <div className="sc-hint">Added to the Save DC and Attack to the right.</div>
          </div>
          <div className="stat-cell">
            <div className="sc-label">Save DC</div>
            <div className="sc-computed">{calc('spellDC')}</div>
            <div className="sc-hint">
              <b>8 + Prof + Ability mod.</b>
              {' Target rolls this or higher to resist your spell.'}
            </div>
          </div>
          <div className="stat-cell">
            <div className="sc-label">Attack</div>
            <div className="sc-computed">{calc('spellAtk')}</div>
            <div className="sc-hint">
              <b>Prof + Ability mod.</b>
              {' Your bonus to hit with a spell attack roll.'}
            </div>
          </div>
        </div>
        <div className="search-row">
          <div className="search-label">+ Add a spell</div>
          <SpellSearch />
        </div>
        <div className="toolbar-row">
          <button
            className={`lock-toggle${S.spellsLocked ? ' locked' : ''}`}
            id="spellsLockBtn"
            title={
              S.spellsLocked ? 'Locked — tap to unlock editing' : 'Unlocked — tap to lock into a compact reading view'
            }
            onClick={() => {
              S.spellsLocked = !S.spellsLocked;
            }}
          >
            {S.spellsLocked ? '🔒' : '🔓'}
          </button>
          <div className="spell-jumprow">
            <JumpChips />
          </div>
        </div>
      </div>
      <p
        className="prep-note"
        style={{
          margin: '8px 4px 0',
        }}
      >
        Tap a search result to add it at the right level · tap a spell to read its full text · ◆ = slots remaining
      </p>
      <div id="spellLevels">
        <SpellLevels />
      </div>
    </div>
  </>
));
