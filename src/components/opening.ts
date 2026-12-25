import { useLayoutEffect, useRef, useState } from 'react';
import { CLASSIC } from '../app/look';

// ---------- How a thing opens (new design) ----------
// Whatever is opened comes out of what was tapped: a window flies out of its card and turns over, as a card drawn on the
// board does; an editor in the page unfolds from the height of the row it replaces; and what is inside rises in turn. Closed, it
// goes back the way it came. Only an answer to a tap: nothing moves when a page is shown, a list is filtered or a key is pressed. Everything can be used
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
  /** A picture of the card before it folds (`keepFace`). */
  face?: HTMLElement;
  quiet?: boolean;
}
let tap: Tap | null = null;
/** Where lists inside windows are scrolled to: a window taken out of the page forgets it. */
const scrolled = new Map<Element, number>();
if (!CLASSIC) {
  document.addEventListener(
    'scroll',
    e => {
      if (e.target instanceof Element) scrolled.set(e.target, e.target.scrollTop);
    },
    { capture: true, passive: true },
  );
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
}
/** What this tap opens in the page is there at once, to be brought into view another way (`arrive`). */
export const openQuietly = () => {
  if (tap) tap.quiet = true;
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

/** The place of a window when it stands on `box`. */
function onto(el: HTMLElement, box: DOMRect, turn: number) {
  const to = el.getBoundingClientRect();
  const x = box.left + box.width / 2 - (to.left + to.width / 2);
  const y = box.top + box.height / 2 - (to.top + to.height / 2);
  const s = Math.max(0.2, Math.min(0.8, box.width / to.width));
  return `perspective(1400px) translate(${x}px,${y}px) scale(${s}) rotateY(${x < 0 ? turn : -turn}deg)`;
}
/** Where each window came from, to go back there. */
const cameFrom = new WeakMap<HTMLElement, { box: DOMRect; turn: number }>();
/** Windows on their way out, each with what ends that at once. */
const leaving = new Set<() => void>();
export const endLeaving = () => {
  for (const end of leaving) end();
};
/** For a window that flies out by itself (the drawn card): it goes back to `box`. */
export const comesFrom = (el: HTMLElement, box: DOMRect) => {
  cameFrom.set(el, { box, turn: -72 });
};

/** A window comes out of what was tapped; out of a card, it turns over on the way. */
function flyOut(el: HTMLElement) {
  endLeaving();
  const t = answered();
  if (!t || !el.offsetWidth) return;
  const turn = t.card ? -72 : -18;
  cameFrom.set(el, { box: t.box, turn });
  const start = onto(el, t.box, turn);
  const over = start.includes('rotateY(-') ? 1 : -1;
  el.animate(
    [
      {
        transform: start,
        opacity: t.card ? 0.85 : 0,
      },
      { transform: `perspective(1400px) scale(1.012) rotateY(${over * -turn * 0.08}deg)`, opacity: 1, offset: 0.75 },
      { transform: 'perspective(1400px)', opacity: 1 },
    ],
    { duration: 420, easing: EASE },
  );
  el.parentElement?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'ease-out' });
  rise(pieces(el), 70);
}

/**
 * A closed window goes back into what it came out of. React has let go of it by now, so its own element is put back for the
 * moment that takes: out of reach, and no longer a window to anything that asks.
 */
function flyBack(el: HTMLElement, veil: HTMLElement) {
  // (A card that is used burns up instead; it is inert by then.)
  if (el.isConnected || el.inert || !answered()) return;
  const shell = veil.isConnected ? null : veil;
  if (!veil.contains(el)) veil.append(el);
  el.inert = true;
  el.removeAttribute('role');
  el.removeAttribute('aria-modal');
  const css = veil.style.cssText;
  veil.style.pointerEvents = 'none';
  if (shell) {
    shell.classList.remove('open');
    document.body.append(shell);
  }
  if (getComputedStyle(veil).display === 'none') veil.style.display = 'flex';
  for (const [x, top] of scrolled) {
    if (el.contains(x)) x.scrollTop = top;
    else if (!x.isConnected) scrolled.delete(x);
  }
  const from = cameFrom.get(el);
  const gone = {
    transform: from ? onto(el, from.box, from.turn) : 'perspective(1400px) scale(.94)',
    opacity: 0,
  };
  const out = { duration: 260, easing: 'cubic-bezier(.5,0,.75,.4)', fill: 'forwards' } as const;
  veil.animate([{ opacity: 1 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], out);
  const a = el.animate([{ transform: 'perspective(1400px)', opacity: 1 }, { opacity: 0.9, offset: 0.6 }, gone], out);
  const end = () => {
    leaving.delete(end);
    el.remove();
    shell?.remove();
    for (const x of veil.getAnimations()) x.cancel();
    veil.style.cssText = css;
  };
  leaving.add(end);
  a.onfinish = end;
}

/** Call before a card folds to a strip: what it looked like fades over the strip as it shrinks. */
export function keepFace() {
  const t = answered();
  if (!t?.card) return;
  const face = t.card.cloneNode(true) as HTMLElement;
  // A copy has the fields as they were written in the page, not what is in them now.
  const now = t.card.querySelectorAll<HTMLInputElement>('input,select,textarea');
  for (const [i, x] of face.querySelectorAll<HTMLInputElement>('input,select,textarea').entries())
    x.value = now[i].value;
  face.inert = true;
  face.style.cssText = 'position:absolute;inset-block-start:0;inset-inline:0;margin:0';
  t.face = face;
}
function fadeFace(el: HTMLElement, face: HTMLElement) {
  for (const x of el.children) x.animate([{ opacity: 0 }, {}], { duration: 200, delay: 110, fill: 'backwards' });
  const css = el.style.position;
  el.style.position = 'relative';
  el.append(face);
  face.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'forwards' }).onfinish = () => {
    face.remove();
    el.style.position = css;
  };
}

const NONE = { height: '0', minHeight: '0', paddingBlock: '0', marginBlock: '0', borderBlockWidth: '0' };
/** Room grows quickly and settles; it goes at an even pace, or the fold would be over before it is seen. */
const pace = (px: number) => ({
  duration: Math.max(240, Math.min(420, 220 + Math.abs(px) * 0.4)),
  easing: px < 0 ? 'cubic-bezier(.4,0,.2,1)' : EASE,
});

/** An editor in the page gives its room back, then calls `done`. */
function fold(el: HTMLElement | null, done: () => void) {
  if (!el?.offsetHeight || !answered()) {
    done();
    return null;
  }
  const h = el.offsetHeight;
  el.inert = true;
  const a = el.animate(
    [
      { height: `${h}px`, overflow: 'clip', opacity: 1 },
      { ...NONE, overflow: 'clip', opacity: 0 },
    ],
    { ...pace(-h), fill: 'forwards' },
  );
  a.onfinish = done;
  return a;
}

/** For a part whose room changes with the next change of the sheet: call this first, then what it returns in a frame. */
export function resize(el: HTMLElement | null) {
  if (!el || !answered()) return () => null;
  const was = el.offsetHeight;
  return () => {
    const now = el.offsetHeight;
    const held = { maxHeight: 'none', overflow: 'clip' };
    return el.animate(
      [
        { height: `${was}px`, opacity: was ? 1 : 0, ...held },
        { height: `${now}px`, opacity: now ? 1 : 0, ...held },
      ],
      pace(now - was),
    );
  };
}

/** Lists whose cards are kept in their columns, each with what lets them go. */
const columns = new Map<HTMLElement, () => void>();
/**
 * Cards in balanced columns: when one of them grows, the browser deals them all out again, and what was tapped may jump to
 * another column. Call this before it grows: each stays in its column until `freeColumns()`, or until there are other
 * cards or another width.
 */
export function holdColumns(list: HTMLElement | null) {
  if (!list || columns.has(list)) return;
  const cards = [...list.children] as HTMLElement[];
  const at = cards.map(c => Math.round(c.getBoundingClientRect().left));
  for (const [i, c] of cards.entries()) c.style.breakBefore = i && at[i] !== at[i - 1] ? 'column' : 'avoid';
  const width = list.offsetWidth;
  const free = () => {
    columns.delete(list);
    ro.disconnect();
    mo.disconnect();
    for (const c of cards) c.style.breakBefore = '';
  };
  const ro = new ResizeObserver(() => list.offsetWidth !== width && free());
  const mo = new MutationObserver(free);
  ro.observe(list);
  mo.observe(list, { childList: true });
  columns.set(list, free);
}
export const freeColumns = (list: HTMLElement | null) => {
  if (list) columns.get(list)?.();
};

const inSight = (r: DOMRect) => r.height > 0 && r.bottom > 0 && r.top < innerHeight;
/**
 * The same cards (features, items) in another order: call this first, then what it returns once they stand there. Each travels from
 * where it was; one that was out of sight comes from that side; the headings of the new order fade in.
 */
export function rearrange(list: HTMLElement | null) {
  if (!list || !answered()) return () => {};
  // (A line of the table is a card too; the editor unrolled under it goes along with its line.)
  const cards = () => list.querySelectorAll<HTMLElement>('.ft-row,.feature-card[data-featidx]:not(.ft-row *),.eq-card');
  const id = (c: HTMLElement) => c.dataset.row ?? c.dataset.featidx ?? c.dataset.eqopen;
  const was = new Map([...cards()].map(c => [id(c), c.getBoundingClientRect()]));
  return () => {
    let n = 0;
    // They pass over each other: on solid ground, or the text of one would show through the next.
    const ground = { backgroundColor: 'var(--panel)' };
    for (const c of cards()) {
      const from = was.get(id(c));
      const to = c.getBoundingClientRect();
      if (!from || !(inSight(to) || (inSight(from) && to.height))) continue;
      const seen = inSight(from);
      // A line is as wide as the page: it only goes up or down.
      const x = seen && !c.matches('.ft-row') ? from.left - to.left : 0;
      const y = seen ? from.top - to.top : Math.sign(from.top - to.top) * 90;
      c.animate(
        [
          { translate: `${x}px ${y}px`, opacity: seen ? 1 : 0, ...ground },
          { ...ground, offset: 0.85 },
          { translate: '0 0' },
        ],
        { duration: 460, delay: Math.min(n++, 9) * 18, easing: EASE, fill: 'backwards' },
      );
    }
    // A group cuts off what is folded away; not a card on its way here.
    for (const x of list.querySelectorAll('.fv-group:not(.collapsed) .fv-group-clip'))
      x.animate([{ overflow: 'visible' }, { overflow: 'visible' }], 640);
    for (const x of list.querySelectorAll('.fv-group-head,.fv-tl-heading,.fv-tl-spine,thead'))
      x.animate([{ opacity: 0 }, {}], { duration: 320, delay: 140, fill: 'backwards' });
  };
}
/** The line under the chosen half of a switch slides over from the other. */
export function slideMark(from: HTMLElement | null | undefined, to: HTMLElement) {
  if (!from || from === to || !answered()) return;
  const [a, b] = [from.getBoundingClientRect(), to.getBoundingClientRect()];
  to.animate(
    [{ translate: `${a.left + a.width / 2 - b.left - b.width / 2}px 0`, scale: `${a.width / b.width} 1` }, {}],
    { duration: 320, easing: EASE, pseudoElement: '::after' },
  );
}

/** An editor in the page takes its room: from the height of the row it was, or from nothing. */
export function unfold(el: HTMLElement | null, inside = true) {
  const t = answered();
  if (!el || !t || t.quiet) return;
  const was = t.card === el ? t.height : 0;
  const now = el.offsetHeight;
  // Told apart while it still has its full height.
  const all = inside ? pieces(el) : [];
  // Its first line stays at the top, also in a strip that centres it.
  const held = { overflow: 'clip', alignContent: 'start' };
  el.animate(
    [was ? { height: `${was}px`, ...held } : { ...NONE, ...held }, { height: `${now}px`, ...held }],
    pace(now - was),
  );
  if (t.card === el && t.face) fadeFace(el, t.face);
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
    return inSight(c.getBoundingClientRect());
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
/** For the element of a window, inside its veil: it flies out when it opens, and back when it closes. */
export function useFlyOut<T extends HTMLElement>(open: boolean, out: (el: T) => void = flyOut) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const veil = el?.parentElement;
    if (!open || CLASSIC || !el || !veil) return;
    out(el);
    // Asked again once React is done: a window that is only hidden, or drawn anew, is still in the page.
    return () => queueMicrotask(() => flyBack(el, veil));
  }, [open]);
  return ref;
}
/**
 * For an editor inside the page: it unfolds when it opens and folds when it closes. Mount or show it while the second value
 * is true, which outlives `open` by as long as the folding takes.
 */
export function useUnfold<T extends HTMLElement>(open: boolean) {
  const ref = useRef<T>(null);
  const folding = useRef<Animation | null>(null);
  const [here, setHere] = useState(open);
  useChange(open, now => {
    folding.current?.cancel();
    folding.current = null;
    if (ref.current) ref.current.inert = false;
    setHere(true);
    if (now) unfold(ref.current);
    else folding.current = fold(ref.current, () => setHere(false));
  });
  return [ref, open || here] as const;
}
/** For what slides in by itself: only its contents rise. */
export function useRise<T extends HTMLElement>(open: boolean) {
  const ref = useRef<T>(null);
  useChange(open, now => {
    if (now && ref.current && answered()) rise(pieces(ref.current), 70);
  });
  return ref;
}
