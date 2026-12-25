import { observer } from 'mobx-react-lite';
import type { MouseEvent, ReactNode } from 'react';
import { LineIcon } from './common';
import { rearrange, useUnfold } from './opening';

// ---------- A page's list as a table (new design) ----------
// One line each: what is used is used on the line, a tap anywhere else on it unrolls the rest under it, and a tap on a heading sorts.
// Features (features/FeaturesTable.tsx) and Inventory (inventory/PackTable.tsx). The styles are `.ft` in redesign.css.

export interface Row<T> {
  it: T;
  /** Where it stands on the sheet: what an open line, a draft or a drag is known by. */
  i: number;
}
export interface Sorting<C> {
  by: C;
  down: boolean;
}
type Key = number | string | null;

const compare = (a: number | string, b: number | string) =>
  typeof a === 'string' ? a.localeCompare(String(b)) : a === b ? 0 : a < (b as number) ? -1 : 1;
/** `key`: what a line has to say in that column. Null = nothing: it stays at the end whichever way it is sorted. */
export function inOrder<T, C>(
  rows: Row<T>[],
  { by, down }: Sorting<C>,
  key: (it: T, by: C) => Key,
  tie: (a: T, b: T) => number = () => 0,
) {
  return rows.slice().sort((a, b) => {
    const [x, y] = [key(a.it, by), key(b.it, by)];
    if (x == null || y == null) {
      if (x !== y) return x == null ? 1 : -1;
    } else {
      const d = compare(x, y);
      if (d) return down ? -d : d;
    }
    return tie(a.it, b.it) || a.i - b.i;
  });
}
/** The lines still open once line `at` is gone from the sheet. */
export const openWithout = (open: Set<number>, at: number) =>
  new Set([...open].filter(x => x !== at).map(x => (x > at ? x - 1 : x)));

interface TableProps<C> {
  /** The headings in order; one without an id doesn't sort. `most`: the first tap shows the most first. */
  cols: { id?: C; cls: string; label: string; most?: boolean }[];
  sort: Sorting<C>;
  onSort: (s: Sorting<C>) => void;
  children: ReactNode;
}
export const Table = observer(<C extends string>({ cols, sort, onSort, children }: TableProps<C>) => (
  <table className="ft">
    <thead>
      <tr>
        {cols.map(({ id, cls, label, most }) => {
          if (!id)
            return (
              <th key={cls} scope="col" className={`ft-h-${cls}`}>
                {label}
              </th>
            );
          const on = sort.by === id;
          return (
            <th
              key={cls}
              scope="col"
              className={`ft-h-${cls}`}
              aria-sort={on ? (sort.down ? 'descending' : 'ascending') : undefined}
            >
              <button
                type="button"
                onClick={e => {
                  const settle = rearrange(e.currentTarget.closest('table'));
                  onSort({ by: id, down: on ? !sort.down : !!most });
                  requestAnimationFrame(settle);
                }}
              >
                <span>{label}</span>
                {on ? <LineIcon d={sort.down ? 'M6 9.5l6 6 6-6' : 'M6 14.5l6-6 6 6'} size={14} /> : null}
              </button>
            </th>
          );
        })}
      </tr>
    </thead>
    {children}
  </table>
)) as <C extends string>(p: TableProps<C>) => ReactNode;

interface LineProps {
  i: number;
  open: Set<number>;
  className?: string;
  /** The edge of the line, when it isn't one of the action colours. */
  edge?: string;
  cells: ReactNode;
  detail: () => ReactNode;
  /** Instead of unrolling (while things are being selected). */
  onTap?: (e: MouseEvent) => void;
}
/** Whatever does a thing of its own is in a cell marked `ft-use`. */
export const TableLine = observer(({ i, open, className = '', edge, cells, detail, onTap }: LineProps) => {
  const on = !onTap && open.has(i);
  const [ref, here] = useUnfold<HTMLDivElement>(on);
  const tap = (e: MouseEvent) => {
    // A pip, a step or a switch does its own thing, and marking words to copy them is not a tap.
    if ((e.target as Element).closest('.ft-use button')) return;
    if (onTap) return onTap(e);
    if (getSelection()?.toString()) return;
    if (!open.delete(i)) open.add(i);
  };
  return (
    <tbody
      className={`ft-row ${className}${on ? ' open' : ''}`}
      data-row={i}
      style={edge ? { '--ask': edge } : undefined}
    >
      <tr className="ft-line" onClick={tap}>
        {cells}
      </tr>
      {here ? (
        <tr className="ft-more">
          <td colSpan={6}>
            <div ref={ref} className="ft-body">
              {detail()}
            </div>
          </td>
        </tr>
      ) : null}
    </tbody>
  );
});
