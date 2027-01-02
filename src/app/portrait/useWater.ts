import { reaction } from 'mobx';
import { type RefObject, useEffect } from 'react';
import { HIT } from '../../components/ambience';
import { S } from '../../store/state';
import { LOOK } from '../look';
import type { fillPortrait } from './water';

/** No WebGL here, or it was taken away: not tried again until the next load. */
let dead = false;

/**
 * Lets the portrait's life stand in it as water (water.ts), once the page has settled. Until then, and where there is no
 * WebGL, with the living backdrop off or with reduced motion, the two still pictures under it say the same.
 */
export function useWater(box: RefObject<HTMLElement | null>, src: string, top: number, life: () => number) {
  const on = !!src && LOOK.motion;
  // life only reads the sheet, and is followed by the reaction
  useEffect(() => {
    if (!on || dead || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let gone = false;
    let pool: Awaited<ReturnType<typeof fillPortrait>> | null = null;
    const undo: (() => void)[] = [];
    const end = () => {
      gone = true;
      for (const f of undo.splice(0)) f();
      box.current?.classList.remove('wet');
      pool?.destroy();
      pool = null;
    };
    const mood = () => ({ life: life() / 100, inspired: !!S.inspiration, held: !!S.concentration });
    const fill = async () => {
      try {
        const img = new Image();
        img.src = src;
        const [{ fillPortrait }] = await Promise.all([import('./water'), img.decode()]);
        if (gone) return;
        const made = await fillPortrait(img, top, mood(), () => {
          dead = true;
          // Not from inside its own frame.
          setTimeout(end);
        });
        const el = box.current;
        if (gone || !el) return made.destroy();
        pool = made;
        const ro = new ResizeObserver(() => made.size(el.clientWidth, el.clientHeight));
        undo.push(
          () => ro.disconnect(),
          reaction(mood, m => made.set(m), { equals: (a, b) => JSON.stringify(a) === JSON.stringify(b) }),
          reaction(
            () => HIT.get(),
            hit => hit && made.blow(hit.kind, hit.n),
          ),
        );
        made.size(el.clientWidth, el.clientHeight);
        el.append(made.canvas);
        ro.observe(el);
        el.classList.add('wet');
      } catch {
        // A picture that can't be read, or offline before this was ever fetched: the still one stays.
      }
    };
    const wait = setTimeout(fill, 700);
    undo.push(() => clearTimeout(wait));
    return end;
  }, [on, src, top, box]);
}
