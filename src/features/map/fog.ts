import { MAX_PICTURE } from '../../party/dmLive';
import { readImage } from '../../store/media';
import { tagPicture } from './payload';

// ---------- The covered areas, and the pictures sent to the players ----------
// A map starts fully covered. What the DM uncovers or covers again is kept as a list of strokes, in fractions of the
// picture, so it can be undone and redrawn at any size.

export type FogOp =
  | { k: 'all'; hide: boolean }
  | { k: 'rect'; hide: boolean; x: number; y: number; w: number; h: number }
  /** `r` is a fraction of the longer side; `pts` is x, y, x, y… */
  | { k: 'brush'; hide: boolean; r: number; pts: number[] };

/** The longest side of the picture the players get, and of the DM's own cover layer. */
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

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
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

/**
 * The players' picture: only the uncovered areas, drawn onto black. What is covered is never on the canvas that gets
 * encoded, so it cannot be recovered from what is sent.
 */
export async function composeMap(url: string, ops: readonly FogOp[], rev: number) {
  const img = await loadImage(url);
  for (let max = FOG_DIM; max >= 200; max = Math.round(max * 0.8)) {
    const { w, h } = fogSize(img.naturalWidth, img.naturalHeight, max);
    // The uncovered areas, as a stencil. A pixel that is covered at all, even at a soft edge, stays covered.
    const [mask, mg] = canvas(w, h);
    paintFog(mg, ops, w, h);
    const data = mg.getImageData(0, 0, w, h);
    for (let i = 3; i < data.data.length; i += 4) data.data[i] = data.data[i] ? 0 : 255;
    mg.putImageData(data, 0, 0);
    const [open, og] = canvas(w, h);
    og.drawImage(img, 0, 0, w, h);
    og.globalCompositeOperation = 'destination-in';
    og.drawImage(mask, 0, 0);
    const [out, g] = canvas(w, h);
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    g.drawImage(open, 0, 0);
    for (let q = 0.85; q > 0.3; q -= 0.1) {
      const sent = tagPicture(out.toDataURL('image/jpeg', q), rev);
      if (sent.length <= MAX_PICTURE.map) return { url: sent, rev, w, h };
    }
  }
  throw new Error('picture too large');
}

/** A picture the DM shows as it is, small enough to send. */
export async function composeShot(file: File): Promise<string> {
  for (let max = 1200; max >= 200; max = Math.round(max * 0.8))
    for (let q = 0.82; q > 0.4; q -= 0.12) {
      const { url } = await readImage(file, max, q);
      if (url.length <= MAX_PICTURE.shot) return url;
    }
  throw new Error('picture too large');
}
