import { observable, runInAction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { Fragment, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CLASSIC, pick } from '../../app/look';
import { CloseX, Modal, useFocusOnOpen } from '../../components/common';
import { Area, BindArea, Field } from '../../components/fields';
import { eqIcon } from '../../components/glyphs';
import { rearrange, slideMark, useRise } from '../../components/opening';
import { openWithout } from '../../components/table';
import { ITEM_DB, ITEM_TYPES, KITS, PACKS } from '../../data/items';
import { addPackItem, eqSnapshot, ITEM_TYPE_COLOR, parseBulkEqLine } from '../../rules/inventory';
import { S } from '../../store/state';
import { eqToast, ui } from '../../store/ui';
import type { GearDef, Item, PackDef } from '../../types';
import { num } from '../../util';
import { PackTable } from './PackTable';

const Stepper = observer(({ e }: { e: Item }) => (
  <div className="eq-qtystep">
    <button type="button" onClick={ev => stepItemQty(ev, e, -1)} data-eqstep="-1">
      −
    </button>
    <div className="eq-medal">{String(e.qty || '').trim() !== '' ? e.qty : '—'}</div>
    <button type="button" onClick={ev => stepItemQty(ev, e, 1)} data-eqstep="1">
      +
    </button>
  </div>
));
/** The old design has no table. */
const asTable = () => !CLASSIC && S.eqView === 'table';
/** Cards or a table: the same items travel to their new places. */
const ViewSwitch = observer(() => {
  const key = (id: 'cards' | 'table', label: string) => {
    const on = asTable() === (id === 'table');
    return (
      <button
        type="button"
        className={on ? 'on' : ''}
        aria-pressed={on}
        onClick={e => {
          if (on) return;
          const settle = rearrange(document.getElementById('equipList'));
          slideMark(e.currentTarget.parentElement?.querySelector<HTMLElement>('.on'), e.currentTarget);
          S.eqView = id;
          requestAnimationFrame(settle);
        }}
      >
        <span className={`fv-as-${id}`}>{label}</span>
      </button>
    );
  };
  return (
    <div className="fv-toggle" id="packViewToggle" role="group" aria-label="Show as">
      {key('cards', 'Cards')}
      {key('table', 'Table')}
    </div>
  );
});

// ---------- The pack ----------
// The pack itself only ever shows name, qty, category and flags at a glance — every other field lives in the
// drawer, so entering a lot of gear doesn't mean fighting six cramped inline controls per row.
export const PackPanel = observer(() => {
  const order = Object.keys(ITEM_TYPES);
  const present = S.equipment.filter(e => (e.name || '').trim() || String(e.qty || '').trim());
  const counts = Object.fromEntries(order.map(ty => [ty, present.filter(e => e.type === ty).length]));
  const chips: [string, string, number | null, string | null][] = [
    ['ALL', 'All', present.length, null],
    ...order.map((ty): [string, string, number | null, string | null] => [ty, ITEM_TYPES[ty][1], counts[ty], ty]),
    ['TR', 'Treasure', null, 'TR'],
  ];

  const treasure = S.eqTab === 'TR';
  const base = S.eqTab === 'ALL' ? present : present.filter(e => e.type === S.eqTab);
  const q = ui.eqSearch.trim().toLowerCase();
  const filtered = q
    ? base.filter(e => (e.name || '').toLowerCase().includes(q) || (e.desc || '').toLowerCase().includes(q))
    : base;
  const rows = filtered.map(e => ({
    e,
    i: S.equipment.indexOf(e),
  }));

  const n = ui.eqSelected.size;
  const table = asTable() && rows.length > 0;
  return (
    <div className="panel eq-panel">
      <h2>Inventory</h2>
      <div className="eq-chips" id="eqTabs">
        {chips.map(([id, label, n, ic]) => (
          <button
            key={id}
            className={`eq-chip ${S.eqTab === id ? 'on' : ''}`}
            onClick={() => {
              S.eqTab = id;
              if (id === 'TR' && ui.eqSelectMode) toggleSelectMode();
            }}
          >
            {ic ? eqIcon(ic) : null}
            {label}
            {n ? ' ' : null}
            {n ? <b>{n}</b> : null}
          </button>
        ))}
      </div>
      <div className="fx-addrow pack-bar" style={treasure ? { display: 'none' } : undefined}>
        {CLASSIC ? null : <ViewSwitch />}
        <div className="pack-find">
          <Field
            type="text"
            id="packSearch"
            dir="auto"
            style={{ width: '100%' }}
            placeholder="Filter your pack…"
            autoComplete="off"
            value={ui.eqSearch}
            onText={v => {
              ui.eqSearch = v;
            }}
          />
        </div>
        <button
          className="eq-newbtn eq-packbtn"
          id="eqIndexBtn"
          type="button"
          onClick={() => {
            ui.itemIndex = true;
          }}
        >
          {pick('Gear Index', '📖 Gear Index')}
        </button>
        <button
          className="eq-newbtn eq-packbtn"
          id="eqPackBtn"
          type="button"
          onClick={() => {
            ui.packModal = true;
          }}
        >
          {pick('Starting Pack', '🎒 Starting Pack')}
        </button>
        <button
          className={`eq-newbtn eq-packbtn${ui.eqSelectMode ? ' on' : ''}`}
          id="eqSelectBtn"
          type="button"
          onClick={toggleSelectMode}
        >
          {ui.eqSelectMode ? pick('Cancel select', '✕ Cancel select') : pick('Select', '☑ Select')}
        </button>
        <button
          className="eq-newbtn"
          id="eqNewItemBtn"
          type="button"
          onClick={() => {
            ui.eqDrawer = { idx: null };
          }}
        >
          + New Item
        </button>
      </div>
      <div className="eq-bulkbar" id="eqBulkBar" style={{ display: ui.eqSelectMode && !treasure ? 'flex' : 'none' }}>
        <span id="eqBulkCount">{`${n} selected`}</span>
        <span style={{ display: 'flex', gap: '8px' }}>
          <button className="eq-delbtn" id="eqBulkDeleteBtn" type="button" disabled={!n} onClick={deleteSelected}>
            Delete selected
          </button>
          <button className="eq-packbtn eq-newbtn" id="eqBulkCancelBtn" type="button" onClick={toggleSelectMode}>
            Cancel
          </button>
        </span>
      </div>
      <div
        id="equipList"
        className={`eq-list${table ? ' as-table' : ''}`}
        style={treasure ? { display: 'none' } : undefined}
      >
        {treasure ? null : table ? (
          <PackTable rows={rows.map(({ e, i }) => ({ it: e, i }))} step={e => <Stepper e={e} />} tap={tapItemCard} />
        ) : rows.length ? (
          rows.map(({ e, i }) => {
            const cat = ITEM_TYPES[e.type] || ITEM_TYPES.G;
            const flags = [
              e.combat ? (
                <span key="c" className="eq-flag combat">
                  ⚔ Combat
                </span>
              ) : null,
              e.att ? (
                <span key="a" className="eq-flag attune">
                  ✦ Attuned
                </span>
              ) : null,
              String(e.price || '').trim() ? (
                <span key="p" className="eq-flag price">
                  {e.price}
                </span>
              ) : null,
            ];
            const picked = ui.eqSelected.has(i);
            const catColor = ITEM_TYPE_COLOR[e.type] || ITEM_TYPE_COLOR.G;
            return (
              <div
                key={i}
                className={`eq-card ${ui.eqSelectMode ? 'selectable' : ''} ${picked ? 'selected' : ''}`}
                onClick={ev => tapItemCard(ev, i)}
                data-eqopen={i}
                style={{
                  '--cat': catColor,
                }}
              >
                {ui.eqSelectMode ? (
                  <label className="eq-select-check">
                    <input type="checkbox" checked={!!picked} tabIndex={-1} readOnly />
                  </label>
                ) : (
                  <Stepper e={e} />
                )}
                <div className="eq-card-body">
                  <div className="eq-card-name">
                    {e.name || (
                      <span
                        style={{
                          color: 'var(--faint)',
                        }}
                      >
                        Unnamed item
                      </span>
                    )}
                  </div>
                  <div className="eq-card-meta">
                    <span className="eq-card-cat">
                      {eqIcon(e.type)}
                      {cat[1]}
                    </span>
                    {flags}
                  </div>
                  {e.desc ? <div className="eq-card-desc">{e.desc}</div> : null}
                </div>
                {ui.eqSelectMode ? null : <span className="eq-chev">›</span>}
              </div>
            );
          })
        ) : (
          <p
            className="prep-note"
            style={{
              margin: '0',
            }}
          >
            {q
              ? `No items in your pack match “${ui.eqSearch.trim()}”.`
              : S.eqTab === 'ALL'
                ? 'Empty pack — search the gear index above or “+ New Item” for a custom one.'
                : `No ${(ITEM_TYPES[S.eqTab] || ITEM_TYPES.G)[1].toLowerCase()} yet — “+ New Item” creates one right in this category.`}
          </p>
        )}
      </div>
      <div id="eqTreasure" style={treasure ? undefined : { display: 'none' }}>
        {treasure ? (
          <BindArea
            path="treasure"
            dir="auto"
            placeholder="Gems, art objects, deeds, favors owed, that suspicious idol..."
          />
        ) : null}
      </div>
    </div>
  );
});
function toggleSelectMode() {
  ui.eqSelectMode = !ui.eqSelectMode;
  if (!ui.eqSelectMode) ui.eqSelected.clear();
}
function tapItemCard(e: React.MouseEvent, i: number) {
  if ((e.target as Element).closest('[data-eqstep]')) return;
  if (!ui.eqSelectMode) {
    ui.eqDrawer = { idx: i };
    return;
  }
  e.preventDefault(); // the label would otherwise re-fire the click
  if (!ui.eqSelected.delete(i)) ui.eqSelected.add(i);
}
function stepItemQty(e: React.MouseEvent, it: Item, d: number) {
  e.stopPropagation();
  if (String(it.qty || '').trim() === '') {
    if (d > 0) it.qty = '1';
  } else it.qty = String(Math.max(0, num(it.qty) + d));
}
const restore = (snap: Item[]) => () => {
  ui.eqOpen.clear(); // open lines are known by position
  S.equipment = snap;
};
function deleteSelected() {
  const n = ui.eqSelected.size;
  if (!n) return;
  const snap = eqSnapshot();
  S.equipment = S.equipment.filter((_, i) => !ui.eqSelected.has(i));
  ui.eqSelected.clear();
  ui.eqOpen.clear();
  ui.eqSelectMode = false;
  eqToast(`Removed ${n} item${n > 1 ? 's' : ''}`, restore(snap));
}

// ---------- Item drawer (add / edit one item, or paste a whole list) ----------
const blankDraft = () => ({
  mode: 'single',
  name: '',
  qty: '1',
  wt: '',
  price: '',
  desc: '',
  cat: 'G',
  combat: false,
  att: false,
  bulk: '',
});
const draft = observable(blankDraft());
const close = () => {
  ui.eqDrawer = null;
};
const Switch = observer(({ id, k }: { id: string; k: 'combat' | 'att' }) => (
  <button
    type="button"
    className={`eq-switch${draft[k] ? ' on' : ''}`}
    id={id}
    onClick={() => {
      draft[k] = !draft[k];
    }}
  />
));
export const ItemDrawer = observer(() => {
  const at = ui.eqDrawer;
  const idx = at?.idx ?? null;
  const nameRef = useRef<HTMLInputElement>(null);
  const single = useRise<HTMLDivElement>(!!at);
  useEffect(() => {
    if (!at) return;
    const it = at.idx == null ? null : S.equipment[at.idx];
    runInAction(() => {
      Object.assign(
        draft,
        blankDraft(),
        { bulk: draft.bulk, cat: it ? it.type : ITEM_TYPES[S.eqTab] ? S.eqTab : 'G' },
        it
          ? {
              name: it.name,
              qty: String(it.qty ?? ''),
              wt: it.wt ? String(it.wt) : '',
              price: it.price || '',
              desc: it.desc,
              combat: !!it.combat,
              att: !!it.att,
            }
          : {},
      );
    });
    const t = setTimeout(() => nameRef.current?.focus(), 200);
    return () => clearTimeout(t);
  }, [at]);
  const bulk = draft.mode === 'bulk';
  const cls = `${at ? ' open' : ''}`;
  return createPortal(
    <>
      <div className={`eq-backdrop${cls}`} id="eqBackdrop" onClick={close} />
      <div className={`eq-drawer${cls}`} id="eqDrawer">
        <div className="eq-drawer-head">
          <h3 id="eqDrawerTitle">{idx != null ? 'Edit Item' : 'New Item'}</h3>
          <button className="eq-drawer-close" id="eqDrawerClose" type="button" onClick={close}>
            ✕
          </button>
        </div>
        <div className="eq-drawer-tabs">
          <button
            className={`eq-dtab${bulk ? '' : ' on'}`}
            type="button"
            onClick={() => {
              draft.mode = 'single';
            }}
          >
            Single item
          </button>
          <button
            className={`eq-dtab${bulk ? ' on' : ''}`}
            type="button"
            onClick={() => {
              draft.mode = 'bulk';
            }}
          >
            Paste a list
          </button>
        </div>
        <div ref={single} className="eq-drawer-body" id="eqSinglePane" style={{ display: bulk ? 'none' : 'flex' }}>
          <div className="eq-field big">
            <label>Name</label>
            <Field
              type="text"
              id="eqName"
              dir="auto"
              placeholder="e.g. Potion of Healing, שריון שרשראות…"
              value={draft.name}
              inputRef={nameRef}
              onText={v => {
                draft.name = v;
              }}
            />
          </div>
          <div className="eq-field">
            <label>Quantity</label>
            <div className="eq-qtyfield">
              <button
                type="button"
                id="eqQtyDown"
                onClick={() => {
                  draft.qty = String(Math.max(0, num(draft.qty) - 1));
                }}
              >
                −
              </button>
              <Field
                type="text"
                id="eqQty"
                inputMode="numeric"
                value={draft.qty}
                onText={v => {
                  draft.qty = v;
                }}
              />
              <button
                type="button"
                id="eqQtyUp"
                onClick={() => {
                  draft.qty = String(num(draft.qty) + 1);
                }}
              >
                +
              </button>
              <span>blank = not tracked (permanent gear)</span>
            </div>
          </div>
          <div className="eq-field">
            <label>Category</label>
            <div className="eq-catpick" id="eqCatPicker">
              {Object.keys(ITEM_TYPES).map(ty => (
                <button
                  key={ty}
                  type="button"
                  className={`eq-catopt ${ty === draft.cat ? 'on' : ''}`}
                  onClick={() => {
                    draft.cat = ty;
                  }}
                >
                  {eqIcon(ty)}
                  {ITEM_TYPES[ty][1]}
                </button>
              ))}
            </div>
          </div>
          <div className="eq-field">
            <label>
              {'Weight (lb) '}
              <span className="eq-optional">— optional, if you want to track encumbrance</span>
            </label>
            <Field
              type="number"
              id="eqWeight"
              placeholder="0"
              style={{ maxWidth: '7.5rem' }}
              value={draft.wt}
              onText={v => {
                draft.wt = v;
              }}
            />
          </div>
          <div className="eq-field">
            <label>
              {'Price '}
              <span className="eq-optional">— optional, shown on the item's card</span>
            </label>
            <Field
              type="text"
              id="eqPrice"
              placeholder="e.g. 15 gp"
              style={{ maxWidth: '7.5rem' }}
              value={draft.price}
              onText={v => {
                draft.price = v;
              }}
            />
          </div>
          <div className="eq-field">
            <label>Notes / what it does</label>
            <Area
              grow={false}
              id="eqDesc"
              dir="auto"
              placeholder="Effect, quirks, where you got it…"
              value={draft.desc}
              onText={v => {
                draft.desc = v;
              }}
            />
          </div>
          <div className="eq-switchrow">
            <div>
              <b>Usable on the Combat tab</b>
              <span>Shows this item as a quick-use card mid-fight</span>
            </div>
            <Switch id="eqCombatSwitch" k="combat" />
          </div>
          <div className="eq-switchrow" id="eqAttuneRow" style={{ display: draft.cat === 'M' ? 'flex' : 'none' }}>
            <div>
              <b>Attuned</b>
              <span>Counts toward your 3-item attunement limit</span>
            </div>
            <Switch id="eqAttuneSwitch" k="att" />
          </div>
        </div>
        <div className="eq-drawer-body" id="eqBulkPane" style={{ display: bulk ? 'flex' : 'none' }}>
          <div className="eq-field" style={{ flex: '1', display: 'flex', flexDirection: 'column' }}>
            <label>One item per line</label>
            <Area
              grow={false}
              id="eqBulkText"
              dir="auto"
              className="eq-bulktext"
              style={{ flex: '1' }}
              placeholder={'3 Torches\nRope, 50 ft\nבד קסם x2\nBedroll'}
              value={draft.bulk}
              onText={v => {
                draft.bulk = v;
              }}
            />
          </div>
          <p className="eq-bulkhint">
            A number at the start or end of a line becomes the quantity — the rest becomes the item name. Everything
            lands in the category selected above; you can re-sort after.
          </p>
        </div>
        <div className="eq-drawer-foot">
          <button
            className="eq-delbtn"
            id="eqDelBtn"
            type="button"
            style={!bulk && idx != null ? undefined : { display: 'none' }}
            onClick={() => deleteItem(idx)}
          >
            Delete
          </button>
          <button
            className="eq-savebtn"
            id="eqSaveBtn"
            type="button"
            onClick={() => (bulk ? saveBulk() : saveItem(idx, nameRef.current))}
          >
            {bulk ? 'Add all to pack' : idx != null ? 'Save changes' : 'Add to pack'}
          </button>
        </div>
      </div>
    </>,
    document.body,
  );
});
const showCategory = (cat: string) => {
  if (S.eqTab !== 'ALL' && S.eqTab !== cat) S.eqTab = cat;
};
function deleteItem(idx: number | null) {
  if (idx == null) return;
  const snap = eqSnapshot();
  S.equipment.splice(idx, 1);
  ui.eqOpen = openWithout(ui.eqOpen, idx);
  eqToast('Removed', restore(snap));
  close();
}
function saveBulk() {
  const lines = draft.bulk
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);
  if (!lines.length) return;
  const snap = eqSnapshot();
  for (const line of lines)
    S.equipment.push({ ...parseBulkEqLine(line), type: draft.cat, desc: '', combat: false, att: false });
  draft.bulk = '';
  eqToast(`Added ${lines.length} item${lines.length > 1 ? 's' : ''}`, restore(snap));
  showCategory(draft.cat);
  close();
}
function saveItem(idx: number | null, nameEl: HTMLInputElement | null) {
  const name = draft.name.trim();
  if (!name) {
    nameEl?.focus();
    return;
  }
  const data: Item = {
    name,
    qty: draft.qty.trim(),
    type: draft.cat,
    wt: parseFloat(draft.wt) || undefined,
    price: draft.price.trim() || undefined,
    desc: draft.desc,
    combat: draft.combat,
    att: draft.cat === 'M' && draft.att,
  };
  if (idx == null) S.equipment.push(data);
  else Object.assign(S.equipment[idx], data);
  eqToast(idx == null ? `Added ${name}` : 'Saved');
  const target = S.equipment[idx ?? S.equipment.length - 1];
  if (target.combat && !target.actionType) target.actionType = 'item'; // lands in combat as an Item card
  showCategory(draft.cat);
  close();
}

// ---------- Gear index & starting packs ----------
// Real modals that stay open across several adds and only close when you say so.
function usePickerModal(open: boolean) {
  const [q, setQ] = useState('');
  const ref = useFocusOnOpen<HTMLInputElement>(open);
  useEffect(() => {
    if (open) setQ('');
  }, [open]);
  return { q: q.trim().toLowerCase(), text: q, setQ, ref };
}
/** Brief feedback on the row without closing — you can keep tapping more items. */
function blink(el: Element) {
  el.classList.add('added');
  setTimeout(() => el.classList.remove('added'), 400);
}
function addGear(it: GearDef) {
  const kit = KITS[it.n];
  const snap = eqSnapshot();
  S.equipment.push({ qty: String(it.q), name: it.n, type: it.t, desc: it.d, combat: it.cb, att: false });
  if (kit) {
    for (const [name, qty] of kit) addPackItem(name, qty);
    S.eqTab = 'ALL';
    eqToast(`Added ${it.n} + ${kit.length} craftable items`, restore(snap));
  } else {
    showCategory(it.t);
    eqToast(`Added ${it.n}`);
  }
}
const ALL_GEAR = Object.values(ITEM_DB);
export const ItemIndexModal = observer(() => {
  const p = usePickerModal(ui.itemIndex);
  const closeIt = () => {
    ui.itemIndex = false;
  };
  const items = ui.itemIndex
    ? ALL_GEAR.filter(it => !p.q || it.n.toLowerCase().includes(p.q) || (it.d || '').toLowerCase().includes(p.q))
    : [];
  return (
    <Modal open={ui.itemIndex} onClose={closeIt} className="modal eq-index-modal" bgId="itemIndexModal">
      <CloseX onClick={closeIt} />
      <h2>Gear Index</h2>
      <Field
        type="text"
        id="itemIndexSearch"
        dir="auto"
        placeholder="Search the gear index…"
        autoComplete="off"
        value={p.text}
        onText={p.setQ}
        inputRef={p.ref}
      />
      <div id="itemIndexList" className="eq-index-list">
        {!items.length ? (
          <div className="empty">No matches — close this and use "+ New Item" for a custom entry</div>
        ) : (
          Object.keys(ITEM_TYPES).map(ty => {
            const g = items.filter(it => it.t === ty);
            return g.length ? (
              <Fragment key={ty}>
                <div className="grp">{ITEM_TYPES[ty][1]}</div>
                {g.map(it => (
                  <div
                    key={it.n}
                    className="item"
                    onClick={e => {
                      addGear(it);
                      blink(e.currentTarget);
                    }}
                  >
                    {`${it.cb ? '⚔ ' : ''}${it.n}${KITS[it.n] ? ' 🛠' : ''}`}
                    <small>{it.d}</small>
                  </div>
                ))}
              </Fragment>
            ) : null;
          })
        )}
      </div>
    </Modal>
  );
});
function addPack(pack: PackDef) {
  const snap = eqSnapshot();
  for (const [name, qty] of pack.items) addPackItem(name, qty);
  S.eqTab = 'ALL';
  eqToast(`Added ${pack.n} — ${pack.items.length} items`, restore(snap));
}
export const PackModal = observer(() => {
  const p = usePickerModal(ui.packModal);
  const closeIt = () => {
    ui.packModal = false;
  };
  const packs = PACKS.filter(
    x => !p.q || x.n.toLowerCase().includes(p.q) || x.items.some(i => i[0].toLowerCase().includes(p.q)),
  );
  return (
    <Modal open={ui.packModal} onClose={closeIt} className="modal eq-index-modal" bgId="packModal">
      <CloseX onClick={closeIt} />
      <h2>Starting Packs</h2>
      <Field
        type="text"
        id="packModalSearch"
        dir="auto"
        placeholder="Search packs…"
        autoComplete="off"
        value={p.text}
        onText={p.setQ}
        inputRef={p.ref}
      />
      <div id="packModalList" className="eq-index-list">
        {packs.length ? (
          packs.map(x => (
            <div
              key={x.n}
              className="item"
              onClick={e => {
                addPack(x);
                blink(e.currentTarget);
              }}
            >
              {x.n}
              <small>{`${x.price} — ${x.items.length} items: ${x.items.map(i => i[0]).join(', ')}`}</small>
            </div>
          ))
        ) : (
          <div className="empty">No matches</div>
        )}
      </div>
    </Modal>
  );
});

/** The little confirmation at the foot of the screen, with Undo for changes that touch many items. */
export const Toast = observer(() => {
  const t = ui.toast;
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!t) return;
    setShown(true);
    const h = setTimeout(() => setShown(false), t.undo ? 4500 : 1800);
    return () => clearTimeout(h);
  }, [t]);
  return createPortal(
    <div className={`eq-toast${shown ? ' show' : ''}`} id="eqToast">
      <span id="eqToastMsg">{t?.msg}</span>
      <button
        id="eqToastUndo"
        type="button"
        style={t?.undo ? undefined : { display: 'none' }}
        onClick={() => {
          t?.undo?.();
          setShown(false);
        }}
      >
        Undo
      </button>
    </div>,
    document.body,
  );
});
