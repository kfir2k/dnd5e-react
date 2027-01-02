import { type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { ui } from '../store/ui';
import { scale } from './size';

// ---------- The hero panel folds and unfolds ----------
// The page takes its new width at once and the panel travels over it: folding, it slides off past the edge until only the
// width of the strip is left; unfolding, it comes in from there and its parts arrive one after the other. Only the answer to
// a tap: a panel that was folded last time is simply there. Transforms only, and everything works while it moves.
const EASE = 'cubic-bezier(.2,.8,.25,1)';
const MOVING = 'hero-moving';
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const shift = (px: number) => `translateX(calc(${px}px * var(--flip, 1)))`;

function parts(el: HTMLElement) {
  return [...el.children]
    .flatMap(c => (c.matches('.hero-more') ? [...c.children] : [c]))
    .filter((c): c is HTMLElement => c instanceof HTMLElement && c.offsetHeight > 0);
}

export function useFold(hero: RefObject<HTMLElement | null>, docked: boolean) {
  /** The width it has while it slides off; 0 = it isn't. */
  const [leaving, setLeaving] = useState(0);
  /** How much of it showed when it was tapped; 0 = nobody tapped. */
  const shown = useRef(0);
  const [back, setBack] = useState(0);
  const slim = docked && ui.wide && !leaving;

  useLayoutEffect(() => {
    const el = hero.current;
    if (!el || !leaving) return;
    const strip = 84 * scale();
    const off = el.animate([{}, { transform: shift(leaving - strip) }], {
      duration: 300,
      easing: 'cubic-bezier(.45,0,.7,.45)',
      fill: 'forwards',
    });
    shown.current = strip;
    off.onfinish = () => setLeaving(0);
    return () => off.cancel();
  }, [leaving, hero]);

  // back = the same panel, called back
  useLayoutEffect(() => {
    const el = hero.current;
    const from = shown.current;
    shown.current = 0;
    if (!el || !docked || !from || calm()) return;
    const all = parts(el);
    const arrive = (x: HTMLElement, i: number, by: number) =>
      x.animate([{ opacity: 0, translate: `calc(${by}px * var(--flip, 1))` }, {}], {
        duration: 340,
        delay: 40 + i * 38,
        easing: EASE,
        fill: 'backwards',
      });
    if (slim) {
      for (const [i, x] of all.entries()) arrive(x, i, 18);
      return;
    }
    const root = document.documentElement;
    root.classList.add(MOVING);
    const come = el.animate([{ transform: shift(el.offsetWidth - from) }, {}], { duration: 440, easing: EASE });
    const end = () => root.classList.remove(MOVING);
    come.onfinish = end;
    for (const [i, x] of all.slice(1).entries()) arrive(x, i + 1, 54);
    // (inside its frame, which would spill over the panel's edge)
    for (const i of el.querySelectorAll('.hero-pic > i'))
      i.animate([{ scale: 1.18 }, {}], { duration: 800, easing: EASE });
    return () => {
      come.cancel();
      end();
    };
  }, [slim, docked, hero, back]);

  const toggle = () => {
    const el = hero.current;
    if (el && !calm()) {
      const box = el.getBoundingClientRect();
      const inSight = Math.min(box.right, innerWidth) - Math.max(box.left, 0);
      if (leaving) {
        // Called back on its way out: it comes in from where it is.
        shown.current = inSight;
        setLeaving(0);
        setBack(back + 1);
      } else if (ui.wide) shown.current = inSight;
      else setLeaving(box.width);
    }
    ui.wide = !ui.wide;
  };
  return { slim, leaving, toggle };
}
