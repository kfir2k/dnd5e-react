import { observable, runInAction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { windowOpen } from '../../app/layout';
import { scaled } from '../../app/size';
import { CloseX } from '../../components/common';
import { uiConfirm } from '../../components/dialogs';
import type { LiveNote, LivePin } from '../../party/dmLive';
import { PARTY, retryDirect } from '../../party/party';
import { ui } from '../../store/ui';
import { pinIcon, pinName, st } from './atlas';
import { levelFor, Picture } from './Picture';
import { PingMark } from './PingMark';
import { forgetSeen, hasPicture, isCall, isLed, isLiveNow, markSeen, news, SEEN } from './seen';
import { createStage, useStageGestures } from './stage';

// ---------- The DM's map, as the players have it ----------
// Read-only: their own pan and zoom, his pins and notes, and what has been shown so far.

export const pv = observable({
  sel: null as string | null,
  /** The list of what was shown. Null: open where there is room for it. */
  feed: null as boolean | null,
  /** The DM's picture is up. */
  shot: false,
  /** The ping being animated. */
  ping: 0,
  /** The player moved the map themself: the DM's view is no longer followed until they ask for it. */
  free: false,
});

const stage = createStage(
  () => (hasPicture() ? SEEN.map : null),
  () => 72,
);
stage.onView(() => levelFor(stage.view.scale));
/** The DM's view where it is to be followed, or else the whole map. */
const place = () => {
  const f = SEEN.map?.focus;
  if (f && isLed() && !pv.free) stage.show(f, false);
  else stage.fitAll(false);
};
const own = () => {
  if (!pv.free) pv.free = true;
};

export function openLiveMap() {
  runInAction(() => {
    ui.map = true;
    st.liveTab = true;
    st.menu = false;
    st.armed = null;
  });
}

const Pin = observer(({ p, w, h }: { p: LivePin; w: number; h: number }) => (
  <button
    type="button"
    className={`map-pin lm-pin ${p.t}${pv.sel === p.id ? ' selected' : ''}`}
    data-id={p.id}
    style={{ left: `${(p.x / 100) * w}px`, top: `${(p.y / 100) * h}px` }}
    aria-label={p.label ? undefined : pinName(p.t)}
    onClick={() => {
      pv.sel = p.id;
    }}
  >
    <span className="map-pin-ico">{pinIcon(p.t)}</span>
    {p.label ? (
      <span className="map-pin-label" dir="auto" translate="no">
        {p.label}
      </span>
    ) : null}
  </button>
));

/** The picture here is the one that note speaks of (one kept by an older binder doesn't say). */
const shotIs = (at: number) => !!SEEN.shot && (!SEEN.shotAt || SEEN.shotAt === at);

/** One line of what was shown, as a button where tapping it leads somewhere. */
const Entry = observer(({ f, latestPic }: { f: LiveNote; latestPic: number }) => {
  const pin = f.k === 'pin' ? SEEN.map?.pins.find(p => p.id === f.pin) : undefined;
  const go =
    f.k === 'pin' && pin
      ? () => {
          pv.sel = pin.id;
          own();
          stage.centerOn(pin);
          if (matchMedia(scaled('(max-width:700px)')).matches) pv.feed = false;
        }
      : f.k === 'pic' && f.at === latestPic && shotIs(f.at)
        ? () => {
            pv.shot = true;
          }
        : f.k === 'map' && SEEN.map
          ? () => {
              stage.fitAll(true);
            }
          : null;
  const body = (
    <>
      <span className="map-pinrow-ico" aria-hidden="true">
        {f.k === 'msg' ? '💬' : f.k === 'pic' ? '🖼' : f.k === 'map' ? '🗺' : pinIcon(pin?.t || '')}
      </span>
      <span className="lm-entry">
        <small>
          {f.k === 'msg' ? 'The DM says' : f.k === 'pic' ? 'Picture' : f.k === 'map' ? 'Map shown' : 'New pin'}
        </small>
        {f.text ? (
          <b dir="auto" translate="no">
            {f.text}
          </b>
        ) : pin ? (
          <b>{pinName(pin.t)}</b>
        ) : null}
      </span>
    </>
  );
  return go ? (
    <button type="button" className="map-pinrow" data-kind={f.k} onClick={go}>
      {body}
    </button>
  ) : (
    <div className="map-pinrow still" data-kind={f.k}>
      {body}
    </div>
  );
});

export const PlayerMap = observer(() => {
  const ref = useRef<HTMLDivElement>(null);
  useStageGestures(ref, stage, {
    ignore: '.map-pin,.map-dock,.lm-card,.map-empty,.lm-strip',
    wheelIgnore: '.lm-card',
    has: hasPicture,
    open: () => ui.map,
    clear: () => {
      pv.sel = null;
    },
    moved: own,
    fit: place,
  });
  const map = SEEN.map;
  const ready = hasPicture();
  const shape = ready && map ? `${map.id}:${map.w}x${map.h}` : '';
  useEffect(() => {
    if (!shape) return;
    pv.free = false;
    place();
  }, [shape]);

  const n = news();
  const newest = n.notes.at(-1)?.at ?? 0;
  // What the DM has just done: follow it here, and count it as noticed.
  useEffect(() => {
    const fresh = news();
    if (fresh.notes.some(f => f.k === 'pic')) pv.shot = true;
    if (ready) {
      // A call is for everyone; a view that only moved is for whoever is following it.
      if (fresh.focus && isCall()) pv.free = false;
      if (fresh.focus && !pv.free) stage.show(fresh.focus);
      if (fresh.ping) {
        pv.ping = fresh.ping.at;
        if (!fresh.focus) stage.reach(fresh.ping);
      }
    }
    // A spot to look at waits for the picture it belongs to.
    if (ready || (!fresh.focus && !fresh.ping)) markSeen();
  }, [n.focus?.at, n.ping?.at, newest, ready]);

  const open = pv.feed ?? matchMedia(scaled('(min-width:900px)')).matches;
  const sel = map?.pins.find(p => p.id === pv.sel);
  const latestPic = [...SEEN.feed].reverse().find(f => f.k === 'pic')?.at ?? 0;
  const live = isLiveNow();
  const coming = live && !!PARTY.live?.map;
  const lost = live && PARTY.direct === 'failed';
  return (
    <div className="lm-player" id="lmPlayer">
      <div className="lm-status">
        <span className={`lm-state${live ? ' on' : ''}`} id="lmPlayerState" role="status">
          {live ? 'Live: the DM is showing this' : 'Not live: this is what you saw last'}
        </span>
        {map?.name ? (
          <bdi className="lm-mapname" translate="no">
            {map.name}
          </bdi>
        ) : null}
        {live ? null : (
          <button
            type="button"
            className="icon-btn sm"
            id="lmForget"
            onClick={() => {
              uiConfirm('The map, pins and messages from the DM are removed from this device.', {
                title: 'Remove the DM’s map?',
                ok: 'Remove',
                danger: true,
              }).then(ok => {
                if (!ok) return;
                forgetSeen();
                st.liveTab = false;
              });
            }}
          >
            Remove
          </button>
        )}
      </div>
      <div className="lm-body">
        <div
          className="map-stage"
          id="lmStage"
          ref={el => {
            ref.current = el;
            stage.setStage(el);
          }}
        >
          {ready && map ? (
            <div
              className="map-viewport"
              ref={el => {
                stage.setViewport(el);
                stage.apply();
              }}
            >
              <Picture m={map} />
              <div className="map-pin-layer" style={{ width: `${map.w}px`, height: `${map.h}px` }}>
                {map.pins.map(p => (
                  <Pin key={p.id} p={p} w={map.w} h={map.h} />
                ))}
              </div>
              {map.ping && pv.ping === map.ping.at ? (
                <PingMark key={map.ping.at} x={map.ping.x} y={map.ping.y} w={map.w} h={map.h} />
              ) : null}
            </div>
          ) : (
            <div className="map-empty">
              <span className="map-empty-mark" aria-hidden="true">
                🗺
              </span>
              <p>
                {!coming
                  ? 'The DM hasn’t shown a map yet.'
                  : lost
                    ? 'The map comes straight from the DM’s device, and this one can’t reach it.'
                    : 'The map is on its way from the DM’s device…'}
              </p>
            </div>
          )}
          {lost ? (
            <div className="lm-strip bad" id="lmLost" role="status">
              <span>Can’t reach the DM’s device. Join the same Wi-Fi and try again.</span>
              <button type="button" className="icon-btn" id="lmRetry" onClick={retryDirect}>
                Try again
              </button>
            </div>
          ) : pv.free && isLed() ? (
            <div className="lm-strip tip">
              <button
                type="button"
                className="icon-btn"
                id="lmBack"
                onClick={() => {
                  pv.free = false;
                  if (map?.focus) stage.show(map.focus);
                }}
              >
                Back to the DM’s view
              </button>
            </div>
          ) : null}
          {sel ? (
            <div className="lm-card lm-pincard" id="lmPinCard">
              <span className="map-pinrow-ico" aria-hidden="true">
                {pinIcon(sel.t)}
              </span>
              <span className="lm-entry">
                {sel.label ? (
                  <b dir="auto" translate="no">
                    {sel.label}
                  </b>
                ) : (
                  <b>{pinName(sel.t)}</b>
                )}
                {sel.note ? (
                  <span dir="auto" translate="no">
                    {sel.note}
                  </span>
                ) : null}
              </span>
              <CloseX
                onClick={() => {
                  pv.sel = null;
                }}
              />
            </div>
          ) : null}
          <div className="map-dock">
            <div className="map-dock-group">
              <button
                type="button"
                className={`map-tool${open ? ' active' : ''}`}
                id="lmFeedBtn"
                aria-expanded={open}
                onClick={() => {
                  pv.feed = !open;
                }}
              >
                ☰<span>Shown</span>
              </button>
              <button
                type="button"
                className="map-tool"
                title="Zoom out"
                aria-label="Zoom out"
                onClick={() => {
                  own();
                  stage.zoomMid(1 / 1.5);
                }}
              >
                −
              </button>
              <button
                type="button"
                className="map-tool"
                title="Fit the whole map on screen"
                onClick={() => {
                  own();
                  stage.fitAll(true);
                }}
              >
                ⤢<span>Fit</span>
              </button>
              <button
                type="button"
                className="map-tool"
                title="Zoom in"
                aria-label="Zoom in"
                onClick={() => {
                  own();
                  stage.zoomMid(1.5);
                }}
              >
                +
              </button>
            </div>
          </div>
        </div>
        {open ? (
          <aside className="lm-feed" id="lmFeed" aria-label="Shown by the DM">
            <h2>Shown by the DM</h2>
            {SEEN.feed.length ? (
              [...SEEN.feed].reverse().map(f => <Entry key={f.at} f={f} latestPic={latestPic} />)
            ) : (
              <p className="map-pinlist-empty">Nothing yet.</p>
            )}
          </aside>
        ) : null}
      </div>
      {pv.shot && shotIs(latestPic) ? (
        <div className="lm-shot" id="lmShot" role="dialog" aria-modal="true" aria-label="A picture from the DM">
          <img src={SEEN.shot} alt="From the DM" />
          <button
            type="button"
            className="icon-btn"
            id="lmShotClose"
            onClick={() => {
              pv.shot = false;
            }}
          >
            Close
          </button>
        </div>
      ) : null}
    </div>
  );
});

/** In the middle of something a map must not land on: writing, a window, another screen. */
const busy = () =>
  ui.charSelect ||
  ui.levelUp ||
  windowOpen() ||
  !!document.activeElement?.closest('input,textarea,select,[contenteditable="true"]');

/** Wherever the player is in their sheet: the DM has put something up. */
export const MapNotice = observer(() => {
  const away = isLiveNow() && !ui.dm && !ui.wizard && !ui.printSheet && !(ui.map && st.liveTab);
  const n = away ? news() : null;
  // The DM's own view moving about is nothing to be told of.
  const call = n?.focus && isCall() ? n.focus.at : 0;
  // A map put on their screens opens by itself, before the notice is painted; whoever is busy is told instead.
  useLayoutEffect(() => {
    if (call && !busy()) openLiveMap();
  }, [call]);
  if (!n) return null;
  const note = n.notes[n.notes.length - 1];
  const spot = Math.max(call, n.ping?.at ?? 0);
  if (!note && !spot) return null;
  const [title, text] =
    !note || spot > note.at
      ? [call ? 'The DM wants you to look at the map' : 'The DM is pointing at the map', '']
      : note.k === 'msg'
        ? ['Message from the DM', note.text]
        : note.k === 'pic'
          ? ['The DM is showing a picture', '']
          : note.k === 'pin'
            ? ['New pin from the DM', note.text]
            : ['The DM is showing a map', note.text];
  return createPortal(
    <div className="lm-notice" id="lmNotice" role="status">
      <span className="lm-entry">
        <b>{title}</b>
        {text ? (
          <span dir="auto" translate="no">
            {text}
          </span>
        ) : null}
      </span>
      <button type="button" className="icon-btn" id="lmLook" onClick={openLiveMap}>
        Look
      </button>
      <CloseX onClick={markSeen} label="Dismiss" />
    </div>,
    document.body,
  );
});
