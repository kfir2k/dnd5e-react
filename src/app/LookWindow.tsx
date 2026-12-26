import '@fontsource-variable/grenze-gotisch';
import '../styles/themes.css';
import '../styles/scenery.css';
import '../styles/look.css';
import { observer } from 'mobx-react-lite';
import { flushSync } from 'react-dom';
import { CloseX, Modal } from '../components/common';
import { Place } from '../components/scenery';
import { S } from '../store/state';
import { ui } from '../store/ui';
import { CLASSIC, heroHasTheme, LOOK, setDesign, setHeroTheme, setMotion, setTheme, theme } from './look';
import { THEME_SETS, type Theme } from './themes';

/** Puts the theme on, all of it at once: buttons and panels don't each fade to their new colours by themselves. */
function putOn(id: string) {
  flushSync(() => setTheme(id));
  for (const a of document.getAnimations?.() ?? []) if (a instanceof CSSTransition) a.finish();
}

/** A change is under way: another tap waits for it. */
let changing = false;
/**
 * On a tablet or a phone a disc of the new theme's own ground grows from the finger, the sheet changes behind it, and it
 * clears. Restyling the whole page takes such a device a moment in which nothing can move, and this way nobody sees it
 * standing still. Only size and opacity change, which cost it nothing.
 */
async function veil(x: number, y: number, far: number, id: string) {
  const el = document.createElement('div');
  el.className = 'lk-veil';
  el.setAttribute('aria-hidden', 'true');
  el.dataset.theme = id;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  // The disc is 100px across, and a little more than the farthest corner is covered.
  const full = `scale(${far / 50 + 0.2})`;
  document.body.append(el);
  changing = true;
  try {
    await el.animate(
      { transform: ['scale(0)', full], opacity: [0.6, 1] },
      { duration: 300, easing: 'cubic-bezier(.4,0,.3,1)', fill: 'forwards' },
    ).finished;
    putOn(id);
    // The first picture of the new theme is drawn behind the disc, however long it takes.
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    await el.animate({ opacity: [1, 0] }, { duration: 380, easing: 'ease-out', fill: 'forwards' }).finished;
  } finally {
    el.remove();
    changing = false;
  }
}

/** The new theme opens from where it was tapped: like an eye on a computer, behind a veil on what is held in the hand. */
function wear(e: React.MouseEvent, id: string) {
  if (CLASSIC) {
    // A theme belongs to the new design, so choosing one there means choosing that design too.
    setTheme(id);
    setDesign('new');
    return;
  }
  if (id === theme().id || changing) return;
  const doc = document as Document & { startViewTransition?: (fn: () => void) => { ready: Promise<void> } };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setTheme(id);
  const r = e.currentTarget.getBoundingClientRect();
  const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  if (!doc.startViewTransition || matchMedia('(pointer: coarse)').matches) {
    veil(x, y, far, id);
    return;
  }
  doc
    .startViewTransition(() => putOn(id))
    .ready.then(() =>
      document.documentElement.animate(
        { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] },
        { duration: 520, easing: 'cubic-bezier(.3,.7,.2,1)', pseudoElement: '::view-transition-new(root)' },
      ),
    )
    .catch(() => {}); // skipped (another tap came first): the theme is on all the same
}

/** A corner of the sheet and the place it is in, in the theme's own colours: the card carries data-theme, so it is the
 *  real thing, small. Drawn only while the window is open: so many landscapes are not free. */
const Swatch = observer(({ t }: { t: Theme }) => (
  <span className="lk-sw" data-theme={t.id} data-tone={t.light ? 'light' : 'dark'} aria-hidden="true">
    {ui.look ? <Place id={t.id} small /> : null}
    <span className="lk-sw-panel">
      <bdi className="lk-sw-name" translate="no">
        {(S.name || '').trim() || 'Hero'}
      </bdi>
      <span className="lk-sw-bar">
        <i />
      </span>
      <span className="lk-sw-row">
        <b />
        <b />
        <b className="off" />
        <em>+5</em>
        <u />
      </span>
    </span>
  </span>
));

const DESIGNS = [
  { id: 'new', name: 'New design', note: 'Hero panel always in view, tabs at the side, themes' },
  { id: 'old', name: 'Old design', note: 'Tabs across the top, hit points on Combat and Overview' },
] as const;

/** The two designs, drawn as they stand: nine lines say it faster than a paragraph. */
const Plan = ({ old }: { old: boolean }) => (
  <svg className="lk-plan" viewBox="0 0 96 60" aria-hidden="true">
    <rect className="bg" width="96" height="60" rx="5" />
    {old ? (
      <>
        <rect className="a" x="5" y="5" width="86" height="8" rx="2" />
        <rect className="b" x="5" y="16" width="86" height="5" rx="2" />
        <rect className="hp" x="5" y="24" width="86" height="7" rx="2" />
        <rect className="p" x="5" y="34" width="42" height="21" rx="2" />
        <rect className="p" x="49" y="34" width="42" height="21" rx="2" />
      </>
    ) : (
      <>
        <rect className="b" x="0" y="0" width="11" height="60" rx="2" />
        <rect className="p" x="15" y="5" width="49" height="22" rx="2" />
        <rect className="p" x="15" y="31" width="23" height="24" rx="2" />
        <rect className="p" x="41" y="31" width="23" height="24" rx="2" />
        <rect className="a" x="68" y="0" width="28" height="60" rx="2" />
        <rect className="hp" x="72" y="24" width="20" height="5" rx="2" />
      </>
    )}
  </svg>
);

export const LookWindow = observer(() => {
  const close = () => {
    ui.look = false;
  };
  const now = theme().id;
  return (
    <Modal
      open={ui.look}
      onClose={close}
      className="modal look-modal"
      bgId="lookModal"
      bgClass="look-bg"
      labelledBy="lookTitle"
    >
      <CloseX onClick={close} />
      <h2 id="lookTitle">Appearance</h2>
      <div className="lk-designs" role="radiogroup" aria-label="Design">
        {DESIGNS.map(d => {
          const on = (d.id === 'old') === CLASSIC;
          return (
            <button
              key={d.id}
              type="button"
              role="radio"
              aria-checked={on}
              id={`design-${d.id}`}
              className={`lk-design${on ? ' on' : ''}`}
              onClick={() => setDesign(d.id)}
            >
              <Plan old={d.id === 'old'} />
              <span className="lk-txt">
                <b>{d.name}</b>
                <small>{d.note}</small>
              </span>
            </button>
          );
        })}
      </div>
      <h3>Theme</h3>
      {CLASSIC ? <p className="lk-hint">Themes belong to the new design. Choosing one switches to it.</p> : null}
      <div role="radiogroup" aria-label="Theme">
        {THEME_SETS.map(set => (
          <div key={set.id} role="group" aria-labelledby={`lk-${set.id}`}>
            <h4 id={`lk-${set.id}`}>{set.name}</h4>
            <div className="lk-themes">
              {set.list.map(t => {
                const on = !CLASSIC && t.id === now;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    id={`theme-${t.id}`}
                    className={`lk-theme${on ? ' on' : ''}`}
                    onClick={e => wear(e, t.id)}
                  >
                    <Swatch t={t} />
                    <span className="lk-txt">
                      <b>{t.name}</b>
                      <small>{t.note}</small>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {CLASSIC ? null : (
        <div className="lk-opts">
          <label className="lk-opt">
            <input type="checkbox" id="lookMotion" checked={LOOK.motion} onChange={e => setMotion(e.target.checked)} />
            <span>Living backdrop</span>
          </label>
          <label className="lk-opt">
            <input
              type="checkbox"
              id="lookHero"
              checked={heroHasTheme()}
              onChange={e => setHeroTheme(e.target.checked)}
            />
            <span>Keep this theme for this hero only</span>
          </label>
        </div>
      )}
    </Modal>
  );
});
