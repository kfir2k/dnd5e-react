import { LOOK } from '../../../../app/look';
import type { Play, Stage } from './stage';

// ---------- Casting ----------
// The stage (PixiJS) is large and only Combat and the deck of spells need it: it is fetched once the page has
// settled, and given back when the player leaves for another tab. Until it is there, where there is no WebGL, or with the living backdrop off, a spell burns
// away like any other card.
let stage: Stage | null = null;
/** No WebGL here, or it was taken away: not tried again until the next load. */
let dead = false;
/** Goes up when the page is left, so a stage that arrives late knows it isn't wanted. */
let visit = 0;
/** True while a card is being used whose spell the stage will draw: the seal of a spent slot (spectacle.tsx) keeps quiet. */
export const CAST = { staged: false };

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const drop = () => {
  stage?.destroy();
  stage = null;
};

/** Gets the stage ready while nothing else is going on. Returns what puts it away again. */
export function warmUp() {
  const mine = ++visit;
  const idle = window.requestIdleCallback ?? ((fn: () => void) => window.setTimeout(fn, 600));
  const wait = setTimeout(
    () =>
      idle(async () => {
        if (dead || stage || calm() || !LOOK.motion || mine !== visit) return;
        try {
          const { makeStage } = await import('./stage');
          if (mine !== visit) return;
          const made = await makeStage(() => {
            dead = true;
            // Not from inside its own frame.
            setTimeout(drop);
          });
          if (mine !== visit) return made.destroy();
          stage = made;
        } catch {
          // Offline before it was ever fetched: worth another try on the next visit. No WebGL: it will only fail again.
          dead = navigator.onLine;
        }
      }),
    400,
  );
  return () => {
    clearTimeout(wait);
    // The next page that casts (Combat, the deck of the Spells tab) may be there already: then it is its stage now.
    if (mine !== visit) return;
    visit++;
    drop();
  };
}
export const canCast = () => !!stage && !dead && !calm() && LOOK.motion;
export const playCast = (p: Play) => stage?.play(p);
export const cutCast = () => stage?.cut();
