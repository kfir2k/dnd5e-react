import { observer } from 'mobx-react-lite';
import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { longRest, shortRest } from '../components/ambience';
import { gi, LineIcon, useEscape } from '../components/common';
import { BindInput } from '../components/fields';
import { CLASS_ICON, CLASSES } from '../data/classes-races';
import { DmButton } from '../features/dm/open';
import { openLevelUp } from '../features/levelup/LevelUp';
import { openMap } from '../features/map/MapModal';
import { isLiveNow } from '../features/map/seen';
import { PartyButton } from '../party/PartyPanel';
import { classArtSrc } from '../rules/build';
import { isMulticlass } from '../rules/classes';
import { S } from '../store/state';
import { ui } from '../store/ui';
import { asset } from '../util';

// The header's line glyphs (24×24, stroke only), drawn like the tab strip's so the two bars read as one set.
const HDR_ICON = {
  chars:
    'M9 11.2a3.4 3.4 0 100-6.8 3.4 3.4 0 000 6.8zM2.8 20c0-3.6 2.8-5.8 6.2-5.8s6.2 2.2 6.2 5.8M16 4.6a3 3 0 010 6M17.4 14.4c2.3.5 3.8 2.4 3.8 5.6',
  map: 'M3 6.5l5.5-2.5 7 2.5 5.5-2.5v13.5l-5.5 2.5-7-2.5L3 20zM8.5 4v13.5M15.5 6.5V20',
  wide: 'M14.5 4H20v5.5M20 4l-6.5 6.5M9.5 20H4v-5.5M4 20l6.5-6.5',
  moon: 'M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8',
  caret: 'M7 10l5 5 5-5',
};

/** A gear: a dashed thick ring makes the teeth. */
const Gear = () => (
  <LineIcon>
    <circle cx="12" cy="12" r="7.6" strokeWidth="3.2" strokeDasharray="2.6 3.37" strokeLinecap="butt" />
    <circle cx="12" cy="12" r="5.6" />
    <circle cx="12" cy="12" r="2.2" />
  </LineIcon>
);

/**
 * Short and Long Rest behind one "Rest" button. The choice opens in a portal under <body>: the header clips its
 * overflow (for the banner art), so a menu inside it would be cut off.
 */
function RestMenu() {
  const [pos, setPos] = useState<{ top: number; start: number } | null>(null);
  const close = () => setPos(null);
  useEscape(!!pos, close);
  // Keep the menu on screen when the button sits near the far edge.
  const pop = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = pop.current;
    if (!el || !pos) return;
    const max = window.innerWidth - el.offsetWidth - 8;
    if (pos.start > max) el.style.insetInlineStart = `${Math.max(8, max)}px`;
  }, [pos]);
  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (pos) return close();
    const r = e.currentTarget.getBoundingClientRect();
    const rtl = getComputedStyle(document.documentElement).direction === 'rtl';
    setPos({ top: r.bottom + 6, start: rtl ? window.innerWidth - r.right : r.left });
  };
  const run = (fn: () => void) => () => {
    close();
    fn();
  };
  return (
    <>
      <button
        className={`icon-btn sm rest-btn${pos ? ' on' : ''}`}
        id="restBtn"
        onClick={toggle}
        aria-label="Rest"
        aria-haspopup="menu"
        aria-expanded={!!pos}
        title="Take a short or long rest"
      >
        <LineIcon d={HDR_ICON.moon} />
        <span className="btn-lbl">Rest</span>
        <span className="rest-caret">
          <LineIcon d={HDR_ICON.caret} />
        </span>
      </button>
      {pos
        ? createPortal(
            <>
              <div className="rest-pop-bg" onClick={close} />
              <div ref={pop} className="rest-pop" role="menu" style={{ top: pos.top, insetInlineStart: pos.start }}>
                <button id="shortRestBtn" role="menuitem" onClick={run(shortRest)} aria-label="Short rest">
                  <LineIcon d={HDR_ICON.moon} />
                  <span className="rp-name">Short Rest</span>
                  <span className="rp-hint">Spend hit dice to heal; Warlock pact slots return.</span>
                </button>
                <button id="longRestBtn" role="menuitem" onClick={run(longRest)} aria-label="Long rest">
                  <LineIcon d={HDR_ICON.sun} />
                  <span className="rp-name">Long Rest</span>
                  <span className="rp-hint">Full HP, all slots, half your hit dice back.</span>
                </button>
              </div>
            </>,
            document.body,
          )
        : null}
    </>
  );
}

export const Header = observer(() => {
  const src = S.classId && CLASSES[S.classId] ? classArtSrc(S.classId) : '';
  // The header medallion wears the player's own portrait when there is one (the class sigil otherwise).
  const icon = CLASS_ICON[S.classId];
  return (
    <header className={src ? 'has-art' : undefined} style={{ '--hdr-art': src ? `url("${asset(src)}")` : 'none' }}>
      <div className="title-block">
        <span
          className={`hdr-sigil${S.portrait ? ' has-portrait' : icon ? '' : ' empty'}`}
          id="hdrSigil"
          aria-hidden="true"
          style={S.portrait ? { backgroundImage: `url("${S.portrait}")` } : undefined}
        >
          {gi(icon)}
        </span>
        <div className="title-text">
          <BindInput path="name" id="charNameHeader" placeholder="Character Name" autoComplete="off" />
          <div className="subtitle">
            {/* A multiclass line ("Paladin 6 / Warlock 3") gets the room it needs. */}
            <BindInput
              path="classLevel"
              placeholder={'Class & Level'}
              size={isMulticlass() ? Math.min(28, Math.max(14, (S.classLevel || '').length + 1)) : 14}
            />
            <BindInput path="race" placeholder="Race" size={10} />
            <BindInput path="background" placeholder="Background" size={10} />
          </div>
        </div>
      </div>
      <div className="rest-inline">
        <button
          className="icon-btn sm lvlup-btn"
          id="levelUpBtn"
          onClick={openLevelUp}
          aria-label="Level up"
          title="Walk through this level's HP, ASI/Feat and a reminder of what's new"
        >
          {'⬆ '}
          <span className="btn-lbl">Level Up</span>
        </button>
        <RestMenu />
      </div>
      <div className="header-right">
        {/* A dot: amber while a save is pending, green when it lands. The word stays for screen readers and tests. */}
        <span
          id="saveStatus"
          className={`save-status${ui.saveStatus === 'saving…' ? ' pending' : ''}${ui.saveFlash ? ' flash' : ''}`}
          role="status"
          aria-live="polite"
          title={ui.saveStatus}
        >
          {ui.saveStatus}
        </span>
        <button
          type="button"
          className={`icon-btn hdr-ic chud-wide-btn${ui.wide ? ' on' : ''}`}
          aria-label="Toggle wide layout"
          title={ui.wide ? 'Back to normal width' : 'Widen the layout for more room'}
          aria-pressed={ui.wide}
          onClick={() => {
            ui.wide = !ui.wide;
          }}
        >
          <LineIcon d={HDR_ICON.wide} />
        </button>
        <button
          className="icon-btn hdr-ic"
          id="charsBtn"
          onClick={() => {
            ui.charSelect = true;
          }}
          aria-label="Characters"
          title="Choose or manage characters"
        >
          <LineIcon d={HDR_ICON.chars} />
        </button>
        <button
          className={`icon-btn hdr-ic${isLiveNow() ? ' lm-live' : ''}`}
          id="mapBtn"
          onClick={openMap}
          aria-label="Map"
          title="Open the map"
        >
          <LineIcon d={HDR_ICON.map} />
        </button>
        <PartyButton />
        <DmButton />
        <button
          className="icon-btn hdr-ic"
          id="settingsBtn"
          onClick={() => {
            ui.settings = true;
          }}
          aria-label="Settings"
          title="Back up, import or reset characters"
        >
          <Gear />
        </button>
      </div>
    </header>
  );
});
