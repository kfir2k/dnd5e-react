import { observer } from 'mobx-react-lite';
import { useLayoutEffect, useRef } from 'react';
import type { LiveMap, SeenTiles } from '../../party/dmLive';
import { freeCanvas } from '../../store/media';
import { tileAt } from './fog';
import { SEEN } from './seen';

// The players' map: one canvas on which its squares are drawn as they come. (Pictures side by side would show a
// hairline between them at some sizes.) What hasn't come, or is covered, is black. A browser shrinks a large canvas
// roughly, so there are smaller ones of the same map, and the one nearest to its size on screen is shown.

/** Each is half the one before, so a square is always a whole number of pixels. */
const LEVELS = [1, 1 / 2, 1 / 4, 1 / 8];
let sheets: HTMLElement | null = null;
let scale = 1;
/** Shows the smallest that is still as sharp as the screen. */
export function levelFor(s: number) {
  scale = s;
  const need = s * devicePixelRatio;
  const at = Math.max(
    0,
    LEVELS.findLastIndex(k => k >= need),
  );
  sheets?.querySelectorAll('canvas').forEach((c, i) => {
    c.style.visibility = i === at ? '' : 'hidden';
  });
}

interface Drawn {
  key: string;
  list: ReadonlyMap<number, string>;
  /** The canvas's own pixels to one of the map's. */
  k: number;
}
const drawn = new WeakMap<HTMLCanvasElement, Drawn>();

/** A black canvas of the map's size, or smaller where the device hasn't the memory. */
function blank(c: HTMLCanvasElement, w: number, h: number, level: number) {
  for (let k = level; ; k /= 2) {
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext('2d');
    if (g) {
      g.fillStyle = '#000';
      g.fillRect(0, 0, c.width, c.height);
      // One that is too large says nothing: it just stays empty, so any paint at all will do. Not 255 exactly: against
      // tracking, Safari changes what a page reads back a little, and every map came out at an eighth of its size.
      if (k <= 1 / 8 || g.getImageData(c.width - 1, c.height - 1, 1, 1).data[3] > 127) return k;
    } else if (k <= 1 / 8) return k;
  }
}
/** Puts one picture in its place, unless something newer has come for that place while it was being read. */
async function put(
  list: HTMLCanvasElement[],
  url: string,
  at: { x: number; y: number; w: number; h: number },
  now: () => boolean,
) {
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch {
    return;
  }
  if (!now()) return;
  for (const c of list) {
    const k = drawn.get(c)?.k ?? 1;
    const g = c.getContext('2d');
    if (!g) continue;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, at.x * k, at.y * k, at.w * k, at.h * k);
  }
}
function draw(all: HTMLCanvasElement[], m: LiveMap, tiles: SeenTiles | null, whole: string) {
  const key = `${m.rev}:${m.w}x${m.h}:${tiles ? '' : whole.length}`;
  const [first] = all;
  if (drawn.get(first)?.key !== key) {
    all.forEach((c, i) => {
      drawn.set(c, { key, list: new Map(), k: blank(c, m.w, m.h, LEVELS[i]) });
    });
    if (!tiles && whole) put(all, whole, { x: 0, y: 0, w: m.w, h: m.h }, () => drawn.get(first)?.key === key);
  }
  const was = drawn.get(first)!.list;
  const list = tiles?.list ?? new Map<number, string>();
  for (const c of all) {
    const d = drawn.get(c)!;
    const g = c.getContext('2d');
    for (const i of was.keys()) {
      if (list.has(i) || !g) continue;
      const t = tileAt(i, m.w, m.h);
      g.fillStyle = '#000';
      g.fillRect(t.x * d.k, t.y * d.k, t.w * d.k, t.h * d.k);
    }
    drawn.set(c, { ...d, list });
  }
  for (const [i, url] of list)
    if (was.get(i) !== url)
      put(all, url, tileAt(i, m.w, m.h), () => {
        const d = drawn.get(first);
        return d?.key === key && d.list.get(i) === url;
      });
}

export const Picture = observer(({ m }: { m: LiveMap }) => {
  const ref = useRef<HTMLDivElement>(null);
  const { tiles, pic } = SEEN;
  // The map's canvases are large: closed, they go at once, or after a few openings a tablet has no room for the next.
  useLayoutEffect(() => {
    const all = [...(ref.current?.querySelectorAll('canvas') ?? [])];
    return () => {
      sheets = null;
      for (const c of all) {
        drawn.delete(c);
        freeCanvas(c);
      }
    };
  }, []);
  useLayoutEffect(() => {
    sheets = ref.current;
    if (sheets) draw([...sheets.querySelectorAll('canvas')], m, tiles, pic);
    levelFor(scale);
  }, [m, tiles, pic]);
  return (
    <div
      className="map-img lm-sheets"
      id="lmImg"
      role="img"
      aria-label="The DM’s map"
      ref={ref}
      style={{ width: `${m.w}px`, height: `${m.h}px` }}
    >
      {LEVELS.map(k => (
        <canvas key={k} />
      ))}
    </div>
  );
});
