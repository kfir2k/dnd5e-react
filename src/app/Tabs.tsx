import { observer } from 'mobx-react-lite';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { LineIcon } from '../components/common';
import { TABS } from '../data/classes-races';
import { showTab } from '../store/roster';
import { ui } from '../store/ui';
import { keyIsTaken, useDocked, windowOpen } from './layout';
import { ICON, Tools } from './tools';

// One small line-drawn glyph per tab (24×24, stroke only). Purely decorative: the label is still the name.
export const TAB_ICON: Record<string, string> = {
  overview: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  build: 'M12 2.5l2.4 7.1 7.1 2.4-7.1 2.4-2.4 7.1-2.4-7.1L2.5 12l7.1-2.4z',
  combat: 'M4 4l11 11M20 4L9 15M6.5 13.5l4 4M17.5 13.5l-4 4M4 20l3.5-3.5M20 20l-3.5-3.5',
  skills: 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 9a3 3 0 100 6 3 3 0 000-6zM12 1.5V4M12 20v2.5M1.5 12H4M20 12h2.5',
  spells: 'M12 3c1 4 5.5 5.5 5.5 10.5a5.5 5.5 0 01-11 0c0-2.2 1-3.6 2.2-4.7 0 2.2.9 3.4 2 3.4C11 9 9.8 6.8 12 3z',
  inventory: 'M8 8V6.5a4 4 0 018 0V8M5 8h14l1.2 12.5H3.8zM9.5 12.5h5',
  features: 'M6 3.5h12v17l-6-4.2-6 4.2zM9.5 8h5M9.5 11.5h5',
  character: 'M12 12a4.2 4.2 0 100-8.4 4.2 4.2 0 000 8.4zM4 21c0-4.2 3.8-6.3 8-6.3s8 2.1 8 6.3',
  notes: 'M5 3.5h10.5L19 7v13.5H5zM15.5 3.5V7H19M8.5 11h7M8.5 14.5h7M8.5 18h4',
  bestiary:
    'M4 5c2.5-1.2 5.5-1.2 8 .4 2.5-1.6 5.5-1.6 8-.4v13.5c-2.5-1.2-5.5-1.2-8 .4-2.5-1.6-5.5-1.6-8-.4zM12 5.4v13.5M15 9.5l1.2 1.6L18 10M6.5 9.5h3M6.5 12.5h3',
};

function pick(id: string) {
  ui.heroOpen = false;
  showTab(id);
  // A tap on a tab while scrolled deep into a long page opens the new page at its start.
  if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'auto' });
}

/**
 * The tabs: a rail down the side of a docked layout, with the search above them and the tools below; a dock along the
 * bottom edge otherwise, scrolling (with a fade at the end that has more) only where ten names cannot fit.
 */
export const Tabs = observer(() => {
  const docked = useDocked();
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = nav.current!;
    // In Hebrew the strip runs right-to-left and scrollLeft goes negative, so "away from the start" is the right edge.
    const edges = () => {
      const s = Math.abs(el.scrollLeft);
      const r = getComputedStyle(el).direction === 'rtl';
      el.classList.toggle(r ? 'can-r' : 'can-l', s > 4);
      el.classList.toggle(r ? 'can-l' : 'can-r', s < el.scrollWidth - el.clientWidth - 4);
    };
    const ro = new ResizeObserver(edges);
    ro.observe(el);
    el.addEventListener('scroll', edges, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener('scroll', edges);
    };
  }, []);
  // Laptop keys, by position so a Hebrew keyboard works too: 1–9 and 0 for the tabs, H for the damage pad, "/" or
  // Ctrl+K for the search.
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK' && !windowOpen('.finder')) {
        e.preventDefault();
        ui.finder = !ui.finder;
        return;
      }
      if (keyIsTaken(e) || ui.charSelect || ui.wizard || ui.levelUp || ui.map) return;
      const digit = /^Digit(\d)$/.exec(e.code);
      if (digit && !e.shiftKey) pick(TABS[(Number(digit[1]) + 9) % 10][0]);
      else if (e.code === 'KeyH' && !e.shiftKey) ui.keypad = 'dmg';
      else if (e.code === 'Slash' && !e.shiftKey) ui.finder = true;
      else return;
      e.preventDefault();
    };
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, []);
  const tab = ui.tab;
  const opened = useRef(false);
  useEffect(() => {
    // Keep the active tab in view when the strip overflows. Opening the app places it at once — an animation started
    // before the fonts are in would run on stale widths — and once more when they are.
    let live = true;
    const center = (behavior: ScrollBehavior) => {
      const el = nav.current;
      const tb = document.getElementById(`tab-${tab}`);
      if (!live || !el || !tb || el.scrollWidth <= el.clientWidth + 4) return;
      const want =
        tb.getBoundingClientRect().left -
        el.getBoundingClientRect().left +
        el.scrollLeft -
        (el.clientWidth - tb.offsetWidth) / 2;
      const max = el.scrollWidth - el.clientWidth;
      const rtl = getComputedStyle(el).direction === 'rtl';
      el.scrollTo({ left: rtl ? Math.min(0, Math.max(-max, want)) : Math.max(0, Math.min(max, want)), behavior });
    };
    if (opened.current) center('smooth');
    else {
      opened.current = true;
      center('instant');
      document.fonts?.ready.then(() => center('instant'));
    }
    return () => {
      live = false;
    };
  }, [tab]);
  // The marker belongs to the chosen tab; it only looks as if it slides there from the last one.
  const pillAt = useRef<DOMRect | null>(null);
  useLayoutEffect(() => {
    const pill = nav.current?.querySelector<HTMLElement>('.tab-pill');
    if (!pill) return;
    const now = pill.getBoundingClientRect();
    const was = pillAt.current;
    if (was && was.width && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const [x, y] = [was.left - now.left, was.top - now.top];
      if ((x || y) && (Math.abs(x) < 4 || Math.abs(y) < 4))
        pill.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], {
          duration: 320,
          easing: 'cubic-bezier(.3, 1.25, .5, 1)',
        });
    }
    return () => {
      pillAt.current = pill.getBoundingClientRect();
    };
  }, [tab]);
  const onKey = (e: React.KeyboardEvent) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
    const rtl = getComputedStyle(nav.current!).direction === 'rtl';
    const n = TABS.length;
    let i = Math.max(
      0,
      TABS.findIndex(([id]) => id === ui.tab),
    );
    if (e.key === 'ArrowUp' || e.key === (rtl ? 'ArrowRight' : 'ArrowLeft')) i = (i - 1 + n) % n;
    else if (e.key === 'ArrowDown' || e.key === (rtl ? 'ArrowLeft' : 'ArrowRight')) i = (i + 1) % n;
    else i = e.key === 'Home' ? 0 : n - 1;
    e.preventDefault();
    showTab(TABS[i][0]);
    document.getElementById(`tab-${TABS[i][0]}`)?.focus();
  };
  return (
    <div className={`rail ${docked ? 'docked' : 'bar'}`}>
      {docked ? (
        <button
          type="button"
          className="rail-find"
          id="findBtn"
          title="Search this hero (Ctrl+K)"
          onClick={() => {
            ui.finder = true;
          }}
        >
          <LineIcon d={ICON.search} />
          <span>Search</span>
        </button>
      ) : null}
      <nav
        id="tabs"
        role="tablist"
        aria-label="Character sheet sections"
        aria-orientation={docked ? 'vertical' : 'horizontal'}
        ref={nav}
        onKeyDown={onKey}
      >
        {TABS.map(([id, label], i) => (
          <button
            key={id}
            className={`tab-btn${id === tab ? ' active' : ''}`}
            role="tab"
            id={`tab-${id}`}
            data-tab={id}
            aria-controls={`page-${id}`}
            aria-selected={id === tab}
            tabIndex={id === tab ? 0 : -1}
            onClick={() => pick(id)}
          >
            <span className="tab-ic">
              {id === tab ? <i className="tab-pill" /> : null}
              <LineIcon d={TAB_ICON[id]} size={22} />
            </span>
            <span className="tab-lbl">{label}</span>
            {docked ? (
              <kbd className="tab-key" aria-hidden="true">
                {(i + 1) % 10}
              </kbd>
            ) : null}
          </button>
        ))}
      </nav>
      {docked ? <Tools /> : null}
    </div>
  );
});
