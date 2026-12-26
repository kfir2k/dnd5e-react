import { MAX_PIXELS, type SentMap, type SentTile, TILE, toBytes } from '../../party/dmLive';
import { freeCanvas, readImage } from '../../store/media';

// ---------- The covered areas, and the pictures sent to the players ----------
// A map starts fully covered. What the DM uncovers or covers again is kept as a list of strokes, in fractions of the
// picture, so it can be undone and redrawn at any size.

export type FogOp =
  | { k: 'all'; hide: boolean }
  | { k: 'rect'; hide: boolean; x: number; y: number; w: number; h: number }
  /** `r` is a fraction of the longer side; `pts` is x, y, x, y… */
  | { k: 'brush'; hide: boolean; r: number; pts: number[] };

/** The longest side of the DM's own cover layer. */
export const FOG_DIM = 1600;

export function fogSize(w: number, h: number, max = FOG_DIM) {
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

export function parseFog(raw: string | null): FogOp[] {
  try {
    const v = JSON.parse(raw || '[]');
    if (Array.isArray(v)) return v.filter(o => o && (o.k === 'all' || o.k === 'rect' || o.k === 'brush'));
  } catch {}
  // Unreadable: everything covered, which gives nothing away.
  return [];
}

/** Paints one stroke onto a layer where opaque means covered. */
export function drawOp(g: CanvasRenderingContext2D, op: FogOp, W: number, H: number) {
  g.save();
  g.globalCompositeOperation = op.hide ? 'source-over' : 'destination-out';
  g.fillStyle = g.strokeStyle = '#000';
  if (op.k === 'all') g.fillRect(0, 0, W, H);
  else if (op.k === 'rect') g.fillRect(op.x * W, op.y * H, op.w * W, op.h * H);
  else {
    const r = op.r * Math.max(W, H);
    const [x, y] = op.pts;
    g.beginPath();
    g.arc(x * W, y * H, r, 0, Math.PI * 2);
    g.fill();
    if (op.pts.length > 2) {
      g.lineWidth = r * 2;
      g.lineCap = g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(x * W, y * H);
      for (let i = 2; i < op.pts.length; i += 2) g.lineTo(op.pts[i] * W, op.pts[i + 1] * H);
      g.stroke();
    }
  }
  g.restore();
}

export function paintFog(g: CanvasRenderingContext2D, ops: readonly FogOp[], W: number, H: number) {
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  for (const op of ops) drawOp(g, op, W, H);
}

function canvas() {
  const c = document.createElement('canvas');
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('no canvas');
  return [c, g] as const;
}
const loadImage = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('bad image'));
    img.src = url;
  });

/** Lets the page answer a finger. A timer would do, but in a tab at the back it takes a second. */
const breathe = () =>
  new Promise<void>(done => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      done();
    };
    port2.postMessage(0);
  });

/** The squares across, and the place of one of them. */
export const across = (w: number) => Math.ceil(w / TILE);
export function tileAt(i: number, w: number, h: number) {
  const x = (i % across(w)) * TILE;
  const y = Math.floor(i / across(w)) * TILE;
  return { x, y, w: Math.min(TILE, w - x), h: Math.min(TILE, h - y) };
}

/** The squares one stroke can have changed. */
function under(op: FogOp, w: number, h: number, add: (i: number) => void) {
  let [x0, y0, x1, y1] = [0, 0, w, h];
  if (op.k === 'rect') [x0, y0, x1, y1] = [op.x * w, op.y * h, (op.x + op.w) * w, (op.y + op.h) * h];
  else if (op.k === 'brush') {
    const r = op.r * Math.max(w, h);
    const xs = op.pts.filter((_, i) => i % 2 === 0).map(v => v * w);
    const ys = op.pts.filter((_, i) => i % 2 === 1).map(v => v * h);
    [x0, y0] = [Math.min(...xs) - r, Math.min(...ys) - r];
    [x1, y1] = [Math.max(...xs) + r, Math.max(...ys) + r];
  }
  // A pixel more on each side, for the soft edge of a stroke.
  const at = (v: number, size: number) => Math.floor(Math.min(size - 1, Math.max(0, v)) / TILE);
  for (let r = at(y0 - 2, h); r <= at(y1 + 2, h); r++)
    for (let c = at(x0 - 2, w); c <= at(x1 + 2, w); c++) add(r * across(w) + c);
}
/** What has to be drawn again when the strokes have gone from `was` to `now`, and whether that covers anything. */
export function touched(was: readonly FogOp[], now: readonly FogOp[], w: number, h: number) {
  let same = 0;
  while (same < was.length && same < now.length && was[same] === now[same]) same++;
  const undone = was.slice(same);
  const added = now.slice(same);
  const tiles = new Set<number>();
  for (const op of [...undone, ...added]) under(op, w, h, i => tiles.add(i));
  return { tiles, covers: added.some(o => o.hide) || undone.some(o => !o.hide) };
}

/** The map as composed for the players, with what it was composed from. */
export interface Cut extends SentMap {
  url: string;
  ops: readonly FogOp[];
  img: HTMLImageElement;
  /** Squares with nothing covered in them. */
  clear: ReadonlySet<number>;
}
let version = 0;

/**
 * The players' picture, in squares: only the uncovered areas, drawn onto black. What is covered is never on the canvas
 * that gets encoded, so it cannot be recovered from what is sent, and a square that is covered all over isn't there at
 * all. With `before`, only what has changed since is drawn again. Square by square, so the largest map asks for little
 * memory.
 */
export async function composeTiles(url: string, ops: readonly FogOp[], rev: number, before: Cut | null): Promise<Cut> {
  const last = before && before.rev === rev && before.url === url ? before : null;
  const img = last?.img ?? (await loadImage(url));
  const { naturalWidth: w, naturalHeight: h } = img;
  // From nothing uncovered, which is how every map begins.
  const { tiles: todo, covers } = touched(last?.ops ?? [], ops, w, h);
  const tiles = new Map<number, SentTile>(last?.tiles);
  const clear = new Set(last?.clear);
  const [mask, mg] = canvas();
  const [open, og] = canvas();
  const [out, g] = canvas();
  let since = performance.now();
  for (const i of todo) {
    if (performance.now() - since > 12) {
      await breathe();
      since = performance.now();
    }
    const t = tileAt(i, w, h);
    for (const c of [mask, open, out]) {
      c.width = t.w;
      c.height = t.h;
    }
    // The uncovered areas, as a stencil. A pixel that is covered at all, even at a soft edge, stays covered.
    mg.setTransform(1, 0, 0, 1, -t.x, -t.y);
    paintFog(mg, ops, w, h);
    const data = mg.getImageData(0, 0, t.w, t.h);
    let seen = 0;
    for (let p = 3; p < data.data.length; p += 4) {
      if (!data.data[p]) seen++;
      data.data[p] = data.data[p] ? 0 : 255;
    }
    const all = seen === t.w * t.h;
    if (all && clear.has(i)) continue;
    if (all) clear.add(i);
    else clear.delete(i);
    if (!seen) {
      tiles.delete(i);
      continue;
    }
    mg.putImageData(data, 0, 0);
    og.drawImage(img, t.x, t.y, t.w, t.h, 0, 0, t.w, t.h);
    og.globalCompositeOperation = 'destination-in';
    og.drawImage(mask, 0, 0);
    g.fillStyle = '#000';
    g.fillRect(0, 0, t.w, t.h);
    g.drawImage(open, 0, 0);
    // Not toBlob(): that waits for the page to have nothing to do, up to a second for each square while anything moves.
    const data64 = out.toDataURL('image/jpeg', 0.9);
    if (!data64.startsWith('data:image/jpeg')) throw new Error('no picture');
    tiles.set(i, { v: ++version, data: toBytes(data64), covers });
  }
  for (const c of [mask, open, out]) freeCanvas(c);
  return { url, ops, rev, w, h, img, tiles, clear };
}

/** The longest a shown picture may be, as a data URL. */
const SHOT_SIZE = 10_000_000;
/** A picture the DM shows as it is. */
export async function composeShot(file: File): Promise<string> {
  for (let q = 0.9; q > 0.4; q -= 0.12) {
    const { url } = await readImage(file, 4096, q, { pixels: MAX_PIXELS });
    if (url.length <= SHOT_SIZE) return url;
  }
  throw new Error('picture too large');
}
