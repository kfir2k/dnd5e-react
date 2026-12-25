import { useLayoutEffect, useRef } from 'react';
import { CLASSIC } from '../app/look';

// ---------- How a thing opens (new design) ----------
// Whatever is opened comes out of what was tapped: a window flies out of its card and turns over, as a card drawn on the
// board does; an editor in the page unfolds from the height of the row it replaces; and what is inside rises in turn. Only an
// answer to a tap: nothing moves when a page is shown, a list is filtered or a key is pressed. Everything can be used
// while it moves. With "reduce motion", and in the old design, things are simply there.
const EASE = 'cubic-bezier(.2,.75,.25,1)';
const CARD = '.spell-card,.feature-card,.eq-card,.atk-card,.brow,.item,.bs-card';
/** How long after a tap a thing that opens still counts as its answer. */
const FRESH = 900;

interface Tap {
  at: number;
  box: DOMRect;
  /** The card it was on, and how tall that was before anything changed. */
  card: HTMLElement | null;
  height: number;
}
let tap: Tap | null = null;
if (!CLASSIC)
  document.addEventListener(
    'click',
    e => {
      if (!(e.target instanceof Element)) return;
      const card = e.target.closest<HTMLElement>(CARD);
      const from = card || e.target.closest('button,a,label,[role=button]') || e.target;
      tap = { at: performance.now(), box: from.getBoundingClientRect(), card, height: card?.offsetHeight ?? 0 };
    },
    true,
  );
/** What opens next is brought into view some other way (`arrive`). */
export const forgetTap = () => {
  tap = null;
};
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const answered = () => (tap && !calm() && performance.now() - tap.at < FRESH ? tap : null);

/** The pieces of a thing worth moving one by one: through single wrappers, and into a piece that fills most of it. */
function pieces(el: Element, whole = el.clientHeight): HTMLElement[] {
  const kids = [...el.children].filter((x): x is HTMLElement => x instanceof HTMLElement && x.offsetHeight > 0);
  if (kids.length === 1 && kids[0].children.length > 1) return pieces(kids[0], whole);
  return kids.flatMap(k => (k.offsetHeight > whole * 0.45 && k.children.length > 1 ? pieces(k, whole) : [k]));
}
/**
 * What is inside rises in turn, after its first piece: that is the name, which was on the card that was tapped too, so it
 * comes along. `translate`, not `transform`: a piece may have a transform of its own.
 */
function rise(all: HTMLElement[], delay: number) {
  const step = Math.min(26, 260 / all.length);
  for (const [i, x] of all.slice(1).entries())
    x.animate([{ opacity: 0, translate: '0 14px' }, {}], {
      duration: 300,
      delay: delay + i * step,
      easing: EASE,
      fill: 'backwards',
    });
}

/** A window comes out of what was tapped; out of a card, it turns over on the way. */
function flyOut(el: HTMLElement) {
  const t = answered();
  if (!t) return;
  const to = el.getBoundingClientRect();
  if (!to.width) return;
  const x = t.box.left + t.box.width / 2 - (to.left + to.width / 2);
  const y = t.box.top + t.box.height / 2 - (to.top + to.height / 2);
  const s = Math.max(0.2, Math.min(0.8, t.box.width / to.width));
  const side = x < 0 ? 1 : -1;
  const turn = t.card ? -72 : -18;
  el.animate(
    [
      {
        transform: `perspective(1400px) translate(${x}px,${y}px) scale(${s}) rotateY(${side * turn}deg)`,
        opacity: t.card ? 0.85 : 0,
      },
      { transform: `perspective(1400px) scale(1.012) rotateY(${side * -turn * 0.08}deg)`, opacity: 1, offset: 0.75 },
      { transform: 'perspective(1400px)', opacity: 1 },
    ],
    { duration: 420, easing: EASE },
  );
  el.parentElement?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'ease-out' });
  rise(pieces(el), 70);
}

/** An editor in the page takes its room: from the height of the row it was, or from nothing. */
export function unfold(el: HTMLElement | null, inside = true) {
  const t = answered();
  if (!el || !t) return;
  const was = t.card === el ? t.height : 0;
  const now = el.offsetHeight;
  // Told apart while it still has its full height.
  const all = inside ? pieces(el) : [];
  const none = was ? {} : { minHeight: '0', paddingBlock: '0', marginBlock: '0', borderBlockWidth: '0' };
  // Its first line stays at the top, also in a strip that centres it.
  const held = { overflow: 'clip', alignContent: 'start' };
  el.animate(
    [
      { height: `${was}px`, ...held, ...none },
      { height: `${now}px`, ...held },
    ],
    { duration: Math.max(220, Math.min(420, 200 + Math.abs(now - was) * 0.4)), easing: EASE },
  );
  rise(all, 40);
}

/** Something brought into view from elsewhere: a ring of gold around it that goes, and its contents in turn. */
export function arrive(el: HTMLElement) {
  if (calm()) return;
  el.animate(
    [
      { boxShadow: '0 0 0 0 var(--gold)' },
      { boxShadow: '0 0 0 3px var(--gold)', offset: 0.3 },
      { boxShadow: '0 0 0 3px transparent' },
    ],
    { duration: 1100, easing: 'ease-out' },
  );
  rise(pieces(el), 80);
}

/** The cards in sight turn over to their other side, one after another. */
export function turnCards(page: Element | null | undefined, back: boolean) {
  if (!page || !answered()) return;
  const seen = [...page.querySelectorAll('.feature-card,.spell-card')].filter(c => {
    const r = c.getBoundingClientRect();
    return r.height > 0 && r.bottom > 0 && r.top < innerHeight;
  });
  for (const [i, c] of seen.entries())
    c.animate(
      [
        { transform: `perspective(1200px) rotateY(${back ? 62 : -62}deg)`, opacity: 0 },
        { transform: 'perspective(1200px)' },
      ],
      { duration: 380, delay: Math.min(i, 9) * 32, easing: EASE, fill: 'backwards' },
    );
}

/** Runs `fn` when `open` changes; not when a page that was hidden is shown again, which runs effects anew. */
export function useChange(open: boolean, fn: (open: boolean) => void) {
  const was = useRef(open);
  useLayoutEffect(() => {
    if (was.current === open) return;
    was.current = open;
    fn(open);
  }, [open]);
}
/** For the element of a window: it flies out when it opens. */
export function useFlyOut<T extends HTMLElement>(open: boolean) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    if (open && !CLASSIC && ref.current) flyOut(ref.current);
  }, [open]);
  return ref;
}
/** For an editor inside the page, mounted or shown while `open`: it unfolds when it opens. */
export function useUnfold<T extends HTMLElement>(open: boolean) {
  const ref = useRef<T>(null);
  useChange(open, now => {
    if (now) unfold(ref.current);
  });
  return ref;
}
/** For what slides in by itself: only its contents rise. */
export function useRise<T extends HTMLElement>(open: boolean) {
  const ref = useRef<T>(null);
  useChange(open, now => {
    if (now && ref.current && answered()) rise(pieces(ref.current), 70);
  });
  return ref;
}
