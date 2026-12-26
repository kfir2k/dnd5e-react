import { observer } from 'mobx-react-lite';
import { useEffect, useRef, useState } from 'react';
import { LineIcon } from '../../components/common';
import { uiConfirm } from '../../components/dialogs';
import { MAX_NOTE } from '../../party/dmLive';
import { PARTY } from '../../party/party';
import { ui } from '../../store/ui';
import { atlasStage, cur, fogs, loadFog, mapById, setFog, st } from './atlas';
import {
  bringHere,
  canShare,
  goLive,
  isOn,
  LIVE,
  retrySend,
  sendMessage,
  showMap,
  showPicture,
  stopLive,
} from './dmShare';
import { drawOp, type FogOp, fogSize, paintFog } from './fog';
import type { Gestures } from './stage';

// ---------- The DM's tools on the map ----------
// Covering and uncovering, going live, and what can be done while live. Shown only when the map is opened from the
// DM Screen.

let layer: HTMLCanvasElement | null = null;
let ring: HTMLDivElement | null = null;
let stroke: { map: string; op: FogOp; base: HTMLCanvasElement; x: number; y: number } | null = null;

const painting = () => st.tool === 'reveal' || st.tool === 'hide';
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
    stroke = null;
    const m = s && mapById(s.map);
    const ops = m && fogs.get(m.id);
    if (!s || !m || !ops) return;
    // A tap with the rectangle covers nothing.
    const px = atlasStage.view.scale;
    if (s.op.k === 'rect' && (s.op.w * m.w * px < 6 || s.op.h * m.h * px < 6)) redraw();
    else setFog(m.id, [...ops, s.op]);
  },
  cancel() {
    stroke = null;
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
    layer = ref.current;
    redraw();
  }, [id, ops, size.w, size.h]);
  if (!m) return null;
  return (
    <canvas
      className="lm-fog"
      id="lmFog"
      ref={ref}
      width={size.w}
      height={size.h}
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

const BRUSHES = [
  [16, 'Small brush'],
  [32, 'Medium brush'],
  [72, 'Large brush'],
] as const;

function pickTool(tool: typeof st.tool) {
  st.tool = st.tool === tool ? 'move' : tool;
  st.armed = null;
  st.sel = null;
  if (ring) ring.style.display = 'none';
}

export const FogTools = observer(() => {
  const m = cur();
  if (!m) return null;
  const ops = fogs.get(m.id);
  const all = (hide: boolean) => ops && setFog(m.id, [...ops, { k: 'all', hide }]);
  return (
    <div className="dm lm-tools">
      <div className="lm-group" role="group" aria-label="What dragging does">
        {(
          [
            ['move', 'Move'],
            ['reveal', 'Reveal'],
            ['hide', 'Hide'],
          ] as const
        ).map(([t, label]) => (
          <button
            key={t}
            type="button"
            id={`lmTool-${t}`}
            className={`dm-btn sm lm-t-${t}`}
            aria-pressed={st.tool === t}
            onClick={() => pickTool(t)}
          >
            <span className="lm-tool">{label}</span>
          </button>
        ))}
      </div>
      {painting() ? (
        <div className="lm-group" role="group" aria-label="Shape">
          <button
            type="button"
            id="lmShape-rect"
            className="dm-btn sm"
            aria-pressed={st.shape === 'rect'}
            onClick={() => {
              st.shape = 'rect';
            }}
          >
            Rectangle
          </button>
          <button
            type="button"
            id="lmShape-brush"
            className="dm-btn sm"
            aria-pressed={st.shape === 'brush'}
            onClick={() => {
              st.shape = 'brush';
            }}
          >
            Brush
          </button>
          {st.shape === 'brush'
            ? BRUSHES.map(([r, label], i) => (
                <button
                  key={r}
                  type="button"
                  className="dm-btn sm sq"
                  aria-label={label}
                  title={label}
                  aria-pressed={st.brush === r}
                  onClick={() => {
                    st.brush = r;
                  }}
                >
                  <i className={`lm-dot s${i}`} />
                </button>
              ))
            : null}
        </div>
      ) : null}
      <div className="lm-group">
        <button
          type="button"
          id="lmRevealAll"
          className="dm-btn sm"
          disabled={!ops}
          onClick={() => {
            // What has been seen can't be taken back.
            if (!isOn() || LIVE.mapId !== m.id) return all(false);
            uiConfirm('The players will see every part of this map at once.', {
              title: 'Reveal the whole map?',
              ok: 'Reveal all',
            }).then(ok => {
              if (ok) all(false);
            });
          }}
        >
          Reveal all
        </button>
        <button type="button" id="lmCoverAll" className="dm-btn sm" disabled={!ops} onClick={() => all(true)}>
          Cover all
        </button>
        <button
          type="button"
          id="lmUndo"
          className="dm-btn sm"
          title="Undo the last reveal or hide"
          disabled={!ops?.length}
          onClick={() => ops && setFog(m.id, ops.slice(0, -1))}
        >
          Undo
        </button>
      </div>
      {st.tool !== 'move' ? (
        <div className={`lm-banner ${st.tool}`} role="status">
          <b>{st.tool === 'reveal' ? 'Revealing' : st.tool === 'hide' ? 'Hiding' : 'Pointing'}</b>
          <span>
            {st.tool === 'ping'
              ? 'Tap the spot you want everyone to look at.'
              : 'Drag on the map. To move it: right-drag, the wheel or two fingers.'}
          </span>
          <button type="button" className="dm-btn sm" id="lmToolDone" onClick={() => pickTool('move')}>
            Done
          </button>
        </div>
      ) : null}
    </div>
  );
});

/** Why the map can't be shown from here yet, in words that say what to do about it. */
const needTable = () =>
  PARTY.status === 'connecting'
    ? 'Connecting to the table…'
    : PARTY.status === 'on'
      ? 'This device didn’t open this table, so it can’t show the map. Leave it, then on the DM Screen invite the players again.'
      : 'To show players this map, open a table first: DM Screen → Invite players.';

export const LiveBar = observer(() => {
  const [text, setText] = useState('');
  const [last, setLast] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const m = cur();
  const on = isOn();
  const ready = canShare();
  const shown = mapById(LIVE.mapId);
  const here = !!m && LIVE.mapId === m.id;
  return (
    <div className="dm lm-bar" id="lmBar">
      <div className="lm-barrow">
        {on ? (
          <button type="button" className="dm-btn sm danger" id="lmStop" onClick={stopLive}>
            Stop
          </button>
        ) : ready ? (
          <button type="button" className="dm-btn go" id="lmGo" onClick={() => goLive(m?.id ?? '')}>
            Go live
          </button>
        ) : null}
        <span className={`lm-state${on ? ' on' : ''}`} id="lmState" role="status">
          {on ? (ready ? 'Live' : 'Live, waiting for the table') : 'Not live: nothing is sent'}
        </span>
        {!ready && !on ? (
          <span className="lm-need" id="lmNeed">
            {needTable()}
          </span>
        ) : null}
        {on && shown && !here ? (
          <span className="lm-showing">
            <span>Players see</span>
            <bdi translate="no">{shown.name}</bdi>
          </span>
        ) : null}
        {on && m && !here ? (
          <button type="button" className="dm-btn sm gold" id="lmShow" onClick={() => showMap(m.id)}>
            Show this map instead
          </button>
        ) : null}
        {on && ready ? (
          <>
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
                placeholder="A short message to the players"
                value={text}
                onChange={e => setText(e.target.value)}
              />
              <button type="submit" className="dm-btn sm gold" id="lmSend" disabled={!text.trim()}>
                Send
              </button>
            </form>
            <button type="button" className="dm-btn sm" id="lmPicture" onClick={() => fileRef.current?.click()}>
              Show a picture
            </button>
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
            <button
              type="button"
              className="dm-btn sm"
              id="lmBring"
              disabled={!here}
              title="Moves the players' view to what you are looking at"
              onClick={() => bringHere(atlasStage.middle())}
            >
              Bring everyone here
            </button>
            <button
              type="button"
              className="dm-btn sm"
              id="lmPing"
              disabled={!here}
              aria-pressed={st.tool === 'ping'}
              onClick={() => pickTool('ping')}
            >
              <LineIcon
                d="M12 12h.01M8 12a4 4 0 108 0 4 4 0 10-8 0M3.5 12a8.5 8.5 0 1017 0 8.5 8.5 0 10-17 0"
                size={16}
              />
              <span>Ping</span>
            </button>
          </>
        ) : null}
      </div>
      {on && LIVE.failed ? (
        <div className="dm-alert" role="alert" id="lmFailed">
          <span>The table didn’t accept the map. The database rules probably need updating (docs/party-table.md).</span>
          <button type="button" className="dm-btn sm" onClick={retrySend}>
            Try again
          </button>
        </div>
      ) : null}
      {on && last ? (
        <p className="lm-last">
          <span>Last message sent:</span> <bdi translate="no">{last}</bdi>
        </p>
      ) : null}
    </div>
  );
});
