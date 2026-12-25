import { observer } from 'mobx-react-lite';
import type { MouseEvent, ReactNode } from 'react';
import { eqIcon } from '../../components/glyphs';
import { inOrder, type Row, Table, TableLine } from '../../components/table';
import { ITEM_TYPES } from '../../data/items';
import { ITEM_TYPE_COLOR, priceInCopper } from '../../rules/inventory';
import { type PackCol, ui } from '../../store/ui';
import type { Item } from '../../types';
import { num } from '../../util';

// ---------- The pack as a table (new design) ----------
// One line per item: the count is changed on the line, an item is dragged to its slot from it as from its card, and unrolled it is read
// in full, with Edit for the drawer. Weight and price have a column once anything in the pack has one.

const KINDS = Object.keys(ITEM_TYPES);
const kindOf = (e: Item) => (e.type in ITEM_TYPES ? e.type : 'G');
function sortKey(e: Item, by: PackCol): number | string | null {
  if (by === 'name') return e.name || null;
  if (by === 'kind') return KINDS.indexOf(kindOf(e));
  if (by === 'qty') return String(e.qty || '').trim() === '' ? null : num(e.qty);
  if (by === 'weight') return e.wt || null;
  return priceInCopper(e.price);
}
interface Hands {
  step: (it: Item) => ReactNode;
  tap: (e: MouseEvent, i: number) => void;
}
const Line = observer(({ it: e, i, cols, step, tap }: Row<Item> & Hands & { cols: Set<PackCol> }) => {
  const picking = ui.eqSelectMode;
  const picked = ui.eqSelected.has(i);
  const kind = kindOf(e);
  return (
    <TableLine
      i={i}
      open={ui.eqOpen}
      className={picked ? 'picked' : ''}
      edge={ITEM_TYPE_COLOR[kind]}
      onTap={picking ? ev => tap(ev, i) : undefined}
      cells={
        <>
          <th scope="row" className="ft-name">
            <div>
              {picking ? (
                <label className="eq-select-check">
                  <input type="checkbox" checked={picked} tabIndex={-1} readOnly aria-hidden="true" />
                </label>
              ) : null}
              <button
                type="button"
                dir="auto"
                translate={e.name ? 'no' : undefined}
                aria-expanded={picking ? undefined : ui.eqOpen.has(i)}
                aria-pressed={picking ? picked : undefined}
                title={e.name}
              >
                {e.name || 'Unnamed item'}
              </button>
              {e.combat ? (
                <span className="ft-mark" role="img" aria-label="Usable on the Combat tab">
                  ⚔
                </span>
              ) : null}
              {e.att ? (
                <span className="ft-mark att" role="img" aria-label="Attuned">
                  ✦
                </span>
              ) : null}
            </div>
          </th>
          <td className="ft-cat">
            <div>
              {eqIcon(kind)}
              <span>{ITEM_TYPES[kind][1]}</span>
            </div>
          </td>
          <td className="ft-use">{step(e)}</td>
          <td className="ft-text">
            <div dir="auto">{e.desc}</div>
          </td>
          {cols.has('weight') ? <td className="ft-num">{e.wt || ''}</td> : null}
          {cols.has('price') ? (
            <td className="ft-num">
              <bdi>{e.price}</bdi>
            </td>
          ) : null}
        </>
      }
      detail={() => (
        <>
          <div className="ft-facts">
            {e.combat ? <span>⚔ Combat</span> : null}
            {e.att ? <span>✦ Attuned</span> : null}
            <span className="ft-small">{ITEM_TYPES[kind][1]}</span>
            {e.wt ? <span className="ft-small">{`${e.wt} lb`}</span> : null}
            {e.price ? <bdi className="ft-small">{e.price}</bdi> : null}
          </div>
          {e.desc ? (
            <div className="locked-desc" dir="auto">
              {e.desc}
            </div>
          ) : null}
          <button
            type="button"
            className="ft-edit"
            onClick={() => {
              ui.eqDrawer = { idx: i };
            }}
          >
            Edit
          </button>
        </>
      )}
    />
  );
});

export const PackTable = observer(({ rows, ...hands }: Hands & { rows: Row<Item>[] }) => {
  const cols = new Set<PackCol>();
  for (const { it } of rows) {
    if (it.wt) cols.add('weight');
    if (it.price?.trim()) cols.add('price');
  }
  return (
    <Table<PackCol>
      cols={[
        { id: 'name', cls: 'name', label: 'Item' },
        { id: 'kind', cls: 'cat', label: 'Category' },
        { id: 'qty', cls: 'qty', label: 'Quantity', most: true },
        { cls: 'text', label: 'What it does' },
        ...(cols.has('weight') ? [{ id: 'weight' as const, cls: 'num', label: 'Weight (lb)', most: true }] : []),
        ...(cols.has('price') ? [{ id: 'price' as const, cls: 'num ft-h-price', label: 'Price', most: true }] : []),
      ]}
      sort={ui.eqSort}
      onSort={s => {
        ui.eqSort = s;
      }}
    >
      {inOrder(rows, ui.eqSort, sortKey).map(({ it, i }) => (
        <Line key={i} it={it} i={i} cols={cols} {...hands} />
      ))}
    </Table>
  );
});
