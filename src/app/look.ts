import { observable, reaction, runInAction } from 'mobx';
import { flushSave, ROSTER } from '../store/roster';
import { THEMES, type Theme } from './themes';

// How the binder looks on this device: the design (new or old) and, in the new one, its theme. Its own key, never part
// of a sheet or an export. The design is fixed for the life of the page, because each one brings its own stylesheets and
// shell: changing it saves and reloads, as a language switch does. A theme is only colours, so it changes at once.
export const LOOK_KEY = 'dnd5e-binder-look-v1';
const RELOAD_KEY = 'dnd5e-binder-look-reload';

interface Look {
  design: 'new' | 'old';
  theme: string;
  /** Heroes with a theme of their own, by id. */
  heroes: Record<string, string>;
  /** Drifting embers, snow, stars… behind the page. */
  motion: boolean;
  /** How large the interface is, and the words in it on top of that, in percent (size.ts). In both designs. */
  ui: number;
  text: number;
}
function stored(): Look {
  // The old design until somebody chooses the new one.
  const d: Look = { design: 'old', theme: THEMES[0].id, heroes: {}, motion: true, ui: 100, text: 100 };
  try {
    const o = JSON.parse(localStorage.getItem(LOOK_KEY) || '{}');
    if (o.design === 'new') d.design = 'new';
    if (known(o.theme)) d.theme = o.theme;
    for (const [id, t] of Object.entries(o.heroes || {})) if (known(t)) d.heroes[id] = t as string;
    if (o.motion === false) d.motion = false;
    if (o.ui >= 50 && o.ui <= 120) d.ui = o.ui;
    if (o.text >= 80 && o.text <= 130) d.text = o.text;
  } catch {}
  return d;
}
const known = (id: unknown) => THEMES.some(t => t.id === id);

export const LOOK = observable(stored());
/** The old design is on. Settled before anything renders; it only changes with a reload. */
export const CLASSIC = LOOK.design === 'old';
/** One value for each design, where a page they share says something differently. */
export const pick = <A, B>(now: A, old: B): A | B => (CLASSIC ? old : now);

export const saveLook = () => {
  try {
    localStorage.setItem(LOOK_KEY, JSON.stringify(LOOK));
  } catch {}
};

export const themeOf = (id: string): Theme => THEMES.find(t => t.id === id) || THEMES[0];
/** The theme on screen: the hero's own if they have one, else the one for everybody. */
export const theme = () => themeOf(LOOK.heroes[ROSTER.active] || LOOK.theme);
export const heroHasTheme = () => ROSTER.active in LOOK.heroes;

export function setTheme(id: string) {
  if (heroHasTheme()) LOOK.heroes[ROSTER.active] = id;
  else LOOK.theme = id;
  saveLook();
}
/** Give this hero a theme of their own (starting from the one on screen), or put them back with everybody else. */
export function setHeroTheme(own: boolean) {
  if (own) LOOK.heroes[ROSTER.active] = theme().id;
  else delete LOOK.heroes[ROSTER.active];
  saveLook();
}
export function setMotion(on: boolean) {
  LOOK.motion = on;
  saveLook();
}
export function setDesign(design: Look['design']) {
  if (design === (CLASSIC ? 'old' : 'new')) return;
  flushSave();
  runInAction(() => {
    LOOK.design = design;
  });
  saveLook();
  try {
    sessionStorage.setItem(RELOAD_KEY, '1');
  } catch {}
  location.reload();
}
/** Once, after the reload that changed the design: come back to the window it was changed in. */
export function backFromSwitch() {
  try {
    if (!sessionStorage.getItem(RELOAD_KEY)) return false;
    sessionStorage.removeItem(RELOAD_KEY);
    return true;
  } catch {
    return false;
  }
}

/** Put the design and the theme on <html>, where the stylesheets look for them. */
export function startLook() {
  const root = document.documentElement;
  root.dataset.design = CLASSIC ? 'old' : 'new';
  if (CLASSIC) return;
  reaction(
    () => theme(),
    t => {
      root.dataset.theme = t.id;
      root.dataset.tone = t.light ? 'light' : 'dark';
    },
    { fireImmediately: true },
  );
}
