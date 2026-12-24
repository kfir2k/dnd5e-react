import { useSyncExternalStore } from 'react';
import { ui } from '../store/ui';
import { CLASSIC } from './look';

// The sheet has two shapes, decided here and nowhere else (the stylesheet reads the class this puts on <html>):
//   docked   wide enough to hold the page between two fixed columns: the tabs on the side a line starts from, the hero
//            on the far side, one under each thumb of someone holding a tablet sideways.
//   bar      everything narrower: the hero is a bar on top, the tabs a dock along the bottom edge.
const DOCKED = '(min-width: 1200px), (min-width: 1000px) and (orientation: landscape)';
const mq = typeof matchMedia === 'undefined' ? null : matchMedia(DOCKED);

const mark = () => document.documentElement.classList.toggle('docked', !!mq?.matches);
// The old design has one shape of its own.
if (mq && !CLASSIC) {
  mark();
  mq.addEventListener('change', mark);
}

export const useDocked = () =>
  useSyncExternalStore(
    fn => {
      mq?.addEventListener('change', fn);
      return () => mq?.removeEventListener('change', fn);
    },
    () => !!mq?.matches,
  );

/** The hero panel stands open beside the page, so a page need not repeat what is on it. */
export const useHeroPanel = () => useDocked() && !ui.wide;

/** Some window is open over the sheet. A closed one can stay in the document, so being there is not enough. */
export const windowOpen = (except = '') =>
  [...document.querySelectorAll('[aria-modal=true]')].some(
    el =>
      !(except && el.matches(except)) && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden',
  );

/** A key press that belongs to a field, a window or the browser, not to the sheet's own shortcuts. */
export const keyIsTaken = (e: KeyboardEvent) =>
  e.defaultPrevented ||
  e.altKey ||
  e.ctrlKey ||
  e.metaKey ||
  !!(e.target as HTMLElement | null)?.closest?.('input,select,textarea,[contenteditable="true"],[role=dialog]') ||
  windowOpen();
