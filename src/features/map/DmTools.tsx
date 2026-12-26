import { observer } from 'mobx-react-lite';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { LineIcon } from '../../components/common';
import { uiConfirm } from '../../components/dialogs';
import { MAX_NOTE } from '../../party/dmLive';
import { Invite } from '../../party/PartyPanel';
import { PARTY, partyAvailable, partyOrder, retryTable } from '../../party/party';
import { freeCanvas } from '../../store/media';
import { ui } from '../../store/ui';
import { atlasStage, closePops, cur, fogs, type GameMap, loadFog, mapById, PIN_TYPES, setFog, st } from './atlas';
import {
  callEveryone,
  canShare,
  isOn,
  LIVE,
  openTableFor,
  ping,
  retrySend,
  sendMessage,
  setSharing,
  share,
  showMap,
  showPicture,
  stopLive,
} from './dmShare';
import { drawOp, type FogOp, fogSize, paintFog } from './fog';
import type { Gestures } from './stage';

// ---------- The DM's tools on the map ----------
// Three places, so the picture keeps the screen: one key at the top (share, and everything about sharing behind it),
// one dock at the bottom (what a drag does, pins, the view), and the menu of a spot (hold, or right-click). Shown only
// when the map is opened from the DM Screen.

let layer: HTMLCanvasElement | null = null;
let ring: HTMLDivElement | null = null;
let stroke: { map: string; op: FogOp; base: HTMLCanvasElement; x: number; y: number } | null = null;
function endStroke() {
  if (stroke) freeCanvas(stroke.base);
  stroke = null;
  drawing(false);
}

const painting = () => st.tool !== 'move';
/** While a stroke is drawn the dock steps aside, so the map under it can be seen and reached. */
const drawing = (on: boolean) => layer?.closest('.map-stage')?.toggleAttribute('data-drawing', on);
const round = (v: number) => Math.round(v * 10000) / 10000;
const frac = (e: PointerEvent) => {
  const p = atlasStage.toPercent(e);
  return { x: round(p.x / 100), y: round(p.y / 100) };
};

function redraw() {
  const m = cur();
  const g = layer?.getContext('2d');
  if (m && layer && g) paintFog(g, fogs.get(m.id) ?? [], layer.width, layer.height);
}
/** The stroke so far over what was there before it. */
function preview() {
  const g = layer?.getContext('2d');
  const m = cur();
  if (!layer || !g || !m || !stroke) return;
  const { width: W, height: H } = layer;
  g.clearRect(0, 0, W, H);
  g.drawImage(stroke.base, 0, 0);
  drawOp(g, stroke.op, W, H);
  if (stroke.op.k === 'rect') {
    g.strokeStyle = stroke.op.hide ? '#ff6a55' : '#ffe08a';
    g.lineWidth = Math.max(2, (3 * W) / m.w / atlasStage.view.scale);
    g.strokeRect(stroke.op.x * W, stroke.op.y * H, stroke.op.w * W, stroke.op.h * H);
  }
}

export const fogPaint: NonNullable<Gestures['paint']> = {
  on: () => ui.dm && painting(),
  start(e) {
    const m = cur();
    if (!m || !layer || !fogs.has(m.id)) return;
    const base = document.createElement('canvas');
    base.width = layer.width;
    base.height = layer.height;
    base.getContext('2d')!.drawImage(layer, 0, 0);
    const p = frac(e);
    const hide = st.tool === 'hide';
    const op: FogOp =
      st.shape === 'brush'
        ? { k: 'brush', hide, r: round(st.brush / atlasStage.view.scale / Math.max(m.w, m.h)), pts: [p.x, p.y] }
        : { k: 'rect', hide, x: p.x, y: p.y, w: 0, h: 0 };
    stroke = { map: m.id, op, base, ...p };
    drawing(true);
    preview();
  },
  move(e) {
    if (!stroke) return;
    const p = frac(e);
    const { op } = stroke;
    if (op.k === 'rect') {
      op.x = Math.min(p.x, stroke.x);
      op.y = Math.min(p.y, stroke.y);
      op.w = round(Math.abs(p.x - stroke.x));
      op.h = round(Math.abs(p.y - stroke.y));
    } else if (op.k === 'brush') {
      const lastX = op.pts[op.pts.length - 2];
      const lastY = op.pts[op.pts.length - 1];
      // A point every quarter of the brush is as smooth, and keeps the saved strokes short.
      if (Math.hypot(p.x - lastX, p.y - lastY) < op.r / 4) return;
      op.pts.push(p.x, p.y);
    }
    preview();
  },
  end() {
    const s = stroke;
    endStroke();
    const m = s && mapById(s.map);
    const ops = m && fogs.get(m.id);
    if (!s || !m || !ops) return;
    // A tap with the rectangle covers nothing.
    const px = atlasStage.view.scale;
    if (s.op.k === 'rect' && (s.op.w * m.w * px < 6 || s.op.h * m.h * px < 6)) redraw();
    else setFog(m.id, [...ops, s.op]);
  },
  cancel() {
    endStroke();
    redraw();
  },
  hover(e) {
    if (!ring) return;
    const show = !!e && e.pointerType === 'mouse' && st.shape === 'brush';
    ring.style.display = show ? 'block' : 'none';
    if (!show) return;
    const p = atlasStage.point(e!);
    ring.style.width = ring.style.height = `${st.brush * 2}px`;
    ring.style.left = `${p.x - st.brush}px`;
    ring.style.top = `${p.y - st.brush}px`;
  },
};

/** The covered areas, dimmed over the picture: for the DM's eyes only. */
export const FogLayer = observer(() => {
  const m = cur();
  const ref = useRef<HTMLCanvasElement>(null);
  const id = m?.id;
  const ops = id ? fogs.get(id) : undefined;
  const size = m ? fogSize(m.w, m.h) : { w: 1, h: 1 };
  useEffect(() => {
    if (id) loadFog(id);
  }, [id]);
  useEffect(() => {
    const c = ref.current;
    layer = c;
    if (!c) return;
    if (c.width !== size.w) c.width = size.w;
    if (c.height !== size.h) c.height = size.h;
    redraw();
  }, [id, ops, size.w, size.h]);
  useEffect(() => {
    const c = ref.current;
    return () => {
      if (c) freeCanvas(c);
    };
  }, [!m]);
  if (!m) return null;
  return (
    <canvas
      className="lm-fog"
      id="lmFog"
      ref={ref}
      style={{ width: `${m.w}px`, height: `${m.h}px` }}
      aria-hidden="true"
    />
  );
});

export const BrushRing = () => (
  <div
    className="lm-ring"
    aria-hidden="true"
    ref={el => {
      ring = el;
    }}
  />
);

// ---------- The dock ----------
const TOOL_ICON = {
  move: 'M12 3v18M3 12h18M9.5 5.5L12 3l2.5 2.5M9.5 18.5L12 21l2.5-2.5M5.5 9.5L3 12l2.5 2.5M18.5 9.5L21 12l-2.5 2.5',
  reveal:
    'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3L7 7M17 17l1.7 1.7M5.3 18.7L7 17M17 7l1.7-1.7',
  hide: 'M7 18h10.2a3.9 3.9 0 00.5-7.75A6 6 0 006.2 11 3.55 3.55 0 007 18z',
};
const UNDO = 'M8.5 5L4 9.5 8.5 14M4 9.5h10.5a5 5 0 010 10H11';
const PIN = 'M12 21s-6.5-6-6.5-11a6.5 6.5 0 0113 0c0 5-6.5 11-6.5 11zM12 7.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5z';
const EYE = 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9a3 3 0 100 6 3 3 0 000-6z';
const FIT = 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5';
const POINT = 'M12 12h.01M8 12a4 4 0 108 0 4 4 0 10-8 0M3.5 12a8.5 8.5 0 1017 0 8.5 8.5 0 10-17 0';
const CALL =
  'M9 11a3 3 0 100-6 3 3 0 000 6zM3 19c0-3.2 2.6-5.2 6-5.2s6 2 6 5.2M16 5.2a3 3 0 010 5.6M17.5 14.2c2.1.6 3.5 2.3 3.5 4.8';

const TOOLS = [
  ['move', 'Move', 'Drag the map (V)'],
  ['reveal', 'Reveal', 'Drag over what the players may see (R)'],
  ['hide', 'Cover', 'Drag over what they may not see any more (C)'],
] as const;
/** What the tool draws with: one choice instead of a shape and then a size. 0 = a rectangle. */
const SHAPES = [
  [0, 'Rectangle'],
  [16, 'Small brush'],
  [32, 'Medium brush'],
  [72, 'Large brush'],
] as const;

export function pickTool(tool: typeof st.tool) {
  st.tool = st.tool === tool ? 'move' : tool;
  st.armed = null;
  st.sel = null;
  closePops();
  if (ring) ring.style.display = 'none';
}
export function undoFog() {
  const m = cur();
  const ops = m && fogs.get(m.id);
  if (m && ops?.length) setFog(m.id, ops.slice(0, -1));
}

const Tool = ({
  id,
  d,
  label,
  title,
  on,
  menu,
  disabled,
  className = '',
  onClick,
}: {
  id: string;
  d: string;
  label: string;
  title: string;
  /** Pressed or not, for what stays on. */
  on?: boolean;
  /** Opens a list, and whether it is open. */
  menu?: boolean;
  disabled?: boolean;
  className?: string;
  onClick: () => void;
}) => (
  <button
    type="button"
    id={id}
    className={`map-tool${on || menu ? ' active' : ''}${className ? ` ${className}` : ''}`}
    title={title}
    aria-label={label}
    aria-pressed={on}
    aria-expanded={menu}
    disabled={disabled}
    onClick={onClick}
  >
    <LineIcon d={d} size={22} />
    <span className="lm-tool">{label}</span>
  </button>
);

export const DmDock = observer(({ m }: { m: GameMap }) => {
  const ops = fogs.get(m.id);
  const hide = st.tool === 'hide';
  const all = () => ops && setFog(m.id, [...ops, { k: 'all', hide }]);
  return (
    <div className="map-dock lm-dock" id="mapDock">
      {painting() ? (
        <div className={`map-dock-group lm-opts ${st.tool}`} role="group" aria-label="What to draw with">
          {SHAPES.map(([r, label], i) => {
            const on = r ? st.shape === 'brush' && st.brush === r : st.shape === 'rect';
            return (
              <button
                key={r}
                type="button"
                id={`lmShape-${r}`}
                className={`map-tool${on ? ' active' : ''}`}
                aria-label={label}
                title={label}
                aria-pressed={on}
                onClick={() => {
                  st.shape = r ? 'brush' : 'rect';
                  if (r) st.brush = r;
                }}
              >
                <i className={`lm-dot s${i}`} />
              </button>
            );
          })}
          <button
            type="button"
            id="lmAll"
            className="map-tool lm-wide"
            disabled={!ops}
            onClick={() => {
              // What has been seen can't be taken back.
              if (hide || !isOn() || LIVE.mapId !== m.id) return all();
              uiConfirm('The players will see every part of this map at once.', {
                title: 'Reveal the whole map?',
                ok: 'Reveal all',
              }).then(ok => {
                if (ok) all();
              });
            }}
          >
            {hide ? 'Cover all' : 'Reveal all'}
          </button>
        </div>
      ) : null}
      {st.pop === 'pins' ? (
        <div className="lm-pop lm-pins" role="group" aria-label="Pins">
          {PIN_TYPES.map(([t, icon, name, title]) => (
            <button
              key={t}
              type="button"
              className="map-pintool"
              title={title}
              onClick={() => {
                st.armed = t;
                st.tool = 'move';
                st.pop = '';
              }}
            >
              <span aria-hidden="true">{icon}</span>
              <span>{name}</span>
            </button>
          ))}
          {m.pins.length ? (
            <button
              type="button"
              id="mapPinsBtn"
              className="lm-line"
              onClick={() => {
                st.list = true;
                st.pop = '';
              }}
            >
              {`List of pins (${m.pins.length})`}
            </button>
          ) : null}
        </div>
      ) : null}
      <div className="map-dock-group">
        {TOOLS.map(([t, label, title]) => (
          <Tool
            key={t}
            id={`lmTool-${t}`}
            d={TOOL_ICON[t]}
            label={label}
            title={title}
            on={st.tool === t}
            className={`lm-t-${t}`}
            onClick={() => pickTool(t)}
          />
        ))}
        <Tool
          id="lmUndo"
          d={UNDO}
          label="Undo"
          title="Undo the last reveal or cover (Ctrl+Z)"
          disabled={!ops?.length}
          onClick={undoFog}
        />
        <i className="lm-sep" />
        <Tool
          id="lmPins"
          d={PIN}
          label="Pin"
          title="Put a pin on the map"
          menu={st.pop === 'pins' || !!st.armed}
          onClick={() => {
            st.pop = st.armed || st.pop === 'pins' ? '' : 'pins';
            st.armed = null;
          }}
        />
        <Tool
          id="lmPreview"
          d={EYE}
          label="Preview"
          title="See the map as the players see it"
          on={st.preview}
          onClick={() => {
            st.preview = !st.preview;
          }}
        />
        <Tool
          id="mapZoomReset"
          d={FIT}
          label="Fit"
          title="Fit the whole map on screen (0)"
          onClick={() => atlasStage.fitAll(true)}
        />
      </div>
    </div>
  );
});

/** What a spot of the map can be used for, right where it was held or right-clicked. */
export const SpotMenu = observer(
  ({ m, addPin }: { m: GameMap; addPin: (type: string, at: { x: number; y: number }) => void }) => {
    const ref = useRef<HTMLDivElement>(null);
    const at = st.spot;
    const live = ui.dm && isOn() && LIVE.mapId === m.id;
    // Beside the spot, and wholly on the stage.
    useEffect(() => {
      const el = ref.current;
      const stage = el?.offsetParent;
      if (!el || !stage || !at) return;
      el.style.left = `${Math.max(8, Math.min(at.left, stage.clientWidth - el.offsetWidth - 8))}px`;
      el.style.top = `${Math.max(8, Math.min(at.top + 6, stage.clientHeight - el.offsetHeight - 8))}px`;
      el.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    }, [at, live]);
    if (!at) return null;
    const go = (fn: () => void) => () => {
      fn();
      st.spot = null;
    };
    return (
      <div className="lm-pop lm-spot" id="lmSpot" ref={ref} role="group" aria-label="At this spot" style={at}>
        {live ? (
          <>
            <button type="button" className="lm-line" id="lmPing" onClick={go(() => ping({ x: at.x, y: at.y }))}>
              <LineIcon d={POINT} />
              <span>Point here</span>
            </button>
            <button type="button" className="lm-line" id="lmBring" onClick={go(() => callEveryone(at))}>
              <LineIcon d={CALL} />
              <span>Call everyone here</span>
            </button>
          </>
        ) : null}
        <div className="lm-pins">
          {PIN_TYPES.map(([t, icon, name, title]) => (
            <button key={t} type="button" title={title} onClick={go(() => addPin(t, { x: at.x, y: at.y }))}>
              <span aria-hidden="true">{icon}</span>
              <span>{name}</span>
            </button>
          ))}
        </div>
      </div>
    );
  },
);

/** What has to be known about sharing while working on the map; most of the time, nothing. */
export const LiveStrip = observer(({ m }: { m: GameMap }) => {
  const shown = mapById(LIVE.mapId);
  if (isOn() && LIVE.failed)
    return (
      <div className="dm lm-strip bad" role="alert" id="lmFailed">
        <span>The table didn’t accept the map. The database rules probably need updating (docs/party-table.md).</span>
        <button type="button" className="dm-btn sm" onClick={retrySend}>
          Try again
        </button>
      </div>
    );
  if (st.armed) return null;
  if (isOn() && shown && shown.id !== m.id)
    return (
      <div className="dm lm-strip" id="lmElse">
        <span className="lm-showing">
          <span>Players see</span>
          <bdi translate="no">{shown.name}</bdi>
        </span>
        <button type="button" className="dm-btn sm gold" id="lmShow" onClick={() => showMap(m.id)}>
          Show them this map
        </button>
      </div>
    );
  if (st.tool === 'reveal' && fogs.get(m.id)?.length === 0)
    return (
      <div className="dm lm-strip tip" id="lmTip">
        <span>The whole map is covered. Drag over the parts players may see.</span>
      </div>
    );
  return null;
});

// ---------- Sharing ----------
const count = () => partyOrder().length;

/** Share with the players, and from then on how it is going. One tap is enough: a new map is covered all over. */
export const ShareKey = observer(({ m }: { m: GameMap | null }) => {
  const on = isOn();
  const n = count();
  const open = st.pop === 'share';
  const flip = () => {
    const was = open;
    closePops();
    if (!was) st.pop = 'share';
  };
  if (!on) {
    const opening = !!LIVE.want || PARTY.status === 'connecting';
    if (!m) return null;
    return (
      <span className="dm lm-share">
        <button
          type="button"
          className="dm-btn go"
          id="lmGo"
          disabled={opening && !open}
          title="Shows the players the uncovered parts of this map"
          onClick={() => {
            const clear = canShare() || (partyAvailable() && PARTY.status === 'off');
            if (!clear) return flip();
            share(m.id);
            // With nobody there yet, what comes next is to let them in.
            closePops();
            if (!n) st.pop = 'share';
          }}
        >
          <LineIcon d={CALL} />
          <span className="lm-long">{opening ? 'Opening a table…' : 'Share with players'}</span>
        </button>
      </span>
    );
  }
  const ok = canShare();
  return (
    <span className="dm lm-share">
      <button
        type="button"
        className={`dm-btn lm-livekey${ok ? ' on' : ' off'}`}
        id="lmLive"
        aria-expanded={open}
        title="Who is watching, messages, settings, and stop"
        onClick={flip}
      >
        <i className="lm-lamp" />
        <span id="lmState" role="status">
          {ok ? (n ? `Live · ${n}` : 'Live') : PARTY.status === 'connecting' ? 'Reconnecting…' : 'Not connected'}
        </span>
      </button>
    </span>
  );
});

const Setting = observer(
  ({ k, id, label, children }: { k: keyof typeof LIVE.set; id: string; label: string; children: ReactNode }) => (
    <label className="dm-check">
      <input type="checkbox" id={id} checked={LIVE.set[k]} onChange={e => setSharing(k, e.target.checked)} />
      <span className="lm-entry">
        <span>{label}</span>
        <small>{children}</small>
      </span>
    </label>
  ),
);

/** Why the map can't be shown from here yet, and the key that puts it right. */
const NoTable = observer(({ m }: { m: GameMap | null }) => (
  <div id="lmNeed">
    {!partyAvailable() ? (
      <p>The Party Table is not set up on this site yet.</p>
    ) : PARTY.status === 'connecting' ? (
      <p>Connecting to the table…</p>
    ) : (
      <>
        <p>
          {PARTY.status === 'on'
            ? PARTY.watch
              ? 'This device didn’t open this table, so it can’t show a map there.'
              : 'This device is at the table as a player, so it can’t show a map there.'
            : 'This device lost the table.'}
        </p>
        {PARTY.error ? <p>{PARTY.error}</p> : null}
        <div className="lm-row">
          {PARTY.status === 'error' && PARTY.watch ? (
            <button type="button" className="dm-btn sm gold" onClick={retryTable}>
              Try again
            </button>
          ) : null}
          {m ? (
            <button type="button" className="dm-btn sm" id="lmOwnTable" onClick={() => openTableFor(m.id)}>
              Open a new table and share
            </button>
          ) : null}
        </div>
        <p className="lm-small">Players need the new table’s link or code to come along.</p>
      </>
    )}
  </div>
));

/** Whether the map gets to each player: it goes from this device straight to theirs. */
const REACH = { on: 'Has the map', connecting: 'Connecting…', failed: 'Can’t be reached', off: 'Connecting…' };
const People = observer(() => {
  const people = partyOrder();
  if (!people.length) return null;
  const how = (id: string) => PARTY.links[id] ?? 'connecting';
  return (
    <>
      <ul className="lm-people" id="lmPeople">
        {people.map(([id, p]) => (
          <li key={id} data-link={how(id)}>
            <bdi translate="no">{p.card.name || '—'}</bdi>
            <small>{REACH[how(id)]}</small>
          </li>
        ))}
      </ul>
      {people.some(([id]) => how(id) === 'failed') ? (
        <p className="lm-small" id="lmReach">
          The map goes straight from this device to theirs. They need to be on the same Wi-Fi, with their binder up to
          date.
        </p>
      ) : null}
    </>
  );
});

/** A longest side below this is blurred as soon as a player zooms in. Older binders kept every map at 2400. */
const SHARP = 3000;

/** Everything about sharing, behind its one key. `change` asks for another picture for this map. */
export const SharePanel = observer(({ m, change }: { m: GameMap | null; change: () => void }) => {
  const [text, setText] = useState('');
  const [last, setLast] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const open = st.pop === 'share';
  if (!open) return null;
  const ready = canShare();
  const people = partyOrder();
  const shown = mapById(LIVE.mapId);
  return (
    <section className="dm lm-panel" id="lmPanel" aria-label="Sharing the map">
      {!ready ? (
        <NoTable m={m} />
      ) : isOn() ? (
        <>
          <div className="lm-row lm-now">
            <span className="lm-showing">
              <span>Players see</span>
              <bdi translate="no">{shown?.name || '—'}</bdi>
            </span>
            <button
              type="button"
              className="dm-btn sm danger"
              id="lmStop"
              onClick={() => {
                stopLive();
                closePops();
              }}
            >
              Stop sharing
            </button>
          </div>
          {m && shown?.id === m.id && Math.max(m.w, m.h) < SHARP ? (
            <div className="lm-row lm-now" id="lmSoft">
              <span className="lm-small">{`Blurry up close: ${m.w} × ${m.h}`}</span>
              <button
                type="button"
                className="dm-btn sm"
                title="The pins stay, and the map is covered again"
                onClick={change}
              >
                Change picture
              </button>
            </div>
          ) : null}
          <form
            className="lm-msg"
            onSubmit={e => {
              e.preventDefault();
              if (!sendMessage(text)) return;
              setLast(text.trim());
              setText('');
            }}
          >
            <input
              type="text"
              id="lmMsg"
              maxLength={MAX_NOTE}
              dir="auto"
              autoComplete="off"
              aria-label="Message to the players"
              placeholder="A message to the players"
              value={text}
              onChange={e => setText(e.target.value)}
            />
            {text.trim() ? (
              <button type="submit" className="dm-btn sm gold" id="lmSend">
                Send
              </button>
            ) : (
              <button type="button" className="dm-btn sm" id="lmPicture" onClick={() => fileRef.current?.click()}>
                Send a picture
              </button>
            )}
          </form>
          <input
            type="file"
            id="lmPictureFile"
            accept="image/*"
            hidden
            ref={fileRef}
            onChange={e => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) showPicture(f).then(() => setLast(''));
            }}
          />
          {last ? (
            <p className="lm-last" role="status">
              <span>Sent:</span> <bdi translate="no">{last}</bdi>
            </p>
          ) : null}
          <div className={`lm-sets${people.length ? '' : ' late'}`}>
            <Setting k="open" id="lmSetOpen" label="Open the map on their screens">
              When you share a map. Someone who is typing gets a notice instead.
            </Setting>
            <Setting k="follow" id="lmSetFollow" label="Their view follows mine">
              Whoever looks around comes back with one tap.
            </Setting>
            <Setting k="pins" id="lmSetPins" label="Players see new pins">
              Off: a new pin is yours alone until you tick it.
            </Setting>
          </div>
          <h3>{people.length ? `At the table: ${people.length}` : 'Nobody has joined yet'}</h3>
          <People />
          <Invite inside />
        </>
      ) : (
        <p>Connecting to the table…</p>
      )}
    </section>
  );
});
