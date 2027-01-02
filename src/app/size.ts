import { observable, reaction } from 'mobx';
import { LOOK, saveLook } from './look';

// How large things are on this device (Settings → Display): the whole interface, and the words in it on top of that.
// Every length in the stylesheets follows the root's font size, and every font size also `--words` (tools/css-sizes.ts
// makes them so while building). Not CSS zoom, which shifts vh and what a script measures, and not the viewport tag, which
// Safari ignores on an iPad.
export const UI_SIZES = { min: 50, max: 120, step: 5 };
export const WORD_SIZES = { min: 80, max: 130, step: 5 };

/** What is on screen now. It follows LOOK a moment later, so the key being tapped stays under the finger. */
const NOW = observable({ ui: LOOK.ui });
/** One px of the design, in px of the screen: for the few places that are laid out by a script. */
export const scale = () => NOW.ui / 100;

/** A width query means px of the design: at 80% a screen has room for more of them. */
export const scaled = (query: string, by = scale()) =>
  by === 1 ? query : query.replace(/(\d+(?:\.\d+)?)px/g, (_, n) => `${+(n * by).toFixed(2)}px`);

const written = new WeakMap<CSSMediaRule, string>();
function rescale(rules: CSSRuleList, by: number) {
  for (const r of rules) {
    if (r instanceof CSSMediaRule && (written.has(r) || r.media.mediaText.includes('px'))) {
      if (!written.has(r)) written.set(r, r.media.mediaText);
      r.media.mediaText = scaled(written.get(r)!, by);
    }
    const inside = (r as CSSGroupingRule).cssRules;
    if (inside?.length) rescale(inside, by);
  }
}

let touched = false;
function apply() {
  const root = document.documentElement;
  root.style.fontSize = LOOK.ui === 100 ? '' : `${LOOK.ui}%`;
  if (LOOK.text === 100) root.style.removeProperty('--words');
  else root.style.setProperty('--words', String(LOOK.text / 100));
  if (LOOK.ui !== 100 || touched) {
    touched = true;
    for (const s of document.styleSheets) rescale(s.cssRules, LOOK.ui / 100);
  }
  NOW.ui = LOOK.ui;
}

/** Once, before the first render and after the stylesheets. */
export function startSize() {
  apply();
  reaction(() => [LOOK.ui, LOOK.text], apply, { delay: 450 });
}

/** matchMedia in px of the design. Asks again when the size changes, so nobody has to remember to. */
export function media(query: string) {
  const heard = new Set<() => void>();
  if (typeof matchMedia === 'undefined') return { matches: false, listen: () => () => {} };
  const tell = () => {
    for (const f of heard) f();
  };
  let m = matchMedia(scaled(query));
  m.addEventListener('change', tell);
  reaction(scale, () => {
    m.removeEventListener('change', tell);
    m = matchMedia(scaled(query));
    m.addEventListener('change', tell);
    tell();
  });
  return {
    get matches() {
      return m.matches;
    },
    listen(fn: () => void) {
      heard.add(fn);
      return () => {
        heard.delete(fn);
      };
    },
  };
}

const within = (n: number, { min, max }: typeof UI_SIZES) => Math.max(min, Math.min(max, n));
export function setSize(of: 'ui' | 'text', to: number) {
  LOOK[of] = within(to, of === 'ui' ? UI_SIZES : WORD_SIZES);
  saveLook();
}
