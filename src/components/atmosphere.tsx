import { observer } from 'mobx-react-lite';
import { useEffect, useRef } from 'react';
import { LOOK, theme } from '../app/look';
import type { Air } from '../app/themes';

// ---------- What drifts behind the page ----------
// One small canvas under everything, drawn 30 times a second at most and only while somebody can see it: it stops with the
// tab in the background, and with "reduce motion" on it is a single still picture. A few dozen specks, no blur filters:
// each kind is drawn once into a sprite and stamped, so a tablet barely notices.

interface Speck {
  x: number;
  y: number;
  r: number;
  /** Its own phase and pace, so nothing moves in step. */
  p: number;
  v: number;
  c: number;
}
const TAU = Math.PI * 2;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** How many per million pixels, how big, and the colours of each kind. */
const KIND: Record<Air, { n: number; r: [number, number]; colors: string[]; glow?: boolean }> = {
  dust: { n: 26, r: [0.8, 2], colors: ['#8a5f12', '#b5862c'] },
  snow: { n: 60, r: [1, 3.2], colors: ['#ffffff'] },
  embers: { n: 46, r: [0.8, 2.4], colors: ['#ff7a1f', '#ffb04a', '#ff4a14'], glow: true },
  fireflies: { n: 20, r: [1.2, 2.4], colors: ['#e4f26a', '#a8f08a'], glow: true },
  stars: { n: 120, r: [0.4, 1.5], colors: ['#ffffff', '#cfd4ff', '#f3c9ff'] },
  spores: { n: 34, r: [0.9, 2.6], colors: ['#54e0c3', '#9a6bff', '#7fd4ff'], glow: true },
  mist: { n: 7, r: [150, 300], colors: ['#8f1f3f', '#5a2140'] },
  gears: { n: 0, r: [0, 0], colors: ['#c98a58', '#4f9c86'] },
};

/** A soft round light, drawn once. */
function sprite(color: string, halo: number) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const f = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  f.addColorStop(0, halo > 0.5 ? '#fff' : color);
  f.addColorStop(Math.max(0.06, 0.24 * halo), color);
  f.addColorStop(1, `${color}00`);
  g.fillStyle = f;
  g.fillRect(0, 0, 64, 64);
  return c;
}

/** The outline of a toothed wheel around 0,0. */
function wheel(teeth: number, r: number) {
  const p = new Path2D();
  const step = TAU / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    p.arc(0, 0, r * 0.88, a, a + step * 0.42);
    p.arc(0, 0, r, a + step * 0.52, a + step * 0.9);
  }
  p.closePath();
  p.moveTo(r * 0.62, 0);
  p.arc(0, 0, r * 0.62, 0, TAU);
  p.moveTo(r * 0.18, 0);
  p.arc(0, 0, r * 0.18, 0, TAU);
  for (let i = 0; i < 6; i++) {
    const a = (i * TAU) / 6;
    p.moveTo(Math.cos(a) * r * 0.18, Math.sin(a) * r * 0.18);
    p.lineTo(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62);
  }
  return p;
}
// Meshed: each turns against its neighbour, as fast as its teeth ask.
const WHEELS = [
  { x: 0.97, y: 0.96, r: 210, teeth: 28, dir: 1, c: 0 },
  { x: 0.97, y: 0.96, r: 120, teeth: 16, dir: -1, c: 1, dx: -262, dy: -197 },
  { x: 0.03, y: 0.04, r: 170, teeth: 22, dir: 1, c: 1 },
];

function run(canvas: HTMLCanvasElement, air: Air) {
  const g = canvas.getContext('2d')!;
  const kind = KIND[air];
  const lights = kind.colors.map(c => sprite(c, kind.glow ? 1 : 0.4));
  const wheels = WHEELS.map(w => wheel(w.teeth, w.r));
  let w = 0;
  let h = 0;
  let specks: Speck[] = [];
  let comet = { t: -1, x: 0, y: 0 };

  const size = () => {
    const dpr = Math.min(1.5, devicePixelRatio || 1);
    w = innerWidth;
    h = innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.max(air === 'mist' ? 5 : 0, Math.round((kind.n * w * h) / 1e6));
    specks = Array.from({ length: n }, () => ({
      x: rnd(0, w),
      y: rnd(0, h),
      r: rnd(...kind.r),
      p: rnd(0, TAU),
      v: rnd(0.5, 1.4),
      c: Math.floor(rnd(0, lights.length)),
    }));
  };
  const stamp = (s: Speck, x: number, y: number, size: number, alpha: number) => {
    g.globalAlpha = Math.max(0, Math.min(1, alpha));
    g.drawImage(lights[s.c], x - size, y - size, size * 2, size * 2);
  };

  const draw = (t: number, dt: number) => {
    g.clearRect(0, 0, w, h);
    if (air === 'gears') {
      g.lineWidth = 1.5;
      WHEELS.forEach((o, i) => {
        g.save();
        g.translate(o.x * w + (o.dx || 0), o.y * h + (o.dy || 0));
        g.rotate((o.dir * t * 1.4) / o.teeth);
        g.globalAlpha = 0.34;
        g.strokeStyle = kind.colors[o.c];
        g.stroke(wheels[i]);
        g.restore();
      });
      return;
    }
    for (const s of specks) {
      const wave = Math.sin(t * 0.7 * s.v + s.p);
      if (air === 'embers') {
        s.y -= dt * 34 * s.v;
        s.x += dt * wave * 16;
        // brightest near the fire, gone before the top
        stamp(s, s.x, s.y, s.r * 5, (0.25 + 0.75 * (s.y / h)) * (0.65 + 0.35 * Math.sin(t * 9 * s.v + s.p)));
      } else if (air === 'snow') {
        s.y += dt * 26 * s.v * (s.r / 2);
        s.x += dt * (wave * 12 + 8);
        stamp(s, s.x, s.y, s.r * 2, 0.95);
      } else if (air === 'dust') {
        s.y -= dt * 5 * s.v;
        s.x += dt * wave * 6;
        stamp(s, s.x, s.y, s.r * 2.2, 0.3 + 0.25 * wave);
      } else if (air === 'fireflies') {
        s.x += dt * 22 * Math.cos(t * 0.5 * s.v + s.p);
        s.y += dt * 16 * Math.sin(t * 0.8 * s.v + s.p * 2);
        stamp(s, s.x, s.y, s.r * 8, Math.sin(t * 1.1 * s.v + s.p) ** 3);
      } else if (air === 'spores') {
        s.y -= dt * 9 * s.v;
        s.x += dt * wave * 9;
        stamp(s, s.x, s.y, s.r * 6, 0.45 + 0.35 * wave);
      } else if (air === 'stars') {
        stamp(s, s.x, s.y, s.r * 2.4, 0.55 + 0.45 * Math.sin(t * s.v * 1.3 + s.p));
      } else {
        s.x += dt * 12 * s.v;
        stamp(s, s.x, h * 0.82 + Math.sin(s.p) * h * 0.2, s.r * 1.6, 0.3 + 0.08 * wave);
      }
      const m = air === 'mist' ? s.r * 1.6 : 20;
      if (s.y < -m) s.y = h + m;
      else if (s.y > h + m) s.y = -m;
      if (s.x > w + m) s.x = -m;
      else if (s.x < -m) s.x = w + m;
    }
    if (air === 'stars') {
      // Now and then one falls.
      if (comet.t < 0 && Math.random() < dt / 14) comet = { t: 0, x: rnd(0.1, 0.8) * w, y: rnd(0, 0.35) * h };
      if (comet.t >= 0) {
        comet.t += dt;
        const k = comet.t / 0.9;
        const [x, y] = [comet.x + k * 300, comet.y + k * 130];
        const tail = g.createLinearGradient(x, y, x - 90, y - 39);
        tail.addColorStop(0, '#fff');
        tail.addColorStop(1, '#ffffff00');
        g.globalAlpha = Math.max(0, Math.sin(Math.min(1, k) * Math.PI));
        g.strokeStyle = tail;
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x - 90, y - 39);
        g.stroke();
        if (k >= 1) comet.t = -1;
      }
    }
    g.globalAlpha = 1;
  };

  let id = 0;
  let last = 0;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const tick = (now: number) => {
    id = requestAnimationFrame(tick);
    if (now - last < 32) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    draw(now / 1000, dt);
  };
  const go = () => {
    cancelAnimationFrame(id);
    if (still.matches) draw(2, 0);
    else if (!document.hidden) id = requestAnimationFrame(tick);
  };
  const resize = () => {
    size();
    go();
  };
  resize();
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', go);
  still.addEventListener('change', go);
  return () => {
    cancelAnimationFrame(id);
    window.removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', go);
    still.removeEventListener('change', go);
  };
}

export const Atmosphere = observer(() => {
  const ref = useRef<HTMLCanvasElement>(null);
  const air = LOOK.motion ? theme().air : undefined;
  useEffect(() => {
    if (air && ref.current) return run(ref.current, air);
  }, [air]);
  return air ? <canvas ref={ref} key={air} className="atmosphere" aria-hidden="true" /> : null;
});
