import { observer } from 'mobx-react-lite';
import { LineIcon } from '../components/common';
import { DmButton } from '../features/dm/open';
import { openMap } from '../features/map/MapModal';
import { isLiveNow } from '../features/map/seen';
import { PartyButton } from '../party/PartyPanel';
import { ui } from '../store/ui';

// The shell's line glyphs (24×24, stroke only), drawn like the tabs' own so they read as one set.
export const ICON = {
  chars:
    'M9 11.2a3.4 3.4 0 100-6.8 3.4 3.4 0 000 6.8zM2.8 20c0-3.6 2.8-5.8 6.2-5.8s6.2 2.2 6.2 5.8M16 4.6a3 3 0 010 6M17.4 14.4c2.3.5 3.8 2.4 3.8 5.6',
  map: 'M3 6.5l5.5-2.5 7 2.5 5.5-2.5v13.5l-5.5 2.5-7-2.5L3 20zM8.5 4v13.5M15.5 6.5V20',
  moon: 'M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8',
  caret: 'M6 9.5l6 6 6-6',
  search: 'M10.5 17a6.5 6.5 0 100-13 6.5 6.5 0 000 13zM15.3 15.3L20.5 20.5',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9-5.3-2.9-5.3 2.9 1.1-5.9-4.3-4.1 5.9-.8z',
  up: 'M12 20V5M5.5 11.5L12 5l6.5 6.5',
  fold: 'M13 6l6 6-6 6M6 6l6 6-6 6',
  unfold: 'M11 6l-6 6 6 6M18 6l-6 6 6 6',
  back: 'M9 6h11v12H9l-6-6zM12.5 9.5l5 5M17.5 9.5l-5 5',
};

/** A painter's palette. */
const PALETTE =
  'M12 3.5a8.5 8.5 0 100 17c1.4 0 2-.9 2-1.8 0-1.3-1-1.7-1-2.8 0-1 .8-1.7 1.9-1.7h2.1a3.5 3.5 0 003.5-3.5C20.5 6.7 16.7 3.5 12 3.5zM7.8 11.5v.01M10.5 7.7v.01M15 8v.01';

/** A gear: a dashed thick ring makes the teeth. */
const Gear = () => (
  <LineIcon>
    <circle cx="12" cy="12" r="7.6" strokeWidth="3.2" strokeDasharray="2.6 3.37" strokeLinecap="butt" />
    <circle cx="12" cy="12" r="5.6" />
    <circle cx="12" cy="12" r="2.2" />
  </LineIcon>
);

/** Everything that is not about this hero's sheet: the other heroes, the map, the table, the DM Screen, settings. */
export const Tools = observer(() => (
  <div className="tools">
    <button
      type="button"
      className="icon-btn hdr-ic"
      id="charsBtn"
      onClick={() => {
        ui.charSelect = true;
      }}
      aria-label="Characters"
      title="Choose or manage characters"
    >
      <LineIcon d={ICON.chars} />
    </button>
    <button
      type="button"
      className={`icon-btn hdr-ic${isLiveNow() ? ' lm-live' : ''}`}
      id="mapBtn"
      onClick={openMap}
      aria-label="Map"
      title="Open the map"
    >
      <LineIcon d={ICON.map} />
    </button>
    <PartyButton />
    <DmButton />
    <button
      type="button"
      className="icon-btn hdr-ic"
      id="lookBtn"
      onClick={() => {
        ui.look = true;
      }}
      aria-label="Appearance"
      title="Themes, and the old design"
    >
      <LineIcon d={PALETTE} />
    </button>
    <button
      type="button"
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
));
