import { observer } from 'mobx-react-lite';
import { longRest, shortRest } from '../components/ambience';
import { gi } from '../components/common';
import { BindInput } from '../components/fields';
import { CLASS_ICON, CLASSES } from '../data/classes-races';
import { openLevelUp } from '../features/levelup/LevelUp';
import { openMap } from '../features/map/MapModal';
import { PartyButton } from '../party/PartyPanel';
import { classArtSrc } from '../rules/build';
import { S } from '../store/state';
import { ui } from '../store/ui';
import { asset } from '../util';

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
            <BindInput path="classLevel" placeholder={'Class & Level'} size={14} />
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
        <button
          className="icon-btn sm"
          id="shortRestBtn"
          onClick={shortRest}
          aria-label="Short rest"
          title="Spend hit dice to heal; Warlock pact slots return."
        >
          {'🌙 '}
          <span className="btn-lbl">Short Rest</span>
        </button>
        <button
          className="icon-btn sm"
          id="longRestBtn"
          onClick={longRest}
          aria-label="Long rest"
          title="Full HP, all slots, half your hit dice back."
        >
          {'☀ '}
          <span className="btn-lbl">Long Rest</span>
        </button>
      </div>
      <div className="header-right">
        <span
          id="saveStatus"
          className={`save-status${ui.saveStatus === 'saving…' ? ' pending' : ''}${ui.saveFlash ? ' flash' : ''}`}
          role="status"
          aria-live="polite"
        >
          {ui.saveStatus}
        </span>
        <button
          type="button"
          className={`chud-wide-btn${ui.wide ? ' on' : ''}`}
          aria-label="Toggle wide layout"
          title={ui.wide ? 'Back to normal width' : 'Widen the layout for more room'}
          aria-pressed={ui.wide}
          onClick={() => {
            ui.wide = !ui.wide;
          }}
        >
          ⤢
        </button>
        <button
          className="icon-btn"
          id="charsBtn"
          onClick={() => {
            ui.charSelect = true;
          }}
          aria-label="Characters"
          title="Choose or manage characters"
        >
          {'🎭 '}
          <span className="btn-lbl">Characters</span>
        </button>
        <button className="icon-btn" id="mapBtn" onClick={openMap} aria-label="Map" title="Open the map">
          {'🗺 '}
          <span className="btn-lbl">Map</span>
        </button>
        <PartyButton />
        <button
          className="icon-btn"
          id="settingsBtn"
          onClick={() => {
            ui.settings = true;
          }}
          aria-label="Settings"
          title="Back up, import or reset characters"
        >
          {'⚙ '}
          <span className="btn-lbl">Settings</span>
        </button>
      </div>
    </header>
  );
});
