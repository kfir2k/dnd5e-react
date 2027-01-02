import { runInAction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { Fragment, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { windowOpen } from '../../app/layout';
import { scaled } from '../../app/size';
import { CloseX, useEscape } from '../../components/common';
import { dialogOpen, uiAlert, uiConfirm } from '../../components/dialogs';
import { Field } from '../../components/fields';
import { MAX_PIXELS, MAX_SIDE } from '../../party/dmLive';
import { MEDIA, readImage } from '../../store/media';
import { ui } from '../../store/ui';
import { genId } from '../../util';
import {
  atlas,
  atlasStage,
  closePops,
  coverAgain,
  cur,
  dropFog,
  type GameMap,
  loadPicture,
  PIN_TYPES,
  type Pin,
  pinIcon,
  pinName,
  save,
  saveNow,
  selPin,
  st,
} from './atlas';
import {
  BrushRing,
  DmDock,
  FogLayer,
  fogPaint,
  LiveStrip,
  pickTool,
  ShareKey,
  SharePanel,
  SpotMenu,
  undoFog,
} from './DmTools';
import { isOn, LIVE, setPinShown, startDmShare } from './dmShare';
import { PingMark } from './PingMark';
import { MapNotice, PlayerMap, pv } from './PlayerMap';
import { hasSeen, isLiveNow, startPlayerFeed } from './seen';
import { useStageGestures } from './stage';

// ---------- The Map window ----------
// This device's own maps (atlas.ts). Opened from the DM Screen it also has the DM's tools: covered areas, pins the
// players may see, and sharing. A player at that table gets one more tab: the DM's map, read-only.

const DRAG_THRESHOLD = 8;

const refit = () => atlasStage.refit();

// ---- Maps ----
async function handleFile(file: File | undefined, mode: 'new' | 'replace') {
  if (!file) return;
  let pic: { url: string; w: number; h: number };
  try {
    pic = await readImage(file, MAX_SIDE, 0.92, { pixels: MAX_PIXELS, keep: true });
  } catch {
    uiAlert('Could not load that image file.');
    return;
  }
  const target = mode === 'replace' ? cur() : null;
  const id = target ? target.id : genId('map');
  // A new picture starts covered: what was uncovered on the old one says nothing about what is safe on this one.
  // Before the picture is stored, so the two are never found the other way round.
  if (target) await coverAgain(id);
  if (!(await MEDIA.set(`map:${id}`, pic.url))) {
    uiAlert("Could not save the map picture — this device's storage is full. Try a smaller image.");
    return;
  }
  runInAction(() => {
    st.img[id] = pic.url;
    if (target) {
      // Pins are stored as percentages of the picture, so they keep their relative place on a redrawn version.
      target.w = pic.w;
      target.h = pic.h;
    } else {
      const name =
        (file.name || '')
          .replace(/\.[^.]+$/, '')
          .replace(/[_-]+/g, ' ')
          .trim()
          .slice(0, 40)
          .replace(/^image$/i, '') || `Map ${atlas.maps.length + 1}`; // what a pasted picture is called
      atlas.maps.push({ id, name, w: pic.w, h: pic.h, pins: [] });
      atlas.active = id;
      st.liveTab = false;
    }
    st.menu = false;
    st.sel = null;
    st.armed = null;
    // It is covered all over, so uncovering is what comes next.
    if (ui.dm) st.tool = 'reveal';
  });
  closePops();
  saveNow();
  refit();
}
function deleteMap() {
  const m = cur();
  if (!m) return;
  const n = m.pins.length;
  uiConfirm(`Delete the map "${m.name}"${n ? ` and its ${n} pin${n === 1 ? '' : 's'}` : ''}? This can't be undone.`, {
    title: 'Delete map',
    ok: 'Delete',
    danger: true,
  }).then(ok => {
    if (!ok) return;
    const i = atlas.maps.findIndex(x => x.id === m.id);
    atlas.maps.splice(i, 1);
    delete st.img[m.id];
    MEDIA.del(`map:${m.id}`);
    dropFog(m.id);
    atlas.active = atlas.maps[Math.min(i, atlas.maps.length - 1)]?.id ?? null;
    st.menu = false;
    st.sel = null;
    saveNow();
    refit();
  });
}
function switchMap(id: string) {
  if (id === atlas.active) return;
  atlas.active = id;
  st.menu = false;
  st.armed = null;
  st.sel = null;
  st.tool = 'move';
  closePops();
  save();
  refit();
}
const typing = () => !!document.activeElement?.closest('input,textarea,select,[contenteditable="true"]');
/** The keys of the map: + − 0 for the view, and for the DM the tools (by the key's place, so any layout will do). */
function mapKey(e: KeyboardEvent) {
  if (typing() || windowOpen() || st.liveTab || !cur() || e.altKey) return;
  if (e.ctrlKey || e.metaKey) {
    if (!ui.dm || e.code !== 'KeyZ' || e.shiftKey) return;
    undoFog();
  } else if (e.key === '+' || e.key === '=') atlasStage.zoomMid(1.5);
  else if (e.key === '-') atlasStage.zoomMid(1 / 1.5);
  else if (e.key === '0') atlasStage.fitAll(true);
  else if (!ui.dm) return;
  else if (e.code === 'KeyV') {
    if (st.tool !== 'move') pickTool('move');
  } else if (e.code === 'KeyR') pickTool('reveal');
  else if (e.code === 'KeyC') pickTool('hide');
  else return;
  e.preventDefault();
}

// ---- Pins ----
const MapPin = observer(({ p, m }: { p: Pin; m: GameMap }) => {
  const g = useRef({ x: 0, y: 0, dragging: false });
  const end = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (!el.hasPointerCapture(e.pointerId)) return;
    el.releasePointerCapture(e.pointerId);
    el.classList.remove('dragging');
    if (g.current.dragging) {
      g.current.dragging = false;
      save();
    } else if (e.type === 'pointerup') st.sel = p.id;
  };
  return (
    <div
      className={`map-pin ${p.type}${p.id === st.sel ? ' selected' : ''}${ui.dm ? (p.shown ? ' lm-shown' : ' lm-secret') : ''}`}
      data-id={p.id}
      style={{ left: `${(p.x / 100) * m.w}px`, top: `${(p.y / 100) * m.h}px` }}
      onPointerDown={e => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        g.current = { x: e.clientX, y: e.clientY, dragging: false };
      }}
      onPointerMove={e => {
        const el = e.currentTarget;
        if (!el.hasPointerCapture(e.pointerId)) return;
        if (!g.current.dragging && Math.hypot(e.clientX - g.current.x, e.clientY - g.current.y) > DRAG_THRESHOLD) {
          g.current.dragging = true;
          el.classList.add('dragging');
        }
        if (g.current.dragging) Object.assign(p, atlasStage.toPercent(e));
      }}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <span className="map-pin-ico">{pinIcon(p.type)}</span>
      {ui.dm && p.shown ? <span className="lm-eye" title="Players see it" /> : null}
      {p.label ? (
        <span className="map-pin-label" dir="auto">
          {p.label}
        </span>
      ) : null}
    </div>
  );
});

function addPin(type: string, at: { x: number; y: number }) {
  const m = cur();
  if (!m) return;
  const id = genId('pin');
  runInAction(() => {
    m.pins.push({ id, type, label: '', note: '', ...at });
    st.armed = null;
    st.sel = id;
    st.focusLabel = true;
  });
  if (ui.dm && LIVE.set.pins) setPinShown(m, m.pins[m.pins.length - 1], true);
  save();
}
/** A tap on the map: the armed pin goes there. */
function tapMap(e: PointerEvent) {
  if (!cur() || !st.armed) return false;
  addPin(st.armed, atlasStage.toPercent(e));
  return true;
}
/** A finger resting on the map, or a right click: what can be done at that spot. */
function holdMap(e: { clientX: number; clientY: number }) {
  const p = atlasStage.point(e);
  runInAction(() => {
    st.pop = '';
    st.sel = null;
    st.armed = null;
    st.spot = { left: p.x, top: p.y, ...atlasStage.toPercent(e) };
  });
}

export function openMap() {
  runInAction(() => {
    // The DM's map comes first while it is being shown, or when there is nothing else to open.
    st.liveTab = !ui.dm && (isLiveNow() || (hasSeen() && !atlas.maps.length));
    ui.map = true;
  });
  refit();
}
/** From the DM Screen: the same window, with the DM's tools. */
export function openDmMap() {
  runInAction(() => {
    st.liveTab = false;
    st.tool = 'move';
    st.preview = false;
    if (isOn() && atlas.maps.some(m => m.id === LIVE.mapId)) atlas.active = LIVE.mapId;
    ui.map = true;
  });
  refit();
}
export const DmMapButton = observer(() => (
  <button type="button" className="dm-btn" id="dmMapBtn" onClick={openDmMap} title="Maps, and what the players see">
    <span>Map</span>
    {isOn() ? <span className="dm-flag now">Live</span> : null}
  </button>
));
function closeMap() {
  ui.map = false;
  st.armed = null;
  st.menu = false;
  st.list = false;
  st.sel = null;
  st.tool = 'move';
  closePops();
  pv.shot = false;
  saveNow();
}
const PinList = observer(({ m }: { m: GameMap }) => (
  <aside className="map-pinlist" id="mapPinList" hidden={!st.list}>
    <div className="map-pinlist-h">
      <span>Pins on this map</span>
      <CloseX
        onClick={() => {
          st.list = false;
        }}
      />
    </div>
    {m.pins.length ? (
      m.pins.map(p => (
        <button
          key={p.id}
          type="button"
          className={`map-pinrow${p.id === st.sel ? ' on' : ''}`}
          onClick={() => {
            st.sel = p.id;
            atlasStage.centerOn(p);
            if (matchMedia(scaled('(max-width:700px)')).matches) st.list = false;
          }}
        >
          <span className="map-pinrow-ico">{pinIcon(p.type)}</span>
          <span className="map-pinrow-txt">
            <b dir="auto">{p.label || pinName(p.type)}</b>
            {p.note ? <small dir="auto">{p.note}</small> : null}
          </span>
          {ui.dm ? <small className="lm-seen">{p.shown ? 'Players see it' : 'Only you'}</small> : null}
        </button>
      ))
    ) : (
      <p className="map-pinlist-empty">No pins yet — pick a pin below, then tap the map.</p>
    )}
  </aside>
));
const SelectedBar = observer(() => {
  const p = selPin();
  const labelRef = useRef<HTMLInputElement>(null);
  const id = p?.id;
  useEffect(() => {
    if (!id || !st.focusLabel) return;
    st.focusLabel = false;
    labelRef.current?.focus();
  }, [id]);
  return (
    <div className={`map-selected-bar${p ? ' open' : ''}`} id="mapSelectedBar">
      {p ? (
        <Fragment key={p.id}>
          <div className="map-seltype" id="mapSelType">
            {[0, 3, 2, 1, 4]
              .map(i => PIN_TYPES[i])
              .map(([t, icon, name]) => (
                <button
                  key={t}
                  type="button"
                  className={`map-typebtn${p.type === t ? ' on' : ''}`}
                  title={name}
                  aria-label={name}
                  onClick={() => {
                    p.type = t;
                    save();
                  }}
                >
                  {icon}
                </button>
              ))}
          </div>
          <Field
            type="text"
            id="mapSelLabel"
            placeholder="Label"
            maxLength={40}
            dir="auto"
            value={p.label}
            inputRef={labelRef}
            onText={v => {
              p.label = v;
              save();
            }}
            onKeyDown={e => {
              if (e.key === 'Enter') st.sel = null;
            }}
          />
          <Field
            type="text"
            id="mapSelNote"
            placeholder="Note (optional)"
            maxLength={160}
            dir="auto"
            value={p.note}
            onText={v => {
              p.note = v;
              save();
            }}
          />
          {ui.dm ? (
            <span className="dm lm-pinshow">
              <label className="dm-check">
                <input
                  type="checkbox"
                  id="lmPinShown"
                  checked={!!p.shown}
                  onChange={e => {
                    const m = cur();
                    if (m) setPinShown(m, p, e.target.checked);
                  }}
                />
                <span>Players see it</span>
              </label>
            </span>
          ) : null}
          <button
            className="icon-btn sm danger"
            id="mapPinRemoveBtn"
            onClick={() => {
              const m = cur();
              if (m) m.pins = m.pins.filter(x => x.id !== p.id);
              st.sel = null;
              save();
            }}
          >
            Remove
          </button>
          <button
            className="icon-btn sm"
            id="mapPinDoneBtn"
            onClick={() => {
              st.sel = null;
            }}
          >
            Done
          </button>
        </Fragment>
      ) : null}
    </div>
  );
});
export const MapModal = observer(() => {
  const fileRef = useRef<HTMLInputElement>(null);
  const mode = useRef<'new' | 'replace'>('new');
  const stageRef = useRef<HTMLDivElement>(null);
  useStageGestures(stageRef, atlasStage, {
    ignore: '.map-pin,.map-dock,.map-pinlist,.map-hint,.map-empty,.lm-spot,.lm-strip',
    wheelIgnore: '.map-pinlist,.lm-spot',
    has: () => !!cur(),
    open: () => ui.map,
    tap: tapMap,
    hold: holdMap,
    moved: () => {
      if (st.spot) st.spot = null;
    },
    clear: () => {
      if (st.sel) st.sel = null;
    },
    paint: fogPaint,
  });
  useEffect(() => {
    const dmStop = startDmShare();
    const playerStop = startPlayerFeed();
    return () => {
      dmStop();
      playerStop();
    };
  }, []);
  // What is open over the map gives way to a tap anywhere else; that tap still does what it was meant for.
  const popped = !!st.pop || !!st.spot;
  useEffect(() => {
    if (!popped) return;
    const away = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.('.lm-pop,.lm-panel,.lm-share,#lmPins,.ui-dlg-bg')) closePops();
    };
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [popped]);
  useEffect(() => {
    if (!ui.map) return;
    const paste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find(x => x.type.startsWith('image/'));
      if (file && !typing()) handleFile(file, 'new');
    };
    document.addEventListener('keydown', mapKey);
    document.addEventListener('paste', paste);
    return () => {
      document.removeEventListener('keydown', mapKey);
      document.removeEventListener('paste', paste);
    };
  }, [ui.map]);
  const m = cur();
  const id = m?.id;
  const dm = ui.dm;
  const theirs = !dm && (hasSeen() || isLiveNow());
  const live = theirs && st.liveTab;
  useEffect(() => {
    if (ui.map && id) loadPicture(id);
  }, [id, ui.map]);
  // Back from the DM's map: this one was laid out while it could not be measured.
  useEffect(() => {
    if (ui.map && !live) refit();
  }, [live]);
  const tabRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (id) tabRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [id]);
  useEscape(ui.map, () => {
    if (dialogOpen()) return;
    if (live) {
      if (pv.shot) pv.shot = false;
      else if (pv.sel) pv.sel = null;
      else closeMap();
    } else if (popped) closePops();
    else if (dm && st.tool !== 'move') st.tool = 'move';
    else if (st.armed) st.armed = null;
    else if (st.menu) st.menu = false;
    else if (st.sel) st.sel = null;
    else closeMap();
  });
  const pick = (what: 'new' | 'replace') => {
    mode.current = what;
    fileRef.current?.click();
  };
  const none = { display: 'none' };
  const shell = createPortal(
    <div className={`modal-bg map-modal-bg${ui.map ? ' open' : ''}`} id="mapModal">
      <div
        className="map-shell"
        onDragOver={e => {
          if (e.dataTransfer.types.includes('Files')) e.preventDefault();
        }}
        onDrop={e => {
          const file = [...e.dataTransfer.files].find(x => x.type.startsWith('image/'));
          if (!e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          if (file) handleFile(file, 'new');
        }}
      >
        <div className="map-top">
          <div className="map-tabs" id="mapTabs">
            {theirs ? (
              <button
                type="button"
                className={`map-tab lm-tab${live ? ' on' : ''}${isLiveNow() ? ' lm-onair' : ''}`}
                id="lmTab"
                onClick={() => {
                  st.liveTab = true;
                  st.menu = false;
                  st.armed = null;
                }}
              >
                {isLiveNow() ? 'DM’s map · live' : 'DM’s map'}
              </button>
            ) : null}
            {atlas.maps.map(x => (
              <button
                key={x.id}
                ref={x.id === id ? tabRef : undefined}
                type="button"
                className={`map-tab${x.id === id && !live ? ' on' : ''}${dm && isOn() && LIVE.mapId === x.id ? ' lm-onair' : ''}`}
                dir="auto"
                onClick={() => {
                  st.liveTab = false;
                  switchMap(x.id);
                }}
              >
                {x.name || 'Map'}
                {x.pins.length ? <span className="map-tab-n">{x.pins.length}</span> : null}
              </button>
            ))}
            <button type="button" className="map-tab map-tab-add" id="mapAddBtn" onClick={() => pick('new')}>
              + Add map
            </button>
          </div>
          <input
            type="file"
            id="mapImageFile"
            accept="image/*"
            style={none}
            ref={fileRef}
            onChange={e => {
              const f = e.target.files?.[0];
              e.target.value = '';
              handleFile(f, mode.current);
            }}
          />
          {dm ? <ShareKey m={m} /> : null}
          <button
            className={`icon-btn sm map-menu-btn${st.menu ? ' active' : ''}`}
            id="mapMenuBtn"
            title="Rename this map, change its picture or delete it"
            aria-label="Map options"
            style={m && !live ? undefined : none}
            onClick={() => {
              st.menu = !st.menu;
            }}
          >
            ⋯
          </button>
          <button className="close-x" id="mapClose" aria-label="Close the map" onClick={closeMap}>
            ✕
          </button>
        </div>
        {dm ? <SharePanel m={m} change={() => pick('replace')} /> : null}
        <div className="map-menu" id="mapMenu" hidden={!st.menu || live}>
          {m ? (
            <Field
              key={m.id}
              type="text"
              id="mapNameInput"
              placeholder="Map name"
              maxLength={40}
              dir="auto"
              value={m.name}
              onText={v => {
                m.name = v.trim() || 'Map';
                save();
              }}
              onKeyDown={e => {
                if (e.key === 'Enter') st.menu = false;
              }}
            />
          ) : null}
          <button
            className="icon-btn sm"
            id="mapReplaceBtn"
            title="Swap in a new picture — the pins keep their places"
            onClick={() => pick('replace')}
          >
            🖼 Change picture
          </button>
          <button className="icon-btn sm danger" id="mapDeleteBtn" onClick={deleteMap}>
            Delete map
          </button>
          <button
            className="icon-btn sm"
            id="mapMenuDone"
            onClick={() => {
              st.menu = false;
            }}
          >
            Done
          </button>
        </div>
        <div
          className={`map-stage${st.armed ? ' placing' : ''}${dm && st.tool !== 'move' ? ` lm-${st.tool}` : ''}${
            dm && st.preview ? ' lm-preview' : ''
          }`}
          id="mapStage"
          style={live ? none : undefined}
          ref={el => {
            atlasStage.setStage(el);
            stageRef.current = el;
          }}
        >
          <div className="map-empty" id="mapEmpty" style={{ display: m ? 'none' : 'flex' }}>
            <span className="map-empty-mark" aria-hidden="true">
              🗺
            </span>
            <p>
              Add a picture of your game's map, then pin your party's position, places and quests on it. You can keep
              several maps — a world, a city, a dungeon.
            </p>
            <button className="icon-btn" id="mapUploadBtnBig" onClick={() => pick('new')}>
              🖼 Add a map picture
            </button>
          </div>
          <div
            className="map-viewport"
            id="mapViewport"
            ref={el => {
              atlasStage.setViewport(el);
            }}
            style={m ? undefined : none}
          >
            <img
              id="mapImg"
              className="map-img"
              alt="Campaign map"
              draggable={false}
              src={(id && st.img[id]) || undefined}
              style={m ? { width: `${m.w}px`, height: `${m.h}px` } : undefined}
            />
            {dm && ui.map && m ? <FogLayer /> : null}
            <div
              id="mapPinLayer"
              className="map-pin-layer"
              style={m ? { width: `${m.w}px`, height: `${m.h}px` } : undefined}
            >
              {m?.pins.map(p => (
                <MapPin key={p.id} p={p} m={m} />
              ))}
            </div>
            {dm && m && isOn() && LIVE.ping?.map === m.id ? (
              <PingMark key={LIVE.ping.at} x={LIVE.ping.x} y={LIVE.ping.y} w={m.w} h={m.h} />
            ) : null}
          </div>
          <div className="map-hint" id="mapHint" hidden={!st.armed}>
            {st.armed ? (
              <>
                <span>{`${pinIcon(st.armed)} Tap the map where this pin goes`}</span>
                <button
                  type="button"
                  id="mapHintCancel"
                  onClick={() => {
                    st.armed = null;
                  }}
                >
                  Cancel
                </button>
              </>
            ) : null}
          </div>
          {dm && m ? <BrushRing /> : null}
          {dm && m ? <LiveStrip m={m} /> : null}
          {m ? <PinList m={m} /> : null}
          {m ? <SpotMenu m={m} addPin={addPin} /> : null}
          {dm && m ? <DmDock m={m} /> : null}
          <div className="map-dock" id={dm ? undefined : 'mapDock'} style={m && !dm ? undefined : none}>
            <div className="map-dock-group">
              {PIN_TYPES.map(([t, icon, name, title]) => (
                <button
                  key={t}
                  type="button"
                  className={`map-tool map-pintool${st.armed === t ? ' active' : ''}`}
                  title={title}
                  onClick={() => {
                    st.armed = st.armed === t ? null : t;
                    st.tool = 'move';
                  }}
                >
                  {icon}
                  <span>{name}</span>
                </button>
              ))}
            </div>
            <div className="map-dock-group">
              <button
                type="button"
                className={`map-tool${st.list ? ' active' : ''}`}
                id="mapPinsBtn"
                title="List this map's pins"
                onClick={() => {
                  st.list = !st.list;
                }}
              >
                ☰<span>Pins</span>
              </button>
              <button
                type="button"
                className="map-tool"
                id="mapZoomOut"
                title="Zoom out"
                aria-label="Zoom out"
                onClick={() => atlasStage.zoomMid(1 / 1.5)}
              >
                −
              </button>
              <button
                type="button"
                className="map-tool"
                id="mapZoomReset"
                title="Fit the whole map on screen"
                onClick={() => atlasStage.fitAll(true)}
              >
                ⤢<span>Fit</span>
              </button>
              <button
                type="button"
                className="map-tool"
                id="mapZoomIn"
                title="Zoom in"
                aria-label="Zoom in"
                onClick={() => atlasStage.zoomMid(1.5)}
              >
                +
              </button>
            </div>
          </div>
        </div>
        {live ? ui.map ? <PlayerMap /> : null : <SelectedBar />}
      </div>
    </div>,
    document.body,
  );
  return (
    <>
      {shell}
      <MapNotice />
    </>
  );
});
