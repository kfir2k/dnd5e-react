import { wizTint } from './state';
export function wizCarTransform(o: number) {
  const a = Math.abs(o),
    s = Math.sign(o);
  const narrow = innerWidth < 640;
  const gap = narrow ? 112 : 172;
  const x = o * gap + s * Math.min(a, 1) * (narrow ? 14 : 26);
  const z = a === 0 ? 70 : -(80 + a * 80);
  const ry = a === 0 ? 0 : -s * Math.min(26 + a * 6, 50);
  const sc = a === 0 ? 1 : Math.max(0.68, 0.9 - a * 0.06);
  return `translate(-50%,-50%) translate3d(${x.toFixed(1)}px,0,${z}px) rotateY(${ry}deg) scale(${sc.toFixed(3)})`;
}
/* ============ 3D tilt: any .wiz-tilt element leans toward the pointer, with a moving glare ============ */
export function wizReduced() {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}
export function wizTiltInit(root: HTMLElement) {
  if (wizReduced()) return;
  let raf = 0;
  let pending: { el: HTMLElement; x: number; y: number } | null = null;
  const apply = () => {
    raf = 0;
    if (!pending) return;
    const { el, x, y } = pending;
    pending = null;
    el.style.setProperty('--rx', ((0.5 - y) * 14).toFixed(2) + 'deg');
    el.style.setProperty('--ry', ((x - 0.5) * 16).toFixed(2) + 'deg');
    el.style.setProperty('--gx', (x * 100).toFixed(1) + '%');
    el.style.setProperty('--gy', (y * 100).toFixed(1) + '%');
    el.classList.add('tilting');
  };
  root.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    const el = (e.target as Element).closest<HTMLElement>('.wiz-tilt');
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    pending = {
      el,
      x: (e.clientX - r.left) / r.width,
      y: (e.clientY - r.top) / r.height,
    };
    if (!raf) raf = requestAnimationFrame(apply);
  });
  root.addEventListener('pointerout', e => {
    const el = (e.target as Element).closest<HTMLElement>('.wiz-tilt');
    if (!el) return;
    if (e.relatedTarget && el.contains(e.relatedTarget as Node)) return;
    ['--rx', '--ry', '--gx', '--gy'].forEach(p => el.style.removeProperty(p));
    el.classList.remove('tilting');
  });
}
/* ============ pointer parallax: the whole stage leans with the mouse / device tilt ============ */
export const WIZ_PAR = {
  tx: 0,
  ty: 0,
  x: 0,
  y: 0,
  raf: 0,
  lastMouse: 0,
  wired: false,
  orientAsked: false,
};
export function wizParallaxTarget(x: number, y: number) {
  WIZ_PAR.tx = Math.max(-1, Math.min(1, x));
  WIZ_PAR.ty = Math.max(-1, Math.min(1, y));
  if (!WIZ_PAR.raf) WIZ_PAR.raf = requestAnimationFrame(wizParallaxTick);
}
export function wizParallaxTick() {
  WIZ_PAR.raf = 0;
  const shell = document.getElementById('wizShell');
  if (!shell || !shell.classList.contains('open')) return;
  WIZ_PAR.x += (WIZ_PAR.tx - WIZ_PAR.x) * 0.08;
  WIZ_PAR.y += (WIZ_PAR.ty - WIZ_PAR.y) * 0.08;
  shell.style.setProperty('--px', WIZ_PAR.x.toFixed(4));
  shell.style.setProperty('--py', WIZ_PAR.y.toFixed(4));
  if (Math.abs(WIZ_PAR.tx - WIZ_PAR.x) > 0.002 || Math.abs(WIZ_PAR.ty - WIZ_PAR.y) > 0.002)
    WIZ_PAR.raf = requestAnimationFrame(wizParallaxTick);
}
export function wizWireParallax() {
  if (WIZ_PAR.wired) return;
  WIZ_PAR.wired = true;
  const shell = document.getElementById('wizShell');
  if (!shell) return;
  shell.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch' || wizReduced()) return;
    WIZ_PAR.lastMouse = performance.now();
    wizParallaxTarget((e.clientX / innerWidth - 0.5) * 2, (e.clientY / innerHeight - 0.5) * 2);
  });
  const onOrient = (e: any) => {
    if (wizReduced() || !shell.classList.contains('open')) return;
    if (performance.now() - WIZ_PAR.lastMouse < 2000) return; // a mouse is driving; ignore the gyro
    if (e.gamma == null || e.beta == null) return;
    const landscape = innerWidth > innerHeight;
    const gx = landscape ? e.beta : e.gamma,
      gy = landscape ? -e.gamma : e.beta - 40;
    wizParallaxTarget(gx / 28, gy / 28);
  };
  // iOS asks for permission from a user gesture; everywhere else the event just works.
  shell.addEventListener(
    'pointerdown',
    () => {
      if (WIZ_PAR.orientAsked) return;
      WIZ_PAR.orientAsked = true;
      if (
        typeof DeviceOrientationEvent !== 'undefined' &&
        typeof (DeviceOrientationEvent as any).requestPermission === 'function'
      ) {
        (DeviceOrientationEvent as any)
          .requestPermission()
          .then((st: string) => {
            if (st === 'granted') addEventListener('deviceorientation', onOrient);
          })
          .catch(() => {});
      }
    },
    {
      once: false,
    },
  );
  if (
    typeof DeviceOrientationEvent !== 'undefined' &&
    typeof (DeviceOrientationEvent as any).requestPermission !== 'function'
  ) {
    addEventListener('deviceorientation', onOrient);
  }
}
/* ============ the d20: a real projected icosahedron on canvas, lit in the class colour ============ */
export const WIZ_D20: any = {
  canvas: null,
  ctx: null,
  rx: 0.6,
  ry: 0.2,
  rz: 0,
  vx: 0.0035,
  vy: 0.006,
  vz: 0.0012,
  burst: 0,
  burstT: 0,
  raf: 0,
  glow: 0,
};
export const WIZ_ICO = (() => {
  const t = (1 + Math.sqrt(5)) / 2;
  const V = [
    [-1, t, 0],
    [1, t, 0],
    [-1, -t, 0],
    [1, -t, 0],
    [0, -1, t],
    [0, 1, t],
    [0, -1, -t],
    [0, 1, -t],
    [t, 0, -1],
    [t, 0, 1],
    [-t, 0, -1],
    [-t, 0, 1],
  ].map(v => {
    const l = Math.hypot(...v);
    return v.map(c => c / l);
  });
  const F = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ];
  // Opposite faces on a real d20 sum to 21; this numbering keeps that property.
  const N = [20, 8, 14, 2, 12, 10, 16, 6, 18, 4, 1, 13, 7, 19, 9, 11, 5, 15, 3, 17];
  return {
    V,
    F,
    N,
  };
})();
export function wizHexRgb(hex: string) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '');
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [201, 162, 39];
}
export function wizD20Start(canvas: HTMLCanvasElement) {
  const dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = 260 * dpr;
  canvas.height = 260 * dpr;
  WIZ_D20.canvas = canvas;
  WIZ_D20.ctx = canvas.getContext('2d');
  WIZ_D20.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!WIZ_D20.raf) WIZ_D20.raf = requestAnimationFrame(wizD20Frame);
  if (wizReduced()) wizD20Draw();
}
export function wizD20Kick(dir: any) {
  WIZ_D20.vy += dir * 0.02;
  WIZ_D20.vx += dir * 0.008;
  WIZ_D20.glow = 1;
}
export function wizD20Spin(ms: any) {
  WIZ_D20.burst = performance.now() + ms;
  WIZ_D20.burstT = ms;
  WIZ_D20.glow = 1;
}
export function wizD20Frame(now: any) {
  WIZ_D20.raf = 0;
  const c = WIZ_D20.canvas;
  if (!c || !c.isConnected) {
    WIZ_D20.canvas = null;
    return;
  }
  if (wizReduced()) {
    return;
  }
  const par = WIZ_PAR;
  let sx = 1;
  if (WIZ_D20.burst) {
    const left = WIZ_D20.burst - now;
    if (left <= 0) {
      WIZ_D20.burst = 0;
    } else {
      const p = left / WIZ_D20.burstT;
      sx = 1 + p * p * 22;
    }
  }
  WIZ_D20.rx += WIZ_D20.vx * sx + par.y * 0.004;
  WIZ_D20.ry += WIZ_D20.vy * sx + par.x * 0.006;
  WIZ_D20.rz += WIZ_D20.vz * sx;
  WIZ_D20.vx += (0.0035 - WIZ_D20.vx) * 0.03;
  WIZ_D20.vy += (0.006 - WIZ_D20.vy) * 0.03;
  WIZ_D20.glow *= 0.94;
  wizD20Draw();
  WIZ_D20.raf = requestAnimationFrame(wizD20Frame);
}
export function wizD20Draw() {
  const ctx = WIZ_D20.ctx;
  if (!ctx) return;
  const S = 260,
    cx = S / 2,
    cy = S / 2,
    R = 88,
    f = 4.2;
  const tint = wizHexRgb(wizTint());
  const { rx, ry, rz } = WIZ_D20;
  const cxr = Math.cos(rx),
    sxr = Math.sin(rx),
    cyr = Math.cos(ry),
    syr = Math.sin(ry),
    czr = Math.cos(rz),
    szr = Math.sin(rz);
  const rot = ([x, y, z]: number[]) => {
    const y1 = y * cxr - z * sxr,
      z1 = y * sxr + z * cxr; // X
    const x2 = x * cyr + z1 * syr,
      z2 = -x * syr + z1 * cyr; // Y
    const x3 = x2 * czr - y1 * szr,
      y3 = x2 * szr + y1 * czr; // Z
    return [x3, y3, z2];
  };
  const P = WIZ_ICO.V.map(rot);
  const proj = ([x, y, z]: number[]) => {
    const k = f / (f - z);
    return [cx + x * R * k, cy - y * R * k, k];
  };
  const light = [-0.45, 0.65, 0.62];
  const ll = Math.hypot(...light);
  light.forEach((v, i) => (light[i] = v / ll));
  const faces = WIZ_ICO.F.map((fi, i) => {
    const a = P[fi[0]],
      b = P[fi[1]],
      c = P[fi[2]];
    const cen = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    let n = [
      (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
      (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
      (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
    ];
    const nl = Math.hypot(...n) || 1;
    n = n.map(v => v / nl);
    if (n[0] * cen[0] + n[1] * cen[1] + n[2] * cen[2] < 0) n = n.map(v => -v);
    return {
      i,
      a,
      b,
      c,
      cen,
      n,
      z: cen[2],
    };
  }).sort((p, q) => p.z - q.z);
  ctx.clearRect(0, 0, S, S);
  // soft glow behind the die
  const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, 125);
  g.addColorStop(0, `rgba(${tint[0]},${tint[1]},${tint[2]},${(0.22 + WIZ_D20.glow * 0.35).toFixed(3)})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  ctx.font = '700 15px Cinzel, Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  faces.forEach(fc => {
    const front = fc.n[2] > 0;
    const [ax, ay] = proj(fc.a),
      [bx, by] = proj(fc.b),
      [cx2, cy2] = proj(fc.c);
    const lam = Math.max(0, fc.n[0] * light[0] + fc.n[1] * light[1] + fc.n[2] * light[2]);
    const spec = lam ** 14;
    const sh = front ? 0.18 + lam * 0.62 : 0.08;
    const r = Math.round(tint[0] * sh + 255 * spec * 0.5),
      gg = Math.round(tint[1] * sh + 255 * spec * 0.5),
      b = Math.round(tint[2] * sh + 255 * spec * 0.5);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.lineTo(cx2, cy2);
    ctx.closePath();
    ctx.fillStyle = `rgb(${Math.min(255, r)},${Math.min(255, gg)},${Math.min(255, b)})`;
    ctx.fill();
    ctx.strokeStyle = front ? 'rgba(255,225,160,.55)' : 'rgba(255,225,160,.12)';
    ctx.lineWidth = front ? 1.1 : 0.6;
    ctx.stroke();
    if (front && fc.n[2] > 0.3) {
      const [px, py, pk] = proj(fc.cen);
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(fc.n[2] * pk, fc.n[2] * pk);
      ctx.fillStyle = `rgba(255,240,205,${(0.35 + fc.n[2] * 0.65).toFixed(2)})`;
      ctx.fillText(String(WIZ_ICO.N[fc.i]), 0, 1);
      ctx.restore();
    }
  });
}
/* ============ ambient embers — a depth field that parallaxes with the pointer ============ */
export let WIZ_EMBERS_ON = false;
export function wizStartEmbers() {
  if (WIZ_EMBERS_ON) return;
  const canvas = document.getElementById('wizEmbers') as HTMLCanvasElement | null;
  if (!canvas) return;
  if (wizReduced()) return;
  WIZ_EMBERS_ON = true;
  const ctx = canvas.getContext('2d')!;
  let W = 0;
  let H = 0;
  let parts: {
    x: number;
    y: number;
    d: number;
    vy: number;
    vx: number;
    r: number;
    a: number;
    life: number;
    tw: number;
  }[] = [];
  function resize() {
    W = canvas!.width = innerWidth;
    H = canvas!.height = innerHeight;
  }
  resize();
  const onResize = () => resize();
  addEventListener('resize', onResize);
  function spawn() {
    const d = 0.25 + Math.random() * 0.75; // depth 0..1: far → near
    parts.push({
      x: Math.random() * W,
      y: H + 10,
      d,
      vy: (0.18 + Math.random() * 0.4) * (0.4 + d),
      vx: (Math.random() - 0.5) * 0.25,
      r: (0.8 + Math.random() * 2) * (0.5 + d),
      a: (0.12 + Math.random() * 0.3) * (0.4 + d * 0.6),
      life: 0,
      tw: Math.random() * 6.28,
    });
  }
  function tick() {
    const shell = document.getElementById('wizShell');
    const active = shell && shell.classList.contains('open');
    if (!active && !parts.length) {
      WIZ_EMBERS_ON = false;
      removeEventListener('resize', onResize);
      ctx.clearRect(0, 0, W, H);
      return;
    }
    if (active && Math.random() < 0.55 && parts.length < 90) spawn();
    ctx.clearRect(0, 0, W, H);
    const tint = wizHexRgb(wizTint());
    const px = WIZ_PAR.x,
      py = WIZ_PAR.y;
    parts.forEach(p => {
      p.y -= p.vy;
      p.x += p.vx + Math.sin(p.y * 0.01 + p.tw) * 0.18;
      p.life++;
      const fade = Math.max(0, 1 - p.life / 620) * Math.min(1, p.life / 40);
      const ox = -px * p.d * p.d * 60,
        oy = -py * p.d * p.d * 40;
      const warm = p.d > 0.7;
      const col = warm
        ? `${255},${170 + Math.round(p.d * 30)},${90}`
        : `${Math.round(200 + tint[0] * 0.2)},${Math.round(180 + tint[1] * 0.2)},${Math.round(120 + tint[2] * 0.3)}`;
      ctx.beginPath();
      ctx.fillStyle = `rgba(${col},${(p.a * fade).toFixed(3)})`;
      ctx.arc(p.x + ox, p.y + oy, p.r, 0, Math.PI * 2);
      ctx.fill();
    });
    parts = parts.filter(p => p.y > -20 && p.life < 640);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}
