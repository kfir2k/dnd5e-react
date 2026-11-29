import { observable, runInAction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { Fragment, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CloseX, useEscape } from '../../components/common';
import { dialogOpen, uiAlert, uiConfirm } from '../../components/dialogs';
import { Field } from '../../components/fields';
import { MEDIA, readImage } from '../../store/media';
import { ui } from '../../store/ui';
import { clamp, genId } from '../../util';

// ---------- Atlas: several campaign maps, each a picture with pins on it ----------
// Independent of character-sheet state: the maps belong to the device, not to one character.
//
// Storage: the list of maps (name, size, pins) lives in localStorage under MAPS_KEY; each map's picture is in MEDIA
// under 'map:<id>'. The older single-map save (picture inline) is moved across once by migrate().
const MAPS_KEY = 'dnd5e-binder-maps-v3';
const MAP_OLD_KEY = 'dnd5e-binder-map-v2';
const MAP_MAX_DIM = 2400;
const MAP_MAX_SCALE = 6;
const DRAG_THRESHOLD = 8;

interface Pin {
  id: string;
  type: string;
  label: string;
  note: string;
  x: number;
  y: number;
}
interface GameMap {
  id: string;
  name: string;
  w: number;
  h: number;
  pins: Pin[];
}
const PIN_TYPES = [
  ['party', '📍', 'Party', 'Mark where your party is'],
  ['place', '🏰', 'Place', 'Mark a town, a keep, a landmark'],
  ['quest', '⭐', 'Quest', 'Mark a quest'],
  ['waypoint', '🚩', 'Waypoint', 'Mark a waypoint'],
  ['danger', '☠️', 'Danger', 'Mark a danger'],
];
const pinIcon = (t: string) => PIN_TYPES.find(p => p[0] === t)?.[1] || '📍';
const pinName = (t: string) => PIN_TYPES.find(p => p[0] === t)?.[2] || 'Pin';

const atlas = observable({ maps: [] as GameMap[], active: null as string | null });
const st = observable({
  img: {} as Record<string, string>,
  sel: null as string | null,
  armed: null as string | null,
  menu: false,
  list: false,
  focusLabel: false,
});

let saveTimer: ReturnType<typeof setTimeout>;
function saveNow() {
  clearTimeout(saveTimer);
  try {
    localStorage.setItem(MAPS_KEY, JSON.stringify(atlas));
  } catch {
    uiAlert("Could not save the map pins — this browser's storage is full.");
  }
}
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 350);
}
const cur = () => atlas.maps.find(m => m.id === atlas.active) || null;
const selPin = () => cur()?.pins.find(p => p.id === st.sel) || null;

(function load() {
  try {
    const d = JSON.parse(localStorage.getItem(MAPS_KEY) || 'null');
    if (d && Array.isArray(d.maps)) {
      atlas.maps = d.maps;
      atlas.active = d.active;
    }
  } catch {}
  for (const m of atlas.maps) if (!Array.isArray(m.pins)) m.pins = [];
  if (!cur()) atlas.active = atlas.maps[0]?.id ?? null;
  migrate();
})();
// One-time move of the old single map into the atlas. The old key is only removed once its picture is safely stored.
async function migrate() {
  let old: any;
  try {
    old = JSON.parse(localStorage.getItem(MAP_OLD_KEY) || 'null');
  } catch {
    return;
  }
  if (!old?.image) return;
  const id = genId('map');
  if (!(await MEDIA.set(`map:${id}`, old.image))) return;
  runInAction(() => {
    st.img[id] = old.image;
    atlas.maps.push({ id, name: 'World map', w: old.w, h: old.h, pins: Array.isArray(old.pins) ? old.pins : [] });
    if (!atlas.active) atlas.active = id;
  });
  saveNow();
  try {
    localStorage.removeItem(MAP_OLD_KEY);
  } catch {}
}

// ---- View (pan/zoom) ----
// The viewport is translated and scaled as one piece, straight on the DOM (a finger gesture must not wait for React);
// pins are scaled back by --inv so they stay the same size on screen.
const view = { scale: 1, tx: 0, ty: 0 };
let stage: HTMLDivElement | null = null;
let viewport: HTMLDivElement | null = null;
let glideTimer: ReturnType<typeof setTimeout>;
const size = () => [stage?.clientWidth || 800, stage?.clientHeight || 500];
function fitScale() {
  const m = cur();
  const [w, h] = size();
  return m ? Math.min(w / m.w, h / m.h) : 1;
}
const minScale = () => Math.min(fitScale() * 0.6, 1);
function apply() {
  if (!viewport) return;
  viewport.style.transform = `translate(${view.tx}px,${view.ty}px) scale(${view.scale})`;
  viewport.style.setProperty('--inv', String(1 / view.scale));
}
/** A short eased move for button-driven changes; finger gestures never use it. */
function glide(on: boolean) {
  clearTimeout(glideTimer);
  viewport?.classList.toggle('gliding', on);
  if (on) glideTimer = setTimeout(() => viewport?.classList.remove('gliding'), 320);
}
function fitView(animate: boolean) {
  const m = cur();
  if (!m) return;
  const [w, h] = size();
  view.scale = Math.min(fitScale(), 1.5);
  view.tx = (w - m.w * view.scale) / 2;
  view.ty = (h - m.h * view.scale) / 2;
  glide(animate);
  apply();
}
const refit = () => requestAnimationFrame(() => fitView(false));
function zoomAt(x: number, y: number, factor: number, animate: boolean) {
  const s = clamp(view.scale * factor, minScale(), MAP_MAX_SCALE);
  const mx = (x - view.tx) / view.scale;
  const my = (y - view.ty) / view.scale;
  view.tx = x - mx * s;
  view.ty = y - my * s;
  view.scale = s;
  glide(animate);
  apply();
}
function zoomMid(factor: number) {
  const r = stage!.getBoundingClientRect();
  zoomAt(r.width / 2, r.height / 2, factor, true);
}
function stagePoint(e: { clientX: number; clientY: number }) {
  const r = stage!.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}
/** Client coords → percentages of the picture. */
function toPercent(e: { clientX: number; clientY: number }, m: GameMap) {
  const s = stagePoint(e);
  return {
    x: clamp(((s.x - view.tx) / view.scale / m.w) * 100, 0, 100),
    y: clamp(((s.y - view.ty) / view.scale / m.h) * 100, 0, 100),
  };
}
function centerOn(p: Pin) {
  const m = cur();
  if (!m) return;
  const [w, h] = size();
  view.scale = clamp(Math.max(view.scale, Math.min(1, fitScale() * 2.2)), minScale(), MAP_MAX_SCALE);
  view.tx = w / 2 - (p.x / 100) * m.w * view.scale;
  view.ty = h / 2 - (p.y / 100) * m.h * view.scale;
  glide(true);
  apply();
}

// ---- Maps ----
async function handleFile(file: File | undefined, mode: 'new' | 'replace') {
  if (!file) return;
  let pic: { url: string; w: number; h: number };
  try {
    pic = await readImage(file, MAP_MAX_DIM, 0.85);
  } catch {
    uiAlert('Could not load that image file.');
    return;
  }
  const target = mode === 'replace' ? cur() : null;
  const id = target ? target.id : genId('map');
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
          .slice(0, 40) || `Map ${atlas.maps.length + 1}`;
      atlas.maps.push({ id, name, w: pic.w, h: pic.h, pins: [] });
      atlas.active = id;
    }
    st.menu = false;
    st.sel = null;
  });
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
  save();
  refit();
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
      className={`map-pin ${p.type}${p.id === st.sel ? ' selected' : ''}`}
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
        if (g.current.dragging) Object.assign(p, toPercent(e, m));
      }}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <span className="map-pin-ico">{pinIcon(p.type)}</span>
      {p.label ? (
        <span className="map-pin-label" dir="auto">
          {p.label}
        </span>
      ) : null}
    </div>
  );
});

// One finger drags the map, two fingers pinch-zoom it around the point between them, a mouse wheel or trackpad pinch
// zooms at the cursor, and a double tap zooms in on the spot. A touch that never moved is a tap: it places the armed pin,
// or clears the selection.
function useStageGestures(ref: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const el = ref.current!;
    const ptrs = new Map<number, { x: number; y: number }>();
    let moved = false;
    let pan: { x: number; y: number; tx: number; ty: number } | null = null;
    let pinch: { d: number; mx: number; my: number; scale: number; tx: number; ty: number } | null = null;
    let lastTap = 0;
    let lastAt = { x: 0, y: 0 };
    const two = () => {
      const [a, b] = [...ptrs.values()];
      return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    };
    const startPan = () => {
      const [p] = ptrs.values();
      pan = { x: p.x, y: p.y, tx: view.tx, ty: view.ty };
      pinch = null;
    };
    const down = (e: PointerEvent) => {
      if ((e.target as Element).closest('.map-pin,.map-dock,.map-pinlist,.map-hint,.map-empty') || !cur()) return;
      if (!ptrs.size) moved = false;
      ptrs.set(e.pointerId, stagePoint(e));
      try {
        el.setPointerCapture(e.pointerId);
      } catch {}
      glide(false);
      if (ptrs.size === 1) startPan();
      else if (ptrs.size === 2) {
        pinch = { ...two(), scale: view.scale, tx: view.tx, ty: view.ty };
        pan = null;
        moved = true;
      }
    };
    const move = (e: PointerEvent) => {
      if (!ptrs.has(e.pointerId)) return;
      const p = stagePoint(e);
      ptrs.set(e.pointerId, p);
      if (pinch && ptrs.size >= 2) {
        const t = two();
        const scale = clamp((pinch.scale * t.d) / pinch.d, minScale(), MAP_MAX_SCALE);
        // The map point that was between the fingers when the pinch began stays between them.
        view.tx = t.mx - ((pinch.mx - pinch.tx) / pinch.scale) * scale;
        view.ty = t.my - ((pinch.my - pinch.ty) / pinch.scale) * scale;
        view.scale = scale;
        apply();
      } else if (pan) {
        const dx = p.x - pan.x;
        const dy = p.y - pan.y;
        if (!moved && Math.hypot(dx, dy) > DRAG_THRESHOLD) moved = true;
        if (moved) {
          view.tx = pan.tx + dx;
          view.ty = pan.ty + dy;
          apply();
        }
      }
    };
    const up = (e: PointerEvent) => {
      if (!ptrs.delete(e.pointerId)) return;
      try {
        el.releasePointerCapture(e.pointerId);
      } catch {}
      if (ptrs.size === 1) {
        startPan(); // one finger of a pinch lifted: carry on dragging
        return;
      }
      if (ptrs.size) return;
      pan = pinch = null;
      const m = cur();
      if (moved || e.type === 'pointercancel' || !m) return;
      if (st.armed) {
        const type = st.armed;
        const id = genId('pin');
        runInAction(() => {
          m.pins.push({ id, type, label: '', note: '', ...toPercent(e, m) });
          st.armed = null;
          st.sel = id;
          st.focusLabel = true;
        });
        save();
        return;
      }
      const now = Date.now();
      const s = stagePoint(e);
      if (now - lastTap < 320 && Math.hypot(s.x - lastAt.x, s.y - lastAt.y) < 40) {
        lastTap = 0;
        zoomAt(s.x, s.y, 2, true);
        return;
      }
      lastTap = now;
      lastAt = s;
      if (st.sel) st.sel = null;
    };
    const wheel = (e: WheelEvent) => {
      if (!cur() || (e.target as Element).closest('.map-pinlist')) return;
      e.preventDefault();
      const s = stagePoint(e);
      // A trackpad pinch arrives as a ctrl+wheel with small deltas; a mouse wheel in big steps.
      zoomAt(s.x, s.y, e.ctrlKey ? Math.exp(-e.deltaY / 100) : e.deltaY < 0 ? 1.15 : 1 / 1.15, false);
    };
    const stop = (e: Event) => e.preventDefault(); // Safari's own page-zoom gesture would fight the pinch
    // Turning the tablet changes the stage's shape; keep the whole map in view.
    const resize = () => {
      if (ui.map) fitView(false);
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('gesturestart', stop);
    el.addEventListener('gesturechange', stop);
    window.addEventListener('resize', resize);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('gesturestart', stop);
      el.removeEventListener('gesturechange', stop);
      window.removeEventListener('resize', resize);
    };
  }, [ref]);
}

export function openMap() {
  ui.map = true;
  refit();
}
function closeMap() {
  ui.map = false;
  st.armed = null;
  st.menu = false;
  st.list = false;
  st.sel = null;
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
            centerOn(p);
            if (matchMedia('(max-width:700px)').matches) st.list = false;
          }}
        >
          <span className="map-pinrow-ico">{pinIcon(p.type)}</span>
          <span className="map-pinrow-txt">
            <b dir="auto">{p.label || pinName(p.type)}</b>
            {p.note ? <small dir="auto">{p.note}</small> : null}
          </span>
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
  useStageGestures(stageRef);
  const m = cur();
  const id = m?.id;
  useEffect(() => {
    if (!ui.map || !id || st.img[id]) return;
    MEDIA.get(`map:${id}`).then(url => {
      if (url)
        runInAction(() => {
          st.img[id] = url;
        });
    });
  }, [id, ui.map]);
  const tabRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (id) tabRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [id]);
  useEscape(ui.map, () => {
    if (dialogOpen()) return;
    if (st.armed) st.armed = null;
    else if (st.menu) st.menu = false;
    else if (st.sel) st.sel = null;
    else closeMap();
  });
  const pick = (what: 'new' | 'replace') => {
    mode.current = what;
    fileRef.current?.click();
  };
  const none = { display: 'none' };
  return createPortal(
    <div className={`modal-bg map-modal-bg${ui.map ? ' open' : ''}`} id="mapModal">
      <div className="map-shell">
        <div className="map-top">
          <div className="map-tabs" id="mapTabs">
            {atlas.maps.map(x => (
              <button
                key={x.id}
                ref={x.id === id ? tabRef : undefined}
                type="button"
                className={`map-tab${x.id === id ? ' on' : ''}`}
                dir="auto"
                onClick={() => switchMap(x.id)}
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
          <button
            className={`icon-btn sm map-menu-btn${st.menu ? ' active' : ''}`}
            id="mapMenuBtn"
            title="Rename this map, change its picture or delete it"
            aria-label="Map options"
            style={m ? undefined : none}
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
        <div className="map-menu" id="mapMenu" hidden={!st.menu}>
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
          className={`map-stage${st.armed ? ' placing' : ''}`}
          id="mapStage"
          ref={el => {
            stage = el;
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
              viewport = el;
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
            <div
              id="mapPinLayer"
              className="map-pin-layer"
              style={m ? { width: `${m.w}px`, height: `${m.h}px` } : undefined}
            >
              {m?.pins.map(p => (
                <MapPin key={p.id} p={p} m={m} />
              ))}
            </div>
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
          {m ? <PinList m={m} /> : null}
          <div className="map-dock" id="mapDock" style={m ? undefined : none}>
            <div className="map-dock-group">
              {PIN_TYPES.map(([t, icon, name, title]) => (
                <button
                  key={t}
                  type="button"
                  className={`map-tool map-pintool${st.armed === t ? ' active' : ''}`}
                  title={title}
                  onClick={() => {
                    st.armed = st.armed === t ? null : t;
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
                onClick={() => zoomMid(1 / 1.5)}
              >
                −
              </button>
              <button
                type="button"
                className="map-tool"
                id="mapZoomReset"
                title="Fit the whole map on screen"
                onClick={() => fitView(true)}
              >
                ⤢<span>Fit</span>
              </button>
              <button
                type="button"
                className="map-tool"
                id="mapZoomIn"
                title="Zoom in"
                aria-label="Zoom in"
                onClick={() => zoomMid(1.5)}
              >
                +
              </button>
            </div>
          </div>
        </div>
        <SelectedBar />
      </div>
    </div>,
    document.body,
  );
});
