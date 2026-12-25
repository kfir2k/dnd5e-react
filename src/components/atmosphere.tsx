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
  petals: { n: 30, r: [4, 8], colors: ['#f7b9c9', '#fbdbe4', '#ea93ab'] },
  bubbles: { n: 34, r: [2, 9], colors: ['#ffffff'] },
  rain: { n: 130, r: [10, 26], colors: ['#a9c8f2'] },
  sand: { n: 70, r: [0.6, 1.8], colors: ['#ffd874', '#fff0c0'], glow: true },
  aurora: { n: 0, r: [0, 0], colors: ['#5cf0a4', '#46d8e0', '#e660c8'] },
  glints: { n: 34, r: [3, 9], colors: ['#ffe28a'] },
  butterflies: { n: 13, r: [6, 11], colors: ['#f59ab5', '#f7c873', '#9fb6f0', '#ffffff'] },
  steam: { n: 13, r: [34, 80], colors: ['#ffe9c4', '#e8c088'] },
  gulls: { n: 5, r: [8, 15], colors: ['#fff3dc'] },
  code: { n: 20, r: [13, 19], colors: ['#2bff88'] },
  grid: { n: 0, r: [0, 0], colors: ['#ff8be8'] },
  pixels: { n: 34, r: [1, 2.4], colors: ['#ffffff', '#ffcd75', '#73eff7'] },
};

const SIGNS = '01アイウエオカキクケコサシスセソ<>{}/#$%&*+=ABCDEF';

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

/** One fold of the northern lights: bright along its lower hem, gone at the top. */
function curtain(color: string) {
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = 256;
  const g = c.getContext('2d')!;
  const f = g.createLinearGradient(0, 0, 0, 256);
  f.addColorStop(0, `${color}00`);
  f.addColorStop(0.72, `${color}88`);
  f.addColorStop(0.93, color);
  f.addColorStop(1, `${color}00`);
  g.fillStyle = f;
  g.fillRect(0, 0, 1, 256);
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

function run(canvas: HTMLCanvasElement, air: Air, colors?: string[]) {
  const g = canvas.getContext('2d')!;
  const kind = { ...KIND[air], ...(colors && { colors }) };
  const lights = kind.colors.map(c => sprite(c, kind.glow ? 1 : 0.4));
  const wheels = WHEELS.map(w => wheel(w.teeth, w.r));
  const folds = air === 'aurora' ? kind.colors.map(curtain) : [];
  let w = 0;
  let h = 0;
  let specks: Speck[] = [];
  let comet = { t: -1, x: 0, y: 0 };
  /** Lightning far off: a single soft flash, never two close together. */
  let bolt = { t: -1, wait: 9 };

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
    if (air === 'gears' || air === 'steam') {
      const metal = air === 'gears' ? kind.colors : ['#f0bd5c', '#c98a3a'];
      g.lineWidth = 1.5;
      WHEELS.forEach((o, i) => {
        // where the place has wheels of its own, only the one in the far corner turns
        if (air === 'steam' && i < 2) return;
        g.save();
        g.translate(o.x * w + (o.dx || 0), o.y * h + (o.dy || 0));
        g.rotate((o.dir * t * 1.4) / o.teeth);
        g.globalAlpha = 0.34;
        g.strokeStyle = metal[o.c];
        g.stroke(wheels[i]);
        g.restore();
      });
      if (air === 'gears') return;
    }
    if (air === 'aurora') {
      const STEP = 10;
      folds.forEach((f, k) => {
        for (let x = -STEP; x < w + STEP; x += STEP) {
          const u = x / 260 + k * 2.1;
          const sway = Math.sin(u + t * 0.16 * (k + 1)) + 0.5 * Math.sin(u * 2.3 - t * 0.22);
          const tall = h * (0.24 + 0.06 * Math.sin(u * 1.7 + t * 0.3));
          const hem = h * (0.34 + k * 0.05) + sway * h * 0.05;
          g.globalAlpha = 0.17 * (1 + 0.55 * Math.sin(u * 5.1 + t * 0.9) + 0.35 * Math.sin(u * 1.1 - t * 0.35));
          g.drawImage(f, x, hem - tall, STEP + 1, tall);
        }
      });
      g.globalAlpha = 1;
      return;
    }
    if (air === 'grid') {
      // the lines of the floor come on, out of a horizon that stands where sceneryStyles.tsx drew it
      const y0 = h - 260 * Math.max(w / 1600, h / 900);
      g.strokeStyle = kind.colors[0];
      for (let i = 0; i < 12; i++) {
        const z = 1 + (i + 1 - ((t * 0.55) % 1)) * 0.75;
        g.globalAlpha = Math.min(0.75, 1.5 / z);
        g.lineWidth = Math.max(0.8, 3.4 / z);
        g.beginPath();
        g.moveTo(0, y0 + (h - y0) / z ** 1.25);
        g.lineTo(w, y0 + (h - y0) / z ** 1.25);
        g.stroke();
      }
      g.globalAlpha = 1;
      return;
    }
    if (air === 'rain') {
      if (bolt.t < 0) {
        bolt.wait -= dt;
        if (bolt.wait < 0) bolt = { t: 0, wait: rnd(14, 34) };
      } else {
        g.globalAlpha = 0.2 * Math.max(0, 1 - bolt.t / 0.9);
        g.fillStyle = '#cfe2ff';
        g.fillRect(0, 0, w, h);
        bolt.t = bolt.t > 0.9 ? -1 : bolt.t + dt;
      }
      g.strokeStyle = kind.colors[0];
      g.lineWidth = 1.1;
      g.globalAlpha = 0.34;
      g.beginPath();
      for (const s of specks) {
        s.y += dt * 820 * s.v;
        s.x -= dt * 190 * s.v;
        if (s.y > h + 30) {
          s.y = -30;
          s.x = rnd(0, w * 1.25);
        }
        g.moveTo(s.x, s.y);
        g.lineTo(s.x + s.r * 0.23, s.y - s.r);
      }
      g.stroke();
      g.globalAlpha = 1;
      return;
    }
    for (const s of specks) {
      const wave = Math.sin(t * 0.7 * s.v + s.p);
      if (air === 'code') {
        // a column of signs: the first is white, the rest fade behind it, and now and then one changes
        s.y += dt * 70 * s.v;
        const step = s.r + 3;
        const x = Math.round(s.x / 20) * 20;
        const row = Math.floor(s.y / step);
        g.font = `700 ${Math.round(s.r)}px ui-monospace, Consolas, monospace`;
        for (let k = 0; k < 13; k++) {
          const c = Math.abs(Math.sin((row - k) * 12.9 + s.p * 78.2 + Math.floor(t * 0.7 * s.v + k * 0.37)));
          g.globalAlpha = 0.6 * (1 - k / 13);
          g.fillStyle = k ? kind.colors[0] : '#fff';
          g.fillText(SIGNS[Math.floor(c * 997) % SIGNS.length], x, (row - k) * step);
        }
        if (s.y > h + 13 * step) s.x = rnd(0, w);
        else continue;
      } else if (air === 'pixels') {
        s.y -= dt * 10 * s.v;
        const q = Math.round(s.r) * 3;
        g.globalAlpha = Math.max(0, Math.round(1.5 + 1.5 * Math.sin(t * 1.6 * s.v + s.p))) / 3;
        g.fillStyle = kind.colors[s.c];
        g.fillRect(Math.round(s.x / 6) * 6, Math.round(s.y / 6) * 6, q, q);
      } else if (air === 'embers') {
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
      } else if (air === 'petals') {
        s.y += dt * 30 * s.v;
        s.x += dt * (18 + wave * 26);
        // turning over as it falls: now its face, now its edge
        g.save();
        g.translate(s.x, s.y);
        g.rotate(s.p + t * 0.6 * s.v);
        g.scale(1, 0.25 + 0.75 * Math.abs(Math.sin(t * 0.9 * s.v + s.p)));
        g.globalAlpha = 0.9;
        g.fillStyle = kind.colors[s.c];
        g.beginPath();
        g.moveTo(-s.r, 0);
        g.quadraticCurveTo(-s.r * 0.2, -s.r * 0.95, s.r, -s.r * 0.22);
        g.lineTo(s.r * 0.72, 0);
        g.lineTo(s.r, s.r * 0.22);
        g.quadraticCurveTo(-s.r * 0.2, s.r * 0.95, -s.r, 0);
        g.fill();
        g.restore();
      } else if (air === 'butterflies') {
        s.x += dt * (26 * Math.cos(t * 0.31 * s.v + s.p) + 9);
        s.y += dt * (18 * Math.sin(t * 0.47 * s.v + s.p * 2) + 26 * Math.sin(t * 5.2 * s.v + s.p));
        g.save();
        g.translate(s.x, s.y);
        g.rotate(0.5 * Math.sin(t * 0.31 * s.v + s.p));
        g.globalAlpha = 0.92;
        g.fillStyle = kind.colors[s.c];
        // The wings close and open: each side is squeezed towards the body.
        const open = 0.25 + 0.75 * Math.abs(Math.sin(t * 7 * s.v + s.p));
        for (const k of [-open, open]) {
          g.beginPath();
          g.moveTo(0, 0);
          g.bezierCurveTo(k * s.r * 0.5, -s.r * 1.3, k * s.r * 1.5, -s.r * 1.1, k * s.r * 1.1, -s.r * 0.2);
          g.bezierCurveTo(k * s.r * 1.2, s.r * 0.5, k * s.r * 0.6, s.r, 0, s.r * 0.3);
          g.fill();
        }
        g.fillStyle = '#4a3a44';
        g.fillRect(-0.8, -s.r * 0.5, 1.6, s.r);
        g.restore();
      } else if (air === 'bubbles') {
        s.y -= dt * (14 + s.r * 5) * s.v;
        s.x += dt * wave * 14;
        g.strokeStyle = g.fillStyle = '#fff';
        g.lineWidth = 1.3;
        g.globalAlpha = 0.75;
        g.beginPath();
        g.arc(s.x, s.y, s.r, 0, TAU);
        g.stroke();
        g.beginPath();
        g.arc(s.x - s.r * 0.36, s.y - s.r * 0.36, s.r * 0.24, 0, TAU);
        g.fill();
      } else if (air === 'sand') {
        s.x += dt * 46 * s.v;
        s.y += dt * wave * 9;
        // thickest near the ground, where the wind picks it up
        stamp(s, s.x, h * (1 - 0.75 * (1 - s.y / h) ** 1.6), s.r * 4, 0.5 + 0.4 * wave);
      } else if (air === 'glints') {
        // It stands still and catches the light for a moment.
        const k = Math.max(0, Math.sin(t * 0.8 * s.v + s.p)) ** 8;
        if (k < 0.02) continue;
        const [y, r] = [h * (0.5 + (0.5 * s.y) / h), s.r * (0.5 + k)];
        g.globalAlpha = k;
        g.fillStyle = kind.colors[0];
        g.beginPath();
        for (let i = 0; i < 8; i++) {
          const q = i % 2 ? r * 0.14 : r;
          g.lineTo(s.x + Math.cos((i * TAU) / 8) * q, y + Math.sin((i * TAU) / 8) * q);
        }
        g.fill();
      } else if (air === 'steam') {
        // out of a chimney small and thick, and gone before it gets anywhere
        const up = 1 - s.y / h;
        s.y -= dt * 30 * s.v;
        s.x += dt * (10 + wave * 14) * (0.3 + up);
        stamp(s, s.x, s.y, s.r * (0.6 + 2.2 * up), 0.26 * Math.min(1, 5 * up) * Math.max(0, 1 - up * 1.15));
      } else if (air === 'gulls') {
        s.x += dt * 26 * s.v;
        const y = h * (0.05 + 0.5 * (s.y / h)) + wave * 14;
        // a few beats, then a long glide
        const beat = Math.sin(t * 6 * s.v + s.p) * Math.max(0, Math.sin(t * 0.5 * s.v + s.p));
        g.strokeStyle = kind.colors[0];
        g.lineWidth = 2;
        g.lineCap = 'round';
        g.globalAlpha = 0.8;
        g.beginPath();
        g.moveTo(s.x - s.r * 1.5, y - s.r * (0.1 + 0.5 * beat));
        g.quadraticCurveTo(s.x - s.r * 0.6, y - s.r * (0.55 + 0.4 * beat), s.x, y);
        g.quadraticCurveTo(
          s.x + s.r * 0.6,
          y - s.r * (0.55 + 0.4 * beat),
          s.x + s.r * 1.5,
          y - s.r * (0.1 + 0.5 * beat),
        );
        g.stroke();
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
  const { id, air: own, airColors } = theme();
  const air = LOOK.motion ? own : undefined;
  useEffect(() => {
    if (air && ref.current) return run(ref.current, air, airColors);
  }, [id, air]);
  return air ? <canvas ref={ref} key={id} className="atmosphere" aria-hidden="true" /> : null;
});
