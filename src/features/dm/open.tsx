import { observer } from 'mobx-react-lite';
import { LineIcon } from '../../components/common';
import { ui } from '../../store/ui';
import { byId, label } from './fight';
import { DM } from './store';

// ---------- Into and out of the DM Screen ----------
// The workspace replaces the sheet on screen and nothing else: no character is chosen, created or changed, and no
// table is opened or joined.

/** Per browser tab, so a reload in the middle of a fight returns to it while a player's tab stays a player's tab. */
const OPEN_KEY = 'dnd5e-binder-dm-open';
const remember = (on: boolean) => {
  try {
    if (on) sessionStorage.setItem(OPEN_KEY, '1');
    else sessionStorage.removeItem(OPEN_KEY);
  } catch {}
};
export function dmWasOpen() {
  try {
    return sessionStorage.getItem(OPEN_KEY) === '1';
  } catch {
    return false;
  }
}
export function openDm() {
  ui.charSelect = false;
  ui.party = false;
  ui.dm = true;
  remember(true);
}
export function closeDm() {
  ui.dm = false;
  ui.charSelect = true;
  remember(false);
  // Back where the DM came in.
  requestAnimationFrame(() => document.getElementById('dmOpen')?.focus());
}

/** A DM's folding screen: three panels standing on the table. */
const SCREEN_ICON = 'M2.5 8L8 5v12l-5.5 3zM8 5h8v12H8zM16 5l5.5 3v12L16 17zM12 8.2l2.2 2.8L12 13.8 9.8 11z';
export const ScreenIcon = ({ size }: { size?: number }) => <LineIcon d={SCREEN_ICON} size={size} />;

/** On the character-select screen. When a fight was left running, it says which one. */
export const DmEntry = observer(() => {
  const f = DM.fight;
  const now = f?.started ? byId(f.active) : null;
  return (
    <button type="button" className={`cs-dm${f?.started ? ' live' : ''}`} id="dmOpen" onClick={openDm}>
      <span className="cs-dm-ic">
        <ScreenIcon size={30} />
      </span>
      <span className="cs-dm-txt">
        <b>Open DM Screen</b>
        <small>
          {f?.started ? (
            <>
              <span>{`Fight in progress: round ${f.round}`}</span>
              {now ? (
                <>
                  {' · '}
                  <bdi translate="no">{label(now)}</bdi>
                  <span> is acting</span>
                </>
              ) : null}
            </>
          ) : f?.list.length ? (
            <span>A fight is being prepared. Pick up where you left off.</span>
          ) : (
            <span>Run initiative, turns and hit points at the table. No character needed.</span>
          )}
        </small>
      </span>
    </button>
  );
});

export const DmShortcut = () => (
  <div className="pt-dm">
    <p className="pt-hint">Running the game? The DM Screen tracks initiative, turns and hit points on this device.</p>
    <button type="button" className="icon-btn sm" id="ptDm" onClick={openDm}>
      Open DM Screen
    </button>
  </div>
);

export const DmButton = () => (
  <button className="icon-btn hdr-ic" id="dmBtn" onClick={openDm} aria-label="DM Screen" title="Open the DM Screen">
    <ScreenIcon />
  </button>
);
