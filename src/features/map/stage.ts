import { useEffect, useRef } from 'react';
import { clamp } from '../../util';

// ---------- Pan and zoom, shared by the atlas, the DM's tools and the players' live view ----------
// The viewport is translated and scaled as one piece, straight on the DOM (a finger gesture must not wait for React);
// pins are scaled back by --inv so they stay the same size on screen.

const MAX_SCALE = 6;
const DRAG_THRESHOLD = 8;
/** How long a finger rests on the map before its menu opens. */
const HOLD_MS = 480;

export interface Size {
  w: number;
  h: number;
}
export type Stage = ReturnType<typeof createStage>;
type At = { clientX: number; clientY: number };

/** `pad` = the strip along the bottom that the controls stand on: the map is fitted and centred above it. */
export function createStage(picture: () => Size | null | undefined, pad: () => number = () => 0) {
  const view = { scale: 1, tx: 0, ty: 0 };
  let stage: HTMLElement | null = null;
  let viewport: HTMLElement | null = null;
  let glideTimer: ReturnType<typeof setTimeout>;
  let watching: (() => void) | null = null;

  const size = () => [stage?.clientWidth || 800, Math.max(120, (stage?.clientHeight || 500) - pad())];
  const fitScale = () => {
    const m = picture();
    const [w, h] = size();
    return m ? Math.min(w / m.w, h / m.h) : 1;
  };
  const minScale = () => Math.min(fitScale() * 0.6, 1);
  const apply = () => {
    if (!viewport) return;
    viewport.style.transform = `translate(${view.tx}px,${view.ty}px) scale(${view.scale})`;
    viewport.style.setProperty('--inv', String(1 / view.scale));
    watching?.();
  };
  /** A short eased move for button-driven changes; finger gestures never use it. */
  const glide = (on: boolean) => {
    clearTimeout(glideTimer);
    viewport?.classList.toggle('gliding', on);
    if (on) glideTimer = setTimeout(() => viewport?.classList.remove('gliding'), 320);
  };
  const fitAll = (animate: boolean) => {
    const m = picture();
    if (!m) return;
    const [w, h] = size();
    view.scale = Math.min(fitScale(), 1.5);
    view.tx = (w - m.w * view.scale) / 2;
    view.ty = (h - m.h * view.scale) / 2;
    glide(animate);
    apply();
  };
  const zoomAt = (x: number, y: number, factor: number, animate: boolean) => {
    const s = clamp(view.scale * factor, minScale(), MAX_SCALE);
    const mx = (x - view.tx) / view.scale;
    const my = (y - view.ty) / view.scale;
    view.tx = x - mx * s;
    view.ty = y - my * s;
    view.scale = s;
    glide(animate);
    apply();
  };
  const point = (e: At) => {
    const r = stage!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  /** Puts a spot (percent of the picture) in the middle, at this scale. */
  const look = (x: number, y: number, scale: number, animate = true) => {
    const m = picture();
    if (!m) return;
    const [w, h] = size();
    view.scale = clamp(scale, minScale(), MAX_SCALE);
    view.tx = w / 2 - (x / 100) * m.w * view.scale;
    view.ty = h / 2 - (y / 100) * m.h * view.scale;
    glide(animate);
    apply();
  };

  return {
    view,
    setStage(el: HTMLElement | null) {
      stage = el;
    },
    setViewport(el: HTMLElement | null) {
      viewport = el;
      apply();
    },
    /** Told of every change of the view. */
    onView(fn: (() => void) | null) {
      watching = fn;
    },
    fitScale,
    minScale,
    apply,
    glide,
    fitAll,
    refit: () => requestAnimationFrame(() => fitAll(false)),
    zoomAt,
    zoomMid(factor: number) {
      const [w, h] = size();
      zoomAt(w / 2, h / 2, factor, true);
    },
    point,
    /** Client coords → percentages of the picture. */
    toPercent(e: At) {
      const m = picture()!;
      const s = point(e);
      return {
        x: clamp(((s.x - view.tx) / view.scale / m.w) * 100, 0, 100),
        y: clamp(((s.y - view.ty) / view.scale / m.h) * 100, 0, 100),
      };
    },
    /** A pin picked from a list: in the middle, close enough to read. */
    centerOn(p: { x: number; y: number }) {
      look(p.x, p.y, Math.max(view.scale, Math.min(1, fitScale() * 2.2)));
    },
    /** The middle of what is on screen, and how far in (1 = the whole map fits). */
    middle() {
      const m = picture();
      const [w, h] = size();
      if (!m) return { x: 50, y: 50, z: 1 };
      return {
        x: clamp(((w / 2 - view.tx) / view.scale / m.w) * 100, 0, 100),
        y: clamp(((h / 2 - view.ty) / view.scale / m.h) * 100, 0, 100),
        z: view.scale / fitScale(),
      };
    },
    /** The same place as someone else's `middle()`, on this screen. */
    show(spot: { x: number; y: number; z: number }, animate = true) {
      look(spot.x, spot.y, fitScale() * spot.z, animate);
    },
    /** A spot someone points at: brought into view only when it isn't in it already. */
    reach(p: { x: number; y: number }) {
      const m = picture();
      if (!m) return;
      const [w, h] = size();
      const x = view.tx + (p.x / 100) * m.w * view.scale;
      const y = view.ty + (p.y / 100) * m.h * view.scale;
      if (x < 30 || y < 30 || x > w - 30 || y > h - 30) look(p.x, p.y, view.scale);
    },
  };
}

export interface Gestures {
  /** A press inside one of these is not the map's. */
  ignore: string;
  /** A wheel inside one of these scrolls it instead of zooming. */
  wheelIgnore: string;
  /** Whether there is a map to move. */
  has: () => boolean;
  /** Whether the window is open, for a refit when the screen changes shape. */
  open: () => boolean;
  /** A tap that never moved. True: it was used up (a pin placed), so it is no half of a double tap. */
  tap?: (e: PointerEvent) => boolean;
  /** A tap that wasn't the second of a double tap. */
  clear?: () => void;
  /** A finger resting on the map, or the right mouse button: what can be done at that spot. */
  hold?: (at: { clientX: number; clientY: number }) => void;
  /** The view was moved by hand. */
  moved?: () => void;
  /** Fits the map after the screen changed shape, in place of showing all of it. */
  fit?: () => void;
  /** While `on()`, one finger or the left button draws instead of dragging; two fingers still move the map. */
  paint?: {
    on: () => boolean;
    start: (e: PointerEvent) => void;
    move: (e: PointerEvent) => void;
    end: () => void;
    cancel: () => void;
    /** The pointer over the map, drawing or not; null when it leaves. */
    hover: (e: PointerEvent | null) => void;
  };
}

// One finger drags the map, two fingers pinch-zoom it around the point between them, a mouse wheel or trackpad pinch
// zooms at the cursor, and a double tap zooms in on the spot.
export function useStageGestures(ref: React.RefObject<HTMLElement | null>, stage: Stage, gestures: Gestures) {
  const latest = useRef(gestures);
  latest.current = gestures;
  useEffect(() => {
    const el = ref.current!;
    const g = () => latest.current;
    const { view } = stage;
    const ptrs = new Map<number, { x: number; y: number }>();
    let moved = false;
    let pan: { x: number; y: number; tx: number; ty: number } | null = null;
    let pinch: { d: number; mx: number; my: number; scale: number; tx: number; ty: number } | null = null;
    let painting: number | null = null;
    let lastTap = 0;
    let lastAt = { x: 0, y: 0 };
    let holdTimer: ReturnType<typeof setTimeout>;
    let mouse = false;
    let asked = false;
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
      if ((e.target as Element).closest(g().ignore) || !g().has()) return;
      if (!ptrs.size) {
        moved = asked = false;
        mouse = e.pointerType === 'mouse';
      }
      clearTimeout(holdTimer);
      ptrs.set(e.pointerId, stage.point(e));
      try {
        el.setPointerCapture(e.pointerId);
      } catch {}
      stage.glide(false);
      if (ptrs.size === 1) {
        if (g().paint?.on() && e.button === 0) {
          painting = e.pointerId;
          pan = pinch = null;
          g().paint!.start(e);
        } else {
          startPan();
          const at = { clientX: e.clientX, clientY: e.clientY };
          if (!mouse && g().hold)
            holdTimer = setTimeout(() => {
              // Lifting the finger is then no tap, and moving it no drag.
              moved = true;
              pan = null;
              g().hold?.(at);
            }, HOLD_MS);
        }
      } else if (ptrs.size === 2) {
        // A second finger means "move the map": whatever the first had begun to draw is dropped.
        if (painting != null) {
          painting = null;
          g().paint?.cancel();
        }
        pinch = { ...two(), scale: view.scale, tx: view.tx, ty: view.ty };
        pan = null;
        moved = true;
      }
    };
    const move = (e: PointerEvent) => {
      if (g().paint?.on()) g().paint!.hover(e);
      if (!ptrs.has(e.pointerId)) return;
      const p = stage.point(e);
      ptrs.set(e.pointerId, p);
      if (painting === e.pointerId) {
        g().paint?.move(e);
      } else if (pinch && ptrs.size >= 2) {
        const t = two();
        const scale = clamp((pinch.scale * t.d) / pinch.d, stage.minScale(), MAX_SCALE);
        // The map point that was between the fingers when the pinch began stays between them.
        view.tx = t.mx - ((pinch.mx - pinch.tx) / pinch.scale) * scale;
        view.ty = t.my - ((pinch.my - pinch.ty) / pinch.scale) * scale;
        view.scale = scale;
        stage.apply();
        g().moved?.();
      } else if (pan) {
        const dx = p.x - pan.x;
        const dy = p.y - pan.y;
        if (!moved && Math.hypot(dx, dy) > DRAG_THRESHOLD) {
          moved = true;
          clearTimeout(holdTimer);
        }
        if (moved) {
          view.tx = pan.tx + dx;
          view.ty = pan.ty + dy;
          stage.apply();
          g().moved?.();
        }
      }
    };
    const up = (e: PointerEvent) => {
      if (!ptrs.delete(e.pointerId)) return;
      clearTimeout(holdTimer);
      try {
        el.releasePointerCapture(e.pointerId);
      } catch {}
      if (painting === e.pointerId) {
        painting = null;
        if (e.type === 'pointercancel') g().paint?.cancel();
        else g().paint?.end();
        return;
      }
      if (ptrs.size === 1) {
        startPan(); // one finger of a pinch lifted: carry on dragging
        return;
      }
      if (ptrs.size) return;
      pan = pinch = null;
      if (moved || e.type === 'pointercancel' || !g().has()) return;
      // Where a right click asks for its menu on the way down (a Mac), it opens on the way up, unless it was a drag.
      if (asked) {
        g().hold?.(e);
        return;
      }
      if (e.button !== 0) return;
      if (g().tap?.(e)) return;
      const now = Date.now();
      const s = stage.point(e);
      if (now - lastTap < 320 && Math.hypot(s.x - lastAt.x, s.y - lastAt.y) < 40) {
        lastTap = 0;
        stage.zoomAt(s.x, s.y, 2, true);
        g().moved?.();
        return;
      }
      lastTap = now;
      lastAt = s;
      g().clear?.();
    };
    const leave = () => g().paint?.hover(null);
    const wheel = (e: WheelEvent) => {
      if (!g().has() || (e.target as Element).closest(g().wheelIgnore)) return;
      e.preventDefault();
      const s = stage.point(e);
      // A trackpad pinch arrives as a ctrl+wheel with small deltas; a mouse wheel in big steps.
      stage.zoomAt(s.x, s.y, e.ctrlKey ? Math.exp(-e.deltaY / 100) : e.deltaY < 0 ? 1.15 : 1 / 1.15, false);
      g().moved?.();
    };
    const stop = (e: Event) => e.preventDefault(); // Safari's own page-zoom gesture would fight the pinch
    // Right-dragging moves the map while drawing; a right click that didn't move opens the map's own menu.
    const menu = (e: MouseEvent) => {
      if (!g().hold || !g().has() || (e.target as Element).closest(g().ignore)) return;
      e.preventDefault();
      if (!mouse || moved) return;
      if (ptrs.size) asked = true;
      else g().hold?.(e);
    };
    // Turning the tablet changes the stage's shape; keep the whole map in view.
    const resize = () => {
      if (!g().open()) return;
      if (g().fit) g().fit!();
      else stage.fitAll(false);
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', leave);
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('gesturestart', stop);
    el.addEventListener('gesturechange', stop);
    el.addEventListener('contextmenu', menu);
    window.addEventListener('resize', resize);
    return () => {
      clearTimeout(holdTimer);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('pointerleave', leave);
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('gesturestart', stop);
      el.removeEventListener('gesturechange', stop);
      el.removeEventListener('contextmenu', menu);
      window.removeEventListener('resize', resize);
    };
  }, [ref, stage]);
}
