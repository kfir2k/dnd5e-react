import { type CSSProperties, Fragment, type ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CLASSIC, pick } from '../app/look';
import { asset } from '../util';
import { turnCards, useChange, useFlyOut } from './opening';

/** A small line-drawn icon (24×24, stroke only, current text colour): a path `d`, or shapes as children. */
export function LineIcon({ d, size = 20, children }: { d?: string; size?: number; children?: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      // (in rem, so it follows the size of the interface)
      width={`${size / 16}rem`}
      height={`${size / 16}rem`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {d ? <path d={d} /> : null}
      {children}
    </svg>
  );
}

/** The switch between reading a page and editing it: says what a tap will do, not which state it is in. */
export const EditSwitch = ({
  locked,
  id,
  title,
  onClick,
}: Record<'id' | 'title', string> & { locked: boolean; onClick: () => void }) => {
  const ref = useRef<HTMLButtonElement>(null);
  useChange(locked, back => turnCards(ref.current?.closest('.tab-page'), back));
  return (
    <button
      ref={ref}
      type="button"
      className={`lock-toggle${locked ? ' locked' : ''}`}
      id={id}
      title={title}
      onClick={onClick}
    >
      {pick(
        <>
          <LineIcon size={16} d={locked ? 'M4 20l1-4.5L16.5 4 20 7.5 8.5 19zM14 6.5l3.5 3.5' : 'M4.5 12.5l5 5 10-11'} />
          <span>{locked ? 'Edit' : 'Done'}</span>
        </>,
        locked ? '🔒' : '🔓',
      )}
    </button>
  );
};

/**
 * A CSS-masked glyph icon (see .gi in the stylesheet): paints in the current text color, or in `color`.
 * `file` is a name under public/icons/glyphs (monochrome game-icons.net silhouettes, CC BY 3.0).
 */
export function gi(file?: string, extraCls?: string, color?: string): ReactNode {
  if (!file) return null;
  // Colours from the data are made for dark paper; a light theme pulls them towards its ink (--tint).
  if (color && !CLASSIC) color = `color-mix(in srgb,${color},var(--text) var(--tint))`;
  return (
    <i
      className={`gi${extraCls ? ` ${extraCls}` : ''}`}
      style={{ '--gi-url': `url('${asset(`icons/glyphs/${file}`)}')`, color } as CSSProperties}
    />
  );
}

/** Interleave `sep` between items (the JSX counterpart of Array.join). */
export function intersperse(items: ReactNode[], sep: ReactNode): ReactNode[] {
  return items.map((x, i) => (
    <Fragment key={i}>
      {i ? (
        <>
          {sep}
          {x}
        </>
      ) : (
        x
      )}
    </Fragment>
  ));
}

/** Runs `fn` on Escape while `active`. */
export function useEscape(active: boolean, fn: () => void) {
  const cb = useRef(fn);
  cb.current = fn;
  useEffect(() => {
    if (!active) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cb.current();
    };
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [active]);
}

/**
 * The standard centered modal. Lives directly under <body>: a fixed overlay inside an animated
 * (transformed) tab page would be positioned against that page instead of the screen.
 */
export function Modal({
  open,
  onClose,
  className = 'modal',
  bgClass = '',
  bgId,
  style,
  labelledBy,
  children,
}: {
  open: boolean;
  onClose: () => void;
  className?: string;
  bgClass?: string;
  bgId?: string;
  style?: CSSProperties;
  labelledBy?: string;
  children: ReactNode;
}) {
  useEscape(open, onClose);
  const box = useFlyOut<HTMLDivElement>(open);
  return createPortal(
    <div
      className={`modal-bg${bgClass ? ` ${bgClass}` : ''}${open ? ' open' : ''}`}
      id={bgId}
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      {open ? (
        <div ref={box} className={className} role="dialog" aria-modal="true" aria-labelledby={labelledBy} style={style}>
          {children}
        </div>
      ) : null}
    </div>,
    document.body,
  );
}

export const CloseX = ({ onClick, label = 'Close' }: { onClick: () => void; label?: string }) => (
  <button className="close-x" type="button" onClick={onClick} aria-label={label}>
    ✕
  </button>
);

/** Puts the caret in a freshly mounted input, after its opening animation has started. */
export function useFocusOnOpen<T extends HTMLElement>(open: boolean, delay = 50) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => ref.current?.focus(), delay);
    return () => clearTimeout(t);
  }, [open, delay]);
  return ref;
}

/** Calls `fn` for a pointer press anywhere outside the element while `active`. */
export function useClickAway(ref: React.RefObject<HTMLElement | null>, active: boolean, fn: () => void) {
  const cb = useRef(fn);
  cb.current = fn;
  useEffect(() => {
    if (!active) return;
    const h = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) cb.current();
    };
    document.addEventListener('click', h);
    return () => document.removeEventListener('click', h);
  }, [active, ref]);
}

/** Restart a CSS animation class on an element. */
export function replay(el: Element | null | undefined, cls: string) {
  if (!el) return;
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
}
